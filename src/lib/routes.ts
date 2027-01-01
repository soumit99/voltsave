import { shortenLocation } from './formatters';
import type { ComputedTrip } from '../types';

export interface RouteEndpoint {
  key: string;
  pin: string | null;
  label: string;
}

export interface RouteLegMetrics {
  tripCount: number;
  totalDistanceKm: number;
  totalPetrolLitres: number;
  totalPetrolCost: number;
  totalEvCost: number;
  totalNetSavings: number;
  totalEvEnergyKwh: number;
  avgEfficiencyKmPerKwh: number | null;
  avgSpeedKmh: number | null;
  avgDurationMinutes: number | null;
  avgDrivingScore: number | null;
}

export interface RouteCluster {
  routeKey: string;
  isLocalLoop: boolean;
  endpointA: RouteEndpoint;
  endpointB: RouteEndpoint;
  tripCount: number;
  totalDistanceKm: number;
  totalPetrolLitres: number;
  totalPetrolCost: number;
  totalEvCost: number;
  totalNetSavings: number;
  avgEfficiencyKmPerKwh: number | null;
  estimatedMonthlySavings: number | null;
  outbound: RouteLegMetrics;
  returnLeg: RouteLegMetrics;
  efficiencyDeltaPct: number | null;
  moreEfficientLeg: 'outbound' | 'return' | 'equal' | null;
  isSmallSample: boolean;
  lastTripDate: string;
  trips: ComputedTrip[];
}

export interface RouteClusterResult {
  routes: RouteCluster[];
  localRoutes: RouteCluster[];
  hiddenShortTripsCount: number;
  spanDays: number;
  totalClusteredTrips: number;
}

export function extractPinCode(rawLocation: string): string | null {
  const match = rawLocation.match(/Pin[-\s]*(\d{6})/i);
  return match ? match[1] : null;
}

export function buildEndpoint(rawLocation: string): RouteEndpoint {
  const trimmed = (rawLocation ?? '').trim();
  const pin = extractPinCode(trimmed);
  const label = shortenLocation(trimmed);
  const key = pin ? `PIN:${pin}` : `LOC:${label.toLowerCase()}`;
  return { key, pin, label };
}

export function parseDurationMinutes(travelTime: string): number | null {
  if (!travelTime) return null;
  const parts = travelTime.trim().split(':').map(Number);
  if (parts.length < 2 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return null;
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] * 60 + parts[1] + parts[2] / 60;
}

export function formatDurationMinutes(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes) || minutes <= 0) return '—';
  const rounded = Math.round(minutes);
  if (rounded < 60) return `${rounded} min`;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function computeLegMetrics(trips: ComputedTrip[]): RouteLegMetrics {
  let totalDistanceKm = 0;
  let totalPetrolLitres = 0;
  let totalPetrolCost = 0;
  let totalEvCost = 0;
  let totalNetSavings = 0;
  let totalEvEnergyKwh = 0;

  let effDistSum = 0;
  let effKwhSum = 0;

  let speedSum = 0;
  let speedCount = 0;

  let durSum = 0;
  let durCount = 0;

  let scoreSum = 0;
  let scoreCount = 0;

  for (const t of trips) {
    totalDistanceKm += t.distanceKm;
    totalPetrolLitres += t.petrolLitres;
    totalPetrolCost += t.petrolCost;
    totalEvCost += t.evCost;
    totalNetSavings += t.netSavings;
    totalEvEnergyKwh += t.evEnergyKwh ?? 0;

    if (t.avgEfficiencyKmPerKwh && t.avgEfficiencyKmPerKwh > 0 && t.distanceKm > 0) {
      effDistSum += t.distanceKm;
      effKwhSum += t.distanceKm / t.avgEfficiencyKmPerKwh;
    }

    if (t.avgSpeedKmh !== null && t.avgSpeedKmh > 0) {
      speedSum += t.avgSpeedKmh;
      speedCount += 1;
    }

    const dur = parseDurationMinutes(t.travelTime);
    if (dur !== null && dur > 0) {
      durSum += dur;
      durCount += 1;
    }

    if (t.drivingScore !== null && Number.isFinite(t.drivingScore)) {
      scoreSum += t.drivingScore;
      scoreCount += 1;
    }
  }

  return {
    tripCount: trips.length,
    totalDistanceKm,
    totalPetrolLitres,
    totalPetrolCost,
    totalEvCost,
    totalNetSavings,
    totalEvEnergyKwh,
    avgEfficiencyKmPerKwh: effKwhSum > 0 ? effDistSum / effKwhSum : null,
    avgSpeedKmh: speedCount > 0 ? speedSum / speedCount : null,
    avgDurationMinutes: durCount > 0 ? durSum / durCount : null,
    avgDrivingScore: scoreCount > 0 ? scoreSum / scoreCount : null,
  };
}

function computeSpanDays(trips: ComputedTrip[]): number {
  if (trips.length === 0) return 0;
  let min = trips[0].startDate;
  let max = trips[0].startDate;
  for (const t of trips) {
    if (t.startDate < min) min = t.startDate;
    if (t.startDate > max) max = t.startDate;
  }
  const minMs = Date.parse(`${min}T00:00:00Z`);
  const maxMs = Date.parse(`${max}T00:00:00Z`);
  if (!Number.isFinite(minMs) || !Number.isFinite(maxMs)) return 0;
  return Math.max(1, Math.round((maxMs - minMs) / 86400000) + 1);
}

function pickMostFrequentLabel(counts: Map<string, number>, fallback: string): string {
  let bestLabel = fallback;
  let bestCount = -1;
  for (const [label, count] of counts.entries()) {
    if (count > bestCount) {
      bestLabel = label;
      bestCount = count;
    }
  }
  return bestLabel;
}

interface RawBucket {
  routeKey: string;
  isLocalLoop: boolean;
  keyA: string;
  pinA: string | null;
  labelsA: Map<string, number>;
  keyB: string;
  pinB: string | null;
  labelsB: Map<string, number>;
  outboundTrips: ComputedTrip[];
  returnTrips: ComputedTrip[];
}

export function clusterTripsIntoRoutes(
  trips: ComputedTrip[],
  options?: { minDistanceKm?: number }
): RouteClusterResult {
  const minDistanceKm = options?.minDistanceKm ?? 1;
  const spanDays = computeSpanDays(trips);

  const buckets = new Map<string, RawBucket>();
  let hiddenShortTripsCount = 0;

  for (const trip of trips) {
    if (trip.distanceKm < minDistanceKm) {
      hiddenShortTripsCount += 1;
      continue;
    }

    const start = buildEndpoint(trip.startLocation);
    const end = buildEndpoint(trip.endLocation);
    const isLocalLoop = start.key === end.key;

    const [keyA, keyB] = isLocalLoop
      ? [start.key, end.key]
      : [start.key, end.key].sort();
    const routeKey = `${keyA}__${keyB}`;
    const isOutbound = isLocalLoop || start.key === keyA;

    let bucket = buckets.get(routeKey);
    if (!bucket) {
      bucket = {
        routeKey,
        isLocalLoop,
        keyA,
        pinA: isOutbound ? start.pin : end.pin,
        labelsA: new Map(),
        keyB,
        pinB: isOutbound ? end.pin : start.pin,
        labelsB: new Map(),
        outboundTrips: [],
        returnTrips: [],
      };
      buckets.set(routeKey, bucket);
    }

    const aLabel = isOutbound ? start.label : end.label;
    const bLabel = isOutbound ? end.label : start.label;
    bucket.labelsA.set(aLabel, (bucket.labelsA.get(aLabel) ?? 0) + 1);
    bucket.labelsB.set(bLabel, (bucket.labelsB.get(bLabel) ?? 0) + 1);

    if (isOutbound) {
      bucket.outboundTrips.push(trip);
    } else {
      bucket.returnTrips.push(trip);
    }
  }

  const routes: RouteCluster[] = [];
  const localRoutes: RouteCluster[] = [];

  for (const bucket of buckets.values()) {
    const allTrips = [...bucket.outboundTrips, ...bucket.returnTrips].sort((a, b) =>
      `${b.startDate}T${b.startTime}`.localeCompare(`${a.startDate}T${a.startTime}`)
    );
    const combined = computeLegMetrics(allTrips);
    const outbound = computeLegMetrics(bucket.outboundTrips);
    const returnLeg = computeLegMetrics(bucket.returnTrips);

    let efficiencyDeltaPct: number | null = null;
    let moreEfficientLeg: 'outbound' | 'return' | 'equal' | null = null;

    if (
      !bucket.isLocalLoop &&
      outbound.avgEfficiencyKmPerKwh !== null &&
      returnLeg.avgEfficiencyKmPerKwh !== null
    ) {
      const a = outbound.avgEfficiencyKmPerKwh;
      const b = returnLeg.avgEfficiencyKmPerKwh;
      const minEff = Math.min(a, b);
      const diffPct = minEff > 0 ? ((Math.abs(a - b) / minEff) * 100) : 0;
      if (diffPct < 0.5) {
        efficiencyDeltaPct = 0;
        moreEfficientLeg = 'equal';
      } else {
        efficiencyDeltaPct = Math.round(diffPct * 10) / 10;
        moreEfficientLeg = a > b ? 'outbound' : 'return';
      }
    }

    // Only project monthly savings when there's at least 14 days of history
    const estimatedMonthlySavings =
      spanDays >= 14 ? (combined.totalNetSavings / spanDays) * 30 : null;

    const cluster: RouteCluster = {
      routeKey: bucket.routeKey,
      isLocalLoop: bucket.isLocalLoop,
      endpointA: {
        key: bucket.keyA,
        pin: bucket.pinA,
        label: pickMostFrequentLabel(bucket.labelsA, bucket.pinA ?? 'Unknown'),
      },
      endpointB: {
        key: bucket.keyB,
        pin: bucket.pinB,
        label: pickMostFrequentLabel(bucket.labelsB, bucket.pinB ?? 'Unknown'),
      },
      tripCount: allTrips.length,
      totalDistanceKm: combined.totalDistanceKm,
      totalPetrolLitres: combined.totalPetrolLitres,
      totalPetrolCost: combined.totalPetrolCost,
      totalEvCost: combined.totalEvCost,
      totalNetSavings: combined.totalNetSavings,
      avgEfficiencyKmPerKwh: combined.avgEfficiencyKmPerKwh,
      estimatedMonthlySavings,
      outbound,
      returnLeg,
      efficiencyDeltaPct,
      moreEfficientLeg,
      isSmallSample:
        !bucket.isLocalLoop && (outbound.tripCount < 3 || returnLeg.tripCount < 3),
      lastTripDate: allTrips[0]?.startDate ?? '',
      trips: allTrips,
    };

    if (bucket.isLocalLoop) {
      localRoutes.push(cluster);
    } else {
      routes.push(cluster);
    }
  }

  const byTripsThenSavings = (a: RouteCluster, b: RouteCluster) =>
    b.tripCount - a.tripCount || b.totalNetSavings - a.totalNetSavings;

  routes.sort(byTripsThenSavings);
  localRoutes.sort(byTripsThenSavings);

  return {
    routes,
    localRoutes,
    hiddenShortTripsCount,
    spanDays,
    totalClusteredTrips: trips.length - hiddenShortTripsCount,
  };
}
