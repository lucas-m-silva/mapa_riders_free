import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { formatBrDate } from '../components/DateTimePickerField';
import { BikeManualSpec } from '../data/motorcycleMaintenanceDb';
import { BikeMaintenanceData, formatCurrencyBr, Trip } from '../types/models';

const REMINDER_OFFSETS: { days: number; label: string; copy: (title: string, brDate: string) => string }[] = [
  {
    days: 15,
    label: '15 dias',
    copy: (title, brDate) =>
      `Faltam 15 dias para "${title}" (${brDate}). Já vai preparando a moto e vem fazer parte!`,
  },
  {
    days: 7,
    label: '1 semana',
    copy: (title, brDate) =>
      `Falta 1 semana para "${title}" (${brDate}). Bora rodar com o grupo — vem fazer parte!`,
  },
  {
    days: 3,
    label: '3 dias',
    copy: (title, brDate) =>
      `Faltam 3 dias para "${title}" (${brDate}). Confira o ponto de encontro e vem fazer parte!`,
  },
  {
    days: 1,
    label: '1 dia',
    copy: (title, brDate) =>
      `É amanhã! "${title}" (${brDate}) está chegando. Chegue no horário e vem fazer parte!`,
  },
];

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (window.Notification.permission === 'granted') return true;
      const res = await window.Notification.requestPermission();
      return res === 'granted';
    }
    return false;
  }

  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;

  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

export async function triggerTripNotification(title: string, body: string) {
  if (Platform.OS === 'web') {
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'granted'
    ) {
      new window.Notification(title, { body });
    }
    return;
  }

  const granted = await requestNotificationPermission();
  if (!granted) return;

  await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: true,
    },
    trigger: null,
  });
}

function parseTripDateAt10AM(isoDate: string, daysBefore: number): Date | null {
  const parts = isoDate.split('-').map((p) => Number(p));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [year, month, day] = parts;
  const dt = new Date(year, month - 1, day, 10, 0, 0, 0);
  dt.setDate(dt.getDate() - daysBefore);
  return dt;
}

function parseIsoEndOfDay(isoDate: string): Date | null {
  const parts = isoDate.split('-').map((p) => Number(p));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [year, month, day] = parts;
  return new Date(year, month - 1, day, 23, 59, 59, 999);
}

/**
 * Agenda lembretes locais às 10h da manhã:
 * 1) Viagens oficiais marcadas do grupo (15, 7, 3 e 1 dia antes).
 *    - Se houver período de inscrição (`confirmation_end_date`) e o prazo já
 *      tiver encerrado na data do lembrete, só agenda para quem JÁ confirmou.
 * 2) Pagamento pendente em viagens marcadas com valor (`cost_amount > 0`) em
 *    que o usuário está confirmado e ainda não marcado como pago — avisando que
 *    pode ser um erro de atualização e deve confirmar com o líder.
 */
export async function syncGroupTripReminders(
  trips: Trip[],
  currentUserId: string,
  enabled: boolean
): Promise<void> {
  if (Platform.OS === 'web') return;

  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      if (
        item.content.data?.kind === 'trip_reminder' ||
        item.content.data?.kind === 'payment_reminder'
      ) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }

    if (!enabled) return;

    const granted = await requestNotificationPermission();
    if (!granted) return;

    const now = Date.now();
    const plannedTrips = trips.filter(
      (t) => t.status === 'planned' && t.is_public && t.trip_date
    );

    // 1) Lembretes de viagens oficiais do grupo (15, 7, 3 e 1 dia antes às 10h)
    const plannedGroupTrips = plannedTrips.filter((t) => t.scope === 'group');
    for (const trip of plannedGroupTrips) {
      const brDate = formatBrDate(trip.trip_date);
      const isConfirmed = trip.participant_ids.includes(currentUserId);
      const confEnd = trip.confirmation_end_date
        ? parseIsoEndOfDay(trip.confirmation_end_date)
        : null;

      for (const rule of REMINDER_OFFSETS) {
        const triggerDate = parseTripDateAt10AM(trip.trip_date, rule.days);
        if (!triggerDate || triggerDate.getTime() <= now + 60_000) continue;

        // Se o prazo de inscrição já acabou (ou terá acabado na data do lembrete),
        // não envia para quem NÃO confirmou — apenas para quem está confirmado.
        if (confEnd && !isConfirmed && triggerDate.getTime() > confEnd.getTime()) {
          continue;
        }

        await Notifications.scheduleNotificationAsync({
          content: {
            title: `Riders Free • Faltam ${rule.label}!`,
            body: isConfirmed
              ? `Você está confirmado em "${trip.title}" (${brDate})! Falta ${rule.label} — confira o ponto de encontro.`
              : rule.copy(trip.title, brDate),
            sound: true,
            data: { kind: 'trip_reminder', tripId: trip.id, daysBefore: rule.days },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: triggerDate,
          },
        });
      }
    }

    // 2) Lembretes de pagamento pendente para confirmados (7, 3, 1 e 0 dias antes às 10h)
    const paymentOffsets = [7, 3, 1, 0];
    for (const trip of plannedTrips) {
      const cost = Number(trip.cost_amount ?? 0);
      if (!Number.isFinite(cost) || cost <= 0) continue;
      if (!trip.participant_ids.includes(currentUserId)) continue;
      if ((trip.paid_participant_ids ?? []).includes(currentUserId)) continue;

      const refDate = trip.payment_deadline || trip.trip_date;
      if (!refDate) continue;
      const brDeadline = formatBrDate(refDate);
      const valorStr = formatCurrencyBr(cost);
      const motivoStr = trip.cost_description?.trim()
        ? ` (${trip.cost_description.trim()})`
        : '';

      for (const daysBefore of paymentOffsets) {
        const triggerDate = parseTripDateAt10AM(refDate, daysBefore);
        if (!triggerDate || triggerDate.getTime() <= now + 60_000) continue;

        await Notifications.scheduleNotificationAsync({
          content: {
            title: 'Riders Free • Lembrete de Pagamento',
            body: `Consta pagamento pendente de ${valorStr}${motivoStr} para "${trip.title}" (prazo: ${brDeadline}). Se você já pagou, isso pode ser um erro — confirme com o líder do grupo!`,
            sound: true,
            data: { kind: 'payment_reminder', tripId: trip.id, daysBefore },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: triggerDate,
          },
        });
      }
    }
  } catch {
    // ignora falhas de agendamento em dispositivos sem suporte
  }
}

const MAINTENANCE_REMINDER_OFFSETS = [
  { days: 15, label: 'em 15 dias' },
  { days: 3, label: 'em 3 dias' },
  { days: 0, label: 'hoje' },
];

function computeDueIsoDate(lastDoneIso: string, intervalMonths: number): string | null {
  const parts = lastDoneIso.split('-').map((n) => Number(n));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  d.setMonth(d.getMonth() + intervalMonths);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Agenda lembretes locais às 10h da manhã para manutenções da moto que possuem
 * controle por data (15 dias antes, 3 dias antes e no dia do vencimento).
 */
export async function syncMaintenanceReminders(
  maintenanceData: BikeMaintenanceData,
  bikeSpec: BikeManualSpec
): Promise<void> {
  if (Platform.OS === 'web') return;

  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      if (item.content.data?.kind === 'maintenance_reminder') {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }

    const granted = await requestNotificationPermission();
    if (!granted) return;

    const now = Date.now();
    const records = maintenanceData.items ?? {};

    for (const spec of bikeSpec.items) {
      const rec = records[spec.key];
      if (!rec?.lastDoneDate) continue;

      const effectiveMonths =
        rec.customIntervalMonths !== undefined && rec.customIntervalMonths !== null
          ? Number(rec.customIntervalMonths)
          : spec.defaultIntervalMonths;
      if (!effectiveMonths || effectiveMonths <= 0) continue;

      const dueIso = computeDueIsoDate(rec.lastDoneDate, effectiveMonths);
      if (!dueIso) continue;
      const brDue = formatBrDate(dueIso);

      for (const offset of MAINTENANCE_REMINDER_OFFSETS) {
        const triggerDate = parseTripDateAt10AM(dueIso, offset.days);
        if (!triggerDate || triggerDate.getTime() <= now + 60_000) continue;

        const title =
          offset.days === 0
            ? `Riders Free • Manutenção hoje (${spec.title})`
            : `Riders Free • Manutenção ${offset.label}`;
        const body =
          offset.days === 0
            ? `Chegou a data limite (${brDue}) para ${spec.title} da sua ${bikeSpec.model}.`
            : `${spec.title} da sua ${bikeSpec.model} vence ${offset.label} (${brDue}). Programe a troca!`;

        await Notifications.scheduleNotificationAsync({
          content: {
            title,
            body,
            sound: true,
            data: {
              kind: 'maintenance_reminder',
              itemKey: spec.key,
              daysBefore: offset.days,
            },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: triggerDate,
          },
        });
      }
    }
  } catch {
    // ignora falhas em dispositivos sem suporte
  }
}

/**
 * Retorna títulos de manutenções já vencidas por data ou por KM (para alerta diário).
 */
export function getOverdueMaintenanceAlerts(
  maintenanceData: BikeMaintenanceData,
  bikeSpec: BikeManualSpec
): string[] {
  const overdueTitles: string[] = [];
  const odometer = Number(maintenanceData.currentOdometerKm ?? 0);
  const records = maintenanceData.items ?? {};
  const now = Date.now();

  for (const spec of bikeSpec.items) {
    const rec = records[spec.key];
    if (!rec) continue;

    const effectiveKm =
      rec.customIntervalKm !== undefined && rec.customIntervalKm !== null
        ? Number(rec.customIntervalKm)
        : spec.defaultIntervalKm;
    const effectiveMonths =
      rec.customIntervalMonths !== undefined && rec.customIntervalMonths !== null
        ? Number(rec.customIntervalMonths)
        : spec.defaultIntervalMonths;

    const kmOverdue =
      effectiveKm > 0 &&
      rec.lastDoneKm != null &&
      odometer > 0 &&
      odometer >= rec.lastDoneKm + effectiveKm;

    let dateOverdue = false;
    if (effectiveMonths > 0 && rec.lastDoneDate) {
      const dueIso = computeDueIsoDate(rec.lastDoneDate, effectiveMonths);
      if (dueIso) {
        const endOfDue = parseIsoEndOfDay(dueIso);
        if (endOfDue && now > endOfDue.getTime()) {
          dateOverdue = true;
        }
      }
    }

    if (kmOverdue || dateOverdue) {
      overdueTitles.push(spec.title);
    }
  }

  return overdueTitles;
}
