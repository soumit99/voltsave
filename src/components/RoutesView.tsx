import { useMemo, useState } from 'react';
import { ArrowLeftRight, ChevronRight, Repeat, Search, TrendingUp } from 'lucide-react';
import { formatCurrency, formatDistance } from '../lib/formatters';
import type { RouteCluster, RouteClusterResult } from '../lib/routes';
import type { AppSettings } from '../types';

interface RoutesViewProps {
  clusterResult: RouteClusterResult;
  settings: AppSettings;
  hideShortTrips: boolean;
  onToggleHideShortTrips: () => void;
  onSelectRoute: (routeKey: string) => void;
}

type RouteSort = 'trips' | 'savings' | 'distance';

function sortRoutes(list: RouteCluster[], sortBy: RouteSort): RouteCluster[] {
  return [...list].sort((a, b) => {
    if (sortBy === 'savings') return b.totalNetSavings - a.totalNetSavings;
    if (sortBy === 'distance') return b.totalDistanceKm - a.totalDistanceKm;
    return b.tripCount - a.tripCount || b.totalNetSavings - a.totalNetSavings;
  });
}

function matchesQuery(route: RouteCluster, query: string): boolean {
  if (!query) return true;
  return (
    route.endpointA.label.toLowerCase().includes(query) ||
    route.endpointB.label.toLowerCase().includes(query) ||
    (route.endpointA.pin ?? '').includes(query) ||
    (route.endpointB.pin ?? '').includes(query)
  );
}

function RouteCard({
  route,
  sym,
  onClick,
}: {
  route: RouteCluster;
  sym: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="route-card"
      onClick={onClick}
      aria-label={`View route ${route.endpointA.label} ${route.isLocalLoop ? 'local trips' : `to ${route.endpointB.label}`}`}
    >
      <div className="route-card-top">
        <div style={{ minWidth: 0 }}>
          <div className="route-card-title">
            {route.isLocalLoop ? (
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
          </div>
          <div className="trip-meta">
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
  hideShortTrips,
  onToggleHideShortTrips,
  onSelectRoute,
}: RoutesViewProps) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<RouteSort>('trips');

  const q = query.trim().toLowerCase();
  const sym = settings.currencySymbol;

  const filteredRoutes = useMemo(
    () => sortRoutes(clusterResult.routes.filter((r) => matchesQuery(r, q)), sortBy),
    [clusterResult.routes, q, sortBy]
  );

  const filteredLocalRoutes = useMemo(
    () => sortRoutes(clusterResult.localRoutes.filter((r) => matchesQuery(r, q)), sortBy),
    [clusterResult.localRoutes, q, sortBy]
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
            placeholder="Search locality or PIN code (e.g., Verna, 403711)"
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

      <div className="routes-meta-bar">
        <span className="trip-meta" style={{ marginTop: 0 }}>
          {filteredRoutes.length} route{filteredRoutes.length === 1 ? '' : 's'} ·{' '}
          {filteredLocalRoutes.length} local cluster{filteredLocalRoutes.length === 1 ? '' : 's'}
          {hideShortTrips && clusterResult.hiddenShortTripsCount > 0
            ? ` · ${clusterResult.hiddenShortTripsCount} short (<1 km) hidden`
            : ''}
        </span>
        <button
          id="toggle-short-trips-btn"
          type="button"
          className={`filter-chip ${hideShortTrips ? 'active' : ''}`}
          onClick={onToggleHideShortTrips}
        >
          {hideShortTrips ? 'Hiding <1 km' : 'Showing all'}
        </button>
      </div>

      {/* Point-to-Point Routes */}
      <section className="stack" style={{ gap: 10 }} aria-label="Point-to-point routes">
        <h2 className="section-label">Commutes &amp; Point-to-Point Routes</h2>
        {filteredRoutes.length === 0 ? (
          <div className="card" style={{ padding: 18 }}>
            <p className="field-hint" style={{ margin: 0 }}>
              No point-to-point routes match your search.
            </p>
          </div>
        ) : (
          <div className="route-grid">
            {filteredRoutes.map((r) => (
              <RouteCard
                key={r.routeKey}
                route={r}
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
              No same-PIN local trips found.
            </p>
          </div>
        ) : (
          <div className="route-grid">
            {filteredLocalRoutes.map((r) => (
              <RouteCard
                key={r.routeKey}
                route={r}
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
