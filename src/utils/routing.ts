export interface RouteOrigin {
  latitude: number;
  longitude: number;
  name?: string;
}

export const TERESINA_COORDS = {
  latitude: -5.1751948,
  longitude: -42.7929692,
  name: 'Padaria Arte Pão',
};

export function getTripOrigin(trip?: {
  meeting_latitude?: number | null;
  meeting_longitude?: number | null;
  meeting_point?: string | null;
} | null): RouteOrigin & { name: string; isCustom: boolean } {
  if (
    trip &&
    typeof trip.meeting_latitude === 'number' &&
    typeof trip.meeting_longitude === 'number' &&
    Number.isFinite(trip.meeting_latitude) &&
    Number.isFinite(trip.meeting_longitude)
  ) {
    return {
      latitude: trip.meeting_latitude,
      longitude: trip.meeting_longitude,
      name: trip.meeting_point?.trim() || 'Ponto de Encontro',
      isCustom: true,
    };
  }
  return { ...TERESINA_COORDS, isCustom: false };
}

function toRad(deg: number) {
  return (deg * Math.PI) / 180;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c * 1.25;
}

export function estimateRoadKmFromTeresina(lat: number, lng: number): number {
  const oneWayKm = haversineKm(TERESINA_COORDS.latitude, TERESINA_COORDS.longitude, lat, lng);
  return Math.max(1, Math.round(oneWayKm * 2));
}

export async function calculateRouteFromTeresina(
  destLat: number,
  destLng: number,
  customOrigin?: RouteOrigin | null
): Promise<{ roundTripKm: number; oneWayKm: number; coordinates: [number, number][] }> {
  return calculateMultiStopRouteFromTeresina(
    [{ latitude: destLat, longitude: destLng }],
    customOrigin
  );
}

/**
 * Calcula a rota rodoviária encadeada saindo do Ponto de Encontro (se definido)
 * ou da Padaria Arte Pão (Teresina), passando por todas as paradas na ordem
 * cadastrada e retornando à origem (ida e volta real).
 */
export async function calculateMultiStopRouteFromTeresina(
  stops: { latitude: number; longitude: number }[],
  customOrigin?: RouteOrigin | null
): Promise<{ roundTripKm: number; oneWayKm: number; coordinates: [number, number][] }> {
  if (!stops.length) {
    return { roundTripKm: 0, oneWayKm: 0, coordinates: [] };
  }

  const originPoint =
    customOrigin &&
    typeof customOrigin.latitude === 'number' &&
    typeof customOrigin.longitude === 'number' &&
    Number.isFinite(customOrigin.latitude) &&
    Number.isFinite(customOrigin.longitude)
      ? customOrigin
      : TERESINA_COORDS;

  const outboundPoints = [originPoint, ...stops];
  const loopPoints = [originPoint, ...stops, originPoint];
  const outboundCoordString = outboundPoints
    .map((p) => `${p.longitude},${p.latitude}`)
    .join(';');
  const loopCoordString = loopPoints
    .map((p) => `${p.longitude},${p.latitude}`)
    .join(';');

  try {
    const outboundUrl = `https://router.project-osrm.org/route/v1/driving/${outboundCoordString}?overview=full&geometries=geojson`;
    const loopUrl = `https://router.project-osrm.org/route/v1/driving/${loopCoordString}?overview=false`;

    const [outboundRes, loopRes] = await Promise.all([
      fetch(outboundUrl),
      fetch(loopUrl),
    ]);
    if (!outboundRes.ok) throw new Error('OSRM unavailable');
    const outboundJson = await outboundRes.json();
    const outboundRoute = outboundJson?.routes?.[0];
    if (!outboundRoute) throw new Error('No route found');

    const oneWayKm = Math.round(outboundRoute.distance / 1000);
    let roundTripKm = oneWayKm * 2;
    if (loopRes.ok) {
      const loopJson = await loopRes.json();
      const loopRoute = loopJson?.routes?.[0];
      if (loopRoute && typeof loopRoute.distance === 'number') {
        roundTripKm = Math.round(loopRoute.distance / 1000);
      }
    }

    const coordinates: [number, number][] = (
      outboundRoute.geometry?.coordinates ?? []
    ).map((pt: [number, number]) => [pt[1], pt[0]]);

    return { roundTripKm, oneWayKm, coordinates };
  } catch {
    let totalOneWay = 0;
    for (let i = 0; i < outboundPoints.length - 1; i++) {
      totalOneWay += haversineKm(
        outboundPoints[i].latitude,
        outboundPoints[i].longitude,
        outboundPoints[i + 1].latitude,
        outboundPoints[i + 1].longitude
      );
    }
    let totalLoop = 0;
    for (let i = 0; i < loopPoints.length - 1; i++) {
      totalLoop += haversineKm(
        loopPoints[i].latitude,
        loopPoints[i].longitude,
        loopPoints[i + 1].latitude,
        loopPoints[i + 1].longitude
      );
    }
    const oneWayKm = Math.max(1, Math.round(totalOneWay));
    const roundTripKm = Math.max(2, Math.round(totalLoop));
    return {
      roundTripKm,
      oneWayKm,
      coordinates: outboundPoints.map((p) => [p.latitude, p.longitude]),
    };
  }
}

/**
 * Monta link oficial de direções no Google Maps partindo do Ponto de Encontro
 * (quando definido) ou da Padaria Arte Pão, incluindo destino final e paradas.
 */
export function buildGoogleMapsRouteUrl(
  stops: { latitude: number; longitude: number }[],
  customOrigin?: RouteOrigin | null
): string {
  const originPoint =
    customOrigin &&
    typeof customOrigin.latitude === 'number' &&
    typeof customOrigin.longitude === 'number' &&
    Number.isFinite(customOrigin.latitude) &&
    Number.isFinite(customOrigin.longitude)
      ? customOrigin
      : TERESINA_COORDS;

  if (!stops.length) {
    return `https://www.google.com/maps/search/?api=1&query=${originPoint.latitude},${originPoint.longitude}`;
  }

  const origin = `${originPoint.latitude},${originPoint.longitude}`;
  const destination = `${stops[stops.length - 1].latitude},${stops[stops.length - 1].longitude}`;
  const waypoints =
    stops.length > 1
      ? `&waypoints=${encodeURIComponent(
          stops
            .slice(0, -1)
            .map((s) => `${s.latitude},${s.longitude}`)
            .join('|')
        )}`
      : '';

  return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}${waypoints}&travelmode=driving`;
}

export function buildWhatsAppUrl(phone: string, tripTitle: string): string {
  const digits = phone.replace(/\D/g, '');
  const fullNumber = digits.startsWith('55') ? digits : `55${digits}`;
  const text = encodeURIComponent(
    `Olá! Vi sua viagem "${tripTitle}" no app Riders Free e gostaria de tirar algumas dúvidas.`
  );
  return `https://wa.me/${fullNumber}?text=${text}`;
}
