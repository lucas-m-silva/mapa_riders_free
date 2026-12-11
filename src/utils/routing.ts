export const TERESINA_COORDS = {
  latitude: -5.0892,
  longitude: -42.8019,
};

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
  destLng: number
): Promise<{ roundTripKm: number; oneWayKm: number; coordinates: [number, number][] }> {
  return calculateMultiStopRouteFromTeresina([{ latitude: destLat, longitude: destLng }]);
}

/**
 * Calcula a rota rodoviária encadeada saindo de Teresina passando por todas as paradas.
 */
export async function calculateMultiStopRouteFromTeresina(
  stops: { latitude: number; longitude: number }[]
): Promise<{ roundTripKm: number; oneWayKm: number; coordinates: [number, number][] }> {
  if (!stops.length) {
    return { roundTripKm: 0, oneWayKm: 0, coordinates: [] };
  }

  const allPoints = [TERESINA_COORDS, ...stops];
  const coordString = allPoints.map((p) => `${p.longitude},${p.latitude}`).join(';');

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${coordString}?overview=full&geometries=geojson`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('OSRM unavailable');
    const json = await res.json();
    const route = json?.routes?.[0];
    if (!route) throw new Error('No route found');

    const oneWayKm = Math.round(route.distance / 1000);
    const roundTripKm = oneWayKm * 2;
    const coordinates: [number, number][] = (route.geometry?.coordinates ?? []).map(
      (pt: [number, number]) => [pt[1], pt[0]]
    );

    return { roundTripKm, oneWayKm, coordinates };
  } catch {
    let totalOneWay = 0;
    for (let i = 0; i < allPoints.length - 1; i++) {
      totalOneWay += haversineKm(
        allPoints[i].latitude,
        allPoints[i].longitude,
        allPoints[i + 1].latitude,
        allPoints[i + 1].longitude
      );
    }
    const oneWayKm = Math.max(1, Math.round(totalOneWay));
    return {
      roundTripKm: oneWayKm * 2,
      oneWayKm,
      coordinates: allPoints.map((p) => [p.latitude, p.longitude]),
    };
  }
}

export function buildWhatsAppUrl(phone: string, tripTitle: string): string {
  const digits = phone.replace(/\D/g, '');
  const fullNumber = digits.startsWith('55') ? digits : `55${digits}`;
  const text = encodeURIComponent(
    `Olá! Vi sua viagem "${tripTitle}" no app Riders Free e gostaria de tirar algumas dúvidas.`
  );
  return `https://wa.me/${fullNumber}?text=${text}`;
}
