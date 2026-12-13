import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { formatBrDate } from '../components/DateTimePickerField';
import { Trip } from '../types/models';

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

/**
 * Agenda lembretes locais às 10h da manhã para viagens oficiais marcadas
 * do grupo (15 dias, 7 dias, 3 dias e 1 dia antes).
 */
export async function syncGroupTripReminders(
  trips: Trip[],
  enabled: boolean
): Promise<void> {
  if (Platform.OS === 'web') return;

  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      if (item.content.data?.kind === 'trip_reminder') {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }

    if (!enabled) return;

    const granted = await requestNotificationPermission();
    if (!granted) return;

    const now = Date.now();
    const plannedGroupTrips = trips.filter(
      (t) => t.scope === 'group' && t.status === 'planned' && t.is_public && t.trip_date
    );

    for (const trip of plannedGroupTrips) {
      const brDate = formatBrDate(trip.trip_date);
      for (const rule of REMINDER_OFFSETS) {
        const triggerDate = parseTripDateAt10AM(trip.trip_date, rule.days);
        if (!triggerDate || triggerDate.getTime() <= now + 60_000) continue;

        await Notifications.scheduleNotificationAsync({
          content: {
            title: `Riders Free • Faltam ${rule.label}!`,
            body: rule.copy(trip.title, brDate),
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
  } catch {
    // ignora falhas de agendamento em dispositivos sem suporte
  }
}
