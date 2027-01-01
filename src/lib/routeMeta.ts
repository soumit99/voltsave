export type RouteTag = 'commute' | 'highway' | 'errand' | 'other';

export interface RouteMeta {
  customName?: string;
  tag?: RouteTag;
  pinned?: boolean;
}

export type RouteMetaMap = Record<string, RouteMeta>;

export const ROUTE_META_STORAGE_KEY = 'voltsave_route_meta_v1';

export const ROUTE_TAG_LABELS: Record<RouteTag, string> = {
  commute: 'Commute',
  highway: 'Highway',
  errand: 'Errand',
  other: 'Other',
};

export const ROUTE_TAGS: RouteTag[] = ['commute', 'highway', 'errand', 'other'];

export function sanitizeRouteMetaMap(input: unknown): RouteMetaMap {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {};
  }
  const result: RouteMetaMap = {};
  for (const [key, raw] of Object.entries(input as Record<string, unknown>)) {
    if (!key || !raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const entry = raw as Record<string, unknown>;
    const customName =
      typeof entry.customName === 'string' && entry.customName.trim().length > 0
        ? entry.customName.trim()
        : undefined;
    const tag =
      typeof entry.tag === 'string' && ROUTE_TAGS.includes(entry.tag as RouteTag)
        ? (entry.tag as RouteTag)
        : undefined;
    const pinned = entry.pinned === true ? true : undefined;

    if (customName || tag || pinned) {
      result[key] = {
        ...(customName ? { customName } : {}),
        ...(tag ? { tag } : {}),
        ...(pinned ? { pinned: true } : {}),
      };
    }
  }
  return result;
}

export function loadRouteMetaMap(): RouteMetaMap {
  try {
    const raw = localStorage.getItem(ROUTE_META_STORAGE_KEY);
    if (!raw) return {};
    return sanitizeRouteMetaMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveRouteMetaMap(map: RouteMetaMap): RouteMetaMap {
  const clean = sanitizeRouteMetaMap(map);
  try {
    if (Object.keys(clean).length === 0) {
      localStorage.removeItem(ROUTE_META_STORAGE_KEY);
    } else {
      localStorage.setItem(ROUTE_META_STORAGE_KEY, JSON.stringify(clean));
    }
  } catch {
    // Ignore storage quota / restriction errors
  }
  return clean;
}

export function clearRouteMetaMap(): void {
  try {
    localStorage.removeItem(ROUTE_META_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Updates metadata for a single routeKey.
 * If pinned is true, unpins any other route so at most one route is pinned to Dashboard.
 * If all fields are empty, removes the entry from the map.
 */
export function updateRouteMetaEntry(
  current: RouteMetaMap,
  routeKey: string,
  next: RouteMeta
): RouteMetaMap {
  const updated: RouteMetaMap = {};
  for (const [key, value] of Object.entries(current)) {
    if (key === routeKey) continue;
    updated[key] = next.pinned ? { ...value, pinned: undefined } : { ...value };
  }

  const customName = next.customName?.trim() || undefined;
  const tag = next.tag && ROUTE_TAGS.includes(next.tag) ? next.tag : undefined;
  const pinned = next.pinned === true ? true : undefined;

  if (customName || tag || pinned) {
    updated[routeKey] = {
      ...(customName ? { customName } : {}),
      ...(tag ? { tag } : {}),
      ...(pinned ? { pinned: true } : {}),
    };
  }

  return sanitizeRouteMetaMap(updated);
}

export function findPinnedRouteKey(map: RouteMetaMap): string | null {
  for (const [key, meta] of Object.entries(map)) {
    if (meta?.pinned) return key;
  }
  return null;
}
