import type { ComputedTrip } from '../types';

export type SpeedMetricMode = 'avg' | 'max';

export interface SpeedBandDefinition {
  key: string;
  label: string;
  shortLabel: string;
  min: number;
  max: number;
}

export interface SpeedBandStats extends SpeedBandDefinition {
  tripCount: number;
  totalDistanceKm: number;
  totalEvEnergyKwh: number;
  weightedEfficiencyKmPerKwh: number | null;
  costPerKm: number | null;
  deltaVsWorstPct: number | null;
  isSweetSpot: boolean;
  trips: ComputedTrip[];
}

export interface SpeedAnalyticsResult {
  mode: SpeedMetricMode;
  minDistanceKm: number;
  eligibleTripCount: number;
  excludedTripCount: number;
  bands: SpeedBandStats[];
  sweetSpotBand: SpeedBandStats | null;
  worstBand: SpeedBandStats | null;
  sweetSpotAdvantagePct: number | null;
  bestTrips: ComputedTrip[];
  worstTrips: ComputedTrip[];
}

export const AVG_SPEED_BANDS: SpeedBandDefinition[] = [
  { key: 'avg-0-20', label: '0–20 km/h (Crawl)', shortLabel: '0–20', min: 0, max: 20 },
  { key: 'avg-20-30', label: '20–30 km/h (City)', shortLabel: '20–30', min: 20, max: 30 },
  { key: 'avg-30-40', label: '30–40 km/h (Cruising)', shortLabel: '30–40', min: 30, max: 40 },
  { key: 'avg-40-plus', label: '40+ km/h (Highway)', shortLabel: '40+', min: 40, max: Infinity },
];

export const MAX_SPEED_BANDS: SpeedBandDefinition[] = [
  { key: 'max-0-50', label: '<50 km/h (Calm)', shortLabel: '<50', min: 0, max: 50 },
  { key: 'max-50-70', label: '50–70 km/h (Moderate)', shortLabel: '50–70', min: 50, max: 70 },
  { key: 'max-70-85', label: '70–85 km/h (Fast)', shortLabel: '70–85', min: 70, max: 85 },
  { key: 'max-85-plus', label: '85+ km/h (Express)', shortLabel: '85+', min: 85, max: Infinity },
];

const MIN_TRIPS_FOR_SWEET_SPOT = 3;

export function analyzeSpeedEfficiency(
  trips: ComputedTrip[],
  options?: {
    mode?: SpeedMetricMode;
    minDistanceKm?: number;
    electricityRatePerKwh?: number;
    minTripsForSweetSpot?: number;
  }
): SpeedAnalyticsResult {
  const mode: SpeedMetricMode = options?.mode ?? 'avg';
  const minDistanceKm = options?.minDistanceKm ?? 1;
  const elecRate = options?.electricityRatePerKwh ?? 0;
  const minTripsForSweetSpot = options?.minTripsForSweetSpot ?? MIN_TRIPS_FOR_SWEET_SPOT;

  const definitions = mode === 'avg' ? AVG_SPEED_BANDS : MAX_SPEED_BANDS;
  const buckets = definitions.map((def) => ({
    def,
    trips: [] as ComputedTrip[],
    totalDistanceKm: 0,
    totalEvEnergyKwh: 0,
  }));

  const eligibleTrips: ComputedTrip[] = [];
  let excludedTripCount = 0;

  for (const trip of trips) {
    const speed = mode === 'avg' ? trip.avgSpeedKmh : trip.maxSpeedKmh;
    const eff = trip.avgEfficiencyKmPerKwh;
    if (
      trip.distanceKm < minDistanceKm ||
      eff === null ||
      !Number.isFinite(eff) ||
      eff <= 0 ||
      speed === null ||
      !Number.isFinite(speed) ||
      speed < 0
    ) {
      excludedTripCount += 1;
      continue;
    }

    const bucket = buckets.find((b) => speed >= b.def.min && speed < b.def.max);
    if (!bucket) {
      excludedTripCount += 1;
      continue;
    }

    eligibleTrips.push(trip);
    bucket.trips.push(trip);
    bucket.totalDistanceKm += trip.distanceKm;
    bucket.totalEvEnergyKwh += trip.distanceKm / eff;
  }

  const rawBands: SpeedBandStats[] = buckets.map((b) => {
    const weightedEfficiency =
      b.totalEvEnergyKwh > 0 ? b.totalDistanceKm / b.totalEvEnergyKwh : null;
    const costPerKm =
      weightedEfficiency !== null && weightedEfficiency > 0
        ? elecRate / weightedEfficiency
        : null;
    return {
      ...b.def,
      tripCount: b.trips.length,
      totalDistanceKm: b.totalDistanceKm,
      totalEvEnergyKwh: b.totalEvEnergyKwh,
      weightedEfficiencyKmPerKwh: weightedEfficiency,
      costPerKm,
      deltaVsWorstPct: null,
      isSweetSpot: false,
      trips: [...b.trips].sort(
        (a, bTrip) => (bTrip.avgEfficiencyKmPerKwh ?? 0) - (a.avgEfficiencyKmPerKwh ?? 0)
      ),
    };
  });

  // Require minimum trip count for the sweet-spot badge (fallback to any non-empty band only if none qualify? No—keep null to avoid 1-trip flukes)
  const qualifiedBands = rawBands.filter(
    (b) => b.tripCount >= minTripsForSweetSpot && b.weightedEfficiencyKmPerKwh !== null
  );
  const nonEmptyBands = rawBands.filter((b) => b.weightedEfficiencyKmPerKwh !== null);

  let sweetSpotBand: SpeedBandStats | null = null;
  if (qualifiedBands.length > 0) {
    sweetSpotBand = qualifiedBands.reduce((best, cur) =>
      (cur.weightedEfficiencyKmPerKwh ?? 0) > (best.weightedEfficiencyKmPerKwh ?? 0) ? cur : best
    );
  }

  const worstPool = qualifiedBands.length >= 2 ? qualifiedBands : nonEmptyBands;
  let worstBand: SpeedBandStats | null = null;
  if (worstPool.length >= 2) {
    worstBand = worstPool.reduce((worst, cur) =>
      (cur.weightedEfficiencyKmPerKwh ?? Infinity) < (worst.weightedEfficiencyKmPerKwh ?? Infinity)
        ? cur
        : worst
    );
  }

  const worstEff = worstBand?.weightedEfficiencyKmPerKwh ?? null;
  const bands = rawBands.map((b) => {
    const isSweetSpot = sweetSpotBand !== null && b.key === sweetSpotBand.key;
    let deltaVsWorstPct: number | null = null;
    if (worstEff !== null && worstEff > 0 && b.weightedEfficiencyKmPerKwh !== null) {
      deltaVsWorstPct = Math.round(((b.weightedEfficiencyKmPerKwh - worstEff) / worstEff) * 1000) / 10;
    }
    return { ...b, isSweetSpot, deltaVsWorstPct };
  });

  const finalSweetSpot = bands.find((b) => b.isSweetSpot) ?? null;
  const finalWorst = worstBand ? (bands.find((b) => b.key === worstBand.key) ?? null) : null;
  const sweetSpotAdvantagePct =
    finalSweetSpot && finalWorst && finalSweetSpot.key !== finalWorst.key
      ? finalSweetSpot.deltaVsWorstPct
      : null;

  const sortedByEffDesc = [...eligibleTrips].sort(
    (a, b) => (b.avgEfficiencyKmPerKwh ?? 0) - (a.avgEfficiencyKmPerKwh ?? 0)
  );
  const bestTrips = sortedByEffDesc.slice(0, 3);
  const worstTrips = [...sortedByEffDesc].reverse().slice(0, 3);

  return {
    mode,
    minDistanceKm,
    eligibleTripCount: eligibleTrips.length,
    excludedTripCount,
    bands,
    sweetSpotBand: finalSweetSpot,
    worstBand: finalWorst,
    sweetSpotAdvantagePct,
    bestTrips,
    worstTrips,
  };
}
