import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Search, Trash2, Upload } from 'lucide-react';
import { db } from '../db';
import {
  formatCurrency,
  formatDisplayDate,
  formatDistance,
  formatShortTime,
  shortenLocation,
} from '../lib/formatters';
import { clusterTripsIntoRoutes } from '../lib/routes';
import type { RouteMeta, RouteMetaMap } from '../lib/routeMeta';
import { InsightsView } from './InsightsView';
import { RouteDetailView } from './RouteDetailView';
import { RoutesView } from './RoutesView';
import type { AppSettings, AppView, ComputedTrip } from '../types';

export interface TripsOpenIntent {
  mode: 'trips' | 'routes' | 'insights';
  routeKey: string | null;
  nonce: number;
}

interface TripsViewProps {
  computedTrips: ComputedTrip[];
  settings: AppSettings;
  routeMetaMap: RouteMetaMap;
  onSaveRouteMeta: (routeKey: string, next: RouteMeta) => void;
  openIntent?: TripsOpenIntent | null;
  onOpenIntentHandled?: () => void;
  onNavigate: (view: AppView) => void;
  onNotify: (msg: string) => void;
}

export function TripsView({
  computedTrips,
  settings,
  routeMetaMap,
  onSaveRouteMeta,
  openIntent,
  onOpenIntentHandled,
  onNavigate,
  onNotify,
}: TripsViewProps) {
  const [mode, setMode] = useState<'trips' | 'routes' | 'insights'>('trips');
  const [selectedRouteKey, setSelectedRouteKey] = useState<string | null>(null);
  const [hideShortTrips, setHideShortTrips] = useState(true);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'distance' | 'savings'>('date');
  const [pageSize, setPageSize] = useState(40);
  const [pendingDeleteTrip, setPendingDeleteTrip] = useState<ComputedTrip | null>(null);

  useEffect(() => {
    if (!openIntent) return;
    setMode(openIntent.mode);
    setSelectedRouteKey(openIntent.routeKey);
    onOpenIntentHandled?.();
  }, [openIntent, onOpenIntentHandled]);

  useEffect(() => {
    if (!pendingDeleteTrip) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setPendingDeleteTrip(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingDeleteTrip]);

  const clusterResult = useMemo(
    () => clusterTripsIntoRoutes(computedTrips, { minDistanceKm: hideShortTrips ? 1 : 0 }),
    [computedTrips, hideShortTrips]
  );

  const selectedRoute = useMemo(() => {
    if (!selectedRouteKey) return null;
    return (
      clusterResult.routes.find((r) => r.routeKey === selectedRouteKey) ??
      clusterResult.localRoutes.find((r) => r.routeKey === selectedRouteKey) ??
      null
    );
  }, [clusterResult, selectedRouteKey]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? computedTrips.filter(
          (t) =>
            t.startLocation.toLowerCase().includes(q) ||
            t.endLocation.toLowerCase().includes(q) ||
            t.startDate.includes(q) ||
            formatDisplayDate(t.startDate).toLowerCase().includes(q)
        )
      : computedTrips;

    return [...list].sort((a, b) => {
      if (sortBy === 'distance') return b.distanceKm - a.distanceKm;
      if (sortBy === 'savings') return b.netSavings - a.netSavings;
      return `${b.startDate}T${b.startTime}`.localeCompare(`${a.startDate}T${a.startTime}`);
    });
  }, [computedTrips, query, sortBy]);

  const visible = filtered.slice(0, pageSize);
  const sym = settings.currencySymbol;

  async function confirmDeleteTrip() {
    if (!pendingDeleteTrip) return;
    const id = pendingDeleteTrip.id;
    setPendingDeleteTrip(null);
    try {
      await db.trips.delete(id);
      onNotify('Trip removed.');
    } catch (err) {
      onNotify(err instanceof Error ? `Could not remove trip: ${err.message}` : 'Could not remove trip.');
    }
  }

  if (computedTrips.length === 0) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">Trip Log</h1>
            <p className="page-subtitle">All imported trips with petrol-equivalent savings.</p>
          </div>
        </div>
        <div className="card empty-state">
          <h2 className="empty-title">No trips yet</h2>
          <p className="empty-desc">Upload a Suzuki Connect CSV or Excel export to see every trip here.</p>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('upload')}>
            <Upload size={16} />
            Upload Trip History
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'routes' && selectedRoute) {
    return (
      <RouteDetailView
        route={selectedRoute}
        settings={settings}
        routeMeta={routeMetaMap[selectedRoute.routeKey]}
        onSaveMeta={onSaveRouteMeta}
        onBack={() => setSelectedRouteKey(null)}
        onNotify={onNotify}
      />
    );
  }

  return (
    <div className="stack">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">
            {mode === 'routes' ? 'Routes' : mode === 'insights' ? 'Speed Insights' : 'Trip Log'}
          </h1>
          <p className="page-subtitle">
            {mode === 'routes'
              ? `${clusterResult.routes.length} route${clusterResult.routes.length === 1 ? '' : 's'} · ${clusterResult.localRoutes.length} local cluster${clusterResult.localRoutes.length === 1 ? '' : 's'}`
              : mode === 'insights'
                ? 'Find the speed band where your EV runs most efficiently.'
                : `${filtered.length} trip${filtered.length === 1 ? '' : 's'} · ${formatCurrency(
                    filtered.reduce((s, t) => s + t.netSavings, 0),
                    sym
                  )} saved`}
          </p>
        </div>

        <div className="segmented" role="group" aria-label="Trip view mode">
          <button
            id="trips-mode-list"
            type="button"
            className={mode === 'trips' ? 'active' : ''}
            onClick={() => {
              setMode('trips');
              setSelectedRouteKey(null);
            }}
          >
            All Trips
          </button>
          <button
            id="trips-mode-routes"
            type="button"
            className={mode === 'routes' ? 'active' : ''}
            onClick={() => {
              setMode('routes');
              setSelectedRouteKey(null);
            }}
          >
            Routes
          </button>
          <button
            id="trips-mode-insights"
            type="button"
            className={mode === 'insights' ? 'active' : ''}
            onClick={() => {
              setMode('insights');
              setSelectedRouteKey(null);
            }}
          >
            Insights
          </button>
        </div>
      </div>

      {mode === 'routes' ? (
        <RoutesView
          clusterResult={clusterResult}
          settings={settings}
          routeMetaMap={routeMetaMap}
          hideShortTrips={hideShortTrips}
          onToggleHideShortTrips={() => setHideShortTrips((v) => !v)}
          onSelectRoute={(key) => setSelectedRouteKey(key)}
        />
      ) : mode === 'insights' ? (
        <InsightsView computedTrips={computedTrips} settings={settings} />
      ) : (
        <>

      <div className="toolbar">
        <div className="search-box">
          <Search size={16} />
          <input
            id="trips-search-input"
            type="search"
            className="input"
            placeholder="Search location or date (e.g., Verna, Canacona, Nov)"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPageSize(40);
            }}
          />
        </div>
        <div className="segmented" role="group" aria-label="Sort trips">
          <button
            type="button"
            className={sortBy === 'date' ? 'active' : ''}
            onClick={() => setSortBy('date')}
          >
            Newest
          </button>
          <button
            type="button"
            className={sortBy === 'distance' ? 'active' : ''}
            onClick={() => setSortBy('distance')}
          >
            Longest
          </button>
          <button
            type="button"
            className={sortBy === 'savings' ? 'active' : ''}
            onClick={() => setSortBy('savings')}
          >
            Top Saved
          </button>
        </div>
      </div>

      {/* Desktop Table */}
      <div className="card desktop-only" style={{ padding: '6px 12px' }}>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date &amp; Route</th>
                <th className="text-right">Distance</th>
                <th className="text-right">Petrol Eq.</th>
                <th className="text-right">Rate</th>
                <th className="text-right">Petrol Cost</th>
                <th className="text-right">Saved</th>
                <th style={{ width: 44 }} />
              </tr>
            </thead>
            <tbody>
              {visible.map((t) => (
                <tr key={t.id}>
                  <td>
                    <div className="trip-route">
                      <span>{shortenLocation(t.startLocation)}</span>
                      <ArrowRight size={13} className="text-muted" />
                      <span>{shortenLocation(t.endLocation)}</span>
                    </div>
                    <div className="trip-meta">
                      {formatDisplayDate(t.startDate)} · {formatShortTime(t.startTime)}
                      {t.travelTime ? ` · ${t.travelTime.slice(0, 5)}` : ''}
                      {t.avgEfficiencyKmPerKwh ? ` · ${t.avgEfficiencyKmPerKwh.toFixed(1)} km/kWh` : ''}
                    </div>
                  </td>
                  <td className="text-right tabular">{formatDistance(t.distanceKm)}</td>
                  <td className="text-right tabular">{t.petrolLitres.toFixed(2)} L</td>
                  <td className="text-right tabular">
                    {sym}
                    {t.petrolPriceUsed.toFixed(2)}
                    <div className="trip-meta">
                      {t.petrolPriceSource === 'exact'
                        ? 'exact'
                        : t.petrolPriceSource === 'historical'
                          ? 'prev rate'
                          : 'default'}
                    </div>
                  </td>
                  <td className="text-right tabular text-amber">
                    {formatCurrency(t.petrolCost, sym, true)}
                  </td>
                  <td className="text-right tabular text-emerald">
                    {formatCurrency(t.netSavings, sym, true)}
                  </td>
                  <td className="text-right">
                    <button
                      type="button"
                      className="icon-btn danger"
                      title="Delete trip"
                      aria-label={`Delete trip on ${t.startDate}`}
                      onClick={() => setPendingDeleteTrip(t)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="trip-cards-mobile mobile-only">
        {visible.map((t) => (
          <div key={t.id} className="trip-card-item">
            <div className="trip-card-top">
              <div>
                <div className="trip-route" style={{ fontSize: '0.88rem' }}>
                  <span>{shortenLocation(t.startLocation)}</span>
                  <ArrowRight size={12} className="text-muted" />
                  <span>{shortenLocation(t.endLocation)}</span>
                </div>
                <div className="trip-meta">
                  {formatDisplayDate(t.startDate)} · {formatShortTime(t.startTime)}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn danger"
                aria-label="Delete trip"
                onClick={() => setPendingDeleteTrip(t)}
              >
                <Trash2 size={15} />
              </button>
            </div>
            <div className="trip-card-stats tabular">
              <div>
                <div className="text-muted" style={{ fontSize: '0.7rem' }}>
                  Distance
                </div>
                <strong>{formatDistance(t.distanceKm)}</strong>
              </div>
              <div>
                <div className="text-muted" style={{ fontSize: '0.7rem' }}>
                  Petrol Cost
                </div>
                <strong className="text-amber">{formatCurrency(t.petrolCost, sym)}</strong>
              </div>
              <div className="text-right">
                <div className="text-muted" style={{ fontSize: '0.7rem' }}>
                  Saved
                </div>
                <strong className="text-emerald">{formatCurrency(t.netSavings, sym)}</strong>
              </div>
            </div>
          </div>
        ))}
      </div>

      {filtered.length > pageSize && (
        <div style={{ textAlign: 'center' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setPageSize((p) => p + 50)}
          >
            Show More ({filtered.length - pageSize} remaining)
          </button>
        </div>
      )}

      {pendingDeleteTrip && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setPendingDeleteTrip(null)}
        >
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-trip-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="delete-trip-modal-title" className="modal-title">
              Remove this trip?
            </h2>
            <p className="modal-desc">
              Are you sure you want to delete this trip? This will recalculate your savings totals.
            </p>
            <div className="modal-summary">
              <div className="trip-route" style={{ fontSize: '0.86rem' }}>
                <span>{shortenLocation(pendingDeleteTrip.startLocation)}</span>
                <ArrowRight size={12} className="text-muted" />
                <span>{shortenLocation(pendingDeleteTrip.endLocation)}</span>
              </div>
              <div className="trip-meta">
                {formatDisplayDate(pendingDeleteTrip.startDate)} ·{' '}
                {formatShortTime(pendingDeleteTrip.startTime)} ·{' '}
                {formatDistance(pendingDeleteTrip.distanceKm)}
              </div>
            </div>
            <div className="modal-actions">
              <button
                id="cancel-delete-trip-btn"
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPendingDeleteTrip(null)}
              >
                Cancel
              </button>
              <button
                id="confirm-delete-trip-btn"
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => void confirmDeleteTrip()}
              >
                Delete Trip
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
