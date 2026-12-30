import { describe, expect, it } from 'vitest';
import { matchCityPetrolPrice, type FuelRateFeed } from './fuelPriceApi';

const SAMPLE_FEED: FuelRateFeed = {
  generated: '2026-12-30',
  base: 'https://fuelrate.in',
  cities: {
    panjim: {
      name: 'Panaji',
      slug: 'panjim',
      state: 'Goa',
      fuels: {
        petrol: {
          price: 104.0,
          as_of: '2026-12-30',
          stale: false,
          url: '/petrol-price-in-panjim/',
        },
      },
    },
    mumbai: {
      name: 'Mumbai',
      slug: 'mumbai',
      state: 'Maharashtra',
      fuels: {
        petrol: {
          price: 103.5,
          as_of: '2026-12-30',
          stale: false,
          url: '/petrol-price-in-mumbai/',
        },
      },
    },
  },
};

describe('matchCityPetrolPrice', () => {
  it('matches by state name (Goa -> Panaji)', () => {
    const res = matchCityPetrolPrice(SAMPLE_FEED, 'Goa');
    expect(res).toEqual({
      price: 104.0,
      asOf: '2026-12-30',
      cityName: 'Panaji',
      state: 'Goa',
      sourceUrl: 'https://fuelrate.in/petrol-price-in-panjim/',
      stale: false,
    });
  });

  it('matches by slug or city name', () => {
    expect(matchCityPetrolPrice(SAMPLE_FEED, 'panjim')?.price).toBe(104.0);
    expect(matchCityPetrolPrice(SAMPLE_FEED, 'Panaji')?.price).toBe(104.0);
    expect(matchCityPetrolPrice(SAMPLE_FEED, 'mumbai')?.price).toBe(103.5);
  });

  it('returns null when city/state is not found', () => {
    expect(matchCityPetrolPrice(SAMPLE_FEED, 'Atlantis')).toBeNull();
  });
});
