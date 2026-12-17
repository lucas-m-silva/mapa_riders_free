import React, { useMemo } from 'react';
import {
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Bike,
  Calendar,
  Gauge,
  Navigation,
  Phone,
  User,
  X,
} from 'lucide-react-native';
import { METRICS_ADMIN_USER_ID, useApp } from '../contexts/AppContext';
import { formatRiderLabel, RiderProfile, toImageSource } from '../types/models';
import { formatBrDate } from './DateTimePickerField';
import { WhatsAppIcon } from './WhatsAppIcon';

interface RiderProfileModalProps {
  rider: RiderProfile | null;
  visible: boolean;
  onClose: () => void;
}

export function RiderProfileModal({
  rider,
  visible,
  onClose,
}: RiderProfileModalProps) {
  const { colors, visibleTrips } = useApp();

  const riderTrips = useMemo(() => {
    if (!rider) return { completed: [], upcoming: [], totalKm: 0 };
    const completed = visibleTrips.filter(
      (t) => t.status === 'completed' && t.participant_ids.includes(rider.id)
    );
    const upcoming = visibleTrips.filter(
      (t) =>
        (t.status === 'planned' || t.status === 'intention') &&
        (t.participant_ids.includes(rider.id) || t.created_by === rider.id)
    );
    const totalKm = completed.reduce((acc, t) => acc + t.distance_km, 0);
    return { completed, upcoming, totalKm };
  }, [rider, visibleTrips]);

  if (!rider) return null;

  const isLeader =
    rider.role === 'leader' && rider.id !== METRICS_ADMIN_USER_ID;

  const openWhatsApp = () => {
    if (!rider.phone) return;
    const digits = rider.phone.replace(/\D/g, '');
    const full = digits.startsWith('55') ? digits : `55${digits}`;
    const text = encodeURIComponent(
      `Olá ${rider.nickname || rider.full_name}! Tudo bem? Te encontrei no app Riders Free.`
    );
    Linking.openURL(`https://wa.me/${full}?text=${text}`);
  };

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="slide"
    >
      <View style={styles.overlay}>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <X size={20} color="#fff" />
          </Pressable>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Foto de Capa (Moto) */}
            <View style={[styles.coverBox, { backgroundColor: colors.inputBg }]}>
              {rider.cover_url ? (
                <Image source={toImageSource(rider.cover_url)} style={styles.coverImg} />
              ) : (
                <View style={styles.coverPlaceholder}>
                  <Bike size={28} color={colors.textSubtle} />
                  <Text style={[styles.coverHint, { color: colors.textSubtle }]}>
                    {rider.bike_brand
                      ? `${rider.bike_brand} ${rider.bike_model ?? ''}`
                      : 'Riders Free'}
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.body}>
              {/* Avatar sobreposto */}
              <View
                style={[
                  styles.avatarCircle,
                  { backgroundColor: colors.inputBg, borderColor: colors.card },
                ]}
              >
                {rider.avatar_url ? (
                  <Image source={toImageSource(rider.avatar_url)} style={styles.avatarImg} />
                ) : (
                  <User size={34} color={colors.textSubtle} />
                )}
              </View>

              <View style={styles.titleRow}>
                <Text style={[styles.name, { color: colors.text }]}>
                  {formatRiderLabel(rider, true)}
                </Text>
                {isLeader && (
                  <View style={[styles.roleBadge, { backgroundColor: colors.accentSoft }]}>
                    <Text style={[styles.roleText, { color: colors.accent }]}>Líder</Text>
                  </View>
                )}
                {rider.rider_type === 'mochilinha' && (
                  <View
                    style={[
                      styles.roleBadge,
                      { backgroundColor: 'rgba(168, 85, 247, 0.16)' },
                    ]}
                  >
                    <Text style={[styles.roleText, { color: '#C084FC' }]}>
                      Mochilinha
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.infoRow}>
                <Bike size={14} color={colors.textSubtle} />
                <Text style={[styles.infoText, { color: colors.textMuted }]}>
                  {rider.bike_brand
                    ? `${rider.bike_brand} ${rider.bike_model ?? ''}${rider.bike_cc ? ` (${rider.bike_cc}cc)` : ''}`
                    : rider.bike_model || 'Moto não informada'}
                </Text>
              </View>

              {rider.approval_status === 'blocked' && (
                <View
                  style={{
                    alignSelf: 'flex-start',
                    backgroundColor: 'rgba(220, 38, 38, 0.14)',
                    borderColor: colors.danger,
                    borderWidth: 1,
                    borderRadius: 999,
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    marginBottom: 8,
                  }}
                >
                  <Text
                    style={{
                      color: colors.danger,
                      fontSize: 11,
                      fontWeight: '800',
                    }}
                  >
                    Não faz mais parte do grupo
                  </Text>
                </View>
              )}

              {rider.phone ? (
                <View style={styles.infoRow}>
                  <Phone size={14} color={colors.textSubtle} />
                  <Text style={[styles.infoText, { color: colors.textMuted }]}>
                    {rider.phone}
                  </Text>
                </View>
              ) : null}

              {rider.phone ? (
                <Pressable
                  onPress={openWhatsApp}
                  style={[styles.whatsBtn, { backgroundColor: colors.accent }]}
                >
                  <WhatsAppIcon size={16} color="#fff" />
                  <Text style={styles.whatsBtnText}>
                    Conversar no WhatsApp
                  </Text>
                </Pressable>
              ) : null}

              {/* KPIs do Integrante */}
              <View style={styles.kpiRow}>
                <View
                  style={[
                    styles.kpiBox,
                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                  ]}
                >
                  <Gauge size={18} color={colors.success} />
                  <Text style={[styles.kpiVal, { color: colors.text }]}>
                    {riderTrips.totalKm.toLocaleString('pt-BR')} km
                  </Text>
                  <Text style={[styles.kpiLbl, { color: colors.textSubtle }]}>
                    KM Total
                  </Text>
                </View>

                <View
                  style={[
                    styles.kpiBox,
                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                  ]}
                >
                  <Navigation size={18} color={colors.blue} />
                  <Text style={[styles.kpiVal, { color: colors.text }]}>
                    {riderTrips.completed.length}
                  </Text>
                  <Text style={[styles.kpiLbl, { color: colors.textSubtle }]}>
                    Realizadas
                  </Text>
                </View>

                <View
                  style={[
                    styles.kpiBox,
                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                  ]}
                >
                  <Calendar size={18} color={colors.purple} />
                  <Text style={[styles.kpiVal, { color: colors.text }]}>
                    {riderTrips.upcoming.length}
                  </Text>
                  <Text style={[styles.kpiLbl, { color: colors.textSubtle }]}>
                    Futuras
                  </Text>
                </View>
              </View>

              {/* Próximas Viagens & Intenções */}
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Intenções & Marcadas ({riderTrips.upcoming.length})
              </Text>
              {riderTrips.upcoming.length === 0 ? (
                <Text style={[styles.emptyText, { color: colors.textSubtle }]}>
                  Nenhuma viagem futura pública.
                </Text>
              ) : (
                riderTrips.upcoming.map((t) => (
                  <View
                    key={t.id}
                    style={[
                      styles.tripLine,
                      { backgroundColor: colors.inputBg, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.tripLineTitle, { color: colors.text }]}>
                      {t.title}
                    </Text>
                    <Text style={[styles.tripLineMeta, { color: colors.textSubtle }]}>
                      {t.destination_name} • {formatBrDate(t.trip_date)} •{' '}
                      {t.status === 'planned' ? 'Marcada' : 'Intenção'}
                    </Text>
                  </View>
                ))
              )}

              {/* Viagens Realizadas */}
              <Text style={[styles.sectionTitle, { color: colors.text, marginTop: 14 }]}>
                Viagens Realizadas ({riderTrips.completed.length})
              </Text>
              {riderTrips.completed.length === 0 ? (
                <Text style={[styles.emptyText, { color: colors.textSubtle }]}>
                  Nenhuma viagem realizada registrada.
                </Text>
              ) : (
                riderTrips.completed.map((t) => (
                  <View
                    key={t.id}
                    style={[
                      styles.tripLine,
                      { backgroundColor: colors.inputBg, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.tripLineTitle, { color: colors.text }]}>
                      {t.title}
                    </Text>
                    <Text style={[styles.tripLineMeta, { color: colors.textSubtle }]}>
                      {t.destination_name} • {formatBrDate(t.trip_date)} • {t.distance_km} km
                    </Text>
                  </View>
                ))
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    maxHeight: '88%',
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  closeBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 16,
    padding: 6,
  },
  coverBox: {
    height: 120,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverImg: { width: '100%', height: '100%' },
  coverPlaceholder: { alignItems: 'center', gap: 4 },
  coverHint: { fontSize: 12, fontWeight: '600' },
  body: { padding: 16, paddingTop: 0 },
  avatarCircle: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 3,
    marginTop: -38,
    marginBottom: 8,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  name: { fontSize: 18, fontWeight: '800' },
  roleBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  roleText: { fontSize: 11, fontWeight: '700' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
  infoText: { fontSize: 13 },
  whatsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 10,
    paddingVertical: 11,
    marginTop: 12,
  },
  whatsBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  kpiRow: { flexDirection: 'row', gap: 8, marginTop: 14, marginBottom: 14 },
  kpiBox: {
    flex: 1,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    gap: 4,
  },
  kpiVal: { fontSize: 15, fontWeight: '800' },
  kpiLbl: { fontSize: 11 },
  sectionTitle: { fontSize: 14, fontWeight: '800', marginBottom: 6 },
  emptyText: { fontSize: 12 },
  tripLine: {
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    marginBottom: 6,
  },
  tripLineTitle: { fontSize: 13, fontWeight: '700' },
  tripLineMeta: { fontSize: 11, marginTop: 2 },
});
