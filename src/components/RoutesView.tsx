import { useMemo, useState } from 'react';
import { ArrowLeftRight, ChevronRight, Pin, Repeat, Search, TrendingUp } from 'lucide-react';
import { formatCurrency, formatDistance } from '../lib/formatters';
import {
  ROUTE_TAG_LABELS,
  ROUTE_TAGS,
  type RouteMeta,
  type RouteMetaMap,
  type RouteTag,
} from '../lib/routeMeta';
import type { RouteCluster, RouteClusterResult } from '../lib/routes';
import type { AppSettings } from '../types';

interface RoutesViewProps {
  clusterResult: RouteClusterResult;
  settings: AppSettings;
  routeMetaMap: RouteMetaMap;
  hideShortTrips: boolean;
  onToggleHideShortTrips: () => void;
  onSelectRoute: (routeKey: string) => void;
}

type RouteSort = 'trips' | 'savings' | 'distance';

function sortRoutes(
  list: RouteCluster[],
  sortBy: RouteSort,
  metaMap: RouteMetaMap
): RouteCluster[] {
  return [...list].sort((a, b) => {
    const aPinned = metaMap[a.routeKey]?.pinned ? 1 : 0;
    const bPinned = metaMap[b.routeKey]?.pinned ? 1 : 0;
    if (aPinned !== bPinned) return bPinned - aPinned;
    if (sortBy === 'savings') return b.totalNetSavings - a.totalNetSavings;
    if (sortBy === 'distance') return b.totalDistanceKm - a.totalDistanceKm;
    return b.tripCount - a.tripCount || b.totalNetSavings - a.totalNetSavings;
  });
}

function matchesFilter(
  route: RouteCluster,
  meta: RouteMeta | undefined,
  query: string,
  tagFilter: RouteTag | 'all'
): boolean {
  if (tagFilter !== 'all' && meta?.tag !== tagFilter) return false;
  if (!query) return true;
  return (
    (meta?.customName ?? '').toLowerCase().includes(query) ||
    route.endpointA.label.toLowerCase().includes(query) ||
    route.endpointB.label.toLowerCase().includes(query) ||
    (route.endpointA.pin ?? '').includes(query) ||
    (route.endpointB.pin ?? '').includes(query)
  );
}

function RouteCard({
  route,
  meta,
  sym,
  onClick,
}: {
  route: RouteCluster;
  meta?: RouteMeta;
  sym: string;
  onClick: () => void;
}) {
  const autoTitle = route.isLocalLoop
    ? route.endpointA.label
    : `${route.endpointA.label} ↔ ${route.endpointB.label}`;

  return (
    <button
      type="button"
      className="route-card"
      onClick={onClick}
      aria-label={`View route ${meta?.customName || autoTitle}`}
    >
      <div className="route-card-top">
        <div style={{ minWidth: 0 }}>
          <div className="route-card-title">
            {meta?.pinned && <Pin size={13} color="#0F6B4F" style={{ flexShrink: 0 }} />}
            {meta?.customName ? (
              <span>{meta.customName}</span>
            ) : route.isLocalLoop ? (
              <>
                <Repeat size={14} color="#0F6B4F" style={{ flexShrink: 0 }} />
                <span>{route.endpointA.label}</span>
              </>
            ) : (
              <>
                <span>{route.endpointA.label}</span>
                <ArrowLeftRight size={14} color="#0F6B4F" style={{ flexShrink: 0 }} />
                <span>{route.endpointB.label}</span>
              </>
            )}
            {meta?.tag && (
              <span
                className="badge badge-emerald"
                style={{ padding: '1px 7px', fontSize: '0.68rem' }}
              >
                {ROUTE_TAG_LABELS[meta.tag]}
              </span>
            )}
          </div>
          <div className="trip-meta">
            {meta?.customName ? `${autoTitle} · ` : ''}
            {route.isLocalLoop
              ? `${route.tripCount} local trip${route.tripCount === 1 ? '' : 's'}${route.endpointA.pin ? ` · PIN ${route.endpointA.pin}` : ''}`
              : `${route.tripCount} trip${route.tripCount === 1 ? '' : 's'} (${route.outbound.tripCount}↑ ${route.returnLeg.tripCount}↓)`}
            {' · '}
            {formatDistance(route.totalDistanceKm)}
          </div>
        </div>
        <ChevronRight size={18} className="text-muted" style={{ flexShrink: 0 }} />
      </div>

      <div className="route-card-metrics tabular">
        <div>
          <div className="text-muted" style={{ fontSize: '0.7rem' }}>
            Saved
          </div>
          <strong className="text-emerald">{formatCurrency(route.totalNetSavings, sym)}</strong>
        </div>

        {route.isLocalLoop ? (
          <>
            <div>
              <div className="text-muted" style={{ fontSize: '0.7rem' }}>
                Avg Efficiency
              </div>
              <strong>
                {route.avgEfficiencyKmPerKwh !== null
                  ? `${route.avgEfficiencyKmPerKwh.toFixed(2)} km/kWh`
                  : '—'}
              </strong>
            </div>
            <div className="text-right">
              <div className="text-muted" style={{ fontSize: '0.7rem' }}>
                Type
              </div>
              <span className="badge badge-neutral" style={{ padding: '2px 8px' }}>
                Local
              </span>
            </div>
          </>
        ) : (
          <>
            <div>
              <div className="text-muted" style={{ fontSize: '0.7rem' }}>
                A → B
              </div>
              <strong className={route.moreEfficientLeg === 'outbound' ? 'text-emerald' : ''}>
                {route.outbound.avgEfficiencyKmPerKwh !== null
                  ? `${route.outbound.avgEfficiencyKmPerKwh.toFixed(2)}`
                  : '—'}
              </strong>
            </div>
            <div className="text-right">
              <div className="text-muted" style={{ fontSize: '0.7rem' }}>
                B → A
              </div>
              <strong className={route.moreEfficientLeg === 'return' ? 'text-emerald' : ''}>
                {route.returnLeg.avgEfficiencyKmPerKwh !== null
                  ? `${route.returnLeg.avgEfficiencyKmPerKwh.toFixed(2)}`
                  : '—'}
                {route.efficiencyDeltaPct !== null &&
                  route.efficiencyDeltaPct > 0 &&
                  route.moreEfficientLeg && (
                    <span className="route-delta">
                      <TrendingUp size={11} />+{route.efficiencyDeltaPct.toFixed(0)}%
                    </span>
                  )}
              </strong>
            </div>
          </>
        )}
      </div>
    </button>
  );
}

export function RoutesView({
  clusterResult,
  settings,
  routeMetaMap,
  hideShortTrips,
  onToggleHideShortTrips,
  onSelectRoute,
}: RoutesViewProps) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<RouteSort>('trips');
  const [tagFilter, setTagFilter] = useState<RouteTag | 'all'>('all');

  const q = query.trim().toLowerCase();
  const sym = settings.currencySymbol;

  const filteredRoutes = useMemo(
    () =>
      sortRoutes(
        clusterResult.routes.filter((r) => matchesFilter(r, routeMetaMap[r.routeKey], q, tagFilter)),
        sortBy,
        routeMetaMap
      ),
    [clusterResult.routes, routeMetaMap, q, tagFilter, sortBy]
  );

  const filteredLocalRoutes = useMemo(
    () =>
      sortRoutes(
        clusterResult.localRoutes.filter((r) =>
          matchesFilter(r, routeMetaMap[r.routeKey], q, tagFilter)
        ),
        sortBy,
        routeMetaMap
      ),
    [clusterResult.localRoutes, routeMetaMap, q, tagFilter, sortBy]
  );

  return (
    <div className="stack">
      <div className="toolbar" style={{ marginBottom: 0 }}>
        <div className="search-box">
          <Search size={16} />
          <input
            id="routes-search-input"
            type="search"
            className="input"
            placeholder="Search route name, locality, or PIN (e.g., Office, 403711)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="segmented" role="group" aria-label="Sort routes">
          <button
            type="button"
            className={sortBy === 'trips' ? 'active' : ''}
            onClick={() => setSortBy('trips')}
          >
            Most Driven
          </button>
          <button
            type="button"
            className={sortBy === 'savings' ? 'active' : ''}
            onClick={() => setSortBy('savings')}
          >
            Top Saved
          </button>
          <button
            type="button"
            className={sortBy === 'distance' ? 'active' : ''}
            onClick={() => setSortBy('distance')}
          >
            Longest
          </button>
        </div>
      </div>

      {/* Tag Filter Chips + Short-trip Toggle */}
      <div className="routes-meta-bar">
        <div className="chip-row" role="group" aria-label="Filter routes by tag">
          <button
            id="routes-filter-all"
            type="button"
            className={`filter-chip ${tagFilter === 'all' ? 'active' : ''}`}
            onClick={() => setTagFilter('all')}
          >
            All
          </button>
          {ROUTE_TAGS.map((tag) => (
            <button
              key={tag}
              id={`routes-filter-${tag}`}
              type="button"
              className={`filter-chip ${tagFilter === tag ? 'active' : ''}`}
              onClick={() => setTagFilter(tag)}
            >
              {ROUTE_TAG_LABELS[tag]}
            </button>
          ))}
        </div>
        <button
          id="toggle-short-trips-btn"
          type="button"
          className={`filter-chip ${hideShortTrips ? 'active' : ''}`}
          onClick={onToggleHideShortTrips}
        >
          {hideShortTrips ? 'Hiding <1 km' : 'Showing all'}
        </button>
      </div>

      <span className="trip-meta" style={{ marginTop: -8 }}>
        {filteredRoutes.length} route{filteredRoutes.length === 1 ? '' : 's'} ·{' '}
        {filteredLocalRoutes.length} local cluster{filteredLocalRoutes.length === 1 ? '' : 's'}
        {hideShortTrips && clusterResult.hiddenShortTripsCount > 0
          ? ` · ${clusterResult.hiddenShortTripsCount} short (<1 km) hidden`
          : ''}
      </span>

      {/* Point-to-Point Routes */}
      <section className="stack" style={{ gap: 10 }} aria-label="Point-to-point routes">
        <h2 className="section-label">Commutes &amp; Point-to-Point Routes</h2>
        {filteredRoutes.length === 0 ? (
          <div className="card" style={{ padding: 18 }}>
            <p className="field-hint" style={{ margin: 0 }}>
              No point-to-point routes match your current filters.
            </p>
          </div>
        ) : (
          <div className="route-grid">
            {filteredRoutes.map((r) => (
              <RouteCard
                key={r.routeKey}
                route={r}
                meta={routeMetaMap[r.routeKey]}
                sym={sym}
                onClick={() => onSelectRoute(r.routeKey)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Separate Local / Round Trips Section */}
      <section className="stack" style={{ gap: 10 }} aria-label="Local and round trips">
        <h2 className="section-label">Local / Round Trips (Same PIN)</h2>
        {filteredLocalRoutes.length === 0 ? (
          <div className="card" style={{ padding: 18 }}>
            <p className="field-hint" style={{ margin: 0 }}>
              No same-PIN local trips match your current filters.
            </p>
          </div>
        ) : (
          <div className="route-grid">
            {filteredLocalRoutes.map((r) => (
              <RouteCard
                key={r.routeKey}
                route={r}
                meta={routeMetaMap[r.routeKey]}
                sym={sym}
                onClick={() => onSelectRoute(r.routeKey)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
