import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AlertTriangle,
  Bike,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Droplets,
  Fuel,
  Gauge,
  History,
  Info,
  Pencil,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  Wrench,
  X,
} from 'lucide-react-native';
import { DatePickerField, formatBrDate } from '../../components/DateTimePickerField';
import { MaintenanceChartsPanel } from '../../components/MaintenanceChartsPanel';
import { useApp } from '../../contexts/AppContext';
import {
  getBikeManualSpec,
  MaintenanceItemSpec,
} from '../../data/motorcycleMaintenanceDb';
import {
  CustomBikeSpecs,
  formatCurrencyBr,
  MaintenanceHistoryEntry,
  MaintenanceItemRecord,
} from '../../types/models';
import { resolveFuelPreferences } from '../../utils/fuelCost';

type ItemUrgency = 'overdue' | 'soon' | 'ok' | 'untracked';
type FilterTab = 'all' | 'urgent' | 'ok' | 'untracked';
type CategoryFilter = 'all' | MaintenanceItemSpec['category'];
type DualSideChoice = 'front' | 'rear' | 'both';

interface DualPairDef {
  id: string;
  title: string;
  category: MaintenanceItemSpec['category'];
  frontKey: string;
  rearKey: string;
}

const DUAL_PAIRS: DualPairDef[] = [
  {
    id: 'tires_group',
    title: 'Pneus (Dianteiro e Traseiro)',
    category: 'ciclistica',
    frontKey: 'tire_front',
    rearKey: 'tire_rear',
  },
  {
    id: 'brake_pads_group',
    title: 'Pastilhas / Lonas de Freio',
    category: 'freios',
    frontKey: 'brake_pads_front',
    rearKey: 'brake_pads_rear',
  },
  {
    id: 'brake_fluid_group',
    title: 'Fluido de Freio (DOT 4)',
    category: 'freios',
    frontKey: 'brake_fluid',
    rearKey: 'brake_fluid_rear',
  },
];

const DUAL_CHILD_KEYS = new Set(
  DUAL_PAIRS.flatMap((p) => [p.frontKey, p.rearKey])
);

const URGENCY_RANK: Record<ItemUrgency, number> = {
  overdue: 3,
  soon: 2,
  ok: 1,
  untracked: 0,
};

type DisplayEntry =
  | { kind: 'single'; item: ComputedMaintenanceItem }
  | {
      kind: 'dual';
      id: string;
      title: string;
      category: MaintenanceItemSpec['category'];
      front: ComputedMaintenanceItem;
      rear: ComputedMaintenanceItem;
      worstUrgency: ItemUrgency;
      sortScore: number;
    };

interface ComputedMaintenanceItem {
  spec: MaintenanceItemSpec;
  record: MaintenanceItemRecord;
  effectiveIntervalKm: number;
  effectiveIntervalMonths: number;
  isCustomKm: boolean;
  isCustomMonths: boolean;
  urgency: ItemUrgency;
  sortScore: number; // menor = mais urgente
  progressRatio: number; // 0..1+
  nextDueKm: number | null;
  remainingKm: number | null;
  nextDueDateStr: string | null;
  remainingDays: number | null;
  statusHeadline: string;
  statusSubline: string;
}

const CATEGORY_LABELS: Record<CategoryFilter, string> = {
  all: 'Todas',
  motor: 'Motor',
  transmissao: 'Transmissão',
  freios: 'Freios',
  ciclistica: 'Ciclística',
  eletrica: 'Elétrica',
};

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoDate(iso?: string | null): Date | null {
  if (!iso) return null;
  const parts = iso.split('-').map((n) => Number(n));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
}

function addMonthsToDate(date: Date, months: number): Date {
  const d = new Date(date.getTime());
  d.setMonth(d.getMonth() + months);
  return d;
}

function toIsoString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function computeItemStatus(
  spec: MaintenanceItemSpec,
  record: MaintenanceItemRecord | undefined,
  currentOdometerKm: number
): ComputedMaintenanceItem {
  const rec: MaintenanceItemRecord = record ?? {};
  const isCustomKm =
    rec.customIntervalKm !== undefined &&
    rec.customIntervalKm !== null &&
    rec.customIntervalKm !== spec.defaultIntervalKm;
  const isCustomMonths =
    rec.customIntervalMonths !== undefined &&
    rec.customIntervalMonths !== null &&
    rec.customIntervalMonths !== spec.defaultIntervalMonths;

  const effectiveIntervalKm =
    rec.customIntervalKm !== undefined && rec.customIntervalKm !== null
      ? Math.max(0, Number(rec.customIntervalKm))
      : spec.defaultIntervalKm;
  const effectiveIntervalMonths =
    rec.customIntervalMonths !== undefined && rec.customIntervalMonths !== null
      ? Math.max(0, Number(rec.customIntervalMonths))
      : spec.defaultIntervalMonths;

  const hasKmRecord =
    rec.lastDoneKm !== undefined &&
    rec.lastDoneKm !== null &&
    Number.isFinite(rec.lastDoneKm);
  const lastDate = parseIsoDate(rec.lastDoneDate);

  const trackByKm = effectiveIntervalKm > 0 && hasKmRecord;
  const trackByTime = effectiveIntervalMonths > 0 && lastDate !== null;

  if (!trackByKm && !trackByTime) {
    return {
      spec,
      record: rec,
      effectiveIntervalKm,
      effectiveIntervalMonths,
      isCustomKm,
      isCustomMonths,
      urgency: 'untracked',
      sortScore: 999999,
      progressRatio: 0,
      nextDueKm: null,
      remainingKm: null,
      nextDueDateStr: null,
      remainingDays: null,
      statusHeadline: 'Sem registro ainda',
      statusSubline: 'Registre a última troca para acompanhar os alertas automáticos.',
    };
  }

  let nextDueKm: number | null = null;
  let remainingKm: number | null = null;
  let kmRatio = 0;

  if (trackByKm && rec.lastDoneKm !== null && rec.lastDoneKm !== undefined) {
    nextDueKm = rec.lastDoneKm + effectiveIntervalKm;
    remainingKm = nextDueKm - currentOdometerKm;
    const elapsedKm = currentOdometerKm - rec.lastDoneKm;
    kmRatio = effectiveIntervalKm > 0 ? elapsedKm / effectiveIntervalKm : 0;
  }

  let nextDueDateStr: string | null = null;
  let remainingDays: number | null = null;
  let timeRatio = 0;

  if (trackByTime && lastDate) {
    const dueDate = addMonthsToDate(lastDate, effectiveIntervalMonths);
    nextDueDateStr = toIsoString(dueDate);
    const now = new Date();
    const msPerDay = 1000 * 60 * 60 * 24;
    remainingDays = Math.ceil((dueDate.getTime() - now.getTime()) / msPerDay);
    const totalDays = Math.max(
      1,
      Math.round((dueDate.getTime() - lastDate.getTime()) / msPerDay)
    );
    const elapsedDays = totalDays - remainingDays;
    timeRatio = elapsedDays / totalDays;
  }

  const kmOverdue = remainingKm !== null && remainingKm <= 0;
  const timeOverdue = remainingDays !== null && remainingDays <= 0;
  const kmSoon =
    !kmOverdue &&
    remainingKm !== null &&
    (kmRatio >= 0.8 || remainingKm <= Math.min(500, effectiveIntervalKm * 0.2));
  const timeSoon =
    !timeOverdue &&
    remainingDays !== null &&
    (remainingDays <= 30 || timeRatio >= 0.85);

  let urgency: ItemUrgency = 'ok';
  if (kmOverdue || timeOverdue) urgency = 'overdue';
  else if (kmSoon || timeSoon) urgency = 'soon';

  const progressRatio = Math.max(0, Math.max(kmRatio, timeRatio));

  // Score menor = mais urgente (topo da lista)
  let sortScore = 0;
  if (urgency === 'overdue') {
    sortScore = -10000 - Math.round(progressRatio * 1000);
  } else if (urgency === 'soon') {
    sortScore = -1000 - Math.round(progressRatio * 500);
  } else {
    sortScore = 1000 - Math.round(progressRatio * 500);
  }

  // Mensagem clara do motivo principal (KM ou Tempo)
  let statusHeadline = '';
  if (urgency === 'overdue') {
    if (kmOverdue && timeOverdue) {
      statusHeadline = `Passou ${Math.abs(remainingKm!).toLocaleString('pt-BR')} km e ${Math.abs(remainingDays!)} dias`;
    } else if (kmOverdue) {
      statusHeadline = `Passou ${Math.abs(remainingKm!).toLocaleString('pt-BR')} km da troca`;
    } else {
      statusHeadline = `Venceu há ${Math.abs(remainingDays!)} ${Math.abs(remainingDays!) === 1 ? 'dia' : 'dias'}`;
    }
  } else if (urgency === 'soon') {
    if (kmSoon && remainingKm !== null && (!timeSoon || kmRatio >= timeRatio)) {
      statusHeadline = `Quase na hora • faltam ${remainingKm.toLocaleString('pt-BR')} km`;
    } else if (remainingDays !== null) {
      statusHeadline = `Quase na hora • faltam ${remainingDays} ${remainingDays === 1 ? 'dia' : 'dias'}`;
    } else {
      statusHeadline = 'Quase na hora da troca';
    }
  } else {
    if (remainingKm !== null && remainingDays !== null) {
      statusHeadline = `Em dia • faltam ${remainingKm.toLocaleString('pt-BR')} km`;
    } else if (remainingKm !== null) {
      statusHeadline = `Em dia • faltam ${remainingKm.toLocaleString('pt-BR')} km`;
    } else if (remainingDays !== null) {
      statusHeadline = `Em dia • faltam ${remainingDays} dias`;
    } else {
      statusHeadline = 'Em dia';
    }
  }

  const subParts: string[] = [];
  if (nextDueKm !== null) {
    subParts.push(`Próxima: ${nextDueKm.toLocaleString('pt-BR')} km`);
  }
  if (nextDueDateStr) {
    subParts.push(`Data limite: ${formatBrDate(nextDueDateStr)}`);
  }

  return {
    spec,
    record: rec,
    effectiveIntervalKm,
    effectiveIntervalMonths,
    isCustomKm,
    isCustomMonths,
    urgency,
    sortScore,
    progressRatio,
    nextDueKm,
    remainingKm,
    nextDueDateStr,
    remainingDays,
    statusHeadline,
    statusSubline: subParts.join(' • '),
  };
}

export default function MaintenanceScreen() {
  const {
    colors,
    currentUser,
    fuelPrefs,
    updateFuelPrefs,
    maintenanceData,
    updateMaintenanceData,
  } = useApp();

  const bikeSpec = useMemo(
    () =>
      getBikeManualSpec(
        currentUser?.bike_brand,
        currentUser?.bike_model,
        currentUser?.bike_cc,
        currentUser?.bike_year
      ),
    [
      currentUser?.bike_brand,
      currentUser?.bike_model,
      currentUser?.bike_cc,
      currentUser?.bike_year,
    ]
  );

  const resolvedFuel = useMemo(
    () => resolveFuelPreferences(currentUser, fuelPrefs),
    [currentUser, fuelPrefs]
  );

  // Valores efetivos da Ficha Técnica (respeitando edições do usuário)
  const customSpecs: CustomBikeSpecs = maintenanceData.customSpecs ?? {};
  const effectiveOilSpec = customSpecs.oilSpec?.trim() || bikeSpec.oilSpec;
  const effectiveOilCapacity =
    customSpecs.oilCapacity?.trim() || bikeSpec.oilCapacity;
  const effectiveSparkPlug =
    customSpecs.sparkPlugCode?.trim() || bikeSpec.sparkPlugCode;
  const effectiveTirePressure =
    customSpecs.tirePressure?.trim() || bikeSpec.tirePressure;
  const effectiveTankLiters =
    customSpecs.tankLiters != null && customSpecs.tankLiters > 0
      ? customSpecs.tankLiters
      : bikeSpec.tankLiters;

  const hasAnyCustomSpec = Boolean(
    customSpecs.oilSpec?.trim() ||
      customSpecs.oilCapacity?.trim() ||
      customSpecs.sparkPlugCode?.trim() ||
      customSpecs.tirePressure?.trim() ||
      (customSpecs.tankLiters != null &&
        Math.abs(customSpecs.tankLiters - bikeSpec.tankLiters) > 0.01) ||
      (fuelPrefs.gasolineKmPerL != null &&
        Math.abs(fuelPrefs.gasolineKmPerL - bikeSpec.gasolineKmPerL) > 0.01) ||
      (resolvedFuel.isFlex &&
        fuelPrefs.ethanolKmPerL != null &&
        bikeSpec.ethanolKmPerL != null &&
        Math.abs(fuelPrefs.ethanolKmPerL - bikeSpec.ethanolKmPerL) > 0.01)
  );

  const [odometerInput, setOdometerInput] = useState(
    String(maintenanceData.currentOdometerKm || '')
  );
  const [specsExpanded, setSpecsExpanded] = useState(false);
  const [statusFilter, setStatusFilter] = useState<FilterTab>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');

  // Modal de edição da Ficha Técnica & Consumo (Óleo, Vela, Calibragem, Consumo, Tanque)
  const [specsModalVisible, setSpecsModalVisible] = useState(false);
  const [specOilInput, setSpecOilInput] = useState('');
  const [specOilCapInput, setSpecOilCapInput] = useState('');
  const [specSparkInput, setSpecSparkInput] = useState('');
  const [specTireInput, setSpecTireInput] = useState('');
  const [specTankInput, setSpecTankInput] = useState('');
  const [specGasKmLInput, setSpecGasKmLInput] = useState('');
  const [specEthanolKmLInput, setSpecEthanolKmLInput] = useState('');

  // Modal separado por ação do item: 'log' (Registrar Última Troca) ou 'intervals' (Configurar Intervalos)
  // Suporta item único OU par unificado (Dianteiro / Traseiro)
  const [editingSpec, setEditingSpec] = useState<MaintenanceItemSpec | null>(null);
  const [editingDual, setEditingDual] = useState<{
    title: string;
    front: MaintenanceItemSpec;
    rear: MaintenanceItemSpec;
  } | null>(null);
  const [dualChoice, setDualChoice] = useState<DualSideChoice>('both');
  const [modalMode, setModalMode] = useState<'log' | 'intervals'>('log');
  const [lastKmInput, setLastKmInput] = useState('');
  const [lastDateInput, setLastDateInput] = useState(todayIso());
  const [partCostInput, setPartCostInput] = useState('');
  const [laborCostInput, setLaborCostInput] = useState('');
  const [rearPartCostInput, setRearPartCostInput] = useState('');
  const [rearLaborCostInput, setRearLaborCostInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [intervalKmInput, setIntervalKmInput] = useState('');
  const [intervalMonthsInput, setIntervalMonthsInput] = useState('');
  const [rearIntervalKmInput, setRearIntervalKmInput] = useState('');
  const [rearIntervalMonthsInput, setRearIntervalMonthsInput] = useState('');

  useEffect(() => {
    setOdometerInput(
      maintenanceData.currentOdometerKm > 0
        ? String(maintenanceData.currentOdometerKm)
        : ''
    );
  }, [maintenanceData.currentOdometerKm]);

  // Odômetro ao vivo (reorganiza a lista enquanto o usuário digita!)
  const liveOdometerKm = useMemo(() => {
    const cleaned = odometerInput.replace(/[^\d]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) && parsed >= 0
      ? parsed
      : maintenanceData.currentOdometerKm;
  }, [odometerInput, maintenanceData.currentOdometerKm]);

  const commitOdometer = async (nextKm: number) => {
    const safeKm = Math.max(0, Math.round(nextKm));
    setOdometerInput(safeKm > 0 ? String(safeKm) : '');
    if (safeKm !== maintenanceData.currentOdometerKm) {
      await updateMaintenanceData({
        ...maintenanceData,
        currentOdometerKm: safeKm,
      });
    }
  };

  const computedItems = useMemo(() => {
    return bikeSpec.items
      .map((baseSpec) => {
        // Reflete os valores customizados de óleo, vela e calibragem na descrição do card
        let spec = baseSpec;
        if (baseSpec.key === 'engine_oil') {
          spec = {
            ...baseSpec,
            description: `${effectiveOilSpec} • Capacidade: ${effectiveOilCapacity}. Trocar por KM ou tempo, o que ocorrer primeiro.`,
          };
        } else if (baseSpec.key === 'spark_plug') {
          spec = {
            ...baseSpec,
            description: `Vela: ${effectiveSparkPlug}. Conferir folga do eletrodo e trocar no intervalo.`,
          };
        } else if (baseSpec.key === 'tire_front') {
          spec = {
            ...baseSpec,
            description: `Desgaste, TWI e validade do pneu dianteiro. Calibragem: ${effectiveTirePressure}.`,
          };
        } else if (baseSpec.key === 'tire_rear') {
          spec = {
            ...baseSpec,
            description: `Desgaste, TWI e validade do pneu traseiro (gasta mais rápido por tração). Calibragem: ${effectiveTirePressure}.`,
          };
        }
        return computeItemStatus(spec, maintenanceData.items[spec.key], liveOdometerKm);
      })
      .sort((a, b) => a.sortScore - b.sortScore);
  }, [
    bikeSpec.items,
    maintenanceData.items,
    liveOdometerKm,
    effectiveOilSpec,
    effectiveOilCapacity,
    effectiveSparkPlug,
    effectiveTirePressure,
  ]);

  const displayEntries = useMemo<DisplayEntry[]>(() => {
    const byKey = new Map<string, ComputedMaintenanceItem>();
    computedItems.forEach((it) => byKey.set(it.spec.key, it));

    const list: DisplayEntry[] = [];
    DUAL_PAIRS.forEach((pair) => {
      const front = byKey.get(pair.frontKey);
      const rear = byKey.get(pair.rearKey);
      if (front && rear) {
        const worstUrgency: ItemUrgency =
          URGENCY_RANK[front.urgency] >= URGENCY_RANK[rear.urgency]
            ? front.urgency
            : rear.urgency;
        list.push({
          kind: 'dual',
          id: pair.id,
          title: pair.title,
          category: pair.category,
          front,
          rear,
          worstUrgency,
          sortScore: Math.min(front.sortScore, rear.sortScore),
        });
      }
    });

    computedItems.forEach((it) => {
      if (!DUAL_CHILD_KEYS.has(it.spec.key)) {
        list.push({ kind: 'single', item: it });
      }
    });

    return list.sort((a, b) => {
      const sa = a.kind === 'single' ? a.item.sortScore : a.sortScore;
      const sb = b.kind === 'single' ? b.item.sortScore : b.sortScore;
      return sa - sb;
    });
  }, [computedItems]);

  const counts = useMemo(() => {
    let overdue = 0;
    let soon = 0;
    let ok = 0;
    let untracked = 0;
    displayEntries.forEach((entry) => {
      const u = entry.kind === 'single' ? entry.item.urgency : entry.worstUrgency;
      if (u === 'overdue') overdue += 1;
      else if (u === 'soon') soon += 1;
      else if (u === 'ok') ok += 1;
      else untracked += 1;
    });
    return { overdue, soon, ok, untracked };
  }, [displayEntries]);

  const filteredEntries = useMemo(() => {
    return displayEntries.filter((entry) => {
      const cat = entry.kind === 'single' ? entry.item.spec.category : entry.category;
      if (categoryFilter !== 'all' && cat !== categoryFilter) {
        return false;
      }
      const u = entry.kind === 'single' ? entry.item.urgency : entry.worstUrgency;
      if (statusFilter === 'urgent') {
        if (entry.kind === 'dual') {
          return (
            entry.front.urgency === 'overdue' ||
            entry.front.urgency === 'soon' ||
            entry.rear.urgency === 'overdue' ||
            entry.rear.urgency === 'soon'
          );
        }
        return u === 'overdue' || u === 'soon';
      }
      if (statusFilter === 'ok') return u === 'ok';
      if (statusFilter === 'untracked') return u === 'untracked';
      return true;
    });
  }, [displayEntries, statusFilter, categoryFilter]);

  const openSpecsModal = () => {
    setSpecOilInput(effectiveOilSpec);
    setSpecOilCapInput(effectiveOilCapacity);
    setSpecSparkInput(effectiveSparkPlug);
    setSpecTireInput(effectiveTirePressure);
    setSpecTankInput(
      effectiveTankLiters > 0 ? String(effectiveTankLiters).replace('.', ',') : ''
    );
    setSpecGasKmLInput(
      resolvedFuel.gasolineKmPerL > 0
        ? String(resolvedFuel.gasolineKmPerL).replace('.', ',')
        : ''
    );
    const defaultEth =
      bikeSpec.ethanolKmPerL ??
      Number((bikeSpec.gasolineKmPerL * 0.7).toFixed(1));
    setSpecEthanolKmLInput(
      resolvedFuel.ethanolKmPerL
        ? String(resolvedFuel.ethanolKmPerL).replace('.', ',')
        : defaultEth > 0
        ? String(defaultEth).replace('.', ',')
        : ''
    );
    setSpecsModalVisible(true);
  };

  const handleSaveSpecsModal = async () => {
    const parseDecimal = (raw: string): number | null => {
      const cleaned = raw.trim().replace(',', '.').replace(/[^\d.]/g, '');
      if (!cleaned) return null;
      const num = Number(cleaned);
      return Number.isFinite(num) && num > 0 ? num : null;
    };

    const parsedTank = parseDecimal(specTankInput);
    const parsedGasKmL = parseDecimal(specGasKmLInput);
    const parsedEthKmL = parseDecimal(specEthanolKmLInput);

    const trimmedOil = specOilInput.trim();
    const trimmedOilCap = specOilCapInput.trim();
    const trimmedSpark = specSparkInput.trim();
    const trimmedTire = specTireInput.trim();

    const nextCustomSpecs: CustomBikeSpecs = {
      oilSpec:
        !trimmedOil || trimmedOil === bikeSpec.oilSpec ? null : trimmedOil,
      oilCapacity:
        !trimmedOilCap || trimmedOilCap === bikeSpec.oilCapacity
          ? null
          : trimmedOilCap,
      sparkPlugCode:
        !trimmedSpark || trimmedSpark === bikeSpec.sparkPlugCode
          ? null
          : trimmedSpark,
      tirePressure:
        !trimmedTire || trimmedTire === bikeSpec.tirePressure
          ? null
          : trimmedTire,
      tankLiters:
        parsedTank === null || Math.abs(parsedTank - bikeSpec.tankLiters) < 0.01
          ? null
          : Number(parsedTank.toFixed(1)),
    };

    await updateMaintenanceData({
      ...maintenanceData,
      customSpecs: nextCustomSpecs,
    });

    if (bikeSpec.coolingType !== 'electric') {
      const defaultGas = bikeSpec.gasolineKmPerL || 28;
      const defaultEth =
        bikeSpec.ethanolKmPerL ?? Number((defaultGas * 0.7).toFixed(1));

      const nextGasPref =
        parsedGasKmL === null || Math.abs(parsedGasKmL - defaultGas) < 0.01
          ? null
          : Number(parsedGasKmL.toFixed(1));
      const nextEthPref = resolvedFuel.isFlex
        ? parsedEthKmL === null || Math.abs(parsedEthKmL - defaultEth) < 0.01
          ? null
          : Number(parsedEthKmL.toFixed(1))
        : fuelPrefs.ethanolKmPerL ?? null;

      await updateFuelPrefs({
        ...fuelPrefs,
        gasolineKmPerL: nextGasPref,
        ethanolKmPerL: nextEthPref,
      });
    }

    setSpecsModalVisible(false);
  };

  const closeItemModal = () => {
    setEditingSpec(null);
    setEditingDual(null);
  };

  const openItemModal = (
    item: ComputedMaintenanceItem,
    mode: 'log' | 'intervals'
  ) => {
    setEditingDual(null);
    setEditingSpec(item.spec);
    setModalMode(mode);

    if (mode === 'log') {
      setLastKmInput(
        liveOdometerKm > 0
          ? String(liveOdometerKm)
          : item.record.lastDoneKm != null
          ? String(item.record.lastDoneKm)
          : ''
      );
      setLastDateInput(todayIso());
      setPartCostInput('');
      setLaborCostInput('');
      setRearPartCostInput('');
      setRearLaborCostInput('');
      setNoteInput('');
    } else {
      setIntervalKmInput(
        item.effectiveIntervalKm > 0 ? String(item.effectiveIntervalKm) : ''
      );
      setIntervalMonthsInput(
        item.effectiveIntervalMonths > 0
          ? String(item.effectiveIntervalMonths)
          : ''
      );
    }
  };

  const openDualModal = (
    entry: Extract<DisplayEntry, { kind: 'dual' }>,
    mode: 'log' | 'intervals'
  ) => {
    setEditingSpec(null);
    setEditingDual({
      title: entry.title,
      front: entry.front.spec,
      rear: entry.rear.spec,
    });
    setModalMode(mode);

    const frontUrgent =
      entry.front.urgency === 'overdue' || entry.front.urgency === 'soon';
    const rearUrgent =
      entry.rear.urgency === 'overdue' || entry.rear.urgency === 'soon';
    if (frontUrgent && !rearUrgent) setDualChoice('front');
    else if (rearUrgent && !frontUrgent) setDualChoice('rear');
    else setDualChoice('both');

    if (mode === 'log') {
      setLastKmInput(
        liveOdometerKm > 0
          ? String(liveOdometerKm)
          : entry.rear.record.lastDoneKm != null
          ? String(entry.rear.record.lastDoneKm)
          : entry.front.record.lastDoneKm != null
          ? String(entry.front.record.lastDoneKm)
          : ''
      );
      setLastDateInput(todayIso());
      setPartCostInput('');
      setLaborCostInput('');
      setRearPartCostInput('');
      setRearLaborCostInput('');
      setNoteInput('');
    } else {
      setIntervalKmInput(
        entry.front.effectiveIntervalKm > 0
          ? String(entry.front.effectiveIntervalKm)
          : ''
      );
      setIntervalMonthsInput(
        entry.front.effectiveIntervalMonths > 0
          ? String(entry.front.effectiveIntervalMonths)
          : ''
      );
      setRearIntervalKmInput(
        entry.rear.effectiveIntervalKm > 0
          ? String(entry.rear.effectiveIntervalKm)
          : ''
      );
      setRearIntervalMonthsInput(
        entry.rear.effectiveIntervalMonths > 0
          ? String(entry.rear.effectiveIntervalMonths)
          : ''
      );
    }
  };

  const parseMoneyInput = (raw: string): number => {
    if (!raw.trim()) return 0;
    const n = Number(raw.replace(',', '.').replace(/[^\d.]/g, ''));
    return Number.isFinite(n) && n > 0 ? Number(n.toFixed(2)) : 0;
  };

  const handleSaveModal = async () => {
    if (!editingSpec && !editingDual) return;

    if (modalMode === 'intervals') {
      if (editingDual) {
        const fKm = intervalKmInput.trim()
          ? Number(intervalKmInput.replace(/[^\d]/g, ''))
          : 0;
        const fMo = intervalMonthsInput.trim()
          ? Number(intervalMonthsInput.replace(/[^\d]/g, ''))
          : 0;
        const rKm = rearIntervalKmInput.trim()
          ? Number(rearIntervalKmInput.replace(/[^\d]/g, ''))
          : 0;
        const rMo = rearIntervalMonthsInput.trim()
          ? Number(rearIntervalMonthsInput.replace(/[^\d]/g, ''))
          : 0;

        const prevFront = maintenanceData.items[editingDual.front.key] ?? {};
        const prevRear = maintenanceData.items[editingDual.rear.key] ?? {};

        await updateMaintenanceData({
          ...maintenanceData,
          items: {
            ...maintenanceData.items,
            [editingDual.front.key]: {
              ...prevFront,
              customIntervalKm:
                fKm === editingDual.front.defaultIntervalKm ? null : fKm,
              customIntervalMonths:
                fMo === editingDual.front.defaultIntervalMonths ? null : fMo,
            },
            [editingDual.rear.key]: {
              ...prevRear,
              customIntervalKm:
                rKm === editingDual.rear.defaultIntervalKm ? null : rKm,
              customIntervalMonths:
                rMo === editingDual.rear.defaultIntervalMonths ? null : rMo,
            },
          },
        });
        closeItemModal();
        return;
      }

      if (!editingSpec) return;
      const prevRec = maintenanceData.items[editingSpec.key] ?? {};
      const parsedIntKm = intervalKmInput.trim()
        ? Number(intervalKmInput.replace(/[^\d]/g, ''))
        : 0;
      const parsedIntMonths = intervalMonthsInput.trim()
        ? Number(intervalMonthsInput.replace(/[^\d]/g, ''))
        : 0;

      const updatedRec: MaintenanceItemRecord = {
        ...prevRec,
        customIntervalKm:
          parsedIntKm === editingSpec.defaultIntervalKm ? null : parsedIntKm,
        customIntervalMonths:
          parsedIntMonths === editingSpec.defaultIntervalMonths
            ? null
            : parsedIntMonths,
      };

      await updateMaintenanceData({
        ...maintenanceData,
        items: {
          ...maintenanceData.items,
          [editingSpec.key]: updatedRec,
        },
      });

      closeItemModal();
      return;
    }

    // Modo 'log': salva registro da troca/serviço com valor de peça e mão de obra separados
    const parsedLastKm = lastKmInput.trim()
      ? Number(lastKmInput.replace(/[^\d]/g, ''))
      : null;

    if (parsedLastKm !== null && !Number.isFinite(parsedLastKm)) {
      const msg = 'Informe uma quilometragem válida.';
      if (Platform.OS === 'web') window.alert(msg);
      else Alert.alert('Atenção', msg);
      return;
    }

    const buildUpdatedRec = (
      key: string,
      partVal: number,
      laborVal: number
    ): MaintenanceItemRecord => {
      const prevRec = maintenanceData.items[key] ?? {};
      const totalVal = Number((partVal + laborVal).toFixed(2));
      const nextHistory: MaintenanceHistoryEntry[] = [...(prevRec.history ?? [])];
      if ((parsedLastKm !== null || totalVal > 0) && lastDateInput.trim()) {
        nextHistory.unshift({
          date: lastDateInput.trim(),
          km: parsedLastKm ?? liveOdometerKm,
          cost: totalVal > 0 ? totalVal : null,
          partCost: partVal > 0 ? partVal : null,
          laborCost: laborVal > 0 ? laborVal : null,
          note: noteInput.trim() || undefined,
        });
      }
      return {
        ...prevRec,
        lastDoneKm: parsedLastKm,
        lastDoneDate: lastDateInput.trim() || null,
        notes: noteInput.trim() || prevRec.notes,
        history: nextHistory.slice(0, 20),
      };
    };

    const nextItems = { ...maintenanceData.items };

    if (editingDual) {
      const frontPart = parseMoneyInput(partCostInput);
      const frontLabor = parseMoneyInput(laborCostInput);
      const rearPart =
        dualChoice === 'both'
          ? parseMoneyInput(rearPartCostInput)
          : parseMoneyInput(partCostInput);
      const rearLabor =
        dualChoice === 'both'
          ? parseMoneyInput(rearLaborCostInput)
          : parseMoneyInput(laborCostInput);

      if (dualChoice === 'front' || dualChoice === 'both') {
        nextItems[editingDual.front.key] = buildUpdatedRec(
          editingDual.front.key,
          frontPart,
          frontLabor
        );
      }
      if (dualChoice === 'rear' || dualChoice === 'both') {
        nextItems[editingDual.rear.key] = buildUpdatedRec(
          editingDual.rear.key,
          rearPart,
          rearLabor
        );
      }
    } else if (editingSpec) {
      const pCost = parseMoneyInput(partCostInput);
      const lCost = parseMoneyInput(laborCostInput);
      nextItems[editingSpec.key] = buildUpdatedRec(editingSpec.key, pCost, lCost);
    }

    const nextOdometer =
      parsedLastKm !== null && parsedLastKm > liveOdometerKm
        ? parsedLastKm
        : liveOdometerKm;

    await updateMaintenanceData({
      ...maintenanceData,
      currentOdometerKm: nextOdometer,
      items: nextItems,
    });

    closeItemModal();
  };

  // Reset individual de apenas 1 campo (KM ou Tempo) do item em edição!
  const handleResetIntervalKm = (side: 'front' | 'rear' = 'front') => {
    if (editingDual) {
      if (side === 'front') {
        setIntervalKmInput(
          editingDual.front.defaultIntervalKm > 0
            ? String(editingDual.front.defaultIntervalKm)
            : ''
        );
      } else {
        setRearIntervalKmInput(
          editingDual.rear.defaultIntervalKm > 0
            ? String(editingDual.rear.defaultIntervalKm)
            : ''
        );
      }
      return;
    }
    if (!editingSpec) return;
    setIntervalKmInput(
      editingSpec.defaultIntervalKm > 0
        ? String(editingSpec.defaultIntervalKm)
        : ''
    );
  };

  const handleResetIntervalMonths = (side: 'front' | 'rear' = 'front') => {
    if (editingDual) {
      if (side === 'front') {
        setIntervalMonthsInput(
          editingDual.front.defaultIntervalMonths > 0
            ? String(editingDual.front.defaultIntervalMonths)
            : ''
        );
      } else {
        setRearIntervalMonthsInput(
          editingDual.rear.defaultIntervalMonths > 0
            ? String(editingDual.rear.defaultIntervalMonths)
            : ''
        );
      }
      return;
    }
    if (!editingSpec) return;
    setIntervalMonthsInput(
      editingSpec.defaultIntervalMonths > 0
        ? String(editingSpec.defaultIntervalMonths)
        : ''
    );
  };

  const handleDeleteHistoryEntry = async (itemKey: string, index: number) => {
    const prevRec = maintenanceData.items[itemKey];
    if (!prevRec?.history) return;
    const updatedHistory = prevRec.history.filter((_, idx) => idx !== index);
    await updateMaintenanceData({
      ...maintenanceData,
      items: {
        ...maintenanceData.items,
        [itemKey]: {
          ...prevRec,
          history: updatedHistory,
        },
      },
    });
  };

  const editingRecord = editingSpec
    ? maintenanceData.items[editingSpec.key]
    : undefined;

  const combinedDualHistory = useMemo(() => {
    if (!editingDual) return [];
    const frontList = (
      maintenanceData.items[editingDual.front.key]?.history ?? []
    ).map((entry, idx) => ({
      sideLabel: 'Dianteiro',
      itemKey: editingDual.front.key,
      idx,
      entry,
    }));
    const rearList = (
      maintenanceData.items[editingDual.rear.key]?.history ?? []
    ).map((entry, idx) => ({
      sideLabel: 'Traseiro',
      itemKey: editingDual.rear.key,
      idx,
      entry,
    }));
    return [...frontList, ...rearList].sort((a, b) =>
      (b.entry.date || '').localeCompare(a.entry.date || '')
    );
  }, [editingDual, maintenanceData.items]);

  const frontDefaultKm = editingDual
    ? editingDual.front.defaultIntervalKm
    : editingSpec?.defaultIntervalKm ?? 0;
  const frontDefaultMonths = editingDual
    ? editingDual.front.defaultIntervalMonths
    : editingSpec?.defaultIntervalMonths ?? 0;

  const isKmFieldDifferent =
    (editingSpec !== null || editingDual !== null) &&
    Number(intervalKmInput.replace(/[^\d]/g, '') || 0) !== frontDefaultKm;
  const isMonthsFieldDifferent =
    (editingSpec !== null || editingDual !== null) &&
    Number(intervalMonthsInput.replace(/[^\d]/g, '') || 0) !==
      frontDefaultMonths;

  const isRearKmDifferent =
    editingDual !== null &&
    Number(rearIntervalKmInput.replace(/[^\d]/g, '') || 0) !==
      editingDual.rear.defaultIntervalKm;
  const isRearMonthsDifferent =
    editingDual !== null &&
    Number(rearIntervalMonthsInput.replace(/[^\d]/g, '') || 0) !==
      editingDual.rear.defaultIntervalMonths;

  const urgencyPalette = (u: ItemUrgency) => {
    if (u === 'overdue') {
      return {
        border: '#EF4444',
        badgeBg: 'rgba(239, 68, 68, 0.16)',
        text: '#EF4444',
        bar: '#EF4444',
        label: 'Atrasado',
      };
    }
    if (u === 'soon') {
      return {
        border: colors.warning,
        badgeBg: 'rgba(245, 158, 11, 0.18)',
        text: colors.warning,
        bar: colors.warning,
        label: 'Quase na hora',
      };
    }
    if (u === 'ok') {
      return {
        border: colors.border,
        badgeBg: colors.accentSoft,
        text: colors.accent,
        bar: colors.accent,
        label: 'Em dia',
      };
    }
    return {
      border: colors.border,
      badgeBg: colors.inputBg,
      text: colors.textSubtle,
      bar: colors.border,
      label: 'Sem registro',
    };
  };

  const estimatedRangeGas =
    effectiveTankLiters > 0 && resolvedFuel.gasolineKmPerL > 0
      ? Math.round(effectiveTankLiters * resolvedFuel.gasolineKmPerL)
      : 0;

  // Estados de diferença para botões individuais de reset na Ficha Técnica
  const isSpecOilDiff = specOilInput.trim() !== bikeSpec.oilSpec;
  const isSpecOilCapDiff = specOilCapInput.trim() !== bikeSpec.oilCapacity;
  const isSpecSparkDiff = specSparkInput.trim() !== bikeSpec.sparkPlugCode;
  const isSpecTireDiff = specTireInput.trim() !== bikeSpec.tirePressure;
  const parsedTankLive = Number(
    specTankInput.trim().replace(',', '.').replace(/[^\d.]/g, '') || 0
  );
  const isSpecTankDiff = Math.abs(parsedTankLive - bikeSpec.tankLiters) > 0.01;
  const parsedGasLive = Number(
    specGasKmLInput.trim().replace(',', '.').replace(/[^\d.]/g, '') || 0
  );
  const isSpecGasDiff =
    Math.abs(parsedGasLive - bikeSpec.gasolineKmPerL) > 0.01;
  const defaultEthRef =
    bikeSpec.ethanolKmPerL ??
    Number((bikeSpec.gasolineKmPerL * 0.7).toFixed(1));
  const parsedEthLive = Number(
    specEthanolKmLInput.trim().replace(',', '.').replace(/[^\d.]/g, '') || 0
  );
  const isSpecEthDiff = Math.abs(parsedEthLive - defaultEthRef) > 0.01;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Cabeçalho da Moto + Ficha Técnica (editável) */}
        <View
          style={[
            styles.bikeHeaderCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.bikeHeaderTop}>
            <View
              style={[
                styles.bikeIconWrap,
                { backgroundColor: colors.accentSoft },
              ]}
            >
              <Bike size={22} color={colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <Text style={[styles.bikeTitle, { color: colors.text }]}>
                  {currentUser?.bike_brand && currentUser?.bike_model
                    ? `${currentUser.bike_brand} ${currentUser.bike_model}${
                        currentUser.bike_year ? ` (${currentUser.bike_year})` : ''
                      }`
                    : 'Cadastre sua moto em Ajustes'}
                </Text>
                <View
                  style={[
                    styles.sourceBadge,
                    {
                      backgroundColor: 'rgba(245, 158, 11, 0.16)',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                    },
                  ]}
                >
                  <AlertTriangle size={10} color={colors.warning} />
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: '800',
                      color: colors.warning,
                    }}
                  >
                    Requer verificação
                  </Text>
                </View>
              </View>
              <Text style={[styles.bikeSub, { color: colors.textSubtle }]}>
                {bikeSpec.coolingType === 'electric'
                  ? 'Motocicleta Elétrica'
                  : `${bikeSpec.cc}cc • ${
                      bikeSpec.isFlex ? 'Flex (Gasolina/Etanol)' : 'Gasolina'
                    } • ${
                      bikeSpec.coolingType === 'liquid'
                        ? 'Refrig. Líquida'
                        : 'Refrig. a Ar'
                    }`}
              </Text>
            </View>
          </View>

          {/* Aviso obrigatório de conferência no manual */}
          <View
            style={[
              styles.verifyBanner,
              {
                backgroundColor: 'rgba(245, 158, 11, 0.10)',
                borderColor: 'rgba(245, 158, 11, 0.35)',
              },
            ]}
          >
            <AlertTriangle size={14} color={colors.warning} style={{ marginTop: 1 }} />
            <Text style={[styles.verifyBannerText, { color: colors.textMuted }]}>
              <Text style={{ fontWeight: '800', color: colors.warning }}>
                Atenção:{' '}
              </Text>
              os valores abaixo são referências estimadas e requerem verificação no
              manual do proprietário da sua moto. Você pode editar qualquer campo.
            </Text>
          </View>

          <Pressable
            onPress={() => setSpecsExpanded((v) => !v)}
            style={[
              styles.specsToggleBtn,
              { backgroundColor: colors.inputBg, borderColor: colors.border },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              <BookOpen size={15} color={colors.accent} />
              <Text style={[styles.specsToggleText, { color: colors.text }]}>
                Ficha Técnica & Consumo
              </Text>
              {hasAnyCustomSpec && (
                <View
                  style={[
                    styles.sourceBadge,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: '800',
                      color: colors.accent,
                    }}
                  >
                    Editado
                  </Text>
                </View>
              )}
            </View>
            {specsExpanded ? (
              <ChevronUp size={16} color={colors.textSubtle} />
            ) : (
              <ChevronDown size={16} color={colors.textSubtle} />
            )}
          </Pressable>

          {specsExpanded && (
            <View
              style={[
                styles.specsBody,
                { borderTopColor: colors.border },
              ]}
            >
              {bikeSpec.coolingType !== 'electric' && (
                <>
                  <View style={styles.specLine}>
                    <Droplets size={14} color={colors.accent} />
                    <Text style={[styles.specText, { color: colors.textMuted }]}>
                      <Text style={{ fontWeight: '700', color: colors.text }}>
                        Óleo:{' '}
                      </Text>
                      {effectiveOilSpec} ({effectiveOilCapacity})
                    </Text>
                  </View>
                  <View style={styles.specLine}>
                    <Wrench size={14} color={colors.accent} />
                    <Text style={[styles.specText, { color: colors.textMuted }]}>
                      <Text style={{ fontWeight: '700', color: colors.text }}>
                        Vela:{' '}
                      </Text>
                      {effectiveSparkPlug}
                    </Text>
                  </View>
                </>
              )}
              <View style={styles.specLine}>
                <Gauge size={14} color={colors.accent} />
                <Text style={[styles.specText, { color: colors.textMuted }]}>
                  <Text style={{ fontWeight: '700', color: colors.text }}>
                    Calibragem:{' '}
                  </Text>
                  {effectiveTirePressure}
                </Text>
              </View>
              {bikeSpec.coolingType !== 'electric' && (
                <View style={styles.specLine}>
                  <Fuel size={14} color={colors.accent} />
                  <Text style={[styles.specText, { color: colors.textMuted }]}>
                    <Text style={{ fontWeight: '700', color: colors.text }}>
                      Consumo:{' '}
                    </Text>
                    {resolvedFuel.gasolineKmPerL} km/L (Gasolina)
                    {resolvedFuel.isFlex && resolvedFuel.ethanolKmPerL
                      ? ` • ${resolvedFuel.ethanolKmPerL} km/L (Etanol)`
                      : ''}
                    {effectiveTankLiters > 0
                      ? ` • Tanque ${effectiveTankLiters}L (~${estimatedRangeGas} km)`
                      : ''}
                  </Text>
                </View>
              )}

              <Pressable
                onPress={openSpecsModal}
                style={[
                  styles.editSpecsBtn,
                  {
                    backgroundColor: colors.accentSoft,
                    borderColor: colors.accent,
                  },
                ]}
              >
                <Pencil size={14} color={colors.accent} />
                <Text style={[styles.editSpecsBtnText, { color: colors.accent }]}>
                  Editar Óleo, Vela, Calibragem e Consumo
                </Text>
              </Pressable>

              <View
                style={[
                  styles.manualNoteBox,
                  { backgroundColor: colors.inputBg, borderColor: colors.border },
                ]}
              >
                <Info size={13} color={colors.textSubtle} />
                <Text style={[styles.manualNoteText, { color: colors.textSubtle }]}>
                  {bikeSpec.manualNote}
                </Text>
              </View>
            </View>
          )}
        </View>

        {/* Painel de Quilometragem Atual (Odômetro) */}
        <View
          style={[
            styles.odometerCard,
            { backgroundColor: colors.card, borderColor: colors.accent },
          ]}
        >
          <View style={styles.odometerHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Gauge size={18} color={colors.accent} />
              <Text style={[styles.odometerTitle, { color: colors.text }]}>
                Quilometragem Atual da Moto
              </Text>
            </View>
            <Text style={[styles.odometerHint, { color: colors.textSubtle }]}>
              Reordena alertas ao vivo
            </Text>
          </View>

          <View style={styles.odometerInputRow}>
            <View
              style={[
                styles.odometerInputBox,
                { backgroundColor: colors.inputBg, borderColor: colors.border },
              ]}
            >
              <TextInput
                style={[styles.odometerTextInput, { color: colors.text }]}
                placeholder="Ex: 18500"
                placeholderTextColor={colors.textSubtle}
                keyboardType="numeric"
                value={odometerInput}
                onChangeText={(txt) =>
                  setOdometerInput(txt.replace(/[^\d]/g, ''))
                }
                onBlur={() => commitOdometer(liveOdometerKm)}
              />
              <Text style={[styles.odometerUnit, { color: colors.textSubtle }]}>
                km
              </Text>
            </View>
            <Pressable
              onPress={() => commitOdometer(liveOdometerKm)}
              style={[
                styles.odometerSaveBtn,
                { backgroundColor: colors.accent },
              ]}
            >
              <Save size={15} color="#fff" />
              <Text style={styles.odometerSaveText}>Salvar</Text>
            </Pressable>
          </View>
        </View>

        {/* Painel de Custos & Gráficos (Ativável/Desativável) */}
        <MaintenanceChartsPanel
          maintenanceData={maintenanceData}
          specs={bikeSpec.items}
        />

        {/* KPIs de Saúde */}
        <View style={styles.kpiRow}>
          <Pressable
            onPress={() =>
              setStatusFilter((p) => (p === 'urgent' ? 'all' : 'urgent'))
            }
            style={[
              styles.kpiCard,
              {
                backgroundColor: colors.card,
                borderColor:
                  counts.overdue > 0 ? '#EF4444' : colors.border,
              },
            ]}
          >
            <AlertTriangle size={18} color="#EF4444" />
            <Text style={[styles.kpiValue, { color: '#EF4444' }]}>
              {counts.overdue}
            </Text>
            <Text style={[styles.kpiLabel, { color: colors.textSubtle }]}>
              Atrasados
            </Text>
          </Pressable>

          <Pressable
            onPress={() =>
              setStatusFilter((p) => (p === 'urgent' ? 'all' : 'urgent'))
            }
            style={[
              styles.kpiCard,
              {
                backgroundColor: colors.card,
                borderColor:
                  counts.soon > 0 ? colors.warning : colors.border,
              },
            ]}
          >
            <Clock size={18} color={colors.warning} />
            <Text style={[styles.kpiValue, { color: colors.warning }]}>
              {counts.soon}
            </Text>
            <Text style={[styles.kpiLabel, { color: colors.textSubtle }]}>
              Quase na hora
            </Text>
          </Pressable>

          <Pressable
            onPress={() =>
              setStatusFilter((p) => (p === 'ok' ? 'all' : 'ok'))
            }
            style={[
              styles.kpiCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            <CheckCircle2 size={18} color={colors.accent} />
            <Text style={[styles.kpiValue, { color: colors.accent }]}>
              {counts.ok}
            </Text>
            <Text style={[styles.kpiLabel, { color: colors.textSubtle }]}>
              Em dia
            </Text>
          </Pressable>
        </View>

        {/* Filtros de Status */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterStrip}
        >
          {(
            [
              { key: 'all', label: `Todos (${displayEntries.length})` },
              {
                key: 'urgent',
                label: `Urgentes (${counts.overdue + counts.soon})`,
              },
              { key: 'ok', label: `Em dia (${counts.ok})` },
              { key: 'untracked', label: `Sem registro (${counts.untracked})` },
            ] as { key: FilterTab; label: string }[]
          ).map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setStatusFilter(tab.key)}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: active ? colors.accent : colors.card,
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    { color: active ? '#fff' : colors.textMuted },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Filtro por Categoria */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.filterStrip, { marginTop: 6 }]}
        >
          {(Object.keys(CATEGORY_LABELS) as CategoryFilter[]).map((cat) => {
            const active = categoryFilter === cat;
            return (
              <Pressable
                key={cat}
                onPress={() => setCategoryFilter(cat)}
                style={[
                  styles.catPill,
                  {
                    backgroundColor: active ? colors.accentSoft : 'transparent',
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '700',
                    color: active ? colors.accent : colors.textSubtle,
                  }}
                >
                  {CATEGORY_LABELS[cat]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Cards de Manutenção (Auto-ordenados por urgência; Dianteiro/Traseiro unificados) */}
        <View style={{ gap: 10, marginTop: 12 }}>
          {filteredEntries.length === 0 ? (
            <View
              style={[
                styles.emptyBox,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.emptyText, { color: colors.textSubtle }]}>
                Nenhum item de manutenção encontrado neste filtro.
              </Text>
            </View>
          ) : (
            filteredEntries.map((entry) => {
              if (entry.kind === 'dual') {
                const pal = urgencyPalette(entry.worstUrgency);
                const sides = [
                  { label: 'Dianteiro', data: entry.front },
                  { label: 'Traseiro', data: entry.rear },
                ];
                return (
                  <View
                    key={entry.id}
                    style={[
                      styles.itemCard,
                      {
                        backgroundColor: colors.card,
                        borderColor: pal.border,
                        borderLeftWidth: 4,
                      },
                    ]}
                  >
                    <View style={styles.itemHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.itemTitle, { color: colors.text }]}>
                          {entry.title}
                        </Text>
                        <Text
                          style={[styles.itemIntervalMeta, { color: colors.textSubtle }]}
                        >
                          Dianteiro e Traseiro no mesmo painel • Toque para registrar 1 ou os 2
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.urgencyBadge,
                          { backgroundColor: pal.badgeBg },
                        ]}
                      >
                        <Text style={[styles.urgencyText, { color: pal.text }]}>
                          {pal.label}
                        </Text>
                      </View>
                    </View>

                    <View style={{ gap: 8, marginTop: 10 }}>
                      {sides.map(({ label, data }) => {
                        const sPal = urgencyPalette(data.urgency);
                        const sBar = Math.min(1, Math.max(0.04, data.progressRatio));
                        const intParts: string[] = [];
                        if (data.effectiveIntervalKm > 0) {
                          intParts.push(
                            `${data.effectiveIntervalKm.toLocaleString('pt-BR')} km`
                          );
                        }
                        if (data.effectiveIntervalMonths > 0) {
                          intParts.push(
                            `${data.effectiveIntervalMonths} ${
                              data.effectiveIntervalMonths === 1 ? 'mês' : 'meses'
                            }`
                          );
                        }
                        return (
                          <View
                            key={`${entry.id}-${label}`}
                            style={[
                              styles.dualSideBox,
                              {
                                backgroundColor: colors.inputBg,
                                borderColor: colors.border,
                              },
                            ]}
                          >
                            <View style={styles.dualSideTop}>
                              <Text style={[styles.dualSideLabel, { color: colors.text }]}>
                                {label}
                              </Text>
                              <Text
                                style={{
                                  fontSize: 10,
                                  color: colors.textSubtle,
                                  flex: 1,
                                  marginLeft: 6,
                                }}
                              >
                                ({intParts.join(' ou ') || 'Livre'})
                              </Text>
                              <Text
                                style={{
                                  fontSize: 10,
                                  fontWeight: '800',
                                  color: sPal.text,
                                }}
                              >
                                {sPal.label}
                              </Text>
                            </View>
                            {data.urgency !== 'untracked' ? (
                              <>
                                <View
                                  style={[
                                    styles.progressTrack,
                                    { backgroundColor: colors.card, marginTop: 5 },
                                  ]}
                                >
                                  <View
                                    style={[
                                      styles.progressFill,
                                      {
                                        width: `${Math.round(sBar * 100)}%`,
                                        backgroundColor: sPal.bar,
                                      },
                                    ]}
                                  />
                                </View>
                                <Text
                                  style={[
                                    styles.statusHeadline,
                                    { color: sPal.text, marginTop: 4, fontSize: 11 },
                                  ]}
                                >
                                  {data.statusHeadline}
                                </Text>
                                {(data.record.lastDoneKm != null ||
                                  data.record.lastDoneDate) && (
                                  <Text
                                    style={[
                                      styles.lastDoneLine,
                                      { color: colors.textSubtle },
                                    ]}
                                  >
                                    Último:{' '}
                                    {data.record.lastDoneKm != null
                                      ? `${data.record.lastDoneKm.toLocaleString('pt-BR')} km`
                                      : '—'}
                                    {data.record.lastDoneDate
                                      ? ` em ${formatBrDate(data.record.lastDoneDate)}`
                                      : ''}
                                  </Text>
                                )}
                              </>
                            ) : (
                              <Text
                                style={{
                                  fontSize: 11,
                                  color: colors.textSubtle,
                                  marginTop: 3,
                                }}
                              >
                                Sem registro ainda
                              </Text>
                            )}
                          </View>
                        );
                      })}
                    </View>

                    <View style={styles.itemActionsRow}>
                      <Pressable
                        onPress={() => openDualModal(entry, 'log')}
                        style={[
                          styles.actionPrimaryBtn,
                          { backgroundColor: colors.accent },
                        ]}
                      >
                        <CheckCircle2 size={14} color="#fff" />
                        <Text style={styles.actionPrimaryText}>
                          {entry.worstUrgency === 'untracked'
                            ? 'Registrar Troca'
                            : 'Troquei Agora'}
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => openDualModal(entry, 'intervals')}
                        style={[
                          styles.actionSecondaryBtn,
                          {
                            backgroundColor: colors.inputBg,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <SlidersHorizontal size={14} color={colors.accent} />
                        <Text
                          style={[
                            styles.actionSecondaryText,
                            { color: colors.accent },
                          ]}
                        >
                          Intervalos
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                );
              }

              const item = entry.item;
              const pal = urgencyPalette(item.urgency);
              const clampedBar = Math.min(1, Math.max(0.04, item.progressRatio));
              const intervalLabelParts: string[] = [];
              if (item.effectiveIntervalKm > 0) {
                intervalLabelParts.push(
                  `${item.effectiveIntervalKm.toLocaleString('pt-BR')} km`
                );
              }
              if (item.effectiveIntervalMonths > 0) {
                intervalLabelParts.push(
                  `${item.effectiveIntervalMonths} ${
                    item.effectiveIntervalMonths === 1 ? 'mês' : 'meses'
                  }`
                );
              }

              return (
                <View
                  key={item.spec.key}
                  style={[
                    styles.itemCard,
                    {
                      backgroundColor: colors.card,
                      borderColor: pal.border,
                      borderLeftWidth: 4,
                    },
                  ]}
                >
                  <View style={styles.itemHeader}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.itemTitle, { color: colors.text }]}>
                        {item.spec.title}
                      </Text>
                      <Text
                        style={[styles.itemIntervalMeta, { color: colors.textSubtle }]}
                      >
                        Intervalo:{' '}
                        {intervalLabelParts.length > 0
                          ? intervalLabelParts.join(' ou ')
                          : 'Acompanhamento livre'}
                        {item.isCustomKm || item.isCustomMonths
                          ? ' • Personalizado'
                          : ' • Referência'}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.urgencyBadge,
                        { backgroundColor: pal.badgeBg },
                      ]}
                    >
                      <Text style={[styles.urgencyText, { color: pal.text }]}>
                        {pal.label}
                      </Text>
                    </View>
                  </View>

                  <Text
                    style={[styles.itemDesc, { color: colors.textMuted }]}
                    numberOfLines={2}
                  >
                    {item.spec.description}
                  </Text>

                  {/* Barra de progresso */}
                  {item.urgency !== 'untracked' && (
                    <View style={{ marginTop: 8 }}>
                      <View
                        style={[
                          styles.progressTrack,
                          { backgroundColor: colors.inputBg },
                        ]}
                      >
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${Math.round(clampedBar * 100)}%`,
                              backgroundColor: pal.bar,
                            },
                          ]}
                        />
                      </View>
                      <Text
                        style={[
                          styles.statusHeadline,
                          { color: pal.text, marginTop: 5 },
                        ]}
                      >
                        {item.statusHeadline}
                      </Text>
                      {item.statusSubline ? (
                        <Text
                          style={[
                            styles.statusSubline,
                            { color: colors.textSubtle },
                          ]}
                        >
                          {item.statusSubline}
                        </Text>
                      ) : null}
                      {(item.record.lastDoneKm != null ||
                        item.record.lastDoneDate) && (
                        <Text
                          style={[
                            styles.lastDoneLine,
                            { color: colors.textSubtle },
                          ]}
                        >
                          Último registro:{' '}
                          {item.record.lastDoneKm != null
                            ? `${item.record.lastDoneKm.toLocaleString('pt-BR')} km`
                            : '—'}
                          {item.record.lastDoneDate
                            ? ` em ${formatBrDate(item.record.lastDoneDate)}`
                            : ''}
                          {item.record.notes ? ` • ${item.record.notes}` : ''}
                        </Text>
                      )}
                    </View>
                  )}

                  <View style={styles.itemActionsRow}>
                    <Pressable
                      onPress={() => openItemModal(item, 'log')}
                      style={[
                        styles.actionPrimaryBtn,
                        { backgroundColor: colors.accent },
                      ]}
                    >
                      <CheckCircle2 size={14} color="#fff" />
                      <Text style={styles.actionPrimaryText}>
                        {item.urgency === 'untracked'
                          ? 'Registrar Troca'
                          : 'Troquei Agora'}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => openItemModal(item, 'intervals')}
                      style={[
                        styles.actionSecondaryBtn,
                        {
                          backgroundColor: colors.inputBg,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <SlidersHorizontal size={14} color={colors.accent} />
                      <Text
                        style={[
                          styles.actionSecondaryText,
                          { color: colors.accent },
                        ]}
                      >
                        Intervalos
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* Modal Separado: Registrar Troca (log) OU Configurar Intervalos (intervals) */}
      <Modal
        visible={editingSpec !== null || editingDual !== null}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="slide"
        onRequestClose={closeItemModal}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: colors.text }]}>
                  {editingDual ? editingDual.title : editingSpec?.title}
                </Text>
                <Text style={{ fontSize: 11, color: colors.textSubtle }}>
                  {modalMode === 'log'
                    ? 'Registrar última troca / serviço realizado'
                    : 'Definir de quanto em quanto KM ou tempo trocar'}
                </Text>
              </View>
              <Pressable onPress={closeItemModal} hitSlop={8}>
                <X size={20} color={colors.textSubtle} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {modalMode === 'log' ? (
                <>
                  {/* Seletor Dianteiro / Traseiro / Os dois quando for item unificado */}
                  {editingDual && (
                    <View style={{ marginBottom: 12 }}>
                      <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
                        Qual lado foi trocado?
                      </Text>
                      <View style={styles.dualChoiceRow}>
                        {(
                          [
                            { key: 'front', label: 'Dianteiro' },
                            { key: 'rear', label: 'Traseiro' },
                            { key: 'both', label: 'Os dois' },
                          ] as { key: DualSideChoice; label: string }[]
                        ).map((opt) => {
                          const active = dualChoice === opt.key;
                          return (
                            <Pressable
                              key={opt.key}
                              onPress={() => setDualChoice(opt.key)}
                              style={[
                                styles.dualChoiceBtn,
                                {
                                  backgroundColor: active
                                    ? colors.accent
                                    : colors.inputBg,
                                  borderColor: active
                                    ? colors.accent
                                    : colors.border,
                                },
                              ]}
                            >
                              <Text
                                style={{
                                  fontSize: 12,
                                  fontWeight: '800',
                                  color: active ? '#fff' : colors.textMuted,
                                }}
                              >
                                {opt.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  )}

                  {/* Bloco exclusivo: Última Troca */}
                  <Text style={[styles.fieldSectionTitle, { color: colors.accent }]}>
                    Registro da Troca / Serviço
                  </Text>

                  <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
                    Quilometragem em que foi feito (km)
                  </Text>
                  <View style={styles.inlineFieldRow}>
                    <TextInput
                      style={[
                        styles.modalInput,
                        {
                          flex: 1,
                          backgroundColor: colors.inputBg,
                          borderColor: colors.border,
                          color: colors.text,
                        },
                      ]}
                      placeholder="Ex: 15000"
                      placeholderTextColor={colors.textSubtle}
                      keyboardType="numeric"
                      value={lastKmInput}
                      onChangeText={(t) => setLastKmInput(t.replace(/[^\d]/g, ''))}
                    />
                    {liveOdometerKm > 0 && (
                      <Pressable
                        onPress={() => setLastKmInput(String(liveOdometerKm))}
                        style={[
                          styles.smallHelperBtn,
                          {
                            backgroundColor: colors.accentSoft,
                            borderColor: colors.accent,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: colors.accent,
                          }}
                        >
                          Usar {liveOdometerKm.toLocaleString('pt-BR')}
                        </Text>
                      </Pressable>
                    )}
                  </View>

                  <View style={{ marginBottom: 10 }}>
                    <DatePickerField
                      label="Data em que foi feito"
                      value={lastDateInput}
                      onChange={setLastDateInput}
                    />
                  </View>

                  {/* Valores separados: Peça + Mão de Obra */}
                  {editingDual && dualChoice === 'both' ? (
                    <View style={{ gap: 8, marginBottom: 4 }}>
                      <Text style={[styles.fieldLabel, { color: colors.accent, marginBottom: 0 }]}>
                        Valores do Dianteiro
                      </Text>
                      <View style={styles.twoCol}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
                            Peça Dianteiro (R$)
                          </Text>
                          <TextInput
                            style={[
                              styles.modalInput,
                              {
                                backgroundColor: colors.inputBg,
                                borderColor: colors.border,
                                color: colors.text,
                              },
                            ]}
                            placeholder="Ex: 320,00"
                            placeholderTextColor={colors.textSubtle}
                            keyboardType="decimal-pad"
                            value={partCostInput}
                            onChangeText={setPartCostInput}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
                            Mão de obra (R$)
                          </Text>
                          <TextInput
                            style={[
                              styles.modalInput,
                              {
                                backgroundColor: colors.inputBg,
                                borderColor: colors.border,
                                color: colors.text,
                              },
                            ]}
                            placeholder="Ex: 50,00"
                            placeholderTextColor={colors.textSubtle}
                            keyboardType="decimal-pad"
                            value={laborCostInput}
                            onChangeText={setLaborCostInput}
                          />
                        </View>
                      </View>

                      <Text style={[styles.fieldLabel, { color: colors.accent, marginBottom: 0 }]}>
                        Valores do Traseiro
                      </Text>
                      <View style={styles.twoCol}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
                            Peça Traseiro (R$)
                          </Text>
                          <TextInput
                            style={[
                              styles.modalInput,
                              {
                                backgroundColor: colors.inputBg,
                                borderColor: colors.border,
                                color: colors.text,
                              },
                            ]}
                            placeholder="Ex: 410,00"
                            placeholderTextColor={colors.textSubtle}
                            keyboardType="decimal-pad"
                            value={rearPartCostInput}
                            onChangeText={setRearPartCostInput}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
                            Mão de obra (R$)
                          </Text>
                          <TextInput
                            style={[
                              styles.modalInput,
                              {
                                backgroundColor: colors.inputBg,
                                borderColor: colors.border,
                                color: colors.text,
                              },
                            ]}
                            placeholder="Ex: 50,00"
                            placeholderTextColor={colors.textSubtle}
                            keyboardType="decimal-pad"
                            value={rearLaborCostInput}
                            onChangeText={setRearLaborCostInput}
                          />
                        </View>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.twoCol}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
                          Valor da peça (R$)
                        </Text>
                        <TextInput
                          style={[
                            styles.modalInput,
                            {
                              backgroundColor: colors.inputBg,
                              borderColor: colors.border,
                              color: colors.text,
                            },
                          ]}
                          placeholder="Ex: 200,00"
                          placeholderTextColor={colors.textSubtle}
                          keyboardType="decimal-pad"
                          value={partCostInput}
                          onChangeText={setPartCostInput}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
                          Mão de obra (R$)
                        </Text>
                        <TextInput
                          style={[
                            styles.modalInput,
                            {
                              backgroundColor: colors.inputBg,
                              borderColor: colors.border,
                              color: colors.text,
                            },
                          ]}
                          placeholder="Ex: 60,00"
                          placeholderTextColor={colors.textSubtle}
                          keyboardType="decimal-pad"
                          value={laborCostInput}
                          onChangeText={setLaborCostInput}
                        />
                      </View>
                    </View>
                  )}

                  {/* Aviso curto sobre divisão da mão de obra */}
                  <View
                    style={[
                      styles.manualNoteBox,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.border,
                        marginTop: 0,
                        marginBottom: 10,
                      },
                    ]}
                  >
                    <Info size={13} color={colors.accent} style={{ marginTop: 1 }} />
                    <Text style={[styles.manualNoteText, { color: colors.textMuted }]}>
                      Dica: se trocou várias peças na mesma ida à oficina, divida o
                      valor total da mão de obra entre elas para não somar repetido.
                    </Text>
                  </View>

                  <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
                    Marca / Observação
                  </Text>
                  <TextInput
                    style={[
                      styles.modalInput,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                    placeholder="Ex: Motul 5100, oficina..."
                    placeholderTextColor={colors.textSubtle}
                    value={noteInput}
                    onChangeText={setNoteInput}
                  />

                  <Pressable
                    onPress={handleSaveModal}
                    style={[
                      styles.modalSaveBtn,
                      { backgroundColor: colors.accent },
                    ]}
                  >
                    <Save size={16} color="#fff" />
                    <Text style={styles.modalSaveText}>
                      Confirmar Troca & Salvar
                    </Text>
                  </Pressable>

                  {/* Histórico do item (ou combinado Dianteiro + Traseiro) */}
                  {editingDual ? (
                    combinedDualHistory.length > 0 && (
                      <View style={{ marginTop: 14 }}>
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 6,
                            marginBottom: 8,
                          }}
                        >
                          <History size={15} color={colors.textSubtle} />
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: '800',
                              color: colors.textMuted,
                            }}
                          >
                            Histórico registrado ({combinedDualHistory.length})
                          </Text>
                        </View>
                        {combinedDualHistory.map(
                          ({ sideLabel, itemKey, idx, entry }) => {
                            const hasSplit =
                              entry.partCost != null || entry.laborCost != null;
                            const pVal = hasSplit
                              ? Number(entry.partCost ?? 0)
                              : Number(entry.cost ?? 0);
                            const lVal = hasSplit
                              ? Number(entry.laborCost ?? 0)
                              : 0;
                            return (
                              <View
                                key={`dhist-${itemKey}-${idx}`}
                                style={[
                                  styles.historyRow,
                                  {
                                    backgroundColor: colors.inputBg,
                                    borderColor: colors.border,
                                  },
                                ]}
                              >
                                <View style={{ flex: 1 }}>
                                  <View
                                    style={{
                                      flexDirection: 'row',
                                      alignItems: 'center',
                                      gap: 6,
                                      flexWrap: 'wrap',
                                    }}
                                  >
                                    <Calendar size={12} color={colors.accent} />
                                    <Text
                                      style={{
                                        fontSize: 10,
                                        fontWeight: '800',
                                        color: colors.accent,
                                      }}
                                    >
                                      [{sideLabel}]
                                    </Text>
                                    <Text
                                      style={{
                                        fontSize: 12,
                                        fontWeight: '700',
                                        color: colors.text,
                                      }}
                                    >
                                      {formatBrDate(entry.date)} •{' '}
                                      {entry.km.toLocaleString('pt-BR')} km
                                    </Text>
                                    {entry.cost && entry.cost > 0 ? (
                                      <Text
                                        style={{
                                          fontSize: 11,
                                          fontWeight: '700',
                                          color: colors.accent,
                                        }}
                                      >
                                        {formatCurrencyBr(entry.cost)}
                                      </Text>
                                    ) : null}
                                  </View>
                                  {lVal > 0 && (
                                    <Text
                                      style={{
                                        fontSize: 10,
                                        color: '#10B981',
                                        marginTop: 2,
                                      }}
                                    >
                                      Peça: {formatCurrencyBr(pVal)} • Mão de obra:{' '}
                                      {formatCurrencyBr(lVal)}
                                    </Text>
                                  )}
                                  {entry.note ? (
                                    <Text
                                      style={{
                                        fontSize: 11,
                                        color: colors.textSubtle,
                                        marginTop: 2,
                                      }}
                                    >
                                      {entry.note}
                                    </Text>
                                  ) : null}
                                </View>
                                <Pressable
                                  onPress={() =>
                                    handleDeleteHistoryEntry(itemKey, idx)
                                  }
                                  hitSlop={8}
                                >
                                  <Trash2 size={14} color={colors.danger} />
                                </Pressable>
                              </View>
                            );
                          }
                        )}
                      </View>
                    )
                  ) : (
                    editingRecord?.history &&
                    editingRecord.history.length > 0 && (
                      <View style={{ marginTop: 14 }}>
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 6,
                            marginBottom: 8,
                          }}
                        >
                          <History size={15} color={colors.textSubtle} />
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: '800',
                              color: colors.textMuted,
                            }}
                          >
                            Histórico registrado ({editingRecord.history.length})
                          </Text>
                        </View>
                        {editingRecord.history.map((entry, idx) => {
                          const hasSplit =
                            entry.partCost != null || entry.laborCost != null;
                          const pVal = hasSplit
                            ? Number(entry.partCost ?? 0)
                            : Number(entry.cost ?? 0);
                          const lVal = hasSplit
                            ? Number(entry.laborCost ?? 0)
                            : 0;
                          return (
                            <View
                              key={`hist-${idx}`}
                              style={[
                                styles.historyRow,
                                {
                                  backgroundColor: colors.inputBg,
                                  borderColor: colors.border,
                                },
                              ]}
                            >
                              <View style={{ flex: 1 }}>
                                <View
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 8,
                                    flexWrap: 'wrap',
                                  }}
                                >
                                  <Calendar size={12} color={colors.accent} />
                                  <Text
                                    style={{
                                      fontSize: 12,
                                      fontWeight: '700',
                                      color: colors.text,
                                    }}
                                  >
                                    {formatBrDate(entry.date)} •{' '}
                                    {entry.km.toLocaleString('pt-BR')} km
                                  </Text>
                                  {entry.cost && entry.cost > 0 ? (
                                    <Text
                                      style={{
                                        fontSize: 11,
                                        fontWeight: '700',
                                        color: colors.accent,
                                      }}
                                    >
                                      {formatCurrencyBr(entry.cost)}
                                    </Text>
                                  ) : null}
                                </View>
                                {lVal > 0 && (
                                  <Text
                                    style={{
                                      fontSize: 10,
                                      color: '#10B981',
                                      marginTop: 2,
                                    }}
                                  >
                                    Peça: {formatCurrencyBr(pVal)} • Mão de obra:{' '}
                                    {formatCurrencyBr(lVal)}
                                  </Text>
                                )}
                                {entry.note ? (
                                  <Text
                                    style={{
                                      fontSize: 11,
                                      color: colors.textSubtle,
                                      marginTop: 2,
                                    }}
                                  >
                                    {entry.note}
                                  </Text>
                                ) : null}
                              </View>
                              <Pressable
                                onPress={() =>
                                  editingSpec &&
                                  handleDeleteHistoryEntry(editingSpec.key, idx)
                                }
                                hitSlop={8}
                              >
                                <Trash2 size={14} color={colors.danger} />
                              </Pressable>
                            </View>
                          );
                        })}
                      </View>
                    )
                  )}
                </>
              ) : (
                <>
                  {/* Bloco exclusivo: Intervalos de troca (KM e Tempo) */}
                  <View
                    style={[
                      styles.verifyBanner,
                      {
                        marginTop: 0,
                        marginBottom: 12,
                        backgroundColor: 'rgba(245, 158, 11, 0.10)',
                        borderColor: 'rgba(245, 158, 11, 0.35)',
                      },
                    ]}
                  >
                    <AlertTriangle
                      size={13}
                      color={colors.warning}
                      style={{ marginTop: 1 }}
                    />
                    <Text
                      style={[styles.verifyBannerText, { color: colors.textMuted }]}
                    >
                      Os intervalos abaixo são referências estimadas. Confira no
                      manual da sua moto e ajuste conforme seu uso.
                    </Text>
                  </View>

                  <Text style={[styles.fieldSectionTitle, { color: colors.accent }]}>
                    {editingDual
                      ? 'Intervalos — Dianteiro'
                      : 'Frequência de Troca (Reset individual por campo)'}
                  </Text>

                  {/* Campo Intervalo KM + Reset exclusivo deste campo */}
                  <View style={styles.intervalFieldWrap}>
                    <View style={styles.intervalLabelRow}>
                      <Text
                        style={[
                          styles.fieldLabel,
                          { color: colors.textMuted, marginBottom: 0 },
                        ]}
                      >
                        Trocar a cada (KM)
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.textSubtle }}>
                        Referência:{' '}
                        {frontDefaultKm > 0
                          ? `${frontDefaultKm.toLocaleString('pt-BR')} km`
                          : 'Sem limite de KM'}
                      </Text>
                    </View>
                    <View style={styles.inlineFieldRow}>
                      <TextInput
                        style={[
                          styles.modalInput,
                          {
                            flex: 1,
                            marginBottom: 0,
                            backgroundColor: colors.inputBg,
                            borderColor: isKmFieldDifferent
                              ? colors.warning
                              : colors.border,
                            color: colors.text,
                          },
                        ]}
                        placeholder="0 = desativado"
                        placeholderTextColor={colors.textSubtle}
                        keyboardType="numeric"
                        value={intervalKmInput}
                        onChangeText={(t) =>
                          setIntervalKmInput(t.replace(/[^\d]/g, ''))
                        }
                      />
                      <Pressable
                        onPress={() => handleResetIntervalKm('front')}
                        disabled={!isKmFieldDifferent}
                        style={[
                          styles.resetFieldBtn,
                          {
                            backgroundColor: isKmFieldDifferent
                              ? colors.accentSoft
                              : colors.inputBg,
                            borderColor: isKmFieldDifferent
                              ? colors.accent
                              : colors.border,
                            opacity: isKmFieldDifferent ? 1 : 0.45,
                          },
                        ]}
                      >
                        <RotateCcw size={13} color={colors.accent} />
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: colors.accent,
                          }}
                        >
                          Resetar KM
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  {/* Campo Intervalo Tempo (meses) + Reset exclusivo deste campo */}
                  <View style={styles.intervalFieldWrap}>
                    <View style={styles.intervalLabelRow}>
                      <Text
                        style={[
                          styles.fieldLabel,
                          { color: colors.textMuted, marginBottom: 0 },
                        ]}
                      >
                        Ou a cada (meses)
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.textSubtle }}>
                        Referência:{' '}
                        {frontDefaultMonths > 0
                          ? `${frontDefaultMonths} ${
                              frontDefaultMonths === 1 ? 'mês' : 'meses'
                            }`
                          : 'Sem limite de tempo'}
                      </Text>
                    </View>
                    <View style={styles.inlineFieldRow}>
                      <TextInput
                        style={[
                          styles.modalInput,
                          {
                            flex: 1,
                            marginBottom: 0,
                            backgroundColor: colors.inputBg,
                            borderColor: isMonthsFieldDifferent
                              ? colors.warning
                              : colors.border,
                            color: colors.text,
                          },
                        ]}
                        placeholder="0 = desativado"
                        placeholderTextColor={colors.textSubtle}
                        keyboardType="numeric"
                        value={intervalMonthsInput}
                        onChangeText={(t) =>
                          setIntervalMonthsInput(t.replace(/[^\d]/g, ''))
                        }
                      />
                      <Pressable
                        onPress={() => handleResetIntervalMonths('front')}
                        disabled={!isMonthsFieldDifferent}
                        style={[
                          styles.resetFieldBtn,
                          {
                            backgroundColor: isMonthsFieldDifferent
                              ? colors.accentSoft
                              : colors.inputBg,
                            borderColor: isMonthsFieldDifferent
                              ? colors.accent
                              : colors.border,
                            opacity: isMonthsFieldDifferent ? 1 : 0.45,
                          },
                        ]}
                      >
                        <RotateCcw size={13} color={colors.accent} />
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: colors.accent,
                          }}
                        >
                          Resetar Tempo
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  {/* Bloco Traseiro (quando for item unificado) */}
                  {editingDual && (
                    <>
                      <View
                        style={[
                          styles.divider,
                          { backgroundColor: colors.border },
                        ]}
                      />
                      <Text style={[styles.fieldSectionTitle, { color: colors.accent }]}>
                        Intervalos — Traseiro
                      </Text>

                      <View style={styles.intervalFieldWrap}>
                        <View style={styles.intervalLabelRow}>
                          <Text
                            style={[
                              styles.fieldLabel,
                              { color: colors.textMuted, marginBottom: 0 },
                            ]}
                          >
                            Trocar a cada (KM)
                          </Text>
                          <Text style={{ fontSize: 11, color: colors.textSubtle }}>
                            Referência:{' '}
                            {editingDual.rear.defaultIntervalKm > 0
                              ? `${editingDual.rear.defaultIntervalKm.toLocaleString('pt-BR')} km`
                              : 'Sem limite de KM'}
                          </Text>
                        </View>
                        <View style={styles.inlineFieldRow}>
                          <TextInput
                            style={[
                              styles.modalInput,
                              {
                                flex: 1,
                                marginBottom: 0,
                                backgroundColor: colors.inputBg,
                                borderColor: isRearKmDifferent
                                  ? colors.warning
                                  : colors.border,
                                color: colors.text,
                              },
                            ]}
                            placeholder="0 = desativado"
                            placeholderTextColor={colors.textSubtle}
                            keyboardType="numeric"
                            value={rearIntervalKmInput}
                            onChangeText={(t) =>
                              setRearIntervalKmInput(t.replace(/[^\d]/g, ''))
                            }
                          />
                          <Pressable
                            onPress={() => handleResetIntervalKm('rear')}
                            disabled={!isRearKmDifferent}
                            style={[
                              styles.resetFieldBtn,
                              {
                                backgroundColor: isRearKmDifferent
                                  ? colors.accentSoft
                                  : colors.inputBg,
                                borderColor: isRearKmDifferent
                                  ? colors.accent
                                  : colors.border,
                                opacity: isRearKmDifferent ? 1 : 0.45,
                              },
                            ]}
                          >
                            <RotateCcw size={13} color={colors.accent} />
                            <Text
                              style={{
                                fontSize: 11,
                                fontWeight: '700',
                                color: colors.accent,
                              }}
                            >
                              Resetar KM
                            </Text>
                          </Pressable>
                        </View>
                      </View>

                      <View style={styles.intervalFieldWrap}>
                        <View style={styles.intervalLabelRow}>
                          <Text
                            style={[
                              styles.fieldLabel,
                              { color: colors.textMuted, marginBottom: 0 },
                            ]}
                          >
                            Ou a cada (meses)
                          </Text>
                          <Text style={{ fontSize: 11, color: colors.textSubtle }}>
                            Referência:{' '}
                            {editingDual.rear.defaultIntervalMonths > 0
                              ? `${editingDual.rear.defaultIntervalMonths} ${
                                  editingDual.rear.defaultIntervalMonths === 1
                                    ? 'mês'
                                    : 'meses'
                                }`
                              : 'Sem limite de tempo'}
                          </Text>
                        </View>
                        <View style={styles.inlineFieldRow}>
                          <TextInput
                            style={[
                              styles.modalInput,
                              {
                                flex: 1,
                                marginBottom: 0,
                                backgroundColor: colors.inputBg,
                                borderColor: isRearMonthsDifferent
                                  ? colors.warning
                                  : colors.border,
                                color: colors.text,
                              },
                            ]}
                            placeholder="0 = desativado"
                            placeholderTextColor={colors.textSubtle}
                            keyboardType="numeric"
                            value={rearIntervalMonthsInput}
                            onChangeText={(t) =>
                              setRearIntervalMonthsInput(t.replace(/[^\d]/g, ''))
                            }
                          />
                          <Pressable
                            onPress={() => handleResetIntervalMonths('rear')}
                            disabled={!isRearMonthsDifferent}
                            style={[
                              styles.resetFieldBtn,
                              {
                                backgroundColor: isRearMonthsDifferent
                                  ? colors.accentSoft
                                  : colors.inputBg,
                                borderColor: isRearMonthsDifferent
                                  ? colors.accent
                                  : colors.border,
                                opacity: isRearMonthsDifferent ? 1 : 0.45,
                              },
                            ]}
                          >
                            <RotateCcw size={13} color={colors.accent} />
                            <Text
                              style={{
                                fontSize: 11,
                                fontWeight: '700',
                                color: colors.accent,
                              }}
                            >
                              Resetar Tempo
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    </>
                  )}

                  <Pressable
                    onPress={handleSaveModal}
                    style={[
                      styles.modalSaveBtn,
                      { backgroundColor: colors.accent },
                    ]}
                  >
                    <Save size={16} color="#fff" />
                    <Text style={styles.modalSaveText}>Salvar Intervalos</Text>
                  </Pressable>
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal de Edição da Ficha Técnica & Consumo (Óleo, Vela, Calibragem, Consumo, Tanque) */}
      <Modal
        visible={specsModalVisible}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="slide"
        onRequestClose={() => setSpecsModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: colors.text }]}>
                  Editar Ficha Técnica & Consumo
                </Text>
                <Text style={{ fontSize: 11, color: colors.textSubtle }}>
                  Personalize com os dados do manual da sua moto
                </Text>
              </View>
              <Pressable onPress={() => setSpecsModalVisible(false)} hitSlop={8}>
                <X size={20} color={colors.textSubtle} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View
                style={[
                  styles.verifyBanner,
                  {
                    marginTop: 0,
                    marginBottom: 12,
                    backgroundColor: 'rgba(245, 158, 11, 0.10)',
                    borderColor: 'rgba(245, 158, 11, 0.35)',
                  },
                ]}
              >
                <AlertTriangle
                  size={13}
                  color={colors.warning}
                  style={{ marginTop: 1 }}
                />
                <Text
                  style={[styles.verifyBannerText, { color: colors.textMuted }]}
                >
                  Confirme os valores no manual do proprietário. Alterar o consumo
                  aqui também atualiza o cálculo de combustível das viagens.
                </Text>
              </View>

              {bikeSpec.coolingType !== 'electric' && (
                <>
                  {/* Óleo: Especificação */}
                  <View style={styles.intervalFieldWrap}>
                    <View style={styles.intervalLabelRow}>
                      <Text
                        style={[
                          styles.fieldLabel,
                          { color: colors.textMuted, marginBottom: 0 },
                        ]}
                      >
                        Óleo do Motor (Viscosidade / Norma)
                      </Text>
                    </View>
                    <View style={styles.inlineFieldRow}>
                      <TextInput
                        style={[
                          styles.modalInput,
                          {
                            flex: 1,
                            marginBottom: 0,
                            backgroundColor: colors.inputBg,
                            borderColor: isSpecOilDiff
                              ? colors.warning
                              : colors.border,
                            color: colors.text,
                          },
                        ]}
                        placeholder={bikeSpec.oilSpec}
                        placeholderTextColor={colors.textSubtle}
                        value={specOilInput}
                        onChangeText={setSpecOilInput}
                      />
                      <Pressable
                        onPress={() => setSpecOilInput(bikeSpec.oilSpec)}
                        disabled={!isSpecOilDiff}
                        style={[
                          styles.resetFieldBtn,
                          {
                            backgroundColor: isSpecOilDiff
                              ? colors.accentSoft
                              : colors.inputBg,
                            borderColor: isSpecOilDiff
                              ? colors.accent
                              : colors.border,
                            opacity: isSpecOilDiff ? 1 : 0.45,
                          },
                        ]}
                      >
                        <RotateCcw size={13} color={colors.accent} />
                      </Pressable>
                    </View>
                  </View>

                  {/* Óleo: Capacidade */}
                  <View style={styles.intervalFieldWrap}>
                    <View style={styles.intervalLabelRow}>
                      <Text
                        style={[
                          styles.fieldLabel,
                          { color: colors.textMuted, marginBottom: 0 },
                        ]}
                      >
                        Capacidade de Óleo
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.textSubtle }}>
                        Ref: {bikeSpec.oilCapacity}
                      </Text>
                    </View>
                    <View style={styles.inlineFieldRow}>
                      <TextInput
                        style={[
                          styles.modalInput,
                          {
                            flex: 1,
                            marginBottom: 0,
                            backgroundColor: colors.inputBg,
                            borderColor: isSpecOilCapDiff
                              ? colors.warning
                              : colors.border,
                            color: colors.text,
                          },
                        ]}
                        placeholder="Ex: 1,8 L s/ filtro / 2,1 L c/ filtro"
                        placeholderTextColor={colors.textSubtle}
                        value={specOilCapInput}
                        onChangeText={setSpecOilCapInput}
                      />
                      <Pressable
                        onPress={() => setSpecOilCapInput(bikeSpec.oilCapacity)}
                        disabled={!isSpecOilCapDiff}
                        style={[
                          styles.resetFieldBtn,
                          {
                            backgroundColor: isSpecOilCapDiff
                              ? colors.accentSoft
                              : colors.inputBg,
                            borderColor: isSpecOilCapDiff
                              ? colors.accent
                              : colors.border,
                            opacity: isSpecOilCapDiff ? 1 : 0.45,
                          },
                        ]}
                      >
                        <RotateCcw size={13} color={colors.accent} />
                      </Pressable>
                    </View>
                  </View>

                  {/* Vela de Ignição */}
                  <View style={styles.intervalFieldWrap}>
                    <View style={styles.intervalLabelRow}>
                      <Text
                        style={[
                          styles.fieldLabel,
                          { color: colors.textMuted, marginBottom: 0 },
                        ]}
                      >
                        Vela de Ignição
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.textSubtle }}>
                        Ref: {bikeSpec.sparkPlugCode}
                      </Text>
                    </View>
                    <View style={styles.inlineFieldRow}>
                      <TextInput
                        style={[
                          styles.modalInput,
                          {
                            flex: 1,
                            marginBottom: 0,
                            backgroundColor: colors.inputBg,
                            borderColor: isSpecSparkDiff
                              ? colors.warning
                              : colors.border,
                            color: colors.text,
                          },
                        ]}
                        placeholder="Ex: NGK CR8E"
                        placeholderTextColor={colors.textSubtle}
                        value={specSparkInput}
                        onChangeText={setSpecSparkInput}
                      />
                      <Pressable
                        onPress={() => setSpecSparkInput(bikeSpec.sparkPlugCode)}
                        disabled={!isSpecSparkDiff}
                        style={[
                          styles.resetFieldBtn,
                          {
                            backgroundColor: isSpecSparkDiff
                              ? colors.accentSoft
                              : colors.inputBg,
                            borderColor: isSpecSparkDiff
                              ? colors.accent
                              : colors.border,
                            opacity: isSpecSparkDiff ? 1 : 0.45,
                          },
                        ]}
                      >
                        <RotateCcw size={13} color={colors.accent} />
                      </Pressable>
                    </View>
                  </View>
                </>
              )}

              {/* Calibragem dos Pneus */}
              <View style={styles.intervalFieldWrap}>
                <View style={styles.intervalLabelRow}>
                  <Text
                    style={[
                      styles.fieldLabel,
                      { color: colors.textMuted, marginBottom: 0 },
                    ]}
                  >
                    Calibragem dos Pneus
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.textSubtle }}>
                    Ref: {bikeSpec.tirePressure}
                  </Text>
                </View>
                <View style={styles.inlineFieldRow}>
                  <TextInput
                    style={[
                      styles.modalInput,
                      {
                        flex: 1,
                        marginBottom: 0,
                        backgroundColor: colors.inputBg,
                        borderColor: isSpecTireDiff
                          ? colors.warning
                          : colors.border,
                        color: colors.text,
                      },
                    ]}
                    placeholder="Ex: 29 PSI (D) / 36 PSI (T)"
                    placeholderTextColor={colors.textSubtle}
                    value={specTireInput}
                    onChangeText={setSpecTireInput}
                  />
                  <Pressable
                    onPress={() => setSpecTireInput(bikeSpec.tirePressure)}
                    disabled={!isSpecTireDiff}
                    style={[
                      styles.resetFieldBtn,
                      {
                        backgroundColor: isSpecTireDiff
                          ? colors.accentSoft
                          : colors.inputBg,
                        borderColor: isSpecTireDiff
                          ? colors.accent
                          : colors.border,
                        opacity: isSpecTireDiff ? 1 : 0.45,
                      },
                    ]}
                  >
                    <RotateCcw size={13} color={colors.accent} />
                  </Pressable>
                </View>
              </View>

              {bikeSpec.coolingType !== 'electric' && (
                <>
                  {/* Consumo Gasolina */}
                  <View style={styles.intervalFieldWrap}>
                    <View style={styles.intervalLabelRow}>
                      <Text
                        style={[
                          styles.fieldLabel,
                          { color: colors.textMuted, marginBottom: 0 },
                        ]}
                      >
                        Consumo Gasolina (km/L)
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.textSubtle }}>
                        Ref: {bikeSpec.gasolineKmPerL} km/L
                      </Text>
                    </View>
                    <View style={styles.inlineFieldRow}>
                      <TextInput
                        style={[
                          styles.modalInput,
                          {
                            flex: 1,
                            marginBottom: 0,
                            backgroundColor: colors.inputBg,
                            borderColor: isSpecGasDiff
                              ? colors.warning
                              : colors.border,
                            color: colors.text,
                          },
                        ]}
                        placeholder="Ex: 23,5"
                        placeholderTextColor={colors.textSubtle}
                        keyboardType="decimal-pad"
                        value={specGasKmLInput}
                        onChangeText={setSpecGasKmLInput}
                      />
                      <Pressable
                        onPress={() =>
                          setSpecGasKmLInput(
                            String(bikeSpec.gasolineKmPerL).replace('.', ',')
                          )
                        }
                        disabled={!isSpecGasDiff}
                        style={[
                          styles.resetFieldBtn,
                          {
                            backgroundColor: isSpecGasDiff
                              ? colors.accentSoft
                              : colors.inputBg,
                            borderColor: isSpecGasDiff
                              ? colors.accent
                              : colors.border,
                            opacity: isSpecGasDiff ? 1 : 0.45,
                          },
                        ]}
                      >
                        <RotateCcw size={13} color={colors.accent} />
                      </Pressable>
                    </View>
                  </View>

                  {/* Consumo Etanol (apenas Flex) */}
                  {resolvedFuel.isFlex && (
                    <View style={styles.intervalFieldWrap}>
                      <View style={styles.intervalLabelRow}>
                        <Text
                          style={[
                            styles.fieldLabel,
                            { color: colors.textMuted, marginBottom: 0 },
                          ]}
                        >
                          Consumo Etanol (km/L)
                        </Text>
                        <Text style={{ fontSize: 11, color: colors.textSubtle }}>
                          Ref: {defaultEthRef} km/L
                        </Text>
                      </View>
                      <View style={styles.inlineFieldRow}>
                        <TextInput
                          style={[
                            styles.modalInput,
                            {
                              flex: 1,
                              marginBottom: 0,
                              backgroundColor: colors.inputBg,
                              borderColor: isSpecEthDiff
                                ? colors.warning
                                : colors.border,
                              color: colors.text,
                            },
                          ]}
                          placeholder="Ex: 18,5"
                          placeholderTextColor={colors.textSubtle}
                          keyboardType="decimal-pad"
                          value={specEthanolKmLInput}
                          onChangeText={setSpecEthanolKmLInput}
                        />
                        <Pressable
                          onPress={() =>
                            setSpecEthanolKmLInput(
                              String(defaultEthRef).replace('.', ',')
                            )
                          }
                          disabled={!isSpecEthDiff}
                          style={[
                            styles.resetFieldBtn,
                            {
                              backgroundColor: isSpecEthDiff
                                ? colors.accentSoft
                                : colors.inputBg,
                              borderColor: isSpecEthDiff
                                ? colors.accent
                                : colors.border,
                              opacity: isSpecEthDiff ? 1 : 0.45,
                            },
                          ]}
                        >
                          <RotateCcw size={13} color={colors.accent} />
                        </Pressable>
                      </View>
                    </View>
                  )}

                  {/* Capacidade do Tanque */}
                  <View style={styles.intervalFieldWrap}>
                    <View style={styles.intervalLabelRow}>
                      <Text
                        style={[
                          styles.fieldLabel,
                          { color: colors.textMuted, marginBottom: 0 },
                        ]}
                      >
                        Capacidade do Tanque (Litros)
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.textSubtle }}>
                        Ref: {bikeSpec.tankLiters} L
                      </Text>
                    </View>
                    <View style={styles.inlineFieldRow}>
                      <TextInput
                        style={[
                          styles.modalInput,
                          {
                            flex: 1,
                            marginBottom: 0,
                            backgroundColor: colors.inputBg,
                            borderColor: isSpecTankDiff
                              ? colors.warning
                              : colors.border,
                            color: colors.text,
                          },
                        ]}
                        placeholder="Ex: 15,0"
                        placeholderTextColor={colors.textSubtle}
                        keyboardType="decimal-pad"
                        value={specTankInput}
                        onChangeText={setSpecTankInput}
                      />
                      <Pressable
                        onPress={() =>
                          setSpecTankInput(
                            String(bikeSpec.tankLiters).replace('.', ',')
                          )
                        }
                        disabled={!isSpecTankDiff}
                        style={[
                          styles.resetFieldBtn,
                          {
                            backgroundColor: isSpecTankDiff
                              ? colors.accentSoft
                              : colors.inputBg,
                            borderColor: isSpecTankDiff
                              ? colors.accent
                              : colors.border,
                            opacity: isSpecTankDiff ? 1 : 0.45,
                          },
                        ]}
                      >
                        <RotateCcw size={13} color={colors.accent} />
                      </Pressable>
                    </View>
                  </View>
                </>
              )}

              <Pressable
                onPress={handleSaveSpecsModal}
                style={[
                  styles.modalSaveBtn,
                  { backgroundColor: colors.accent },
                ]}
              >
                <Save size={16} color="#fff" />
                <Text style={styles.modalSaveText}>Salvar Ficha & Consumo</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 36 },
  bikeHeaderCard: {
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  bikeHeaderTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  bikeIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bikeTitle: { fontSize: 15, fontWeight: '800' },
  bikeSub: { fontSize: 12, marginTop: 2 },
  sourceBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  verifyBanner: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  verifyBannerText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 15,
  },
  editSpecsBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  editSpecsBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  specsToggleBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  specsToggleText: { fontSize: 12, fontWeight: '700' },
  specsBody: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 7,
  },
  specLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  specText: { fontSize: 12, flex: 1, lineHeight: 17 },
  manualNoteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    padding: 9,
    borderRadius: 9,
    borderWidth: 1,
    marginTop: 4,
  },
  manualNoteText: { fontSize: 11, flex: 1, lineHeight: 15 },
  odometerCard: {
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.5,
    marginBottom: 12,
  },
  odometerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  odometerTitle: { fontSize: 14, fontWeight: '800' },
  odometerHint: { fontSize: 11 },
  odometerInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  odometerInputBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  odometerTextInput: {
    flex: 1,
    fontSize: 18,
    fontWeight: '800',
    paddingVertical: 9,
  },
  odometerUnit: { fontSize: 14, fontWeight: '700' },
  odometerSaveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
  },
  odometerSaveText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  quickBumpRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 10,
  },
  bumpChip: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  bumpChipText: { fontSize: 11, fontWeight: '700' },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  kpiCard: {
    flex: 1,
    borderRadius: 14,
    padding: 11,
    borderWidth: 1,
    alignItems: 'center',
    gap: 3,
  },
  kpiValue: { fontSize: 18, fontWeight: '900' },
  kpiLabel: { fontSize: 11, fontWeight: '600' },
  filterStrip: { gap: 8, paddingRight: 8 },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterPillText: { fontSize: 12, fontWeight: '700' },
  catPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  emptyBox: {
    padding: 20,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  emptyText: { fontSize: 13 },
  itemCard: {
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemTitle: { fontSize: 15, fontWeight: '800' },
  itemIntervalMeta: { fontSize: 11, marginTop: 2, fontWeight: '600' },
  urgencyBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  urgencyText: { fontSize: 11, fontWeight: '800' },
  itemDesc: { fontSize: 12, marginTop: 6, lineHeight: 16 },
  dualSideBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
  },
  dualSideTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dualSideLabel: {
    fontSize: 12,
    fontWeight: '800',
  },
  dualChoiceRow: {
    flexDirection: 'row',
    gap: 8,
  },
  dualChoiceBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  statusHeadline: { fontSize: 12, fontWeight: '800' },
  statusSubline: { fontSize: 11, marginTop: 2 },
  lastDoneLine: { fontSize: 11, marginTop: 2 },
  itemActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  actionPrimaryBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 9,
  },
  actionPrimaryText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  actionSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 9,
    borderWidth: 1,
  },
  actionSecondaryText: { fontSize: 12, fontWeight: '700' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  modalTitle: { fontSize: 16, fontWeight: '800' },
  fieldSectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  fieldLabel: { fontSize: 12, fontWeight: '700', marginBottom: 5 },
  inlineFieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  modalInput: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    marginBottom: 10,
  },
  smallHelperBtn: {
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 10,
  },
  twoCol: { flexDirection: 'row', gap: 10 },
  divider: { height: 1, marginVertical: 12 },
  intervalFieldWrap: { marginBottom: 10 },
  intervalLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  resetFieldBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  modalSaveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 11,
    marginTop: 6,
  },
  modalSaveText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 6,
  },
});
