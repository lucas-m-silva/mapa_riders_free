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
  role: UserRole;
  approval_status?: MemberApprovalStatus;
  device_id?: string | null;
  notify_group_trips?: boolean;
  notify_member_trips?: boolean;
}

export function formatRiderLabel(
  rider?: Pick<RiderProfile, 'nickname' | 'full_name' | 'bike_model'> | null,
  _useFullName = true
): string {
  if (!rider) return 'Integrante';
  const name = rider.full_name || rider.nickname || 'Integrante';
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
  trip_style?: TripStyle | null;
  distance_km: number;
  status: TripStatus;
  scope: TripScope;
  is_public: boolean;
  description?: string | null;
  road_description?: string | null;
  participant_ids: string[];
  pending_participant_ids?: string[];
  photos?: ImageAsset[];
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
