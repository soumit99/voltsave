import type { AppSettings, ComputedTrip, FuelPriceEntry, TripRecord } from '../types';

export interface PeriodSummary {
  key: string;
  label: string;
  distanceKm: number;
  tripCount: number;
  petrolLitres: number;
  petrolCost: number;
  evEnergyKwh: number;
  evCost: number;
  netSavings: number;
}

export interface OverallSummary {
  tripCount: number;
  totalDistanceKm: number;
  totalPetrolLitres: number;
  totalPetrolCost: number;
  totalEvEnergyKwh: number;
  totalEvCost: number;
  totalNetSavings: number;
  avgPetrolPriceUsed: number;
  costPerKmPetrol: number;
  costPerKmEv: number;
  savingsPerKm: number;
  avgEvEfficiency: number | null;
  firstDate: string | null;
  lastDate: string | null;
}

/**
 * Resolves the petrol price for a given YYYY-MM-DD date:
 * 1. Exact match in fuelPrices
 * 2. Most recent historical price on or before that date
 * 3. Default petrol price from settings
 */
export function resolvePetrolPrice(
  date: string,
  sortedPricesAsc: FuelPriceEntry[],
  defaultPrice: number
): { price: number; source: 'exact' | 'historical' | 'default' } {
  if (sortedPricesAsc.length === 0) {
    return { price: defaultPrice, source: 'default' };
  }

  let latestOnOrBefore: FuelPriceEntry | null = null;
  for (const entry of sortedPricesAsc) {
    if (entry.date === date) {
      return { price: entry.pricePerLitre, source: 'exact' };
    }
    if (entry.date < date) {
      latestOnOrBefore = entry;
    } else {
      break;
    }
  }

  if (latestOnOrBefore) {
    return { price: latestOnOrBefore.pricePerLitre, source: 'historical' };
  }

  return { price: defaultPrice, source: 'default' };
}

export function computeWeightedAvgEfficiency(trips: TripRecord[]): number | null {
  let distSum = 0;
  let kwhSum = 0;
  for (const t of trips) {
    if (t.avgEfficiencyKmPerKwh && t.avgEfficiencyKmPerKwh > 0 && t.distanceKm > 0) {
      distSum += t.distanceKm;
      kwhSum += t.distanceKm / t.avgEfficiencyKmPerKwh;
    }
  }
  if (kwhSum <= 0) return null;
  return distSum / kwhSum;
}

export function computeTrips(
  trips: TripRecord[],
  fuelPrices: FuelPriceEntry[],
  settings: AppSettings
): ComputedTrip[] {
  const sortedPricesAsc = [...fuelPrices].sort((a, b) => a.date.localeCompare(b.date));
  const mileage = settings.petrolMileageKmpl > 0 ? settings.petrolMileageKmpl : 17;
  const elecRate = settings.electricityRatePerKwh >= 0 ? settings.electricityRatePerKwh : 0;
  const fallbackEff = computeWeightedAvgEfficiency(trips);

  return trips.map((trip) => {
    const { price: petrolPriceUsed, source: petrolPriceSource } = resolvePetrolPrice(
      trip.startDate,
      sortedPricesAsc,
      settings.defaultPetrolPrice
    );

    const petrolLitres = trip.distanceKm / mileage;
    const petrolCost = petrolLitres * petrolPriceUsed;

    const effectiveEff =
      trip.avgEfficiencyKmPerKwh && trip.avgEfficiencyKmPerKwh > 0
        ? trip.avgEfficiencyKmPerKwh
        : fallbackEff;

    const evEnergyKwh =
      effectiveEff && effectiveEff > 0 ? trip.distanceKm / effectiveEff : null;
    const evCost = evEnergyKwh !== null ? evEnergyKwh * elecRate : 0;
    const netSavings = petrolCost - evCost;

    return {
      ...trip,
      petrolLitres,
      petrolPriceUsed,
      petrolPriceSource,
      petrolCost,
      evEnergyKwh,
      evCost,
      netSavings,
    };
  });
}

export function summarizeComputedTrips(computed: ComputedTrip[]): OverallSummary {
  let totalDistanceKm = 0;
  let totalPetrolLitres = 0;
  let totalPetrolCost = 0;
  let totalEvEnergyKwh = 0;
  let totalEvCost = 0;
  let totalNetSavings = 0;
  let firstDate: string | null = null;
  let lastDate: string | null = null;

  for (const t of computed) {
    totalDistanceKm += t.distanceKm;
    totalPetrolLitres += t.petrolLitres;
    totalPetrolCost += t.petrolCost;
    totalEvEnergyKwh += t.evEnergyKwh ?? 0;
    totalEvCost += t.evCost;
    totalNetSavings += t.netSavings;

    if (!firstDate || t.startDate < firstDate) firstDate = t.startDate;
    if (!lastDate || t.startDate > lastDate) lastDate = t.startDate;
  }

  const avgPetrolPriceUsed = totalPetrolLitres > 0 ? totalPetrolCost / totalPetrolLitres : 0;
  const costPerKmPetrol = totalDistanceKm > 0 ? totalPetrolCost / totalDistanceKm : 0;
  const costPerKmEv = totalDistanceKm > 0 ? totalEvCost / totalDistanceKm : 0;
  const savingsPerKm = totalDistanceKm > 0 ? totalNetSavings / totalDistanceKm : 0;
  const avgEvEfficiency = computeWeightedAvgEfficiency(computed);

  return {
    tripCount: computed.length,
    totalDistanceKm,
    totalPetrolLitres,
    totalPetrolCost,
    totalEvEnergyKwh,
    totalEvCost,
    totalNetSavings,
    avgPetrolPriceUsed,
    costPerKmPetrol,
    costPerKmEv,
    savingsPerKm,
    avgEvEfficiency,
    firstDate,
    lastDate,
  };
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const d = new Date(Date.UTC(y, m - 1, 1));
  return d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
}

function getIsoWeekStart(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() - day + 1);
  return dt.toISOString().slice(0, 10);
}

function formatShortDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function groupTripsByPeriod(
  computed: ComputedTrip[],
  period: 'weekly' | 'monthly'
): PeriodSummary[] {
  const map = new Map<string, PeriodSummary>();

  for (const t of computed) {
    const key = period === 'monthly' ? t.startDate.slice(0, 7) : getIsoWeekStart(t.startDate);
    let bucket = map.get(key);
    if (!bucket) {
      bucket = {
        key,
        label: period === 'monthly' ? formatMonthLabel(key) : formatShortDate(key),
        distanceKm: 0,
        tripCount: 0,
        petrolLitres: 0,
        petrolCost: 0,
        evEnergyKwh: 0,
        evCost: 0,
        netSavings: 0,
      };
      map.set(key, bucket);
    }
    bucket.distanceKm += t.distanceKm;
    bucket.tripCount += 1;
    bucket.petrolLitres += t.petrolLitres;
    bucket.petrolCost += t.petrolCost;
    bucket.evEnergyKwh += t.evEnergyKwh ?? 0;
    bucket.evCost += t.evCost;
    bucket.netSavings += t.netSavings;
  }

  return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
}
