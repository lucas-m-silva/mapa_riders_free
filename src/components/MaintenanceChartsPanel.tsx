import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { BarChart3, Calendar, PieChart } from 'lucide-react-native';
import { formatBrDate } from './DateTimePickerField';
import { useApp } from '../contexts/AppContext';
import { MaintenanceItemSpec } from '../data/motorcycleMaintenanceDb';
import { BikeMaintenanceData, formatCurrencyBr } from '../types/models';

const MONTH_SHORT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

const MONTH_FULL = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const DONUT_PALETTE = [
  '#3B82F6',
  '#0EA5E9',
  '#8B5CF6',
  '#F59E0B',
  '#10B981',
  '#EC4899',
  '#F97316',
  '#6366F1',
  '#14B8A6',
  '#EF4444',
];

interface FlatEvent {
  itemKey: string;
  itemTitle: string;
  date: string;
  year: number;
  month: number; // 0..11
  km: number;
  cost: number;
  partCost: number;
  laborCost: number;
  note?: string;
}

interface MaintenanceChartsPanelProps {
  maintenanceData: BikeMaintenanceData;
  specs: MaintenanceItemSpec[];
}

export function MaintenanceChartsPanel({
  maintenanceData,
  specs,
}: MaintenanceChartsPanelProps) {
  const { colors } = useApp();
  const [enabled, setEnabled] = useState(true);
  const [selectedYear, setSelectedYear] = useState<number | 'all'>(
    new Date().getFullYear()
  );
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>('all');

  const titleByKey = useMemo(() => {
    const map = new Map<string, string>();
    specs.forEach((s) => map.set(s.key, s.title));
    map.set('tires', 'Pneus');
    map.set('bearings', 'Rolamentos / Caixa de Direção');
    map.set('brake_fluid_rear', 'Fluido de Freio Traseiro (DOT 4)');
    return map;
  }, [specs]);

  const allEvents = useMemo<FlatEvent[]>(() => {
    const events: FlatEvent[] = [];
    Object.entries(maintenanceData.items ?? {}).forEach(([key, rec]) => {
      const itemTitle = titleByKey.get(key) ?? key;
      const hist = rec?.history ?? [];
      hist.forEach((entry) => {
        if (!entry?.date) return;
        const parts = entry.date.split('-').map((n) => Number(n));
        if (
          parts.length < 2 ||
          !Number.isFinite(parts[0]) ||
          !Number.isFinite(parts[1])
        ) {
          return;
        }
        const rawTotal = Math.max(0, Number(entry.cost ?? 0));
        const hasSplit = entry.partCost != null || entry.laborCost != null;
        const pCost = hasSplit
          ? Math.max(0, Number(entry.partCost ?? 0))
          : rawTotal;
        const lCost = hasSplit
          ? Math.max(0, Number(entry.laborCost ?? 0))
          : 0;
        const effectiveTotal = hasSplit ? pCost + lCost : rawTotal;
        events.push({
          itemKey: key,
          itemTitle,
          date: entry.date,
          year: parts[0],
          month: Math.max(0, Math.min(11, parts[1] - 1)),
          km: Number(entry.km ?? 0),
          cost: effectiveTotal,
          partCost: pCost,
          laborCost: lCost,
          note: entry.note,
        });
      });
    });
    return events.sort((a, b) => b.date.localeCompare(a.date));
  }, [maintenanceData.items, titleByKey]);

  const availableYears = useMemo(() => {
    const set = new Set<number>([new Date().getFullYear()]);
    allEvents.forEach((e) => set.add(e.year));
    return Array.from(set).sort((a, b) => b - a);
  }, [allEvents]);

  const activeYear: number | 'all' =
    selectedYear === 'all' || availableYears.includes(selectedYear)
      ? selectedYear
      : availableYears[0] ?? 'all';

  const activeMonth: number | 'all' =
    activeYear === 'all' ? 'all' : selectedMonth;

  const filteredEvents = useMemo(() => {
    return allEvents.filter((e) => {
      if (activeYear !== 'all' && e.year !== activeYear) return false;
      if (activeMonth !== 'all' && e.month !== activeMonth) return false;
      return true;
    });
  }, [allEvents, activeYear, activeMonth]);

  const totals = useMemo(() => {
    const totalCost = filteredEvents.reduce((acc, e) => acc + e.cost, 0);
    const partsCost = filteredEvents.reduce((acc, e) => acc + e.partCost, 0);
    const laborCost = filteredEvents.reduce((acc, e) => acc + e.laborCost, 0);
    const totalCount = filteredEvents.length;
    const paidCount = filteredEvents.filter((e) => e.cost > 0).length;
    const avgCost = paidCount > 0 ? totalCost / paidCount : 0;
    return { totalCost, partsCost, laborCost, totalCount, avgCost };
  }, [filteredEvents]);

  const periodHeadline = useMemo(() => {
    if (activeYear === 'all') return 'Todos os anos';
    if (activeMonth === 'all') return `Ano ${activeYear}`;
    return `${MONTH_FULL[activeMonth]} / ${activeYear}`;
  }, [activeYear, activeMonth]);

  // Série de barras:
  // - Quando "Todos os anos": compara cada ano
  // - Quando um ano específico + "Ano todo": mostra os 12 meses (tocável para filtrar o mês!)
  const barSeries = useMemo(() => {
    if (activeYear === 'all') {
      const byYear = new Map<number, { cost: number; count: number }>();
      availableYears.forEach((y) => byYear.set(y, { cost: 0, count: 0 }));
      allEvents.forEach((e) => {
        const cur = byYear.get(e.year) ?? { cost: 0, count: 0 };
        cur.cost += e.cost;
        cur.count += 1;
        byYear.set(e.year, cur);
      });
      return Array.from(byYear.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([y, val]) => ({
          key: `y-${y}`,
          label: String(y),
          cost: val.cost,
          count: val.count,
          targetYear: y as number | null,
          targetMonth: null as number | null,
        }));
    }

    const buckets = MONTH_SHORT.map((label, idx) => ({
      key: `m-${idx}`,
      label,
      cost: 0,
      count: 0,
      targetYear: activeYear as number | null,
      targetMonth: idx as number | null,
    }));
    allEvents
      .filter((e) => e.year === activeYear)
      .forEach((e) => {
        buckets[e.month].cost += e.cost;
        buckets[e.month].count += 1;
      });
    return buckets;
  }, [activeYear, allEvents, availableYears]);

  const maxBarCost = useMemo(
    () => Math.max(1, ...barSeries.map((b) => b.cost)),
    [barSeries]
  );

  // Gráfico de rosquinha por peça/serviço
  const donutSlices = useMemo(() => {
    const map = new Map<
      string,
      { key: string; title: string; cost: number; count: number }
    >();
    filteredEvents.forEach((e) => {
      const cur = map.get(e.itemKey) ?? {
        key: e.itemKey,
        title: e.itemTitle,
        cost: 0,
        count: 0,
      };
      cur.cost += e.cost;
      cur.count += 1;
      map.set(e.itemKey, cur);
    });

    const sorted = Array.from(map.values()).sort(
      (a, b) => b.cost - a.cost || b.count - a.count
    );

    const hasCost = sorted.some((s) => s.cost > 0);
    const grandTotal = sorted.reduce(
      (acc, s) => acc + (hasCost ? s.cost : s.count),
      0
    );

    return sorted.map((s, idx) => {
      const weight = hasCost ? s.cost : s.count;
      const pct = grandTotal > 0 ? weight / grandTotal : 0;
      return {
        ...s,
        color: DONUT_PALETTE[idx % DONUT_PALETTE.length],
        pct,
      };
    });
  }, [filteredEvents]);

  const size = 148;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativePct = 0;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
          <PieChart size={18} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.text }]}>
              Custos & Gráficos de Manutenção
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSubtle }]}>
              Filtre por ano, mês específico ou veja o total geral
            </Text>
          </View>
        </View>
        <Switch
          value={enabled}
          onValueChange={setEnabled}
          trackColor={{ false: '#64748B', true: colors.accent }}
          thumbColor={enabled ? '#FFFFFF' : '#E2E8F0'}
          {...({ activeThumbColor: '#FFFFFF' } as Record<string, unknown>)}
        />
      </View>

      {enabled && (
        <View style={{ marginTop: 12 }}>
          {/* Filtro de Ano */}
          <Text style={[styles.filterLabel, { color: colors.textSubtle }]}>
            Período (Ano)
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6 }}
          >
            <Pressable
              onPress={() => {
                setSelectedYear('all');
                setSelectedMonth('all');
              }}
              style={[
                styles.filterPill,
                {
                  backgroundColor:
                    activeYear === 'all' ? colors.accent : colors.inputBg,
                  borderColor:
                    activeYear === 'all' ? colors.accent : colors.border,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '800',
                  color: activeYear === 'all' ? '#fff' : colors.textMuted,
                }}
              >
                Todos os anos
              </Text>
            </Pressable>

            {availableYears.map((y) => {
              const active = activeYear === y;
              return (
                <Pressable
                  key={y}
                  onPress={() => {
                    setSelectedYear(y);
                    if (activeYear !== y) setSelectedMonth('all');
                  }}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: active ? colors.accent : colors.inputBg,
                      borderColor: active ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '800',
                      color: active ? '#fff' : colors.textMuted,
                    }}
                  >
                    {y}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Filtro de Mês (quando um ano específico está selecionado) */}
          {activeYear !== 'all' && (
            <View style={{ marginTop: 8 }}>
              <Text style={[styles.filterLabel, { color: colors.textSubtle }]}>
                Mês ({activeYear})
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6 }}
              >
                <Pressable
                  onPress={() => setSelectedMonth('all')}
                  style={[
                    styles.monthPill,
                    {
                      backgroundColor:
                        activeMonth === 'all'
                          ? colors.accentSoft
                          : colors.inputBg,
                      borderColor:
                        activeMonth === 'all' ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '800',
                      color:
                        activeMonth === 'all'
                          ? colors.accent
                          : colors.textSubtle,
                    }}
                  >
                    Ano todo
                  </Text>
                </Pressable>

                {MONTH_SHORT.map((mLabel, mIdx) => {
                  const active = activeMonth === mIdx;
                  return (
                    <Pressable
                      key={mLabel}
                      onPress={() =>
                        setSelectedMonth((prev) => (prev === mIdx ? 'all' : mIdx))
                      }
                      style={[
                        styles.monthPill,
                        {
                          backgroundColor: active
                            ? colors.accentSoft
                            : colors.inputBg,
                          borderColor: active ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '800',
                          color: active ? colors.accent : colors.textSubtle,
                        }}
                      >
                        {mLabel}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* KPIs Financeiros */}
          <View style={styles.kpiRow}>
            <View
              style={[
                styles.kpiBox,
                { backgroundColor: colors.inputBg, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiLabel, { color: colors.textSubtle }]}>
                Total ({periodHeadline})
              </Text>
              <Text style={[styles.kpiVal, { color: colors.accent }]}>
                {formatCurrencyBr(totals.totalCost)}
              </Text>
            </View>
            <View
              style={[
                styles.kpiBox,
                { backgroundColor: colors.inputBg, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiLabel, { color: colors.textSubtle }]}>
                Trocas / Serviços
              </Text>
              <Text style={[styles.kpiVal, { color: colors.text }]}>
                {totals.totalCount}
              </Text>
            </View>
            <View
              style={[
                styles.kpiBox,
                { backgroundColor: colors.inputBg, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiLabel, { color: colors.textSubtle }]}>
                Média / Troca
              </Text>
              <Text style={[styles.kpiVal, { color: colors.text }]}>
                {formatCurrencyBr(totals.avgCost)}
              </Text>
            </View>
          </View>

          {/* Separação Peças vs Mão de Obra */}
          <View style={styles.splitCostRow}>
            <View
              style={[
                styles.splitCostPill,
                { backgroundColor: colors.inputBg, borderColor: colors.border },
              ]}
            >
              <View style={[styles.splitDot, { backgroundColor: '#3B82F6' }]} />
              <Text style={[styles.splitCostLabel, { color: colors.textSubtle }]}>
                Peças:
              </Text>
              <Text style={[styles.splitCostVal, { color: colors.text }]}>
                {formatCurrencyBr(totals.partsCost)}
              </Text>
            </View>
            <View
              style={[
                styles.splitCostPill,
                { backgroundColor: colors.inputBg, borderColor: colors.border },
              ]}
            >
              <View style={[styles.splitDot, { backgroundColor: '#10B981' }]} />
              <Text style={[styles.splitCostLabel, { color: colors.textSubtle }]}>
                Mão de obra:
              </Text>
              <Text style={[styles.splitCostVal, { color: '#10B981' }]}>
                {formatCurrencyBr(totals.laborCost)}
              </Text>
            </View>
          </View>

          {filteredEvents.length === 0 ? (
            <View
              style={[
                styles.emptyBox,
                { backgroundColor: colors.inputBg, borderColor: colors.border },
              ]}
            >
              <Text
                style={{
                  fontSize: 12,
                  color: colors.textSubtle,
                  textAlign: 'center',
                }}
              >
                Nenhuma troca registrada em {periodHeadline}. Ao registrar uma manutenção com o valor gasto (R$), os gráficos aparecerão aqui automaticamente.
              </Text>
            </View>
          ) : (
            <>
              {/* Gráfico de Barras (quando visualizando todos os anos ou o ano inteiro) */}
              {activeMonth === 'all' && (
                <View
                  style={[
                    styles.chartBlock,
                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.chartBlockHeader}>
                    <BarChart3 size={14} color={colors.accent} />
                    <Text style={[styles.chartBlockTitle, { color: colors.text }]}>
                      {activeYear === 'all'
                        ? 'Gastos por Ano (toque para detalhar)'
                        : `Gastos em ${activeYear} por Mês (toque no mês)`}
                    </Text>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.barsContainer}
                  >
                    {barSeries.map((b) => {
                      const ratio =
                        b.cost > 0 ? Math.max(0.08, b.cost / maxBarCost) : 0;
                      return (
                        <Pressable
                          key={b.key}
                          onPress={() => {
                            if (activeYear === 'all' && b.targetYear !== null) {
                              setSelectedYear(b.targetYear);
                              setSelectedMonth('all');
                            } else if (b.targetMonth !== null) {
                              setSelectedMonth(b.targetMonth);
                            }
                          }}
                          style={styles.barCol}
                        >
                          <Text
                            style={[
                              styles.barTopVal,
                              {
                                color: b.cost > 0 ? colors.accent : 'transparent',
                              },
                            ]}
                          >
                            {b.cost >= 1000
                              ? `${(b.cost / 1000).toFixed(1)}k`
                              : Math.round(b.cost)}
                          </Text>
                          <View
                            style={[
                              styles.barTrack,
                              { backgroundColor: colors.card },
                            ]}
                          >
                            <View
                              style={[
                                styles.barFill,
                                {
                                  height: `${Math.round(ratio * 100)}%`,
                                  backgroundColor:
                                    b.cost > 0 ? colors.accent : 'transparent',
                                },
                              ]}
                            />
                          </View>
                          <Text
                            style={[
                              styles.barLabel,
                              {
                                color:
                                  b.count > 0 ? colors.text : colors.textSubtle,
                              },
                            ]}
                          >
                            {b.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              {/* Gráfico de Rosquinha (Por Peça / Tipo de Manutenção) */}
              <View
                style={[
                  styles.chartBlock,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.border,
                    marginTop: activeMonth === 'all' ? 10 : 0,
                  },
                ]}
              >
                <View style={styles.chartBlockHeader}>
                  <PieChart size={14} color={colors.accent} />
                  <Text style={[styles.chartBlockTitle, { color: colors.text }]}>
                    Peças & Serviços • {periodHeadline}
                  </Text>
                </View>

                <View style={styles.donutWrap}>
                  <View style={styles.donutSvgContainer}>
                    <Svg width={size} height={size}>
                      <G rotation="-90" origin={`${size / 2}, ${size / 2}`}>
                        <Circle
                          cx={size / 2}
                          cy={size / 2}
                          r={radius}
                          stroke={colors.card}
                          strokeWidth={strokeWidth}
                          fill="transparent"
                        />
                        {donutSlices.map((slice) => {
                          const strokeDasharray = `${slice.pct * circumference} ${circumference}`;
                          const strokeDashoffset = -cumulativePct * circumference;
                          cumulativePct += slice.pct;
                          return (
                            <Circle
                              key={slice.key}
                              cx={size / 2}
                              cy={size / 2}
                              r={radius}
                              stroke={slice.color}
                              strokeWidth={strokeWidth}
                              strokeDasharray={strokeDasharray}
                              strokeDashoffset={strokeDashoffset}
                              strokeLinecap="butt"
                              fill="transparent"
                            />
                          );
                        })}
                      </G>
                    </Svg>
                    <View style={styles.donutCenter}>
                      <Text
                        style={[styles.donutCenterMain, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {totals.totalCost > 0
                          ? `R$ ${Math.round(totals.totalCost).toLocaleString('pt-BR')}`
                          : `${totals.totalCount}x`}
                      </Text>
                      <Text
                        style={[styles.donutCenterSub, { color: colors.textSubtle }]}
                      >
                        {totals.totalCount}{' '}
                        {totals.totalCount === 1 ? 'troca' : 'trocas'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.donutLegend}>
                    {donutSlices.map((slice) => (
                      <View key={`leg-${slice.key}`} style={styles.legendRow}>
                        <View
                          style={[
                            styles.legendDot,
                            { backgroundColor: slice.color },
                          ]}
                        />
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[styles.legendTitle, { color: colors.text }]}
                            numberOfLines={1}
                          >
                            {slice.count}x {slice.title}
                          </Text>
                          <Text
                            style={[styles.legendMeta, { color: colors.textSubtle }]}
                          >
                            {slice.cost > 0
                              ? `${formatCurrencyBr(slice.cost)} (${Math.round(slice.pct * 100)}%)`
                              : `${Math.round(slice.pct * 100)}% das trocas`}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>

                {/* Detalhamento das trocas quando um mês específico está filtrado */}
                {activeMonth !== 'all' && filteredEvents.length > 0 && (
                  <View
                    style={[
                      styles.monthDetailWrap,
                      { borderTopColor: colors.border },
                    ]}
                  >
                    {filteredEvents.map((ev, idx) => (
                      <View key={`ev-${idx}`} style={styles.monthDetailRow}>
                        <Calendar size={12} color={colors.accent} />
                        <View style={{ flex: 1 }}>
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: '700',
                              color: colors.text,
                            }}
                          >
                            {ev.itemTitle}
                          </Text>
                          <Text style={{ fontSize: 10, color: colors.textSubtle }}>
                            {formatBrDate(ev.date)} • {ev.km.toLocaleString('pt-BR')} km
                            {ev.note ? ` • ${ev.note}` : ''}
                          </Text>
                        </View>
                        {ev.cost > 0 && (
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: '800',
                              color: colors.accent,
                            }}
                          >
                            {formatCurrencyBr(ev.cost)}
                          </Text>
                        )}
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: { fontSize: 14, fontWeight: '800' },
  subtitle: { fontSize: 11, marginTop: 1 },
  filterLabel: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    marginBottom: 5,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  monthPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    marginBottom: 8,
  },
  splitCostRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  splitCostPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  splitDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  splitCostLabel: { fontSize: 11, fontWeight: '600' },
  splitCostVal: { fontSize: 12, fontWeight: '800' },
  kpiBox: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    padding: 9,
  },
  kpiLabel: { fontSize: 10, fontWeight: '700' },
  kpiVal: { fontSize: 13, fontWeight: '900', marginTop: 3 },
  emptyBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 14,
  },
  chartBlock: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  chartBlockHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  chartBlockTitle: { fontSize: 12, fontWeight: '800' },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingTop: 4,
    paddingBottom: 2,
  },
  barCol: {
    alignItems: 'center',
    width: 36,
  },
  barTopVal: {
    fontSize: 9,
    fontWeight: '700',
    marginBottom: 4,
  },
  barTrack: {
    width: 18,
    height: 82,
    borderRadius: 6,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 6,
  },
  barLabel: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 5,
  },
  donutWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flexWrap: 'wrap',
  },
  donutSvgContainer: {
    width: 148,
    height: 148,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  donutCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: 96,
  },
  donutCenterMain: {
    fontSize: 13,
    fontWeight: '900',
  },
  donutCenterSub: {
    fontSize: 10,
    fontWeight: '700',
  },
  donutLegend: {
    flex: 1,
    minWidth: 150,
    gap: 7,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  legendMeta: {
    fontSize: 10,
  },
  monthDetailWrap: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  monthDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
