import { describe, expect, it } from 'vitest';
import type { ComputedTrip } from '../types';
import { analyzeSpeedEfficiency } from './speedAnalytics';

function makeTrip(overrides: Partial<ComputedTrip>): ComputedTrip {
  const distanceKm = overrides.distanceKm ?? 12;
  const eff = overrides.avgEfficiencyKmPerKwh !== undefined ? overrides.avgEfficiencyKmPerKwh : 7.5;
  const petrolLitres = distanceKm / 17;
  const petrolCost = petrolLitres * 104;
  return {
    id: overrides.id ?? Math.random().toString(36).slice(2),
    tripName: 'Undefined',
    startDate: '2026-11-01',
    startTime: '09:00:00',
    endDate: '2026-11-01',
    endTime: '09:25:00',
    startLocation: 'Chicalim, Vasco Da Gama, Goa. 7 m from Shop, Pin-403711 (India)',
    endLocation: 'Verna Industrial Estate, Verna, Goa. 60 m from Park, Pin-403722 (India)',
    distanceKm,
    travelTime: '00:25:00',
    maxSpeedKmh: 65,
    avgSpeedKmh: 30,
    avgEfficiencyKmPerKwh: eff,
    drivingScore: 90,
    batteryUsedPct: 3,
    importedAt: '2026-11-01T00:00:00.000Z',
    petrolLitres,
    petrolPriceUsed: 104,
    petrolPriceSource: 'exact',
    petrolCost,
    evEnergyKwh: eff ? distanceKm / eff : null,
    evCost: 0,
    netSavings: petrolCost,
    ...overrides,
  };
}

describe('analyzeSpeedEfficiency', () => {
  it('buckets trips by Avg. Speed, calculates weighted efficiency, and identifies sweet spot', () => {
    const trips: ComputedTrip[] = [
      // Crawl (0-20 km/h): 3 trips -> 6.0 km/kWh
      makeTrip({ id: 'c1', distanceKm: 10, avgSpeedKmh: 15, avgEfficiencyKmPerKwh: 6.0 }),
      makeTrip({ id: 'c2', distanceKm: 10, avgSpeedKmh: 18, avgEfficiencyKmPerKwh: 6.0 }),
      makeTrip({ id: 'c3', distanceKm: 10, avgSpeedKmh: 12, avgEfficiencyKmPerKwh: 6.0 }),
      // Cruising (30-40 km/h): 3 trips -> weighted (30+30+10)/(30/9 + 30/9 + 10/6) = 70 / 8.3333 = 8.40
      makeTrip({ id: 'r1', distanceKm: 30, avgSpeedKmh: 34, avgEfficiencyKmPerKwh: 9.0 }),
      makeTrip({ id: 'r2', distanceKm: 30, avgSpeedKmh: 36, avgEfficiencyKmPerKwh: 9.0 }),
      makeTrip({ id: 'r3', distanceKm: 10, avgSpeedKmh: 31, avgEfficiencyKmPerKwh: 6.0 }),
      // Excluded short trip (<1 km)
      makeTrip({ id: 's1', distanceKm: 0.3, avgSpeedKmh: 8, avgEfficiencyKmPerKwh: 1.5 }),
      // Excluded blank efficiency
      makeTrip({ id: 'n1', distanceKm: 5, avgSpeedKmh: 25, avgEfficiencyKmPerKwh: null }),
    ];

    const res = analyzeSpeedEfficiency(trips, { mode: 'avg', minDistanceKm: 1, electricityRatePerKwh: 8 });
    expect(res.eligibleTripCount).toBe(6);
    expect(res.excludedTripCount).toBe(2);
    expect(res.sweetSpotBand?.key).toBe('avg-30-40');
    expect(res.sweetSpotBand?.weightedEfficiencyKmPerKwh).toBeCloseTo(8.4, 2);
    expect(res.sweetSpotBand?.costPerKm).toBeCloseTo(8 / 8.4, 3);
    expect(res.worstBand?.key).toBe('avg-0-20');
    expect(res.sweetSpotAdvantagePct).toBeCloseTo(40.0, 1);
    expect(res.bestTrips[0].avgEfficiencyKmPerKwh).toBe(9.0);
    expect(res.worstTrips[0].avgEfficiencyKmPerKwh).toBe(6.0);
  });

  it('supports Max. Speed mode and minDistanceKm >= 5 filter', () => {
    const trips: ComputedTrip[] = [
      makeTrip({ id: 'm1', distanceKm: 3.5, maxSpeedKmh: 45, avgEfficiencyKmPerKwh: 14.0 }),
      makeTrip({ id: 'm2', distanceKm: 20, maxSpeedKmh: 62, avgEfficiencyKmPerKwh: 8.5 }),
      makeTrip({ id: 'm3', distanceKm: 20, maxSpeedKmh: 64, avgEfficiencyKmPerKwh: 8.5 }),
      makeTrip({ id: 'm4', distanceKm: 20, maxSpeedKmh: 60, avgEfficiencyKmPerKwh: 8.5 }),
      makeTrip({ id: 'm5', distanceKm: 40, maxSpeedKmh: 90, avgEfficiencyKmPerKwh: 7.0 }),
    ];

    const res = analyzeSpeedEfficiency(trips, { mode: 'max', minDistanceKm: 5 });
    expect(res.eligibleTripCount).toBe(4);
    expect(res.excludedTripCount).toBe(1);
    expect(res.sweetSpotBand?.key).toBe('max-50-70');
    expect(res.bestTrips[0].distanceKm).toBe(20);
  });

  it('does not pick a sweet spot when no band has at least 3 trips', () => {
    const trips: ComputedTrip[] = [
      makeTrip({ id: 'a', distanceKm: 10, avgSpeedKmh: 35, avgEfficiencyKmPerKwh: 9.0 }),
      makeTrip({ id: 'b', distanceKm: 10, avgSpeedKmh: 15, avgEfficiencyKmPerKwh: 6.0 }),
    ];
    const res = analyzeSpeedEfficiency(trips, { mode: 'avg', minDistanceKm: 1 });
    expect(res.sweetSpotBand).toBeNull();
    expect(res.sweetSpotAdvantagePct).toBeNull();
  });
});
