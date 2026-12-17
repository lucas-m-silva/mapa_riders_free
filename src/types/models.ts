export type PlaceCategory =
  | 'Viagem Realizada'
  | 'Hotel'
  | 'Cachoeira'
  | 'Barragem'
  | 'Praia'
  | 'Parque'
  | 'Delta'
  | 'Museu'
  | 'Bem Tombado'
  | 'Serra da Capivara'
  | 'Balneário'
  | 'Outros';

export type TripStatus = 'completed' | 'planned' | 'intention';
export type TripScope = 'group' | 'solo';
export type TripStyle = 'bate_e_volta' | 'camping' | 'expedicao' | 'passeio';

export const MAX_TRIP_PHOTOS = 5;

export interface TripWaypoint {
  name: string;
  latitude: number;
  longitude: number;
}

export const TRIP_STYLE_LABELS: Record<TripStyle, string> = {
  bate_e_volta: 'Bate e Volta',
  camping: 'Camping',
  expedicao: 'Expedição',
  passeio: 'Passeio',
};

export type UserRole = 'admin' | 'leader' | 'member';
export type MemberApprovalStatus = 'pending' | 'approved' | 'blocked';
export type RiderType = 'piloto' | 'mochilinha';

export interface BlockedDevice {
  device_id: string;
  reason?: string | null;
  blocked_at?: string | null;
}

export interface NotificationPreferences {
  groupTrips: boolean;
  memberTrips: boolean;
  tripReminders: boolean;
  rankingAlerts: boolean;
  mutedRiderIds?: string[];
}

export interface FuelPreferences {
  gasolineKmPerL?: number | null;
  ethanolKmPerL?: number | null;
  gasolinePrice?: number | null;
  ethanolPrice?: number | null;
  preferredFuel?: 'gasoline' | 'ethanol';
  isFlexOverride?: boolean | null;
}

export interface MaintenanceHistoryEntry {
  date: string; // YYYY-MM-DD
  km: number;
  cost?: number | null; // total (partCost + laborCost)
  partCost?: number | null;
  laborCost?: number | null;
  note?: string;
}

export interface MaintenanceItemRecord {
  lastDoneKm?: number | null;
  lastDoneDate?: string | null; // YYYY-MM-DD
  customIntervalKm?: number | null;
  customIntervalMonths?: number | null;
  notes?: string;
  history?: MaintenanceHistoryEntry[];
}

export interface CustomBikeSpecs {
  oilSpec?: string | null;
  oilCapacity?: string | null;
  sparkPlugCode?: string | null;
  tirePressure?: string | null;
  tankLiters?: number | null;
}

export interface BikeMaintenanceData {
  currentOdometerKm: number;
  updatedAt?: string;
  items: Record<string, MaintenanceItemRecord>;
  customSpecs?: CustomBikeSpecs | null;
}

export type ImageAsset = string | number;

export function toImageSource(src?: ImageAsset | null) {
  if (!src) return undefined;
  return typeof src === 'string' ? { uri: src } : src;
}

export interface RiderProfile {
  id: string;
  full_name: string;
  nickname: string;
  phone?: string | null;
  avatar_url?: ImageAsset | null;
  cover_url?: ImageAsset | null;
  bike_brand?: string | null;
  bike_model?: string | null;
  bike_cc?: number | null;
  bike_year?: number | null;
  role: UserRole;
  rider_type?: RiderType | null;
  approval_status?: MemberApprovalStatus;
  device_id?: string | null;
  notify_group_trips?: boolean;
  notify_member_trips?: boolean;
  fuel_prefs?: FuelPreferences | null;
  maintenance_data?: BikeMaintenanceData | null;
}

export function formatRiderLabel(
  rider?: Pick<RiderProfile, 'nickname' | 'full_name' | 'bike_model' | 'rider_type'> | null,
  _useFullName = true
): string {
  if (!rider) return 'Integrante';
  const name = rider.full_name || rider.nickname || 'Integrante';
  if (rider.rider_type === 'mochilinha') {
    return rider.bike_model
      ? `${name} - Mochilinha (${rider.bike_model})`
      : `${name} - Mochilinha`;
  }
  return rider.bike_model ? `${name} - ${rider.bike_model}` : name;
}

export interface Place {
  id: string;
  created_by?: string | null;
  name: string;
  city: string;
  state_uf: string;
  category: PlaceCategory;
  latitude: number;
  longitude: number;
  trail_distance?: string | null;
  trail_level?: string | null;
  water_season?: string | null;
  entry_type?: string | null;
  entry_fee?: string | null;
  road_description?: string | null;
  google_maps_url?: string | null;
  social_url?: string | null;
  is_public: boolean;
  photos?: string[];
}

export interface Trip {
  id: string;
  created_by: string;
  place_id?: string | null;
  title: string;
  destination_name: string;
  city?: string | null;
  state_uf?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  waypoints?: TripWaypoint[];
  trip_date: string; // YYYY-MM-DD
  return_date?: string | null; // YYYY-MM-DD
  meeting_time?: string | null; // HH:mm
  meeting_point?: string | null;
  meeting_latitude?: number | null;
  meeting_longitude?: number | null;
  trip_style?: TripStyle | null;
  distance_km: number;
  status: TripStatus;
  scope: TripScope;
  is_public: boolean;
  description?: string | null;
  road_description?: string | null;
  confirmation_start_date?: string | null; // YYYY-MM-DD
  confirmation_end_date?: string | null; // YYYY-MM-DD
  cost_amount?: number | null;
  cost_description?: string | null;
  payment_deadline?: string | null; // YYYY-MM-DD
  participant_ids: string[];
  pending_participant_ids?: string[];
  paid_participant_ids?: string[];
  photos?: ImageAsset[];
}

export function isConfirmationClosed(
  trip?: Pick<Trip, 'confirmation_end_date'> | null
): boolean {
  if (!trip?.confirmation_end_date) return false;
  const parts = trip.confirmation_end_date.split('-').map((n) => Number(n));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return false;
  const endOfDay = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999);
  return Date.now() > endOfDay.getTime();
}

export function formatCurrencyBr(value?: number | null): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num) || num <= 0) return 'R$ 0,00';
  return `R$ ${num.toFixed(2).replace('.', ',')}`;
}

export interface RiderKmStats {
  user_id: string;
  full_name: string;
  nickname: string;
  bike_model?: string | null;
  total_km_completed: number;
  completed_trips_count: number;
  upcoming_trips_count: number;
}
