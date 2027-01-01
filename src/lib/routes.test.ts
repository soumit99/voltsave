import { describe, expect, it } from 'vitest';
import type { ComputedTrip } from '../types';
import {
  buildEndpoint,
  clusterTripsIntoRoutes,
  extractPinCode,
  formatDurationMinutes,
  parseDurationMinutes,
} from './routes';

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
    startLocation:
      'Sai Kunj, Holy Cross Colony, Chicalim, Vasco Da Gama, Goa. 7 m from Shop, Pin-403711 (India)',
    endLocation:
      'ICAR Research Complex, Verna Industrial Estate, Verna, Goa. 68 m from Office, Pin-403722 (India)',
    distanceKm,
    travelTime: '00:25:00',
    maxSpeedKmh: 70,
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

describe('route clustering utilities', () => {
  it('extracts PIN codes and builds stable endpoint keys', () => {
    expect(
      extractPinCode('Chicalim, Vasco Da Gama, Goa. 39 m from Foods, Pin-403711 (India)')
    ).toBe('403711');
    expect(extractPinCode('No pin here, Margao, Goa')).toBeNull();

    const ep = buildEndpoint('No pin here, Margao, Goa');
    expect(ep.pin).toBeNull();
    expect(ep.key).toMatch(/^LOC:/);
  });

  it('parses and formats durations cleanly', () => {
    expect(parseDurationMinutes('00:24:30')).toBeCloseTo(24.5, 2);
    expect(parseDurationMinutes('01:30:00')).toBe(90);
    expect(parseDurationMinutes('')).toBeNull();

    expect(formatDurationMinutes(24.4)).toBe('24 min');
    expect(formatDurationMinutes(60)).toBe('1h');
    expect(formatDurationMinutes(95)).toBe('1h 35m');
    expect(formatDurationMinutes(null)).toBe('—');
  });

  it('clusters outbound/return trips bidirectionally, separates local loops, and filters <1 km', () => {
    const chicalim =
      'Block A, Chicalim, Vasco Da Gama, Goa. 12 m from Store, Pin-403711 (India)';
    const verna =
      'Phase 2D, Verna Industrial Estate, Verna, Goa. 60 m from Park, Pin-403722 (India)';
    const canacona =
      'Bhatpal, Canacona, Kushavati District, Goa. 150 m from Hill, Pin-403702 (India)';
    const chauri =
      'Bazaar, Chauri, Canacona, Goa. 15 m from Mart, Pin-403702 (India)';

    const trips: ComputedTrip[] = [
      // 3 outbound (403711 -> 403722) at 7.0 km/kWh
      makeTrip({ id: '1', startDate: '2026-10-25', startLocation: chicalim, endLocation: verna, distanceKm: 14, avgEfficiencyKmPerKwh: 7.0 }),
      makeTrip({ id: '2', startDate: '2026-11-05', startLocation: chicalim, endLocation: verna, distanceKm: 14, avgEfficiencyKmPerKwh: 7.0 }),
      makeTrip({ id: '3', startDate: '2026-11-15', startLocation: chicalim, endLocation: verna, distanceKm: 14, avgEfficiencyKmPerKwh: 7.0 }),
      // 3 return (403722 -> 403711) at 8.0 km/kWh
      makeTrip({ id: '4', startDate: '2026-10-25', startTime: '18:00:00', startLocation: verna, endLocation: chicalim, distanceKm: 16, avgEfficiencyKmPerKwh: 8.0 }),
      makeTrip({ id: '5', startDate: '2026-11-05', startTime: '18:00:00', startLocation: verna, endLocation: chicalim, distanceKm: 16, avgEfficiencyKmPerKwh: 8.0 }),
      makeTrip({ id: '6', startDate: '2026-11-24', startTime: '18:00:00', startLocation: verna, endLocation: chicalim, distanceKm: 16, avgEfficiencyKmPerKwh: 8.0 }),
      // Same-PIN local loop (403702 -> 403702)
      makeTrip({ id: '7', startLocation: canacona, endLocation: chauri, distanceKm: 4.5, avgEfficiencyKmPerKwh: 6.5 }),
      // Short parking move (<1 km) — should be hidden by default
      makeTrip({ id: '8', startLocation: chicalim, endLocation: chicalim, distanceKm: 0.2, avgEfficiencyKmPerKwh: 2.0 }),
    ];

    const res = clusterTripsIntoRoutes(trips, { minDistanceKm: 1 });
    expect(res.hiddenShortTripsCount).toBe(1);
    expect(res.routes).toHaveLength(1);
    expect(res.localRoutes).toHaveLength(1);
    expect(res.spanDays).toBe(31);

    const commute = res.routes[0];
    expect(commute.routeKey).toBe('PIN:403711__PIN:403722');
    expect(commute.tripCount).toBe(6);
    expect(commute.outbound.tripCount).toBe(3);
    expect(commute.returnLeg.tripCount).toBe(3);
    expect(commute.outbound.avgEfficiencyKmPerKwh).toBeCloseTo(7.0, 2);
    expect(commute.returnLeg.avgEfficiencyKmPerKwh).toBeCloseTo(8.0, 2);
    expect(commute.moreEfficientLeg).toBe('return');
    expect(commute.efficiencyDeltaPct).toBeCloseTo(14.3, 1);
    expect(commute.isSmallSample).toBe(false);
    expect(commute.estimatedMonthlySavings).not.toBeNull();
    expect(commute.lastTripDate).toBe('2026-11-24');

    const local = res.localRoutes[0];
    expect(local.isLocalLoop).toBe(true);
    expect(local.tripCount).toBe(1);
    expect(local.moreEfficientLeg).toBeNull();
  });

  it('omits monthly projection when history spans fewer than 14 days', () => {
    const trips = [
      makeTrip({ id: 'a', startDate: '2026-11-01', distanceKm: 12 }),
      makeTrip({ id: 'b', startDate: '2026-11-05', distanceKm: 12 }),
    ];
    const res = clusterTripsIntoRoutes(trips);
    expect(res.routes[0].estimatedMonthlySavings).toBeNull();
    expect(res.routes[0].isSmallSample).toBe(true);
  });
});
