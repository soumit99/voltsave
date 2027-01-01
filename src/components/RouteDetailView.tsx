import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Pencil,
  Pin,
  Repeat,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { db } from '../db';
import {
  formatCurrency,
  formatDisplayDate,
  formatDistance,
  formatLitres,
  formatShortTime,
  shortenLocation,
} from '../lib/formatters';
import {
  ROUTE_TAG_LABELS,
  ROUTE_TAGS,
  type RouteMeta,
  type RouteTag,
} from '../lib/routeMeta';
import { formatDurationMinutes, type RouteCluster, type RouteLegMetrics } from '../lib/routes';
import type { AppSettings, ComputedTrip } from '../types';

interface RouteDetailViewProps {
  route: RouteCluster;
  settings: AppSettings;
  routeMeta?: RouteMeta;
  onSaveMeta: (routeKey: string, next: RouteMeta) => void;
  onBack: () => void;
  onNotify: (msg: string) => void;
}

function LegCard({
  title,
  metrics,
  isBest,
  deltaPct,
}: {
  title: string;
  metrics: RouteLegMetrics;
  isBest: boolean;
  deltaPct: number | null;
}) {
  return (
    <div className={`leg-card ${isBest ? 'leg-card-best' : ''}`}>
      <div className="leg-card-header">
        <span className="leg-card-title">{title}</span>
        {isBest && deltaPct !== null && deltaPct > 0 && (
          <span className="badge badge-emerald tabular">
            <TrendingUp size={12} />+{deltaPct.toFixed(1)}%
          </span>
        )}
      </div>

      {metrics.tripCount === 0 ? (
        <p className="field-hint" style={{ marginTop: 8 }}>
          No trips recorded in this direction yet.
        </p>
      ) : (
        <div className="leg-stats tabular">
          <div className="leg-stat-row">
            <span>Trips</span>
            <strong>{metrics.tripCount}</strong>
          </div>
          <div className="leg-stat-row">
            <span>Avg Efficiency</span>
            <strong className={isBest ? 'text-emerald' : ''}>
              {metrics.avgEfficiencyKmPerKwh !== null
                ? `${metrics.avgEfficiencyKmPerKwh.toFixed(2)} km/kWh`
                : '—'}
            </strong>
          </div>
          <div className="leg-stat-row">
            <span>Avg Speed</span>
            <strong>
              {metrics.avgSpeedKmh !== null ? `${metrics.avgSpeedKmh.toFixed(1)} km/h` : '—'}
            </strong>
          </div>
          <div className="leg-stat-row">
            <span>Avg Duration</span>
            <strong>{formatDurationMinutes(metrics.avgDurationMinutes)}</strong>
          </div>
          <div className="leg-stat-row">
            <span>Driving Score</span>
            <strong>
              {metrics.avgDrivingScore !== null ? Math.round(metrics.avgDrivingScore) : '—'}
            </strong>
          </div>
        </div>
      )}
    </div>
  );
}

export function RouteDetailView({
  route,
  settings,
  routeMeta,
  onSaveMeta,
  onBack,
  onNotify,
}: RouteDetailViewProps) {
  const [pendingDeleteTrip, setPendingDeleteTrip] = useState<ComputedTrip | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftTag, setDraftTag] = useState<RouteTag | undefined>(undefined);
  const [draftPinned, setDraftPinned] = useState(false);
  const sym = settings.currencySymbol;

  useEffect(() => {
    if (!pendingDeleteTrip && !editOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setPendingDeleteTrip(null);
        setEditOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingDeleteTrip, editOpen]);

  function openEditModal() {
    setDraftName(routeMeta?.customName ?? '');
    setDraftTag(routeMeta?.tag);
    setDraftPinned(Boolean(routeMeta?.pinned));
    setEditOpen(true);
  }

  function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    onSaveMeta(route.routeKey, {
      customName: draftName.trim() || undefined,
      tag: draftTag,
      pinned: draftPinned || undefined,
    });
    setEditOpen(false);
    onNotify('Route details saved.');
  }

  function handleResetEdit() {
    onSaveMeta(route.routeKey, {});
    setEditOpen(false);
    onNotify('Route reset to automatic name.');
  }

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

  const autoTitle = route.isLocalLoop
    ? route.endpointA.label
    : `${route.endpointA.label} ↔ ${route.endpointB.label}`;

  const insightText = (() => {
    if (route.isLocalLoop) {
      return `Local / round trips staying within ${route.endpointA.pin ? `PIN ${route.endpointA.pin}` : 'the same locality'}.`;
    }
    if (route.moreEfficientLeg === 'equal') {
      return 'Outbound and return legs have nearly identical efficiency on this route.';
    }
    if (route.moreEfficientLeg && route.efficiencyDeltaPct !== null) {
      const betterLabel =
        route.moreEfficientLeg === 'outbound'
          ? `${route.endpointA.label} → ${route.endpointB.label}`
          : `${route.endpointB.label} → ${route.endpointA.label}`;
      const caveat = route.isSmallSample ? ' (based on a small sample of trips)' : '';
      return `${betterLabel} uses ~${route.efficiencyDeltaPct.toFixed(1)}% less energy per km—often due to elevation/regen or steadier speed${caveat}.`;
    }
    return 'Add trips in both directions to compare outbound vs. return efficiency.';
  })();

  const pinText = route.isLocalLoop
    ? route.endpointA.pin
      ? `Local · PIN ${route.endpointA.pin}`
      : 'Local / Round Trip'
    : route.endpointA.pin && route.endpointB.pin
      ? `PIN ${route.endpointA.pin} ↔ ${route.endpointB.pin}`
      : 'Point-to-point route';

  return (
    <div className="stack">
      <div>
        <button
          id="route-detail-back-btn"
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onBack}
          style={{ marginBottom: 14 }}
        >
          <ArrowLeft size={15} />
          Back to Routes
        </button>

        <div className="page-header" style={{ marginBottom: 0 }}>
          <div>
            <h1
              className="page-title"
              style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
            >
              {routeMeta?.customName ? (
                <>
                  {routeMeta.pinned && <Pin size={18} color="#0F6B4F" />}
                  <span>{routeMeta.customName}</span>
                </>
              ) : route.isLocalLoop ? (
                <>
                  {routeMeta?.pinned && <Pin size={18} color="#0F6B4F" />}
                  <Repeat size={20} color="#0F6B4F" />
                  <span>{route.endpointA.label}</span>
                </>
              ) : (
                <>
                  {routeMeta?.pinned && <Pin size={18} color="#0F6B4F" />}
                  <span>{route.endpointA.label}</span>
                  <ArrowLeftRight size={18} color="#0F6B4F" />
                  <span>{route.endpointB.label}</span>
                </>
              )}
            </h1>
            <p className="page-subtitle">
              {routeMeta?.customName ? `${autoTitle} · ` : ''}
              {pinText} · {route.tripCount} trip{route.tripCount === 1 ? '' : 's'} ·{' '}
              {formatDistance(route.totalDistanceKm)}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {routeMeta?.tag && (
              <span className="badge badge-emerald">{ROUTE_TAG_LABELS[routeMeta.tag]}</span>
            )}
            {route.isSmallSample && <span className="badge badge-neutral">Small sample</span>}
            <button
              id="route-detail-edit-btn"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={openEditModal}
            >
              <Pencil size={14} />
              Edit
            </button>
          </div>
        </div>
      </div>

      {/* Savings Strip */}
      <section className="kpi-grid" style={{ marginBottom: 0 }} aria-label="Route summary metrics">
        <div className="kpi-card">
          <div className="kpi-label">Total Saved</div>
          <div className="kpi-value emerald tabular">
            {formatCurrency(route.totalNetSavings, sym)}
          </div>
          <div className="kpi-sub">
            {route.estimatedMonthlySavings !== null
              ? `~${formatCurrency(route.estimatedMonthlySavings, sym)}/mo pace`
              : 'Across recorded trips'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Distance</div>
          <div className="kpi-value tabular">{formatDistance(route.totalDistanceKm)}</div>
          <div className="kpi-sub">{route.tripCount} recorded trips</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Petrol Avoided</div>
          <div className="kpi-value amber tabular">{formatLitres(route.totalPetrolLitres)}</div>
          <div className="kpi-sub">{settings.petrolMileageKmpl} km/L baseline</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Avg Efficiency</div>
          <div className="kpi-value tabular">
            {route.avgEfficiencyKmPerKwh !== null
              ? `${route.avgEfficiencyKmPerKwh.toFixed(2)}`
              : '—'}
          </div>
          <div className="kpi-sub">km/kWh weighted</div>
        </div>
      </section>

      {/* Outbound vs Return comparison OR Local combined summary */}
      <div className="card stack" style={{ gap: 14 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="card-title">
              {route.isLocalLoop ? 'Local Trip Summary' : 'Outbound vs. Return Comparison'}
            </h2>
            <p className="card-desc">{insightText}</p>
          </div>
        </div>

        {route.isLocalLoop ? (
          <LegCard
            title={`All local trips (${route.endpointA.label})`}
            metrics={route.outbound}
            isBest={false}
            deltaPct={null}
          />
        ) : (
          <div className="leg-grid">
            <LegCard
              title={`${shortenLocation(route.endpointA.label)} → ${shortenLocation(route.endpointB.label)}`}
              metrics={route.outbound}
              isBest={route.moreEfficientLeg === 'outbound'}
              deltaPct={route.efficiencyDeltaPct}
            />
            <LegCard
              title={`${shortenLocation(route.endpointB.label)} → ${shortenLocation(route.endpointA.label)}`}
              metrics={route.returnLeg}
              isBest={route.moreEfficientLeg === 'return'}
              deltaPct={route.efficiencyDeltaPct}
            />
          </div>
        )}
      </div>

      {/* Trips in this route */}
      <div className="card stack" style={{ gap: 12 }}>
        <h2 className="card-title">Trips in this route ({route.trips.length})</h2>

        <div className="desktop-only">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date &amp; Direction</th>
                  <th className="text-right">Distance</th>
                  <th className="text-right">Efficiency</th>
                  <th className="text-right">Saved</th>
                  <th style={{ width: 44 }} />
                </tr>
              </thead>
              <tbody>
                {route.trips.map((t) => (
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
                      </div>
                    </td>
                    <td className="text-right tabular">{formatDistance(t.distanceKm)}</td>
                    <td className="text-right tabular">
                      {t.avgEfficiencyKmPerKwh !== null
                        ? `${t.avgEfficiencyKmPerKwh.toFixed(2)} km/kWh`
                        : '—'}
                    </td>
                    <td className="text-right tabular text-emerald">
                      {formatCurrency(t.netSavings, sym, true)}
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="icon-btn danger"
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

        <div className="trip-cards-mobile mobile-only">
          {route.trips.map((t) => (
            <div key={t.id} className="trip-card-item">
              <div className="trip-card-top">
                <div>
                  <div className="trip-route" style={{ fontSize: '0.86rem' }}>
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
                    Efficiency
                  </div>
                  <strong>
                    {t.avgEfficiencyKmPerKwh !== null
                      ? `${t.avgEfficiencyKmPerKwh.toFixed(1)}`
                      : '—'}
                  </strong>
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
      </div>

      {/* Edit Route Modal */}
      {editOpen && (
        <div className="modal-backdrop" role="presentation" onClick={() => setEditOpen(false)}>
          <form
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-route-modal-title"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveEdit}
          >
            <h2 id="edit-route-modal-title" className="modal-title">
              Edit Route
            </h2>

            <div className="field">
              <label htmlFor="route-custom-name">Custom Name</label>
              <input
                id="route-custom-name"
                type="text"
                className="input"
                placeholder={autoTitle}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                maxLength={60}
              />
              <p className="field-hint">Leave blank to use the automatic locality name.</p>
            </div>

            <div className="field">
              <label>Tag</label>
              <div className="chip-row">
                <button
                  type="button"
                  className={`filter-chip ${draftTag === undefined ? 'active' : ''}`}
                  onClick={() => setDraftTag(undefined)}
                >
                  None
                </button>
                {ROUTE_TAGS.map((tag) => (
                  <button
                    key={tag}
                    id={`route-tag-option-${tag}`}
                    type="button"
                    className={`filter-chip ${draftTag === tag ? 'active' : ''}`}
                    onClick={() => setDraftTag(tag)}
                  >
                    {ROUTE_TAG_LABELS[tag]}
                  </button>
                ))}
              </div>
            </div>

            <label className="toggle-row">
              <span>Pin to Dashboard</span>
              <input
                id="route-pin-checkbox"
                type="checkbox"
                checked={draftPinned}
                onChange={(e) => setDraftPinned(e.target.checked)}
              />
            </label>

            <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
              <button
                id="route-reset-meta-btn"
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleResetEdit}
              >
                Reset
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setEditOpen(false)}
                >
                  Cancel
                </button>
                <button id="route-save-meta-btn" type="submit" className="btn btn-primary btn-sm">
                  Save
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Delete Trip Confirmation Modal */}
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
            aria-labelledby="route-delete-trip-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="route-delete-trip-modal-title" className="modal-title">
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
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPendingDeleteTrip(null)}
              >
                Cancel
              </button>
              <button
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
    </div>
  );
}
