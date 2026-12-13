import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Activity,
  BarChart3,
  Clock,
  Shield,
  Smartphone,
  TrendingUp,
  Users,
} from 'lucide-react-native';
import { useApp } from '../../contexts/AppContext';
import { isSupabaseConfigured, supabase } from '../../services/supabase';
import { formatRiderLabel, toImageSource } from '../../types/models';

type PeriodKey = 'day' | 'month' | 'year' | 'all';

interface UsageSessionRow {
  id: string;
  user_id: string;
  started_at: string;
  duration_seconds: number;
  platform: string;
  app_version?: string;
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const remSecs = s % 60;
  if (mins < 60) return remSecs > 0 ? `${mins}m ${remSecs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

function formatDateTimeBr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export default function MetricsScreen() {
  const { colors, isMetricsAdmin, presentationMode, riders, trips, riderStats } = useApp();
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [sessions, setSessions] = useState<UsageSessionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [missingTable, setMissingTable] = useState(false);

  const buildDemoSessions = (): UsageSessionRow[] => {
    const now = Date.now();
    const rows: UsageSessionRow[] = [];
    riders.forEach((r, idx) => {
      const counts = [6, 4, 3, 2, 5, 2];
      const count = counts[idx % counts.length];
      for (let i = 0; i < count; i++) {
        const hoursAgo = i * (idx + 2) * 5 + idx * 3;
        rows.push({
          id: `demo-s-${r.id}-${i}`,
          user_id: r.id,
          started_at: new Date(now - hoursAgo * 3600_000).toISOString(),
          duration_seconds: 120 + ((idx * 97 + i * 173) % 720),
          platform: i % 3 === 0 ? 'web' : 'android',
          app_version: '1.0.0',
        });
      }
    });
    return rows;
  };

  const loadSessions = async () => {
    if (!isMetricsAdmin) return;
    if (presentationMode || !isSupabaseConfigured) {
      setMissingTable(false);
      setSessions(buildDemoSessions());
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('app_usage_sessions')
        .select('id, user_id, started_at, duration_seconds, platform, app_version')
        .order('started_at', { ascending: false })
        .limit(2000);

      if (error) {
        setMissingTable(true);
        setSessions([]);
        return;
      }

      setMissingTable(false);
      setSessions((data ?? []) as UsageSessionRow[]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSessions();
  }, [isMetricsAdmin, presentationMode, riders.length]);

  const filteredSessions = useMemo(() => {
    const now = new Date();
    return sessions.filter((s) => {
      if (period === 'all') return true;
      const d = new Date(s.started_at);
      if (Number.isNaN(d.getTime())) return false;
      if (period === 'day') {
        return (
          d.getFullYear() === now.getFullYear() &&
          d.getMonth() === now.getMonth() &&
          d.getDate() === now.getDate()
        );
      }
      if (period === 'month') {
        return (
          d.getFullYear() === now.getFullYear() &&
          d.getMonth() === now.getMonth()
        );
      }
      return d.getFullYear() === now.getFullYear();
    });
  }, [sessions, period]);

  const summary = useMemo(() => {
    const totalOpens = filteredSessions.length;
    const totalSeconds = filteredSessions.reduce(
      (acc, s) => acc + Number(s.duration_seconds || 0),
      0
    );
    const avgSeconds = totalOpens > 0 ? totalSeconds / totalOpens : 0;
    const activeUsersSet = new Set(filteredSessions.map((s) => s.user_id));

    let androidCount = 0;
    let webCount = 0;
    const byUser = new Map<
      string,
      { opens: number; seconds: number; lastSeen: string; android: number; web: number }
    >();

    filteredSessions.forEach((s) => {
      if (s.platform === 'web') webCount += 1;
      else androidCount += 1;

      const cur = byUser.get(s.user_id) ?? {
        opens: 0,
        seconds: 0,
        lastSeen: s.started_at,
        android: 0,
        web: 0,
      };
      cur.opens += 1;
      cur.seconds += Number(s.duration_seconds || 0);
      if (s.started_at > cur.lastSeen) cur.lastSeen = s.started_at;
      if (s.platform === 'web') cur.web += 1;
      else cur.android += 1;
      byUser.set(s.user_id, cur);
    });

    const userRows = Array.from(byUser.entries())
      .map(([userId, stats]) => ({
        rider: riders.find((r) => r.id === userId),
        userId,
        ...stats,
      }))
      .sort((a, b) => b.seconds - a.seconds);

    return {
      totalOpens,
      totalSeconds,
      avgSeconds,
      activeUsers: activeUsersSet.size,
      androidCount,
      webCount,
      userRows,
    };
  }, [filteredSessions, riders]);

  const groupInsights = useMemo(() => {
    const activeMembers = riders.filter((r) => r.approval_status !== 'blocked').length;
    const inactiveMembers = riders.filter((r) => r.approval_status === 'blocked').length;
    const totalKm = riderStats.reduce((acc, s) => acc + s.total_km_completed, 0);
    const avgKmPerActive = activeMembers > 0 ? Math.round(totalKm / activeMembers) : 0;
    const mostPopularTrip = [...trips].sort(
      (a, b) => b.participant_ids.length - a.participant_ids.length
    )[0];

    return { activeMembers, inactiveMembers, avgKmPerActive, mostPopularTrip };
  }, [riders, riderStats, trips]);

  if (!isMetricsAdmin) {
    return (
      <View style={[styles.centerBox, { backgroundColor: colors.bg }]}>
        <Shield size={40} color={colors.textSubtle} />
        <Text style={[styles.restrictedText, { color: colors.textMuted }]}>
          Área exclusiva do administrador Lucas Mendes.
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={loadSessions} tintColor={colors.accent} />
        }
      >
        <View style={styles.headerRow}>
          <BarChart3 size={22} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.text }]}>Métricas de Uso</Text>
            <Text style={[styles.subtitle, { color: colors.textSubtle }]}>
              Acesso exclusivo • Lucas Mendes
            </Text>
          </View>
        </View>

        <View style={styles.periodRow}>
          {(
            [
              { key: 'day', label: 'Hoje' },
              { key: 'month', label: 'Mês' },
              { key: 'year', label: 'Ano' },
              { key: 'all', label: 'Tudo' },
            ] as { key: PeriodKey; label: string }[]
          ).map((item) => {
            const active = period === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setPeriod(item.key)}
                style={[
                  styles.periodChip,
                  {
                    backgroundColor: active ? colors.accent : colors.card,
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: active ? '#FFFFFF' : colors.textMuted,
                  }}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {missingTable && (
          <View
            style={[
              styles.noticeBox,
              { backgroundColor: 'rgba(245, 158, 11, 0.14)', borderColor: colors.warning },
            ]}
          >
            <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '700' }}>
              Execute o supabase/schema.sql atualizado no SQL Editor do Supabase para criar a tabela app_usage_sessions e começar a registrar os acessos reais.
            </Text>
          </View>
        )}

        {loading && sessions.length === 0 ? (
          <ActivityIndicator size="large" color={colors.accent} style={{ marginVertical: 30 }} />
        ) : (
          <>
            <View style={styles.kpiGrid}>
              <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Activity size={18} color={colors.accent} />
                <Text style={[styles.kpiVal, { color: colors.text }]}>
                  {summary.totalOpens}
                </Text>
                <Text style={[styles.kpiLbl, { color: colors.textSubtle }]}>Aberturas</Text>
              </View>
              <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Clock size={18} color={colors.success} />
                <Text style={[styles.kpiVal, { color: colors.text }]}>
                  {formatDuration(summary.totalSeconds)}
                </Text>
                <Text style={[styles.kpiLbl, { color: colors.textSubtle }]}>Tempo Total</Text>
              </View>
              <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <TrendingUp size={18} color="#F59E0B" />
                <Text style={[styles.kpiVal, { color: colors.text }]}>
                  {formatDuration(summary.avgSeconds)}
                </Text>
                <Text style={[styles.kpiLbl, { color: colors.textSubtle }]}>Média / Sessão</Text>
              </View>
              <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Users size={18} color="#A855F7" />
                <Text style={[styles.kpiVal, { color: colors.text }]}>
                  {summary.activeUsers}
                </Text>
                <Text style={[styles.kpiLbl, { color: colors.textSubtle }]}>Usuários Ativos</Text>
              </View>
            </View>

            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.cardHeaderRow}>
                <Smartphone size={17} color={colors.accent} />
                <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 0 }]}>
                  Resumo de Plataforma e Engajamento
                </Text>
              </View>
              <Text style={[styles.insightLine, { color: colors.textMuted }]}>
                • Sessões Android: <Text style={{ color: colors.text, fontWeight: '700' }}>{summary.androidCount}</Text> | Web: <Text style={{ color: colors.text, fontWeight: '700' }}>{summary.webCount}</Text>
              </Text>
              <Text style={[styles.insightLine, { color: colors.textMuted }]}>
                • Integrantes ativos: <Text style={{ color: colors.text, fontWeight: '700' }}>{groupInsights.activeMembers}</Text> | Desativados: <Text style={{ color: colors.text, fontWeight: '700' }}>{groupInsights.inactiveMembers}</Text>
              </Text>
              <Text style={[styles.insightLine, { color: colors.textMuted }]}>
                • Média de KM validado por membro ativo: <Text style={{ color: colors.accent, fontWeight: '700' }}>{groupInsights.avgKmPerActive.toLocaleString('pt-BR')} km</Text>
              </Text>
              {groupInsights.mostPopularTrip && (
                <Text style={[styles.insightLine, { color: colors.textMuted }]}>
                  • Viagem mais popular: <Text style={{ color: colors.text, fontWeight: '700' }}>{groupInsights.mostPopularTrip.title}</Text> ({groupInsights.mostPopularTrip.participant_ids.length} participantes)
                </Text>
              )}
            </View>

            <Text style={[styles.sectionTitle, { color: colors.text, marginTop: 6 }]}>
              Uso por Integrante ({summary.userRows.length})
            </Text>

            {summary.userRows.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.textSubtle }]}>
                Nenhuma sessão registrada nesse período ainda.
              </Text>
            ) : (
              summary.userRows.map((row) => (
                <View
                  key={row.userId}
                  style={[styles.userCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  {row.rider?.avatar_url ? (
                    <Image source={toImageSource(row.rider.avatar_url)} style={styles.avatar} />
                  ) : (
                    <View
                      style={[
                        styles.avatarFallback,
                        { backgroundColor: colors.accentSoft, borderColor: colors.accent },
                      ]}
                    >
                      <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 16 }}>
                        {(row.rider?.nickname || row.rider?.full_name || '?')[0].toUpperCase()}
                      </Text>
                    </View>
                  )}

                  <View style={{ flex: 1 }}>
                    <Text style={[styles.userName, { color: colors.text }]}>
                      {formatRiderLabel(row.rider, true)}
                    </Text>
                    <Text style={[styles.userMeta, { color: colors.textMuted }]}>
                      {row.opens} {row.opens === 1 ? 'abertura' : 'aberturas'} • Tempo total:{' '}
                      <Text style={{ color: colors.accent, fontWeight: '700' }}>
                        {formatDuration(row.seconds)}
                      </Text>
                    </Text>
                    <Text style={[styles.userSub, { color: colors.textSubtle }]}>
                      Média: {formatDuration(row.seconds / Math.max(1, row.opens))} • Android: {row.android} / Web: {row.web}
                    </Text>
                    <Text style={[styles.userSub, { color: colors.textSubtle }]}>
                      Último acesso: {formatDateTimeBr(row.lastSeen)}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  restrictedText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  title: { fontSize: 20, fontWeight: '800' },
  subtitle: { fontSize: 12, fontWeight: '600' },
  periodRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  periodChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  noticeBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  kpiCard: {
    width: '48%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  kpiVal: { fontSize: 20, fontWeight: '900' },
  kpiLbl: { fontSize: 12, fontWeight: '600' },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
    gap: 6,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', marginBottom: 10 },
  insightLine: { fontSize: 13, lineHeight: 19 },
  emptyText: { fontSize: 13, textAlign: 'center', marginTop: 14 },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userName: { fontSize: 14, fontWeight: '700' },
  userMeta: { fontSize: 12, marginTop: 2 },
  userSub: { fontSize: 11, marginTop: 2 },
});
