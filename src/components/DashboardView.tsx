import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Droplet,
  Gauge,
  IndianRupee,
  Pin,
  RefreshCw,
  Route,
  Upload,
  Zap,
} from 'lucide-react';
import type { AppSettings, AppView, ComputedTrip } from '../types';
import { groupTripsByPeriod, summarizeComputedTrips } from '../lib/calculations';
import {
  findPinnedRouteKey,
  ROUTE_TAG_LABELS,
  type RouteMetaMap,
} from '../lib/routeMeta';
import { clusterTripsIntoRoutes } from '../lib/routes';
import { analyzeSpeedEfficiency } from '../lib/speedAnalytics';
import { formatCurrency, formatDisplayDate, formatDistance, formatLitres } from '../lib/formatters';

interface DashboardViewProps {
  computedTrips: ComputedTrip[];
  settings: AppSettings;
  routeMetaMap: RouteMetaMap;
  isLoading?: boolean;
  loadError?: string | null;
  onRetry?: () => void;
  onOpenRoute?: (routeKey: string | null) => void;
  onOpenInsights?: () => void;
  onNavigate: (view: AppView) => void;
}

export function DashboardView({
  computedTrips,
  settings,
  routeMetaMap,
  isLoading = false,
  loadError = null,
  onRetry,
  onOpenRoute,
  onOpenInsights,
  onNavigate,
}: DashboardViewProps) {
  const [granularity, setGranularity] = useState<'weekly' | 'monthly'>('weekly');
  const [rangeFilter, setRangeFilter] = useState<'all' | '30d' | '90d'>('all');

  const filteredTrips = useMemo(() => {
    if (rangeFilter === 'all' || computedTrips.length === 0) return computedTrips;
    const days = rangeFilter === '30d' ? 30 : 90;
    const latest = computedTrips.reduce(
      (max, t) => (t.startDate > max ? t.startDate : max),
      computedTrips[0].startDate
    );
    const cutoff = new Date(`${latest}T00:00:00Z`);
    cutoff.setUTCDate(cutoff.getUTCDate() - days);
    const cutoffStr = cutoff.toISOString().slice(0, 10);
    return computedTrips.filter((t) => t.startDate >= cutoffStr);
  }, [computedTrips, rangeFilter]);

  const summary = useMemo(() => summarizeComputedTrips(filteredTrips), [filteredTrips]);
  const featuredRouteInfo = useMemo(() => {
    const { routes, localRoutes } = clusterTripsIntoRoutes(filteredTrips, { minDistanceKm: 1 });
    const pinnedKey = findPinnedRouteKey(routeMetaMap);
    if (pinnedKey) {
      const pinned =
        routes.find((r) => r.routeKey === pinnedKey) ??
        localRoutes.find((r) => r.routeKey === pinnedKey);
      if (pinned) {
        return { route: pinned, isPinned: true };
      }
    }
    return routes[0] ? { route: routes[0], isPinned: false } : null;
  }, [filteredTrips, routeMetaMap]);

  const speedSummary = useMemo(
    () =>
      analyzeSpeedEfficiency(filteredTrips, {
        mode: 'avg',
        minDistanceKm: 1,
        electricityRatePerKwh: settings.electricityRatePerKwh,
      }),
    [filteredTrips, settings.electricityRatePerKwh]
  );

  const chartData = useMemo(
    () =>
      groupTripsByPeriod(filteredTrips, granularity).map((p) => ({
        name: p.label,
        'Petrol Cost': Math.round(p.petrolCost),
        'EV Cost': Math.round(p.evCost),
        'Money Saved': Math.round(p.netSavings),
        distance: Math.round(p.distanceKm * 10) / 10,
      })),
    [filteredTrips, granularity]
  );

  if (isLoading) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">Savings Dashboard</h1>
            <p className="page-subtitle">
              Track how much your {settings.vehicleName || 'EV'} saves compared to a{' '}
              {settings.petrolMileageKmpl} km/L petrol car.
            </p>
          </div>
        </div>

        <div className="card empty-state" aria-busy="true" aria-live="polite">
          <div className="spinner" role="status" aria-label="Loading" />
          <h2 className="empty-title">Loading your savings…</h2>
          <p className="empty-desc">Reading your saved trips from this device.</p>
        </div>
      </div>
    );
  }

  if (loadError && computedTrips.length === 0) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">Savings Dashboard</h1>
            <p className="page-subtitle">
              Track how much your {settings.vehicleName || 'EV'} saves compared to a{' '}
              {settings.petrolMileageKmpl} km/L petrol car.
            </p>
          </div>
        </div>

        <div className="card empty-state" role="alert">
          <div className="empty-icon" style={{ background: 'var(--amber-50)', color: 'var(--amber-700)' }}>
            <AlertCircle size={28} />
          </div>
          <h2 className="empty-title">Couldn&apos;t load saved trips yet</h2>
          <p className="empty-desc">
            {loadError} Close any other open VoltSave tabs and tap Retry, or continue using Upload and Settings.
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            {onRetry && (
              <button
                id="dashboard-retry-btn"
                type="button"
                className="btn btn-primary"
                onClick={onRetry}
              >
                <RefreshCw size={16} />
                Retry
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onNavigate('upload')}
            >
              <Upload size={16} />
              Upload Trip History
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (computedTrips.length === 0) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">Savings Dashboard</h1>
            <p className="page-subtitle">
              Track how much your {settings.vehicleName || 'EV'} saves compared to a{' '}
              {settings.petrolMileageKmpl} km/L petrol car.
            </p>
          </div>
        </div>

        <div className="card empty-state">
          <div className="empty-icon">
            <IndianRupee size={30} />
          </div>
          <h2 className="empty-title">Upload your first Suzuki Connect export</h2>
          <p className="empty-desc">
            Import a weekly or monthly <strong>.csv</strong> or <strong>.xlsx</strong> trip history
            file. Everything stays privately on your device inside IndexedDB—no account needed.
          </p>
          <button
            id="empty-upload-cta"
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate('upload')}
          >
            <Upload size={17} />
            Upload Trip History
          </button>
        </div>
      </div>
    );
  }

  const sym = settings.currencySymbol;
  const savingsPct =
    summary.totalPetrolCost > 0
      ? Math.round((summary.totalNetSavings / summary.totalPetrolCost) * 100)
      : 0;

  return (
    <div className="stack">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Savings Dashboard</h1>
          <p className="page-subtitle">
            {summary.firstDate && summary.lastDate
              ? `${formatDisplayDate(summary.firstDate)} – ${formatDisplayDate(summary.lastDate)} · ${summary.tripCount} trips`
              : `${summary.tripCount} trips logged`}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="segmented" role="group" aria-label="Date range filter">
            {(['30d', '90d', 'all'] as const).map((r) => (
              <button
                key={r}
                id={`range-${r}`}
                type="button"
                className={rangeFilter === r ? 'active' : ''}
                onClick={() => setRangeFilter(r)}
              >
                {r === 'all' ? 'All' : r.toUpperCase()}
              </button>
            ))}
          </div>
          <button
            id="dashboard-upload-btn"
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onNavigate('upload')}
          >
            <Upload size={15} />
            Upload Export
          </button>
        </div>
      </div>

      {/* Hero Net Savings Banner */}
      <section className="hero-savings" aria-label="Total money saved">
        <div className="hero-top">
          <div>
            <p className="hero-label">
              {settings.electricityRatePerKwh > 0
                ? 'Net money saved vs petrol'
                : 'Gross petrol cost avoided'}
            </p>
            <p className="hero-amount tabular">{formatCurrency(summary.totalNetSavings, sym)}</p>
            <p className="hero-note">
              Compared to a {settings.petrolMileageKmpl} km/L petrol car
              {summary.avgPetrolPriceUsed > 0
                ? ` at avg ${sym}${summary.avgPetrolPriceUsed.toFixed(2)}/L`
                : ''}
              {savingsPct > 0 ? ` · ${savingsPct}% lower running cost` : ''}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-light btn-sm"
            onClick={() => onNavigate('settings')}
          >
            Adjust Rates
            <ArrowRight size={14} />
          </button>
        </div>

        <div className="hero-breakdown">
          <div>
            <div className="hero-stat-label">Petrol Cost Avoided</div>
            <div className="hero-stat-value tabular">
              {formatCurrency(summary.totalPetrolCost, sym)}
            </div>
          </div>
          <div>
            <div className="hero-stat-label">
              EV Charging Cost ({sym}
              {settings.electricityRatePerKwh}/kWh)
            </div>
            <div className="hero-stat-value tabular">
              {formatCurrency(summary.totalEvCost, sym)}
            </div>
          </div>
          <div>
            <div className="hero-stat-label">Savings per km</div>
            <div className="hero-stat-value tabular">
              {sym}
              {summary.savingsPerKm.toFixed(2)}/km
            </div>
          </div>
          <div>
            <div className="hero-stat-label">Running Cost Comparison</div>
            <div className="hero-stat-value tabular">
              {sym}
              {summary.costPerKmEv.toFixed(2)} vs {sym}
              {summary.costPerKmPetrol.toFixed(2)}/km
            </div>
          </div>
        </div>
      </section>

      {/* KPI Cards */}
      <section className="kpi-grid" aria-label="Key metrics">
        <div className="kpi-card">
          <div className="kpi-label">
            <Route size={15} />
            Distance Travelled
          </div>
          <div className="kpi-value tabular">{formatDistance(summary.totalDistanceKm)}</div>
          <div className="kpi-sub">{summary.tripCount} recorded trips</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <Droplet size={15} />
            Petrol Avoided
          </div>
          <div className="kpi-value amber tabular">
            {formatLitres(summary.totalPetrolLitres)}
          </div>
          <div className="kpi-sub">At {settings.petrolMileageKmpl} km/L baseline</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <Zap size={15} />
            EV Energy Used
          </div>
          <div className="kpi-value emerald tabular">
            {summary.totalEvEnergyKwh.toFixed(1)} kWh
          </div>
          <div className="kpi-sub">
            {summary.avgEvEfficiency
              ? `${summary.avgEvEfficiency.toFixed(2)} km/kWh avg`
              : 'Estimated from file'}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <IndianRupee size={15} />
            Avg Petrol Rate
          </div>
          <div className="kpi-value tabular">
            {sym}
            {(summary.avgPetrolPriceUsed || settings.defaultPetrolPrice).toFixed(2)}
          </div>
          <div className="kpi-sub">Per litre ({settings.cityLabel || 'Local'})</div>
        </div>
      </section>

      {/* Highlights: Featured Route + Speed Sweet Spot */}
      {(featuredRouteInfo || speedSummary.eligibleTripCount > 0) && (
        <section className="highlight-grid" aria-label="Route and speed highlights">
          {featuredRouteInfo && (() => {
            const { route, isPinned } = featuredRouteInfo;
            const meta = routeMetaMap[route.routeKey];
            return (
              <div className="card top-route-card" aria-label={isPinned ? 'Pinned route' : 'Most frequent route'}>
                <div className="top-route-info">
                  <span
                    className="kpi-label"
                    style={{ textTransform: 'uppercase', letterSpacing: '0.04em', fontSize: '0.72rem' }}
                  >
                    {isPinned ? (
                      <>
                        <Pin size={12} color="#0F6B4F" />
                        Pinned Route
                      </>
                    ) : (
                      'Most Frequent Route'
                    )}
                  </span>
                  <div className="top-route-title">
                    {meta?.customName ? (
                      <span>{meta.customName}</span>
                    ) : route.isLocalLoop ? (
                      <span>{route.endpointA.label}</span>
                    ) : (
                      <>
                        <span>{route.endpointA.label}</span>
                        <ArrowLeftRight size={15} color="#0F6B4F" />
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
                  <p className="card-desc" style={{ margin: 0 }}>
                    {route.tripCount} trip{route.tripCount === 1 ? '' : 's'}
                    {!route.isLocalLoop
                      ? ` (${route.outbound.tripCount}↑ ${route.returnLeg.tripCount}↓)`
                      : ' (local)'}{' '}
                    ·{' '}
                    <strong className="text-emerald tabular">
                      {formatCurrency(route.totalNetSavings, sym)} saved
                    </strong>
                    {route.efficiencyDeltaPct !== null &&
                    route.efficiencyDeltaPct > 0 &&
                    route.moreEfficientLeg
                      ? ` · ${route.moreEfficientLeg === 'return' ? 'Return' : 'Outbound'} +${route.efficiencyDeltaPct.toFixed(1)}%`
                      : ''}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    id="dashboard-top-route-btn"
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onOpenRoute?.(route.routeKey)}
                  >
                    View Route
                    <ArrowRight size={14} />
                  </button>
                  <button
                    id="dashboard-all-routes-btn"
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onOpenRoute?.(null)}
                  >
                    All Routes
                  </button>
                </div>
              </div>
            );
          })()}

          {speedSummary.eligibleTripCount > 0 && (
            <div className="card top-route-card" aria-label="Efficiency sweet spot">
              <div className="top-route-info">
                <span
                  className="kpi-label"
                  style={{ textTransform: 'uppercase', letterSpacing: '0.04em', fontSize: '0.72rem' }}
                >
                  <Gauge size={13} color="#0F6B4F" />
                  Efficiency Sweet Spot
                </span>
                {speedSummary.sweetSpotBand &&
                speedSummary.sweetSpotBand.weightedEfficiencyKmPerKwh !== null ? (
                  <>
                    <div className="top-route-title tabular">
                      {speedSummary.sweetSpotBand.shortLabel} km/h ·{' '}
                      {speedSummary.sweetSpotBand.weightedEfficiencyKmPerKwh.toFixed(2)} km/kWh
                    </div>
                    <p className="card-desc" style={{ margin: 0 }}>
                      {speedSummary.sweetSpotAdvantagePct !== null && speedSummary.worstBand
                        ? `+${speedSummary.sweetSpotAdvantagePct.toFixed(1)}% better than ${speedSummary.worstBand.shortLabel} km/h`
                        : `${speedSummary.sweetSpotBand.tripCount} trips in best band`}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="top-route-title">Explore Speed Insights</div>
                    <p className="card-desc" style={{ margin: 0 }}>
                      See efficiency across city crawl, cruising, and highway speeds.
                    </p>
                  </>
                )}
              </div>
              <button
                id="dashboard-insights-btn"
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onOpenInsights?.()}
              >
                Explore Insights
                <ArrowRight size={14} />
              </button>
            </div>
          )}
        </section>
      )}

      {/* Chart + Summary */}
      <div className="two-col">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Cost vs Savings Over Time</h2>
              <p className="card-desc">
                Petrol equivalent cost compared with your actual EV spend
              </p>
            </div>
            <div className="segmented" role="group" aria-label="Chart grouping">
              <button
                id="chart-weekly"
                type="button"
                className={granularity === 'weekly' ? 'active' : ''}
                onClick={() => setGranularity('weekly')}
              >
                Weekly
              </button>
              <button
                id="chart-monthly"
                type="button"
                className={granularity === 'monthly' ? 'active' : ''}
                onClick={() => setGranularity('monthly')}
              >
                Monthly
              </button>
            </div>
          </div>

          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5EBE8" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#6D7F78', fontSize: 12 }}
                  axisLine={{ stroke: '#DDE4E0' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#6D7F78', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${sym}${v}`}
                  width={62}
                />
                <Tooltip
                  formatter={(value) => formatCurrency(Number(value), sym)}
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid #DDE4E0',
                    boxShadow: '0 6px 18px rgba(15,32,26,0.08)',
                    fontSize: 13,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                <Bar dataKey="Petrol Cost" fill="#CF6724" radius={[6, 6, 0, 0]} maxBarSize={36} />
                <Bar dataKey="Money Saved" fill="#0F6B4F" radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">How Your Savings Are Calculated</h2>
              <p className="card-desc">Transparent formula using your current settings</p>
            </div>
          </div>
          <div className="summary-list">
            <div className="summary-row">
              <span>1. Petrol litres avoided</span>
              <strong className="tabular">
                {summary.totalDistanceKm.toFixed(1)} ÷ {settings.petrolMileageKmpl} ={' '}
                {summary.totalPetrolLitres.toFixed(1)} L
              </strong>
            </div>
            <div className="summary-row">
              <span>2. Equivalent petrol spend</span>
              <strong className="tabular text-amber">
                {formatCurrency(summary.totalPetrolCost, sym)}
              </strong>
            </div>
            <div className="summary-row">
              <span>3. EV charging cost</span>
              <strong className="tabular">
                {summary.totalEvEnergyKwh.toFixed(1)} kWh × {sym}
                {settings.electricityRatePerKwh} = {formatCurrency(summary.totalEvCost, sym)}
              </strong>
            </div>
            <div
              className="summary-row"
              style={{ background: 'var(--emerald-50)', border: '1px solid var(--emerald-100)' }}
            >
              <span style={{ fontWeight: 700, color: 'var(--emerald-900)' }}>
                4. Total money saved
              </span>
              <strong className="tabular text-emerald" style={{ fontSize: '1.05rem' }}>
                {formatCurrency(summary.totalNetSavings, sym)}
              </strong>
            </div>
          </div>

          <div style={{ marginTop: 16 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ width: '100%' }}
              onClick={() => onNavigate('trips')}
            >
              View All {summary.tripCount} Trips
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
