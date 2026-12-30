import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../db';
import {
  computeTrips,
  groupTripsByPeriod,
  resolvePetrolPrice,
  summarizeComputedTrips,
} from './calculations';
import { normalizeDate, parseCsvText } from './parser';

const SAMPLE_CSV = [
  '"Username: Demo Owner",,,,,,,,,,,,,',
  '"Vehicle Model Name: e VITARA",,,,,,,,,,,,,',
  '"Registration Number: XX00AA0000",,,,,,,,,,,,,',
  '"Duration of data: 24/Oct/2026 - 24/Nov/2026",,,,,,,,,,,,,',
  '"",,,,,,,,,,,,,',
  '"Trip Name","Start Date","Start Time","End Date","End Time","Start Location","End Location","Distance Travelled(km)","Travel Time(hh:mm)","Max. Speed(km/h)","Avg. Speed(km/h)","Average Efficiency (km/kWh)","Driving Score","Battery Used (%)"',
  '"Undefined","24/Nov/2026","13:13:53","24/Nov/2026","13:38:31","Origin A, Goa","Dest B, Goa",12.36,"00:24:38",74,30.1,7.3,"93",3',
  '"Undefined","24/Nov/2026","08:16:00","24/Nov/2026","10:16:36","Origin C, Goa","Origin A, Goa",66.26,"02:00:36",74,32.96,7.68,"77",17',
  '"Undefined","20/Nov/2026","15:04:10","20/Nov/2026","15:08:14","Origin D, Goa","Origin D, Goa",0.07,"00:04:04",5,1,,"NA","--"',
  '"Undefined","29/Oct/2026","19:24:40","29/Oct/2026","20:10:07","Origin E, Goa","Origin C, Goa",28.13,"00:45:27",62,37.14,8.5,"89",7',
  '"Undefined","24/Oct/2026","16:33:22","24/Oct/2026","17:23:56","Origin C, Goa","Origin F, Karnataka",34.39,"00:50:34",90,40.81,7.3,"85",9',
  '"",,,,,,,,,,,,,',
  '"Note: Please note this trip history is solely for the reference and personal use of the vehicle owner.",,,,,,,,,,,,,',
].join('\n');

describe('Suzuki Connect CSV parser & savings math', () => {
  it('normalizes Suzuki Connect date strings', () => {
    expect(normalizeDate('24/Nov/2026')).toBe('2026-11-24');
    expect(normalizeDate('01/Oct/2026')).toBe('2026-10-01');
    expect(normalizeDate('2026-11-05')).toBe('2026-11-05');
  });

  it('parses Suzuki Connect CSV metadata, trips, blank efficiency, and ignores footer notes', () => {
    const result = parseCsvText(SAMPLE_CSV);

    expect(result.meta.username).toBe('Demo Owner');
    expect(result.meta.modelName).toBe('e VITARA');
    expect(result.meta.registrationNumber).toBe('XX00AA0000');
    expect(result.trips.length).toBe(5);
    expect(result.skippedInvalidRows).toBe(0);
    expect(result.dateRangeStart).toBe('2026-10-24');
    expect(result.dateRangeEnd).toBe('2026-11-24');

    const blankEff = result.trips.filter((t) => t.avgEfficiencyKmPerKwh === null);
    expect(blankEff.length).toBe(1);

    const uniqueIds = new Set(result.trips.map((t) => t.id));
    expect(uniqueIds.size).toBe(5);
  });

  it('computes petrol equivalent cost and net savings accurately', () => {
    const result = parseCsvText(SAMPLE_CSV);

    const settings = {
      ...DEFAULT_SETTINGS,
      petrolMileageKmpl: 17,
      defaultPetrolPrice: 96.5,
      electricityRatePerKwh: 0,
    };

    const computed = computeTrips(result.trips, [], settings);
    const summary = summarizeComputedTrips(computed);

    expect(summary.tripCount).toBe(5);
    expect(summary.totalDistanceKm).toBeCloseTo(141.21, 2);
    expect(summary.totalPetrolLitres).toBeCloseTo(summary.totalDistanceKm / 17, 4);
    expect(summary.totalPetrolCost).toBeCloseTo(summary.totalPetrolLitres * 96.5, 2);
    expect(summary.totalEvCost).toBe(0);
    expect(summary.totalNetSavings).toBeCloseTo(summary.totalPetrolCost, 2);

    const monthly = groupTripsByPeriod(computed, 'monthly');
    expect(monthly.map((m) => m.key)).toEqual(['2026-10', '2026-11']);

    const computedWithElec = computeTrips(result.trips, [], {
      ...settings,
      electricityRatePerKwh: 6.5,
    });
    const summaryWithElec = summarizeComputedTrips(computedWithElec);
    expect(summaryWithElec.totalEvCost).toBeGreaterThan(0);
    expect(summaryWithElec.totalNetSavings).toBeCloseTo(
      summaryWithElec.totalPetrolCost - summaryWithElec.totalEvCost,
      2
    );
  });

  it('resolves exact, historical, and fallback petrol prices by date', () => {
    const prices = [
      { date: '2026-10-25', pricePerLitre: 95.0 },
      { date: '2026-11-10', pricePerLitre: 97.25 },
    ];
    expect(resolvePetrolPrice('2026-10-24', prices, 96.5)).toEqual({
      price: 96.5,
      source: 'default',
    });
    expect(resolvePetrolPrice('2026-10-25', prices, 96.5)).toEqual({
      price: 95.0,
      source: 'exact',
    });
    expect(resolvePetrolPrice('2026-11-01', prices, 96.5)).toEqual({
      price: 95.0,
      source: 'historical',
    });
    expect(resolvePetrolPrice('2026-11-15', prices, 96.5)).toEqual({
      price: 97.25,
      source: 'historical',
    });
  });
});
