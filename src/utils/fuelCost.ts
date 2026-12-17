import {
  BikeManualSpec,
  DEFAULT_ETHANOL_PRICE,
  DEFAULT_GASOLINE_PRICE,
  getBikeManualSpec,
} from '../data/motorcycleMaintenanceDb';
import { FuelPreferences, RiderProfile } from '../types/models';

export interface FuelEstimateResult {
  isElectric: boolean;
  isFlex: boolean;
  distanceKm: number;
  preferredFuel: 'gasoline' | 'ethanol';
  gasolineKmPerL: number;
  gasolinePrice: number;
  gasolineLiters: number;
  gasolineCost: number;
  ethanolKmPerL: number | null;
  ethanolPrice: number;
  ethanolLiters: number | null;
  ethanolCost: number | null;
  primaryCost: number;
  primaryLiters: number;
  primaryFuelLabel: string;
  tankLiters: number;
  estimatedRangeKm: number;
}

export function resolveFuelPreferences(
  user?: Pick<RiderProfile, 'bike_brand' | 'bike_model' | 'bike_cc' | 'bike_year'> | null,
  saved?: FuelPreferences | null
): {
  spec: BikeManualSpec;
  gasolineKmPerL: number;
  ethanolKmPerL: number | null;
  gasolinePrice: number;
  ethanolPrice: number;
  preferredFuel: 'gasoline' | 'ethanol';
  isFlex: boolean;
} {
  const spec = getBikeManualSpec(
    user?.bike_brand,
    user?.bike_model,
    user?.bike_cc,
    user?.bike_year
  );

  const gasolineKmPerL =
    saved?.gasolineKmPerL && saved.gasolineKmPerL > 0
      ? saved.gasolineKmPerL
      : spec.gasolineKmPerL || 28;

  const isFlex = saved?.isFlexOverride ?? spec.isFlex;

  const defaultEthanol =
    spec.ethanolKmPerL ?? Number((gasolineKmPerL * 0.7).toFixed(1));

  const ethanolKmPerL = isFlex
    ? saved?.ethanolKmPerL && saved.ethanolKmPerL > 0
      ? saved.ethanolKmPerL
      : defaultEthanol
    : null;

  const gasolinePrice =
    saved?.gasolinePrice && saved.gasolinePrice > 0
      ? saved.gasolinePrice
      : DEFAULT_GASOLINE_PRICE;

  const ethanolPrice =
    saved?.ethanolPrice && saved.ethanolPrice > 0
      ? saved.ethanolPrice
      : DEFAULT_ETHANOL_PRICE;

  const preferredFuel: 'gasoline' | 'ethanol' =
    isFlex && saved?.preferredFuel === 'ethanol' ? 'ethanol' : 'gasoline';

  return {
    spec,
    gasolineKmPerL,
    ethanolKmPerL,
    gasolinePrice,
    ethanolPrice,
    preferredFuel,
    isFlex,
  };
}

export function estimateTripFuelCost(
  distanceKm: number,
  user?: Pick<RiderProfile, 'bike_brand' | 'bike_model' | 'bike_cc' | 'bike_year'> | null,
  saved?: FuelPreferences | null
): FuelEstimateResult {
  const resolved = resolveFuelPreferences(user, saved);
  const safeKm = Math.max(0, Number(distanceKm) || 0);

  if (resolved.spec.coolingType === 'electric') {
    return {
      isElectric: true,
      isFlex: false,
      distanceKm: safeKm,
      preferredFuel: 'gasoline',
      gasolineKmPerL: 0,
      gasolinePrice: resolved.gasolinePrice,
      gasolineLiters: 0,
      gasolineCost: 0,
      ethanolKmPerL: null,
      ethanolPrice: resolved.ethanolPrice,
      ethanolLiters: null,
      ethanolCost: null,
      primaryCost: 0,
      primaryLiters: 0,
      primaryFuelLabel: 'Elétrica',
      tankLiters: 0,
      estimatedRangeKm: 0,
    };
  }

  const gasolineLiters =
    resolved.gasolineKmPerL > 0 ? safeKm / resolved.gasolineKmPerL : 0;
  const gasolineCost = gasolineLiters * resolved.gasolinePrice;

  const ethanolLiters =
    resolved.isFlex && resolved.ethanolKmPerL && resolved.ethanolKmPerL > 0
      ? safeKm / resolved.ethanolKmPerL
      : null;
  const ethanolCost =
    ethanolLiters !== null ? ethanolLiters * resolved.ethanolPrice : null;

  const useEthanol =
    resolved.preferredFuel === 'ethanol' &&
    ethanolCost !== null &&
    ethanolLiters !== null;

  const activeKmPerL =
    useEthanol && resolved.ethanolKmPerL
      ? resolved.ethanolKmPerL
      : resolved.gasolineKmPerL;

  return {
    isElectric: false,
    isFlex: resolved.isFlex,
    distanceKm: safeKm,
    preferredFuel: resolved.preferredFuel,
    gasolineKmPerL: resolved.gasolineKmPerL,
    gasolinePrice: resolved.gasolinePrice,
    gasolineLiters,
    gasolineCost,
    ethanolKmPerL: resolved.ethanolKmPerL,
    ethanolPrice: resolved.ethanolPrice,
    ethanolLiters,
    ethanolCost,
    primaryCost: useEthanol ? ethanolCost : gasolineCost,
    primaryLiters: useEthanol ? ethanolLiters : gasolineLiters,
    primaryFuelLabel: useEthanol ? 'Etanol' : 'Gasolina',
    tankLiters: resolved.spec.tankLiters,
    estimatedRangeKm: Math.round(resolved.spec.tankLiters * activeKmPerL),
  };
}
