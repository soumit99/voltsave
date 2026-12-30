export interface FuelRateFeedRow {
  price: number;
  price_text?: string;
  as_of: string;
  stale?: boolean;
  url?: string;
}

export interface FuelRateFeedCity {
  name: string;
  slug: string;
  state: string;
  fuels?: {
    petrol?: FuelRateFeedRow;
  };
}

export interface FuelRateFeed {
  generated: string;
  base?: string;
  cities: Record<string, FuelRateFeedCity>;
}

export interface LivePetrolPrice {
  price: number;
  asOf: string;
  cityName: string;
  state: string;
  sourceUrl: string;
  stale: boolean;
  fromCache: boolean;
}

const FEED_URL = 'https://fuelrate.in/widget/data.json';
const CACHE_KEY = 'voltsave_fuelrate_feed_v1';
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

interface CachedFeed {
  fetchedAt: number;
  data: FuelRateFeed;
}

function normalize(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function matchCityPetrolPrice(
  feed: FuelRateFeed,
  cityQuery: string
): Omit<LivePetrolPrice, 'fromCache'> | null {
  const q = normalize(cityQuery) || 'goa';
  const base = (feed.base ?? 'https://fuelrate.in').replace(/\/$/, '');
  const entries = Object.values(feed.cities ?? {});

  const withPetrol = entries.filter(
    (c) => c.fuels?.petrol && typeof c.fuels.petrol.price === 'number' && c.fuels.petrol.price > 0
  );

  // 1. Exact slug or city name match
  let match = withPetrol.find(
    (c) => normalize(c.slug) === q || normalize(c.name) === q
  );

  // 2. Exact state match (e.g., "Goa" -> Panaji)
  if (!match) {
    match = withPetrol.find((c) => normalize(c.state) === q);
  }

  // 3. Partial match against city name, slug, or state
  if (!match) {
    match = withPetrol.find(
      (c) =>
        normalize(c.name).includes(q) ||
        normalize(c.slug).includes(q) ||
        normalize(c.state).includes(q)
    );
  }

  if (!match || !match.fuels?.petrol) return null;

  const petrol = match.fuels.petrol;
  const relUrl = petrol.url ?? '/';
  const sourceUrl = relUrl.startsWith('http') ? relUrl : `${base}${relUrl.startsWith('/') ? '' : '/'}${relUrl}`;

  return {
    price: petrol.price,
    asOf: petrol.as_of || feed.generated,
    cityName: match.name,
    state: match.state,
    sourceUrl,
    stale: Boolean(petrol.stale),
  };
}

function readCache(): CachedFeed | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedFeed;
    if (!parsed?.data?.cities || typeof parsed.fetchedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(data: FuelRateFeed): void {
  try {
    const payload: CachedFeed = { fetchedAt: Date.now(), data };
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota issues
  }
}

export async function fetchTodayPetrolPrice(
  cityQuery: string,
  options?: { forceRefresh?: boolean }
): Promise<LivePetrolPrice> {
  const forceRefresh = Boolean(options?.forceRefresh);
  const cached = !forceRefresh ? readCache() : null;

  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    const hit = matchCityPetrolPrice(cached.data, cityQuery);
    if (hit) {
      return { ...hit, fromCache: true };
    }
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch(FEED_URL, {
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Fuel rate feed returned HTTP ${res.status}`);
    }
    const data = (await res.json()) as FuelRateFeed;
    if (!data?.cities || typeof data.cities !== 'object') {
      throw new Error('Unexpected response from fuel rate feed.');
    }
    writeCache(data);
    const hit = matchCityPetrolPrice(data, cityQuery);
    if (!hit) {
      throw new Error(`No live petrol price found for "${cityQuery}".`);
    }
    return { ...hit, fromCache: false };
  } catch (err) {
    // Fallback to stale cache if offline
    const fallbackCache = readCache();
    if (fallbackCache) {
      const hit = matchCityPetrolPrice(fallbackCache.data, cityQuery);
      if (hit) {
        return { ...hit, fromCache: true };
      }
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Live fuel rate request timed out.');
    }
    if (err instanceof Error && /abort/i.test(err.message)) {
      throw new Error('Live fuel rate request timed out.');
    }
    throw err instanceof Error ? err : new Error('Could not fetch today’s petrol price.');
  } finally {
    window.clearTimeout(timeout);
  }
}
