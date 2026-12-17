import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import {
  DEMO_CURRENT_USER_ID,
  DEMO_PLACES,
  DEMO_RIDERS,
  DEMO_TRIPS,
} from '../data/demoData';
import {
  getOverdueMaintenanceAlerts,
  requestNotificationPermission,
  syncGroupTripReminders,
  syncMaintenanceReminders,
  triggerTripNotification,
} from '../services/notifications';
import { getBikeManualSpec } from '../data/motorcycleMaintenanceDb';
import { isR2Configured, uploadFileToR2 } from '../services/r2Storage';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import { AppColors, DARK_COLORS, LIGHT_COLORS, ThemeMode } from '../theme/colors';
import { formatBrDate } from '../components/DateTimePickerField';
import { getDeviceId } from '../utils/deviceId';
import { APP_VERSION } from '../utils/version';
import {
  BikeMaintenanceData,
  BlockedDevice,
  formatCurrencyBr,
  formatRiderLabel,
  FuelPreferences,
  isConfirmationClosed,
  MAX_TRIP_PHOTOS,
  NotificationPreferences,
  Place,
  RiderKmStats,
  RiderProfile,
  RiderType,
  Trip,
  TripScope,
  TripStatus,
  TripStyle,
  TripWaypoint,
} from '../types/models';

const PRESENTATION_STORAGE_KEY = '@mapa_riders_free:presentation_mode';
const THEME_STORAGE_KEY = '@mapa_riders_free:theme_mode';
const NOTIFY_PREFS_STORAGE_KEY = '@mapa_riders_free:notify_prefs';
const FUEL_PREFS_STORAGE_PREFIX = '@mapa_riders_free:fuel_prefs:';
const MAINTENANCE_STORAGE_PREFIX = '@mapa_riders_free:maintenance:';
const LAST_RANK_STORAGE_PREFIX = '@mapa_riders_free:last_rank:';
const PAYMENT_ALERT_STORAGE_PREFIX = '@mapa_riders_free:pay_alert:';
const MAINTENANCE_ALERT_STORAGE_PREFIX = '@mapa_riders_free:maint_alert:';
export const METRICS_ADMIN_USER_ID = 'cdb8de60-19df-4dc3-afbb-b6f50c85a1f4';

export interface CreateTripInput {
  title: string;
  destination_name: string;
  city?: string;
  state_uf?: string;
  latitude?: number;
  longitude?: number;
  waypoints?: TripWaypoint[];
  initialPhotos?: { uri: string; mimeType?: string }[];
  trip_date: string;
  return_date?: string;
  meeting_time?: string;
  meeting_point?: string;
  meeting_latitude?: number | null;
  meeting_longitude?: number | null;
  trip_style?: TripStyle;
  distance_km: number;
  status: TripStatus;
  scope: TripScope;
  is_public: boolean;
  description?: string;
  confirmation_start_date?: string | null;
  confirmation_end_date?: string | null;
  cost_amount?: number | null;
  cost_description?: string | null;
  payment_deadline?: string | null;
}

interface AppContextValue {
  theme: ThemeMode;
  colors: AppColors;
  toggleTheme: () => Promise<void>;
  presentationMode: boolean;
  setPresentationMode: (enabled: boolean) => Promise<void>;
  isAuthenticated: boolean;
  isLoading: boolean;
  needsPhoneSetup: boolean;
  isLeader: boolean;
  isMetricsAdmin: boolean;
  isDeviceBlocked: boolean;
  isPendingMemberApproval: boolean;
  blockedDevices: BlockedDevice[];
  currentUser: RiderProfile | null;
  riders: RiderProfile[];
  places: Place[];
  trips: Trip[];
  visibleTrips: Trip[];
  riderStats: RiderKmStats[];
  groupTotalKm: number;
  selectedRiderFilter: string | 'all';
  setSelectedRiderFilter: (id: string | 'all') => void;
  notificationPrefs: NotificationPreferences;
  updateNotificationPrefs: (next: Partial<NotificationPreferences>) => Promise<void>;
  fuelPrefs: FuelPreferences;
  updateFuelPrefs: (next: FuelPreferences) => Promise<void>;
  maintenanceData: BikeMaintenanceData;
  updateMaintenanceData: (next: BikeMaintenanceData) => Promise<void>;
  sendTestNotification: () => Promise<void>;
  addTrip: (input: CreateTripInput) => Promise<void>;
  updateTrip: (tripId: string, input: CreateTripInput) => Promise<void>;
  deleteTrip: (tripId: string) => Promise<void>;
  markTripCompleted: (tripId: string) => Promise<void>;
  toggleTripVisibility: (tripId: string) => Promise<void>;
  toggleTripParticipation: (tripId: string) => Promise<void>;
  toggleParticipantPaid: (tripId: string, userId: string) => Promise<void>;
  approveTripParticipation: (tripId: string, userId: string) => Promise<void>;
  rejectTripParticipation: (tripId: string, userId: string) => Promise<void>;
  approveMember: (memberId: string) => Promise<void>;
  blockMemberAndDevice: (memberId: string, reason?: string) => Promise<void>;
  unblockDevice: (deviceId: string) => Promise<void>;
  removeMember: (memberId: string) => Promise<void>;
  toggleLeaderRole: (memberId: string) => Promise<void>;
  updateContactInfo: (
    phone: string,
    bike?: { brand?: string; model?: string; cc?: number | null; year?: number | null; riderType?: RiderType }
  ) => Promise<void>;
  updateAvatar: (uri: string | null, mimeType?: string) => Promise<void>;
  updateCoverPhoto: (uri: string | null, mimeType?: string) => Promise<void>;
  addTripPhotos: (
    tripId: string,
    assets: { uri: string; mimeType?: string }[]
  ) => Promise<void>;
  signOut: () => Promise<void>;
  refreshData: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [presentationMode, setPresentationModeState] = useState<boolean>(!isSupabaseConfigured);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [sessionUserId, setSessionUserId] = useState<string | null>(null);

  const [riders, setRiders] = useState<RiderProfile[]>(DEMO_RIDERS);
  const [places, setPlaces] = useState<Place[]>(DEMO_PLACES);
  const [trips, setTrips] = useState<Trip[]>(DEMO_TRIPS);
  const [blockedDevices, setBlockedDevices] = useState<BlockedDevice[]>([]);
  const [localDeviceId, setLocalDeviceId] = useState<string>('');
  const [selectedRiderFilter, setSelectedRiderFilter] = useState<string | 'all'>('group');
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPreferences>({
    groupTrips: true,
    memberTrips: true,
    tripReminders: true,
    rankingAlerts: true,
    mutedRiderIds: [],
  });
  const [fuelPrefs, setFuelPrefs] = useState<FuelPreferences>({});
  const [maintenanceData, setMaintenanceData] = useState<BikeMaintenanceData>({
    currentOdometerKm: 0,
    items: {},
  });

  const prefsRef = useRef(notificationPrefs);
  prefsRef.current = notificationPrefs;

  const ridersRef = useRef(riders);
  ridersRef.current = riders;

  const tripsRef = useRef(trips);
  tripsRef.current = trips;

  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    (async () => {
      try {
        const [savedMode, savedTheme, savedPrefs, devId, sessionRes] = await Promise.all([
          AsyncStorage.getItem(PRESENTATION_STORAGE_KEY),
          AsyncStorage.getItem(THEME_STORAGE_KEY),
          AsyncStorage.getItem(NOTIFY_PREFS_STORAGE_KEY),
          getDeviceId(),
          isSupabaseConfigured
            ? supabase.auth.getSession()
            : Promise.resolve({ data: { session: null } }),
        ]);
        setLocalDeviceId(devId);
        setSessionUserId(sessionRes.data.session?.user?.id ?? null);
        if (savedMode !== null) {
          setPresentationModeState(savedMode === 'true');
        }
        if (savedTheme === 'light' || savedTheme === 'dark') {
          setTheme(savedTheme);
        }
        if (savedPrefs) {
          const parsed = JSON.parse(savedPrefs) as Partial<NotificationPreferences>;
          setNotificationPrefs({
            groupTrips: parsed.groupTrips ?? true,
            memberTrips: parsed.memberTrips ?? true,
            tripReminders: true,
            rankingAlerts: parsed.rankingAlerts ?? true,
            mutedRiderIds: Array.isArray(parsed.mutedRiderIds)
              ? parsed.mutedRiderIds
              : [],
          });
        }
      } finally {
        setIsLoading(false);
      }
    })();

    if (!isSupabaseConfigured) return;

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setSessionUserId(session?.user?.id ?? null);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  const notifyForTrip = async (trip: {
    title: string;
    destination_name: string;
    trip_date: string;
    scope: TripScope;
    status: TripStatus;
    is_public: boolean;
    created_by: string;
  }) => {
    if (!trip.is_public || trip.status === 'completed') return;

    const prefs = prefsRef.current;
    if (trip.scope === 'group' && !prefs.groupTrips) return;
    if (trip.scope === 'solo') {
      if (!prefs.memberTrips) return;
      if ((prefs.mutedRiderIds ?? []).includes(trip.created_by)) return;
    }

    const author = ridersRef.current.find((r) => r.id === trip.created_by);
    const authorName = author ? formatRiderLabel(author, true) : 'Um integrante';

    const brDate = formatBrDate(trip.trip_date);
    if (trip.scope === 'group') {
      await triggerTripNotification(
        `Riders Free • Viagem do Grupo (${brDate})`,
        `${trip.title} — Destino: ${trip.destination_name}`
      );
    } else {
      await triggerTripNotification(
        `Riders Free • ${authorName} agendou uma viagem`,
        `${trip.title} para ${brDate} (${trip.destination_name})`
      );
    }
  };

  const refreshData = async () => {
    if (presentationMode || !isSupabaseConfigured) {
      setRiders(DEMO_RIDERS);
      setPlaces(DEMO_PLACES);
      setTrips(DEMO_TRIPS);
      hasLoadedOnceRef.current = true;
      return;
    }

    if (!hasLoadedOnceRef.current) {
      setIsLoading(true);
    }
    try {
      const [profilesRes, placesRes, tripsRes, participantsRes, mediaRes, blockedRes] =
        await Promise.all([
          supabase.from('profiles').select('*'),
          supabase.from('places').select('*'),
          supabase.from('trips').select('*').order('trip_date', { ascending: false }),
          supabase.from('trip_participants').select('trip_id, user_id, approval_status, has_paid'),
          supabase.from('trip_media').select('trip_id, public_url'),
          supabase.from('blocked_devices').select('*'),
        ]);

      if (profilesRes.data) setRiders(profilesRes.data as RiderProfile[]);
      if (placesRes.data) setPlaces(placesRes.data as Place[]);
      if (blockedRes.data) setBlockedDevices(blockedRes.data as BlockedDevice[]);
      if (tripsRes.data) {
        const participantsByTrip = new Map<string, string[]>();
        const pendingByTrip = new Map<string, string[]>();
        const paidByTrip = new Map<string, string[]>();
        (participantsRes.data ?? []).forEach(
          (row: {
            trip_id: string;
            user_id: string;
            approval_status?: string;
            has_paid?: boolean;
          }) => {
            if (row.approval_status === 'pending') {
              const list = pendingByTrip.get(row.trip_id) ?? [];
              list.push(row.user_id);
              pendingByTrip.set(row.trip_id, list);
            } else {
              const list = participantsByTrip.get(row.trip_id) ?? [];
              list.push(row.user_id);
              participantsByTrip.set(row.trip_id, list);
              if (row.has_paid) {
                const paidList = paidByTrip.get(row.trip_id) ?? [];
                paidList.push(row.user_id);
                paidByTrip.set(row.trip_id, paidList);
              }
            }
          }
        );

        const photosByTrip = new Map<string, string[]>();
        (mediaRes.data ?? []).forEach((row: { trip_id: string; public_url: string }) => {
          if (!row.trip_id) return;
          const list = photosByTrip.get(row.trip_id) ?? [];
          list.push(row.public_url);
          photosByTrip.set(row.trip_id, list);
        });

        setTrips(
          tripsRes.data.map((t: Record<string, unknown>) => ({
            ...(t as unknown as Trip),
            distance_km: Number(t.distance_km ?? 0),
            cost_amount: t.cost_amount != null ? Number(t.cost_amount) : null,
            participant_ids: participantsByTrip.get(t.id as string) ?? [t.created_by as string],
            pending_participant_ids: pendingByTrip.get(t.id as string) ?? [],
            paid_participant_ids: paidByTrip.get(t.id as string) ?? [],
            waypoints: Array.isArray(t.waypoints) ? (t.waypoints as TripWaypoint[]) : [],
            photos: photosByTrip.get(t.id as string) ?? [],
          }))
        );
      }
    } finally {
      hasLoadedOnceRef.current = true;
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshData();
  }, [presentationMode, sessionUserId]);

  // Escuta novas viagens públicas e aprovações de KM em tempo real no Supabase
  useEffect(() => {
    if (presentationMode || !isSupabaseConfigured || !sessionUserId) return;

    requestNotificationPermission();

    const channel = supabase
      .channel('riders-trips-notifications')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'trips' },
        (payload) => {
          const newRow = payload.new as Trip;
          if (newRow.created_by !== sessionUserId) {
            notifyForTrip(newRow);
          }
          refreshData();
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'trip_participants' },
        (payload) => {
          const inserted = payload.new as {
            trip_id?: string;
            user_id?: string;
            approval_status?: string;
          };
          const me = ridersRef.current.find((r) => r.id === sessionUserId);
          const amLeader = me?.role === 'leader' || me?.role === 'admin';
          const requester = ridersRef.current.find((r) => r.id === inserted.user_id);
          const requesterName = requester
            ? formatRiderLabel(requester, true)
            : 'Um integrante';
          const reqTrip = inserted.trip_id
            ? tripsRef.current.find((t) => t.id === inserted.trip_id)
            : undefined;

          if (amLeader && inserted.approval_status === 'pending' && inserted.trip_id) {
            triggerTripNotification(
              'Riders Free • Solicitação de KM Pendente',
              reqTrip
                ? `${requesterName} solicitou validação de +${reqTrip.distance_km} km em "${reqTrip.title}".`
                : `${requesterName} solicitou validação de quilometragem. Abra Liderança para aprovar.`
            );
          } else if (
            inserted.approval_status !== 'pending' &&
            inserted.user_id !== sessionUserId &&
            reqTrip &&
            (reqTrip.status === 'planned' || reqTrip.status === 'intention')
          ) {
            const shouldNotify =
              (reqTrip.scope === 'group' && amLeader) ||
              (reqTrip.scope === 'solo' && reqTrip.created_by === sessionUserId);

            if (shouldNotify) {
              const isIntention = reqTrip.status === 'intention';
              triggerTripNotification(
                isIntention
                  ? 'Riders Free • Novo interesse na viagem!'
                  : 'Riders Free • Presença confirmada!',
                isIntention
                  ? `${requesterName} também demonstrou interesse em "${reqTrip.title}".`
                  : `${requesterName} confirmou presença em "${reqTrip.title}".`
              );
            }
          }
          refreshData();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'trip_participants',
          filter: `user_id=eq.${sessionUserId}`,
        },
        (payload) => {
          const updated = payload.new as { trip_id?: string; approval_status?: string };
          const previous = payload.old as { approval_status?: string } | undefined;
          if (
            updated.approval_status === 'approved' &&
            previous?.approval_status !== 'approved' &&
            updated.trip_id
          ) {
            const approvedTrip = tripsRef.current.find((t) => t.id === updated.trip_id);
            triggerTripNotification(
              'Riders Free • Quilometragem Aprovada!',
              approvedTrip
                ? `Sua participação em "${approvedTrip.title}" (+${approvedTrip.distance_km} km) foi confirmada pela liderança.`
                : 'Sua quilometragem de viagem foi confirmada pela liderança!'
            );
          }
          refreshData();
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'profiles' },
        (payload) => {
          const newProfile = payload.new as RiderProfile;
          const me = ridersRef.current.find((r) => r.id === sessionUserId);
          const amLeader = me?.role === 'leader' || me?.role === 'admin';
          if (amLeader && newProfile.approval_status === 'pending') {
            triggerTripNotification(
              'Riders Free • Novo Cadastro Pendente',
              `${newProfile.full_name || 'Novo usuário'} solicitou acesso ao grupo. Abra Liderança para aprovar ou bloquear.`
            );
          }
          refreshData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [presentationMode, sessionUserId]);

  const toggleTheme = async () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    await AsyncStorage.setItem(THEME_STORAGE_KEY, next);
  };

  const colors = theme === 'dark' ? DARK_COLORS : LIGHT_COLORS;

  const setPresentationMode = async (enabled: boolean) => {
    setPresentationModeState(enabled);
    await AsyncStorage.setItem(PRESENTATION_STORAGE_KEY, String(enabled));
  };

  const currentUser = useMemo<RiderProfile | null>(() => {
    if (presentationMode) {
      return riders.find((r) => r.id === DEMO_CURRENT_USER_ID) ?? riders[0] ?? null;
    }
    if (!sessionUserId) return null;
    return riders.find((r) => r.id === sessionUserId) ?? null;
  }, [presentationMode, riders, sessionUserId]);

  // Carrega preferências de combustível e manutenção do usuário ativo (Supabase + fallback local)
  useEffect(() => {
    const uid = currentUser?.id;
    if (!uid) return;
    let cancelled = false;

    (async () => {
      try {
        const [savedFuelRaw, savedMaintRaw] = await Promise.all([
          AsyncStorage.getItem(`${FUEL_PREFS_STORAGE_PREFIX}${uid}`),
          AsyncStorage.getItem(`${MAINTENANCE_STORAGE_PREFIX}${uid}`),
        ]);
        if (cancelled) return;

        const remoteFuel = currentUser?.fuel_prefs;
        if (remoteFuel && typeof remoteFuel === 'object') {
          setFuelPrefs(remoteFuel);
        } else if (savedFuelRaw) {
          setFuelPrefs(JSON.parse(savedFuelRaw) as FuelPreferences);
        } else {
          setFuelPrefs({});
        }

        const remoteMaint = currentUser?.maintenance_data;
        if (remoteMaint && typeof remoteMaint === 'object') {
          setMaintenanceData({
            currentOdometerKm: Number(remoteMaint.currentOdometerKm ?? 0),
            updatedAt: remoteMaint.updatedAt,
            items: remoteMaint.items ?? {},
          });
        } else if (savedMaintRaw) {
          const parsed = JSON.parse(savedMaintRaw) as BikeMaintenanceData;
          setMaintenanceData({
            currentOdometerKm: Number(parsed.currentOdometerKm ?? 0),
            updatedAt: parsed.updatedAt,
            items: parsed.items ?? {},
          });
        } else if (presentationMode) {
          // Dados de demonstração realistas para apresentação da aba Manutenção
          const today = new Date();
          const monthsAgo = (m: number) => {
            const d = new Date(today.getFullYear(), today.getMonth() - m, Math.min(today.getDate(), 28));
            return d.toISOString().slice(0, 10);
          };
          setMaintenanceData({
            currentOdometerKm: 18450,
            updatedAt: today.toISOString(),
            items: {
              engine_oil: {
                lastDoneKm: 12000,
                lastDoneDate: monthsAgo(5),
                notes: 'Motul 5100 10W-30 Semissintético',
                history: [
                  { date: monthsAgo(11), km: 6000, cost: 185, note: 'Revisão 6.000 km' },
                  { date: monthsAgo(5), km: 12000, cost: 210, note: 'Troca óleo + filtro' },
                ],
              },
              oil_filter: {
                lastDoneKm: 12000,
                lastDoneDate: monthsAgo(5),
                notes: 'Filtro original Honda',
              },
              air_filter: {
                lastDoneKm: 1000,
                lastDoneDate: monthsAgo(14),
                notes: 'Original de fábrica — próximo da troca aos 18.000 km',
              },
              chain_lube: {
                lastDoneKm: 18050,
                lastDoneDate: monthsAgo(0),
                notes: 'Motul C2 Chain Lube',
              },
              brake_pads_front: {
                lastDoneKm: 6000,
                lastDoneDate: monthsAgo(11),
                notes: 'Pastilha sinterizada',
                history: [
                  { date: monthsAgo(11), km: 6000, cost: 165, note: 'Pastilha dianteira EBC' },
                ],
              },
              brake_fluid: {
                lastDoneKm: 12000,
                lastDoneDate: monthsAgo(5),
                notes: 'DOT 4 trocado na revisão',
                history: [
                  { date: monthsAgo(5), km: 12000, cost: 85, note: 'Fluido DOT 4 Motul' },
                ],
              },
              tire_front: {
                lastDoneKm: 12000,
                lastDoneDate: monthsAgo(5),
                notes: 'Pirelli Scorpion Trail II (Dianteiro)',
                history: [
                  { date: monthsAgo(5), km: 12000, cost: 520, note: 'Pneu dianteiro novo' },
                ],
              },
              tire_rear: {
                lastDoneKm: 12000,
                lastDoneDate: monthsAgo(3),
                notes: 'Pirelli Scorpion Trail II (Traseiro)',
                history: [
                  { date: monthsAgo(3), km: 14500, cost: 690, note: 'Pneu traseiro novo' },
                ],
              },
            },
          });
        } else {
          setMaintenanceData({ currentOdometerKm: 0, items: {} });
        }
      } catch {
        // fallback silencioso
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, presentationMode]);

  const updateFuelPrefs = async (next: FuelPreferences) => {
    const uid = currentUser?.id ?? DEMO_CURRENT_USER_ID;
    setFuelPrefs(next);
    await AsyncStorage.setItem(`${FUEL_PREFS_STORAGE_PREFIX}${uid}`, JSON.stringify(next));

    setRiders((prev) =>
      prev.map((r) => (r.id === uid ? { ...r, fuel_prefs: next } : r))
    );

    if (!presentationMode && isSupabaseConfigured && sessionUserId) {
      try {
        await supabase
          .from('profiles')
          .update({ fuel_prefs: next })
          .eq('id', sessionUserId);
      } catch {
        // Se a coluna JSONB ainda não foi aplicada no banco, mantém salvo localmente
      }
    }
  };

  const updateMaintenanceData = async (next: BikeMaintenanceData) => {
    const uid = currentUser?.id ?? DEMO_CURRENT_USER_ID;
    const stamped: BikeMaintenanceData = {
      ...next,
      updatedAt: new Date().toISOString(),
    };
    setMaintenanceData(stamped);
    await AsyncStorage.setItem(`${MAINTENANCE_STORAGE_PREFIX}${uid}`, JSON.stringify(stamped));

    setRiders((prev) =>
      prev.map((r) => (r.id === uid ? { ...r, maintenance_data: stamped } : r))
    );

    if (!presentationMode && isSupabaseConfigured && sessionUserId) {
      try {
        await supabase
          .from('profiles')
          .update({ maintenance_data: stamped })
          .eq('id', sessionUserId);
      } catch {
        // Se a coluna JSONB ainda não foi aplicada no banco, mantém salvo localmente
      }
    }
  };

  const isAuthenticated = presentationMode || Boolean(sessionUserId);
  const isLeader =
    currentUser?.role === 'leader' ||
    currentUser?.role === 'admin' ||
    currentUser?.id === METRICS_ADMIN_USER_ID;
  const isMetricsAdmin = Boolean(
    currentUser &&
      (currentUser.id === METRICS_ADMIN_USER_ID ||
        (presentationMode && currentUser.id === DEMO_CURRENT_USER_ID))
  );

  // Rastreia aberturas e tempo ativo de uso do app (app_usage_sessions)
  useEffect(() => {
    if (presentationMode || !isSupabaseConfigured || !sessionUserId) return;

    let sessionId: string | null = null;
    let startedAtMs = Date.now();
    let cancelled = false;

    const flushDuration = async () => {
      if (!sessionId) return;
      const secs = Math.max(1, Math.round((Date.now() - startedAtMs) / 1000));
      try {
        await supabase
          .from('app_usage_sessions')
          .update({ duration_seconds: secs })
          .eq('id', sessionId);
      } catch {
        // ignora se a tabela ainda não existir no Supabase
      }
    };

    const startSession = async () => {
      startedAtMs = Date.now();
      try {
        const { data } = await supabase
          .from('app_usage_sessions')
          .insert({
            user_id: sessionUserId,
            duration_seconds: 0,
            platform: Platform.OS,
            app_version: APP_VERSION,
          })
          .select('id')
          .single();
        if (!cancelled && data?.id) sessionId = data.id;
      } catch {
        // ignora se a tabela ainda não existir no Supabase
      }
    };

    startSession();
    const interval = setInterval(flushDuration, 30_000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        startSession();
      } else {
        flushDuration();
      }
    });

    return () => {
      cancelled = true;
      clearInterval(interval);
      sub.remove();
      flushDuration();
    };
  }, [presentationMode, sessionUserId]);

  const isDeviceBlocked = Boolean(
    !presentationMode &&
      ((localDeviceId &&
        blockedDevices.some((b) => b.device_id === localDeviceId)) ||
        currentUser?.approval_status === 'blocked')
  );

  const isPendingMemberApproval = Boolean(
    !presentationMode &&
      sessionUserId &&
      !isLeader &&
      currentUser?.approval_status === 'pending'
  );

  const needsPhoneSetup = Boolean(
    !presentationMode &&
      sessionUserId &&
      currentUser &&
      (!currentUser.phone || currentUser.phone.trim() === '')
  );

  const visibleTrips = useMemo(() => {
    const activeId = currentUser?.id;
    return trips.filter((t) => t.is_public || t.created_by === activeId);
  }, [trips, currentUser]);

  const riderStats = useMemo<RiderKmStats[]>(() => {
    return riders
      .map((rider) => {
        const completed = visibleTrips.filter(
          (t) => t.status === 'completed' && t.participant_ids.includes(rider.id)
        );
        const upcoming = visibleTrips.filter(
          (t) =>
            (t.status === 'planned' || t.status === 'intention') &&
            (t.participant_ids.includes(rider.id) || t.created_by === rider.id)
        );
        const totalKm = completed.reduce((acc, t) => acc + t.distance_km, 0);

        return {
          user_id: rider.id,
          full_name: rider.full_name,
          nickname: rider.nickname,
          bike_model: rider.bike_model,
          total_km_completed: totalKm,
          completed_trips_count: completed.length,
          upcoming_trips_count: upcoming.length,
        };
      })
      .sort((a, b) => b.total_km_completed - a.total_km_completed);
  }, [riders, visibleTrips]);

  const groupTotalKm = useMemo(() => {
    return riderStats.reduce((acc, item) => acc + item.total_km_completed, 0);
  }, [riderStats]);

  // Agenda/atualiza lembretes de viagens oficiais (respeitando prazo de confirmação) e pagamentos pendentes
  useEffect(() => {
    if (presentationMode || !sessionUserId) return;
    syncGroupTripReminders(trips, sessionUserId, true);

    // Alerta imediato (1x por dia por viagem) se o usuário confirmado ainda tiver pagamento pendente perto do prazo
    const todayKey = new Date().toISOString().slice(0, 10);
    (async () => {
      for (const trip of trips) {
        if (trip.status !== 'planned') continue;
        const cost = Number(trip.cost_amount ?? 0);
        if (!Number.isFinite(cost) || cost <= 0) continue;
        if (!trip.participant_ids.includes(sessionUserId)) continue;
        if ((trip.paid_participant_ids ?? []).includes(sessionUserId)) continue;

        const refDate = trip.payment_deadline || trip.trip_date;
        if (!refDate) continue;
        const parts = refDate.split('-').map(Number);
        if (parts.length !== 3) continue;
        const deadlineMs = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59).getTime();
        const daysLeft = (deadlineMs - Date.now()) / 86_400_000;
        if (daysLeft > 5 || daysLeft < -7) continue;

        const alertKey = `${PAYMENT_ALERT_STORAGE_PREFIX}${sessionUserId}:${trip.id}:${todayKey}`;
        try {
          const already = await AsyncStorage.getItem(alertKey);
          if (already) continue;
          const motivoStr = trip.cost_description?.trim()
            ? ` (${trip.cost_description.trim()})`
            : '';
          await triggerTripNotification(
            'Riders Free • Pagamento Pendente',
            `Falta confirmar o pagamento de ${formatCurrencyBr(cost)}${motivoStr} para "${trip.title}" (até ${formatBrDate(refDate)}). Caso já tenha pago, isso pode ser um erro — confirme com o líder!`
          );
          await AsyncStorage.setItem(alertKey, '1');
        } catch {
          // ignora erro de storage
        }
      }
    })();
  }, [presentationMode, sessionUserId, trips]);

  // Agenda notificações de manutenção (15 dias, 3 dias e no dia do vencimento às 10h) + alerta diário de vencidas
  useEffect(() => {
    if (presentationMode || !sessionUserId || !currentUser) return;
    const spec = getBikeManualSpec(
      currentUser.bike_brand,
      currentUser.bike_model,
      currentUser.bike_cc,
      currentUser.bike_year
    );
    syncMaintenanceReminders(maintenanceData, spec);

    const overdue = getOverdueMaintenanceAlerts(maintenanceData, spec);
    if (overdue.length === 0) return;

    const todayKey = new Date().toISOString().slice(0, 10);
    const alertKey = `${MAINTENANCE_ALERT_STORAGE_PREFIX}${sessionUserId}:${todayKey}`;
    (async () => {
      try {
        const already = await AsyncStorage.getItem(alertKey);
        if (already) return;
        const preview =
          overdue.length === 1
            ? `${overdue[0]} passou do prazo.`
            : `${overdue[0]} e mais ${overdue.length - 1} ${
                overdue.length - 1 === 1 ? 'item passaram' : 'itens passaram'
              } do prazo.`;
        await triggerTripNotification(
          'Riders Free • Manutenção Pendente',
          `${preview} Confira na aba Manutenção!`
        );
        await AsyncStorage.setItem(alertKey, '1');
      } catch {
        // ignora erro de storage
      }
    })();
  }, [
    presentationMode,
    sessionUserId,
    currentUser?.bike_brand,
    currentUser?.bike_model,
    currentUser?.bike_cc,
    currentUser?.bike_year,
    maintenanceData,
  ]);

  // Detecta quando alguém ultrapassa o usuário logado no ranking de quilometragem
  useEffect(() => {
    if (presentationMode || !sessionUserId || riderStats.length < 2) return;
    const myIdx = riderStats.findIndex((s) => s.user_id === sessionUserId);
    if (myIdx === -1) return;
    const currentRank = myIdx + 1;
    const storageKey = `${LAST_RANK_STORAGE_PREFIX}${sessionUserId}`;

    (async () => {
      try {
        const rawPrev = await AsyncStorage.getItem(storageKey);
        const prevRank = rawPrev ? Number(rawPrev) : 0;

        if (
          notificationPrefs.rankingAlerts &&
          prevRank > 0 &&
          currentRank > prevRank
        ) {
          const overtaker = riderStats[myIdx - 1];
          const overtakerRider = overtaker
            ? ridersRef.current.find((r) => r.id === overtaker.user_id)
            : undefined;
          const overtakerName = overtakerRider
            ? formatRiderLabel(overtakerRider, true)
            : overtaker?.full_name || overtaker?.nickname || 'Um integrante';
          await triggerTripNotification(
            'Riders Free • Ultrapassagem no Ranking!',
            `${overtakerName} acabou de passar você! Agora você está em #${currentRank} (antes #${prevRank}). Bora rodar!`
          );
        }

        await AsyncStorage.setItem(storageKey, String(currentRank));
      } catch {
        // ignora erro de storage
      }
    })();
  }, [presentationMode, sessionUserId, riderStats, notificationPrefs.rankingAlerts]);

  const updateNotificationPrefs = async (next: Partial<NotificationPreferences>) => {
    const updated = { ...notificationPrefs, ...next };
    setNotificationPrefs(updated);
    await AsyncStorage.setItem(NOTIFY_PREFS_STORAGE_KEY, JSON.stringify(updated));

    if (
      updated.groupTrips ||
      updated.memberTrips ||
      updated.tripReminders ||
      updated.rankingAlerts
    ) {
      await requestNotificationPermission();
    }

    if (!presentationMode && isSupabaseConfigured && sessionUserId) {
      await supabase
        .from('profiles')
        .update({
          notify_group_trips: updated.groupTrips,
          notify_member_trips: updated.memberTrips,
        })
        .eq('id', sessionUserId);
    }
  };

  const sendTestNotification = async () => {
    await triggerTripNotification(
      'Riders Free • Alerta de Viagem',
      notificationPrefs.groupTrips
        ? 'Exemplo: Viagem do grupo marcada para 24/01/2027!'
        : 'Exemplo: Lucas agendou uma viagem para 24/01/2027!'
    );
  };

  const addTrip = async (input: CreateTripInput) => {
    const userId = currentUser?.id ?? DEMO_CURRENT_USER_ID;
    const { initialPhotos, ...tripPayload } = input;
    const limitedPhotos = (initialPhotos ?? []).slice(0, MAX_TRIP_PHOTOS);

    if (presentationMode || !isSupabaseConfigured) {
      const newTrip: Trip = {
        id: `trip-${Date.now()}`,
        created_by: userId,
        title: tripPayload.title,
        destination_name: tripPayload.destination_name,
        city: tripPayload.city ?? null,
        state_uf: tripPayload.state_uf ?? 'PI',
        latitude: tripPayload.latitude ?? -5.0892,
        longitude: tripPayload.longitude ?? -42.8019,
        waypoints: tripPayload.waypoints ?? [],
        trip_date: tripPayload.trip_date,
        return_date: tripPayload.return_date ?? null,
        meeting_time: tripPayload.meeting_time ?? null,
        meeting_point: tripPayload.meeting_point ?? null,
        meeting_latitude: tripPayload.meeting_latitude ?? null,
        meeting_longitude: tripPayload.meeting_longitude ?? null,
        trip_style: tripPayload.trip_style ?? 'bate_e_volta',
        distance_km: tripPayload.distance_km,
        status: tripPayload.status,
        scope: tripPayload.scope,
        is_public: tripPayload.is_public,
        description: tripPayload.description ?? null,
        confirmation_start_date: tripPayload.confirmation_start_date ?? null,
        confirmation_end_date: tripPayload.confirmation_end_date ?? null,
        cost_amount: tripPayload.cost_amount ?? null,
        cost_description: tripPayload.cost_description ?? null,
        payment_deadline: tripPayload.payment_deadline ?? null,
        participant_ids: [userId],
        paid_participant_ids: [],
        photos: limitedPhotos.map((p) => p.uri),
      };
      setTrips((prev) => [newTrip, ...prev]);
      await notifyForTrip(newTrip);
      return;
    }

    const { data, error } = await supabase
      .from('trips')
      .insert({
        ...tripPayload,
        created_by: userId,
      })
      .select()
      .single();

    if (error) throw error;

    await supabase.from('trip_participants').insert({
      trip_id: data.id,
      user_id: userId,
      approval_status: 'approved',
    });

    if (limitedPhotos.length > 0) {
      await addTripPhotos(data.id, limitedPhotos);
    }

    await notifyForTrip({
      ...tripPayload,
      created_by: userId,
    });

    await refreshData();
  };

  const updateTrip = async (tripId: string, input: CreateTripInput) => {
    const target = trips.find((t) => t.id === tripId);
    if (!target || !currentUser) return;

    const canEdit =
      target.created_by === currentUser.id || (isLeader && target.scope === 'group');
    if (!canEdit) return;

    const validWaypoints = (input.waypoints ?? []).filter(
      (w) => w.name.trim() !== '' && w.latitude !== 0 && w.longitude !== 0
    );
    const limitedPhotos = (input.initialPhotos ?? []).slice(0, MAX_TRIP_PHOTOS);

    const tripPayload = {
      title: input.title,
      destination_name: input.destination_name,
      city: input.city ?? target.city ?? null,
      state_uf: input.state_uf ?? target.state_uf ?? null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      waypoints: validWaypoints,
      trip_date: input.trip_date,
      return_date: input.return_date ?? null,
      meeting_time: input.meeting_time ?? null,
      meeting_point: input.meeting_point ?? null,
      meeting_latitude: input.meeting_latitude ?? null,
      meeting_longitude: input.meeting_longitude ?? null,
      trip_style: input.trip_style ?? 'bate_e_volta',
      distance_km: input.distance_km,
      status: input.status,
      scope: isLeader ? input.scope : target.scope,
      is_public: input.is_public,
      description: input.description ?? null,
      confirmation_start_date: input.confirmation_start_date ?? null,
      confirmation_end_date: input.confirmation_end_date ?? null,
      cost_amount: input.cost_amount ?? null,
      cost_description: input.cost_description ?? null,
      payment_deadline: input.payment_deadline ?? null,
    };

    if (presentationMode || !isSupabaseConfigured) {
      setTrips((prev) =>
        prev.map((t) =>
          t.id === tripId
            ? {
                ...t,
                ...tripPayload,
                latitude: tripPayload.latitude ?? undefined,
                longitude: tripPayload.longitude ?? undefined,
                return_date: tripPayload.return_date ?? undefined,
                meeting_time: tripPayload.meeting_time ?? undefined,
                meeting_point: tripPayload.meeting_point ?? undefined,
                photos: [
                  ...(t.photos ?? []),
                  ...limitedPhotos.map((p) => p.uri),
                ].slice(0, MAX_TRIP_PHOTOS),
              }
            : t
        )
      );
      return;
    }

    const { error } = await supabase
      .from('trips')
      .update(tripPayload)
      .eq('id', tripId);

    if (error) throw error;

    if (limitedPhotos.length > 0) {
      await addTripPhotos(tripId, limitedPhotos);
    }

    await refreshData();
  };

  const deleteTrip = async (tripId: string) => {
    const target = trips.find((t) => t.id === tripId);
    if (!target || !currentUser) return;

    const canDelete =
      target.status === 'completed'
        ? isLeader
        : target.created_by === currentUser.id || (isLeader && target.scope === 'group');
    if (!canDelete) return;

    setTrips((prev) => prev.filter((t) => t.id !== tripId));

    if (!presentationMode && isSupabaseConfigured) {
      const { error } = await supabase.from('trips').delete().eq('id', tripId);
      if (error) throw error;
      await refreshData();
    }
  };

  const markTripCompleted = async (tripId: string) => {
    const target = trips.find((t) => t.id === tripId);
    if (!target || !currentUser) return;

    const canConfirm =
      target.created_by === currentUser.id || (isLeader && target.scope === 'group');
    if (!canConfirm || target.status === 'completed') return;

    setTrips((prev) =>
      prev.map((t) => (t.id === tripId ? { ...t, status: 'completed' } : t))
    );

    if (!presentationMode && isSupabaseConfigured) {
      const { error } = await supabase
        .from('trips')
        .update({ status: 'completed' })
        .eq('id', tripId);
      if (error) throw error;
      await refreshData();
    }
  };

  const toggleTripVisibility = async (tripId: string) => {
    const target = trips.find((t) => t.id === tripId);
    if (!target || target.created_by !== currentUser?.id) return;

    const nextVisibility = !target.is_public;
    setTrips((prev) =>
      prev.map((t) => (t.id === tripId ? { ...t, is_public: nextVisibility } : t))
    );

    if (!presentationMode && isSupabaseConfigured) {
      await supabase
        .from('trips')
        .update({ is_public: nextVisibility })
        .eq('id', tripId);
    }
  };

  const toggleTripParticipation = async (tripId: string) => {
    const userId = currentUser?.id;
    if (!userId) return;

    const target = trips.find((t) => t.id === tripId);
    if (!target) return;

    // Em viagens já realizadas, o integrante solicita aprovação da liderança para contar KM
    if (target.status === 'completed') {
      const alreadyApproved = target.participant_ids.includes(userId);
      if (alreadyApproved) return; // Já validado pela liderança

      const alreadyPending = (target.pending_participant_ids ?? []).includes(userId);
      const nextPending = alreadyPending
        ? (target.pending_participant_ids ?? []).filter((id) => id !== userId)
        : [...(target.pending_participant_ids ?? []), userId];

      setTrips((prev) =>
        prev.map((t) =>
          t.id === tripId ? { ...t, pending_participant_ids: nextPending } : t
        )
      );

      if (!presentationMode && isSupabaseConfigured) {
        if (alreadyPending) {
          await supabase
            .from('trip_participants')
            .delete()
            .eq('trip_id', tripId)
            .eq('user_id', userId);
        } else {
          await supabase.from('trip_participants').insert({
            trip_id: tripId,
            user_id: userId,
            approval_status: 'pending',
          });
        }
      }
      return;
    }

    const alreadyIn = target.participant_ids.includes(userId);
    if (!alreadyIn && target.status === 'planned' && isConfirmationClosed(target)) {
      return;
    }
    const nextParticipants = alreadyIn
      ? target.participant_ids.filter((id) => id !== userId)
      : [...target.participant_ids, userId];

    setTrips((prev) =>
      prev.map((t) =>
        t.id === tripId ? { ...t, participant_ids: nextParticipants } : t
      )
    );

    if (!presentationMode && isSupabaseConfigured) {
      if (alreadyIn) {
        await supabase
          .from('trip_participants')
          .delete()
          .eq('trip_id', tripId)
          .eq('user_id', userId);
      } else {
        await supabase.from('trip_participants').insert({
          trip_id: tripId,
          user_id: userId,
          approval_status: 'approved',
        });
      }
    }
  };

  const toggleParticipantPaid = async (tripId: string, userId: string) => {
    const target = trips.find((t) => t.id === tripId);
    if (!target || !currentUser) return;

    const canManagePayments =
      isLeader || target.created_by === currentUser.id;
    if (!canManagePayments) return;

    const alreadyPaid = (target.paid_participant_ids ?? []).includes(userId);
    const nextPaid = alreadyPaid
      ? (target.paid_participant_ids ?? []).filter((id) => id !== userId)
      : [...(target.paid_participant_ids ?? []), userId];

    setTrips((prev) =>
      prev.map((t) =>
        t.id === tripId ? { ...t, paid_participant_ids: nextPaid } : t
      )
    );

    if (!presentationMode && isSupabaseConfigured) {
      const { error } = await supabase
        .from('trip_participants')
        .update({ has_paid: !alreadyPaid })
        .eq('trip_id', tripId)
        .eq('user_id', userId);
      if (error) {
        await refreshData();
      }
    }
  };

  const approveTripParticipation = async (tripId: string, userId: string) => {
    if (!isLeader) return;

    const targetTrip = trips.find((t) => t.id === tripId);

    setTrips((prev) =>
      prev.map((t) => {
        if (t.id !== tripId) return t;
        const nextPending = (t.pending_participant_ids ?? []).filter((id) => id !== userId);
        const nextApproved = t.participant_ids.includes(userId)
          ? t.participant_ids
          : [...t.participant_ids, userId];
        return {
          ...t,
          pending_participant_ids: nextPending,
          participant_ids: nextApproved,
        };
      })
    );

    if (presentationMode || !isSupabaseConfigured) {
      if (targetTrip) {
        const rider = riders.find((r) => r.id === userId);
        await triggerTripNotification(
          'Riders Free • Quilometragem Aprovada!',
          `${rider?.nickname || 'Integrante'}: +${targetTrip.distance_km} km validados em "${targetTrip.title}".`
        );
      }
      return;
    }

    await supabase
      .from('trip_participants')
      .update({ approval_status: 'approved' })
      .eq('trip_id', tripId)
      .eq('user_id', userId);
  };

  const rejectTripParticipation = async (tripId: string, userId: string) => {
    if (!isLeader) return;

    setTrips((prev) =>
      prev.map((t) => {
        if (t.id !== tripId) return t;
        return {
          ...t,
          pending_participant_ids: (t.pending_participant_ids ?? []).filter(
            (id) => id !== userId
          ),
        };
      })
    );

    if (!presentationMode && isSupabaseConfigured) {
      await supabase
        .from('trip_participants')
        .delete()
        .eq('trip_id', tripId)
        .eq('user_id', userId);
    }
  };

  const approveMember = async (memberId: string) => {
    if (!isLeader) return;
    setRiders((prev) =>
      prev.map((r) =>
        r.id === memberId ? { ...r, approval_status: 'approved' } : r
      )
    );
    if (!presentationMode && isSupabaseConfigured) {
      await supabase
        .from('profiles')
        .update({ approval_status: 'approved' })
        .eq('id', memberId);
      await refreshData();
    }
  };

  const blockMemberAndDevice = async (
    memberId: string,
    reason = 'Cadastro recusado pela liderança'
  ) => {
    if (!isLeader || memberId === currentUser?.id) return;
    const target = riders.find((r) => r.id === memberId);

    setRiders((prev) =>
      prev.map((r) =>
        r.id === memberId ? { ...r, approval_status: 'blocked' } : r
      )
    );

    if (target?.device_id) {
      setBlockedDevices((prev) =>
        prev.some((b) => b.device_id === target.device_id)
          ? prev
          : [...prev, { device_id: target.device_id!, reason }]
      );
    }

    if (!presentationMode && isSupabaseConfigured) {
      await supabase
        .from('profiles')
        .update({ approval_status: 'blocked' })
        .eq('id', memberId);

      if (target?.device_id) {
        await supabase.from('blocked_devices').upsert({
          device_id: target.device_id,
          reason,
          blocked_by: currentUser?.id ?? null,
        });
      }
      await refreshData();
    }
  };

  const unblockDevice = async (deviceId: string) => {
    if (!isLeader) return;
    setBlockedDevices((prev) => prev.filter((b) => b.device_id !== deviceId));
    setRiders((prev) =>
      prev.map((r) =>
        r.device_id === deviceId && r.approval_status === 'blocked'
          ? { ...r, approval_status: 'approved' }
          : r
      )
    );

    if (!presentationMode && isSupabaseConfigured) {
      await supabase.from('blocked_devices').delete().eq('device_id', deviceId);
      await supabase
        .from('profiles')
        .update({ approval_status: 'approved' })
        .eq('device_id', deviceId);
      await refreshData();
    }
  };

  const removeMember = async (memberId: string) => {
    if (!isLeader || memberId === currentUser?.id) return;

    // Soft-delete: desativa o acesso preservando todas as viagens e histórico no mapa
    setRiders((prev) =>
      prev.map((r) =>
        r.id === memberId ? { ...r, approval_status: 'blocked' } : r
      )
    );

    if (!presentationMode && isSupabaseConfigured) {
      const { error } = await supabase
        .from('profiles')
        .update({ approval_status: 'blocked' })
        .eq('id', memberId);
      if (error) throw error;
      await refreshData();
    }
  };

  const toggleLeaderRole = async (memberId: string) => {
    if (!isLeader || memberId === currentUser?.id) return;

    const target = riders.find((r) => r.id === memberId);
    if (!target) return;
    const nextRole =
      target.role === 'leader' || target.role === 'admin' ? 'member' : 'leader';

    setRiders((prev) =>
      prev.map((r) => (r.id === memberId ? { ...r, role: nextRole } : r))
    );

    if (!presentationMode && isSupabaseConfigured) {
      const { error } = await supabase
        .from('profiles')
        .update({ role: nextRole })
        .eq('id', memberId);
      if (error) throw error;
      await refreshData();
    }
  };

  const updateContactInfo = async (
    phone: string,
    bike?: { brand?: string; model?: string; cc?: number | null; year?: number | null; riderType?: RiderType }
  ) => {
    const cleanPhone = phone.trim();
    if (!cleanPhone) return;

    if (presentationMode || !isSupabaseConfigured || !sessionUserId) {
      setRiders((prev) =>
        prev.map((r) =>
          r.id === (currentUser?.id ?? DEMO_CURRENT_USER_ID)
            ? {
                ...r,
                phone: cleanPhone,
                rider_type: bike?.riderType ?? r.rider_type ?? 'piloto',
                bike_brand: bike?.brand ?? r.bike_brand,
                bike_model: bike?.model ?? r.bike_model,
                bike_cc: bike?.cc !== undefined ? bike.cc : r.bike_cc,
                bike_year: bike?.year !== undefined ? bike.year : r.bike_year,
              }
            : r
        )
      );
      return;
    }

    const payload: Record<string, string | number | null> = { phone: cleanPhone };
    if (bike?.riderType) payload.rider_type = bike.riderType;
    if (bike?.brand) payload.bike_brand = bike.brand.trim();
    if (bike?.model) payload.bike_model = bike.model.trim();
    if (bike?.cc !== undefined) payload.bike_cc = bike.cc;
    if (bike?.year !== undefined) payload.bike_year = bike.year;

    const { error } = await supabase
      .from('profiles')
      .update(payload)
      .eq('id', sessionUserId);

    if (error) throw error;
    await refreshData();
  };

  const updateAvatar = async (uri: string | null, mimeType?: string) => {
    const targetId = currentUser?.id ?? DEMO_CURRENT_USER_ID;

    if (uri === null) {
      setRiders((prev) =>
        prev.map((r) => (r.id === targetId ? { ...r, avatar_url: null } : r))
      );
      if (!presentationMode && isSupabaseConfigured && sessionUserId) {
        const { error } = await supabase
          .from('profiles')
          .update({ avatar_url: null })
          .eq('id', sessionUserId);
        if (error) throw error;
      }
      return;
    }

    let finalUrl = uri;
    if (!presentationMode && isSupabaseConfigured && sessionUserId && isR2Configured) {
      const uploaded = await uploadFileToR2(
        uri,
        `avatar-${sessionUserId}-${Date.now()}.jpg`,
        mimeType || 'image/jpeg',
        'avatars'
      );
      finalUrl = uploaded.publicUrl;
    }

    setRiders((prev) =>
      prev.map((r) => (r.id === targetId ? { ...r, avatar_url: finalUrl } : r))
    );

    if (!presentationMode && isSupabaseConfigured && sessionUserId) {
      const { error } = await supabase
        .from('profiles')
        .update({ avatar_url: finalUrl })
        .eq('id', sessionUserId);
      if (error) throw error;
      await refreshData();
    }
  };

  const updateCoverPhoto = async (uri: string | null, mimeType?: string) => {
    const targetId = currentUser?.id ?? DEMO_CURRENT_USER_ID;

    if (uri === null) {
      setRiders((prev) =>
        prev.map((r) => (r.id === targetId ? { ...r, cover_url: null } : r))
      );
      if (!presentationMode && isSupabaseConfigured && sessionUserId) {
        const { error } = await supabase
          .from('profiles')
          .update({ cover_url: null })
          .eq('id', sessionUserId);
        if (error) throw error;
      }
      return;
    }

    let finalUrl = uri;
    if (!presentationMode && isSupabaseConfigured && sessionUserId && isR2Configured) {
      const uploaded = await uploadFileToR2(
        uri,
        `cover-${sessionUserId}-${Date.now()}.jpg`,
        mimeType || 'image/jpeg',
        'covers'
      );
      finalUrl = uploaded.publicUrl;
    }

    setRiders((prev) =>
      prev.map((r) => (r.id === targetId ? { ...r, cover_url: finalUrl } : r))
    );

    if (!presentationMode && isSupabaseConfigured && sessionUserId) {
      const { error } = await supabase
        .from('profiles')
        .update({ cover_url: finalUrl })
        .eq('id', sessionUserId);
      if (error) throw error;
      await refreshData();
    }
  };

  const addTripPhotos = async (
    tripId: string,
    assets: { uri: string; mimeType?: string }[]
  ) => {
    const targetTrip = trips.find((t) => t.id === tripId);
    const currentCount = targetTrip?.photos?.length ?? 0;
    const remainingSlots = Math.max(0, MAX_TRIP_PHOTOS - currentCount);
    const allowedAssets = assets.slice(0, remainingSlots);
    if (!allowedAssets.length) return;

    const userId = currentUser?.id ?? DEMO_CURRENT_USER_ID;
    const uploadedUrls: string[] = [];

    for (const asset of allowedAssets) {
      if (!presentationMode && isSupabaseConfigured && sessionUserId && isR2Configured) {
        const uploaded = await uploadFileToR2(
          asset.uri,
          `trip-${tripId}-${Date.now()}.jpg`,
          asset.mimeType || 'image/jpeg',
          'trips'
        );
        await supabase.from('trip_media').insert({
          trip_id: tripId,
          uploaded_by: userId,
          r2_key: uploaded.r2Key,
          public_url: uploaded.publicUrl,
        });
        uploadedUrls.push(uploaded.publicUrl);
      } else {
        uploadedUrls.push(asset.uri);
      }
    }

    setTrips((prev) =>
      prev.map((t) =>
        t.id === tripId
          ? { ...t, photos: [...(t.photos ?? []), ...uploadedUrls] }
          : t
      )
    );
  };

  const signOut = async () => {
    if (presentationMode) {
      await setPresentationMode(false);
    }
    if (isSupabaseConfigured) {
      await supabase.auth.signOut();
    }
    setSessionUserId(null);
  };

  return (
    <AppContext.Provider
      value={{
        theme,
        colors,
        toggleTheme,
        presentationMode,
        setPresentationMode,
        isAuthenticated,
        isLoading,
        needsPhoneSetup,
        isLeader,
        isMetricsAdmin,
        isDeviceBlocked,
        isPendingMemberApproval,
        blockedDevices,
        currentUser,
        riders,
        places,
        trips,
        visibleTrips,
        riderStats,
        groupTotalKm,
        selectedRiderFilter,
        setSelectedRiderFilter,
        notificationPrefs,
        updateNotificationPrefs,
        fuelPrefs,
        updateFuelPrefs,
        maintenanceData,
        updateMaintenanceData,
        sendTestNotification,
        addTrip,
        updateTrip,
        deleteTrip,
        markTripCompleted,
        toggleTripVisibility,
        toggleTripParticipation,
        toggleParticipantPaid,
        approveTripParticipation,
        rejectTripParticipation,
        approveMember,
        blockMemberAndDevice,
        unblockDevice,
        removeMember,
        toggleLeaderRole,
        updateContactInfo,
        updateAvatar,
        updateCoverPhoto,
        addTripPhotos,
        signOut,
        refreshData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser usado dentro de AppProvider');
  return ctx;
}
