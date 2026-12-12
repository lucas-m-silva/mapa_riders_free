import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Award, Bike, Calendar, Phone, Trophy, User } from 'lucide-react-native';
import { RiderProfileModal } from '../../components/RiderProfileModal';
import { useApp } from '../../contexts/AppContext';
import { formatRiderLabel, ImageAsset, RiderProfile, toImageSource, Trip } from '../../types/models';
import { formatBrDate } from '../../components/DateTimePickerField';

interface YearlyChampion {
  year: string;
  championId: string;
  championName: string;
  championAvatar?: ImageAsset | null;
  totalKm: number;
  trips: Trip[];
}

export default function RidersScreen() {
  const { colors, riders, visibleTrips, riderStats, groupTotalKm } = useApp();
  const [selectedRider, setSelectedRider] = useState<RiderProfile | null>(null);

  const yearlyHistory = useMemo<YearlyChampion[]>(() => {
    const completed = visibleTrips.filter((t) => t.status === 'completed');
    const years = Array.from(
      new Set(completed.map((t) => t.trip_date.slice(0, 4)).filter(Boolean))
    ).sort((a, b) => b.localeCompare(a));

    return years
      .map((year) => {
        const yearTrips = completed.filter((t) => t.trip_date.startsWith(year));
        const kmByRider = new Map<string, { km: number; trips: Trip[] }>();

        yearTrips.forEach((trip) => {
          trip.participant_ids.forEach((uid) => {
            const entry = kmByRider.get(uid) ?? { km: 0, trips: [] };
            entry.km += trip.distance_km;
            entry.trips.push(trip);
            kmByRider.set(uid, entry);
          });
        });

        let topId = '';
        let topKm = -1;
        let topTrips: Trip[] = [];

        kmByRider.forEach((val, uid) => {
          if (val.km > topKm) {
            topKm = val.km;
            topId = uid;
            topTrips = val.trips;
          }
        });

        const champion = riders.find((r) => r.id === topId);
        return {
          year,
          championId: topId,
          championName: formatRiderLabel(champion, true),
          championAvatar: champion?.avatar_url,
          totalKm: Math.max(0, topKm),
          trips: topTrips,
        };
      })
      .filter((item) => item.championId !== '');
  }, [visibleTrips, riders]);

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.bg }]}
      contentContainerStyle={styles.content}
    >
      <View
        style={[
          styles.summaryCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <Trophy size={24} color={colors.accent} />
        <View>
          <Text style={[styles.summaryValue, { color: colors.text }]}>
            {groupTotalKm.toLocaleString('pt-BR')} km
          </Text>
          <Text style={[styles.summaryLabel, { color: colors.textSubtle }]}>
            Quilometragem acumulada Riders Free
          </Text>
        </View>
      </View>

      {riderStats
        .filter((r) => {
          const p = riders.find((item) => item.id === r.user_id);
          return p?.approval_status !== 'pending' && p?.approval_status !== 'blocked';
        })
        .map((rider, index) => {
        const profile = riders.find((r) => r.id === rider.user_id);

        return (
          <Pressable
            key={rider.user_id}
            onPress={() => profile && setSelectedRider(profile)}
            style={[
              styles.riderCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={[styles.rankBadge, { backgroundColor: colors.accentSoft }]}>
              <Text style={[styles.rankText, { color: colors.accent }]}>
                #{index + 1}
              </Text>
            </View>
            {profile?.avatar_url ? (
              <Image source={toImageSource(profile.avatar_url)} style={styles.avatarImg} />
            ) : (
              <View
                style={[
                  styles.avatarFallback,
                  { backgroundColor: colors.inputBg, borderColor: colors.border },
                ]}
              >
                <User size={18} color={colors.textSubtle} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={[styles.riderName, { color: colors.text }]}>
                {formatRiderLabel(
                  profile ?? {
                    nickname: rider.nickname,
                    full_name: rider.full_name,
                    bike_model: rider.bike_model,
                  },
                  true
                )}
              </Text>
              <View style={styles.metaRow}>
                <Bike size={13} color={colors.textSubtle} />
                <Text style={[styles.metaText, { color: colors.textSubtle }]}>
                  {profile?.bike_brand
                    ? `${profile.bike_brand} ${profile.bike_model ?? ''}${profile.bike_cc ? ` (${profile.bike_cc}cc)` : ''}`
                    : rider.bike_model || 'Moto não informada'}
                </Text>
              </View>
              {profile?.phone ? (
                <View style={styles.metaRow}>
                  <Phone size={12} color={colors.textSubtle} />
                  <Text style={[styles.metaText, { color: colors.textSubtle }]}>
                    {profile.phone}
                  </Text>
                </View>
              ) : null}
              <Text style={[styles.statsSub, { color: colors.textMuted }]}>
                {rider.completed_trips_count} realizadas • {rider.upcoming_trips_count} futuras/intenções
              </Text>
            </View>
            <Text style={[styles.kmValue, { color: colors.success }]}>
              {rider.total_km_completed.toLocaleString('pt-BR')} km
            </Text>
          </Pressable>
        );
      })}

      {/* Série Histórica por Ano */}
      {yearlyHistory.length > 0 && (
        <View style={styles.historySection}>
          <View style={styles.historyHeader}>
            <Calendar size={18} color={colors.accent} />
            <Text style={[styles.historyTitle, { color: colors.text }]}>
              Série Histórica Anual (Campeões)
            </Text>
          </View>

          {yearlyHistory.map((item) => (
            <View
              key={item.year}
              style={[
                styles.yearCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={styles.yearTop}>
                <View style={[styles.yearBadge, { backgroundColor: colors.accentSoft }]}>
                  <Award size={15} color={colors.accent} />
                  <Text style={[styles.yearBadgeText, { color: colors.accent }]}>
                    Ano {item.year}
                  </Text>
                </View>
                <Text style={[styles.yearKm, { color: colors.success }]}>
                  {item.totalKm.toLocaleString('pt-BR')} km
                </Text>
              </View>

              <View style={styles.champRow}>
                {item.championAvatar ? (
                  <Image
                    source={toImageSource(item.championAvatar)}
                    style={styles.champAvatar}
                  />
                ) : (
                  <View
                    style={[
                      styles.champFallback,
                      { backgroundColor: colors.inputBg, borderColor: colors.border },
                    ]}
                  >
                    <User size={15} color={colors.textSubtle} />
                  </View>
                )}
                <Text style={[styles.champName, { color: colors.text }]}>
                  Quem mais rodou: {item.championName}
                </Text>
              </View>

              <View style={[styles.routesBox, { borderTopColor: colors.border }]}>
                {item.trips.map((t) => (
                  <Text
                    key={t.id}
                    style={[styles.routeLine, { color: colors.textMuted }]}
                  >
                    • Teresina → {t.destination_name} ({formatBrDate(t.trip_date)} •{' '}
                    {t.distance_km} km)
                  </Text>
                ))}
              </View>
            </View>
          ))}
        </View>
      )}

      <RiderProfileModal
        rider={selectedRider}
        visible={selectedRider !== null}
        onClose={() => setSelectedRider(null)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 16,
  },
  summaryValue: { fontSize: 22, fontWeight: '800' },
  summaryLabel: { fontSize: 12 },
  riderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  rankBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: { fontWeight: '800', fontSize: 13 },
  avatarImg: { width: 40, height: 40, borderRadius: 20 },
  avatarFallback: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  riderName: { fontSize: 15, fontWeight: '700' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  metaText: { fontSize: 12 },
  statsSub: { fontSize: 11, marginTop: 4 },
  kmValue: { fontWeight: '800', fontSize: 15 },
  historySection: { marginTop: 18 },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  historyTitle: { fontSize: 16, fontWeight: '800' },
  yearCard: {
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  yearTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  yearBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  yearBadgeText: { fontSize: 12, fontWeight: '800' },
  yearKm: { fontSize: 15, fontWeight: '800' },
  champRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  champAvatar: { width: 32, height: 32, borderRadius: 16 },
  champFallback: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  champName: { flex: 1, fontSize: 14, fontWeight: '700' },
  routesBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 4,
  },
  routeLine: { fontSize: 12 },
});
