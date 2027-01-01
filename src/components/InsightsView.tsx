import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Gauge, TrendingDown, TrendingUp, Upload, Zap } from 'lucide-react';
import {
  analyzeSpeedEfficiency,
  type SpeedMetricMode,
} from '../lib/speedAnalytics';
import {
  formatDisplayDate,
  formatDistance,
  shortenLocation,
} from '../lib/formatters';
import type { AppSettings, AppView, ComputedTrip } from '../types';

interface InsightsViewProps {
  computedTrips: ComputedTrip[];
  settings: AppSettings;
  onNavigate?: (view: AppView) => void;
}

function TripMiniList({
  trips,
  tone,
}: {
  trips: ComputedTrip[];
  tone: 'emerald' | 'amber';
}) {
  if (trips.length === 0) {
    return <p className="field-hint">Not enough eligible trips yet.</p>;
  }

  return (
    <div className="insight-trip-list">
      {trips.map((t) => (
        <div key={t.id} className="insight-trip-row">
          <div style={{ minWidth: 0 }}>
            <div className="trip-route" style={{ fontSize: '0.85rem' }}>
              <span>{shortenLocation(t.startLocation)}</span>
              <ArrowRight size={12} className="text-muted" />
              <span>{shortenLocation(t.endLocation)}</span>
            </div>
            <div className="trip-meta">
              {formatDisplayDate(t.startDate)} · {formatDistance(t.distanceKm)}
              {t.avgSpeedKmh !== null ? ` · Avg ${t.avgSpeedKmh.toFixed(1)}` : ''}
              {t.maxSpeedKmh !== null ? ` / Max ${Math.round(t.maxSpeedKmh)} km/h` : ''}
            </div>
          </div>
          <span
            className={`badge ${tone === 'emerald' ? 'badge-emerald' : 'badge-amber'} tabular`}
            style={{ flexShrink: 0 }}
          >
            {t.avgEfficiencyKmPerKwh !== null
              ? `${t.avgEfficiencyKmPerKwh.toFixed(2)} km/kWh`
              : '—'}
          </span>
        </div>
      ))}
    </div>
  );
}

export function InsightsView({ computedTrips, settings, onNavigate }: InsightsViewProps) {
  const [speedMode, setSpeedMode] = useState<SpeedMetricMode>('avg');
  const [minDistanceKm, setMinDistanceKm] = useState<1 | 5>(1);
  const [selectedBandKey, setSelectedBandKey] = useState<string | null>(null);

  const analytics = useMemo(
    () =>
      analyzeSpeedEfficiency(computedTrips, {
        mode: speedMode,
        minDistanceKm,
        electricityRatePerKwh: settings.electricityRatePerKwh,
      }),
    [computedTrips, speedMode, minDistanceKm, settings.electricityRatePerKwh]
  );

  const activeBand = useMemo(
    () =>
      selectedBandKey
        ? (analytics.bands.find((b) => b.key === selectedBandKey) ?? null)
        : null,
    [analytics.bands, selectedBandKey]
  );

  const chartData = analytics.bands.map((b) => ({
    key: b.key,
    name: b.shortLabel,
    fullLabel: b.label,
    efficiency:
      b.weightedEfficiencyKmPerKwh !== null
        ? Math.round(b.weightedEfficiencyKmPerKwh * 100) / 100
        : 0,
    trips: b.tripCount,
    km: Math.round(b.totalDistanceKm * 10) / 10,
    isSweetSpot: b.isSweetSpot,
  }));

  const bestList = activeBand ? activeBand.trips.slice(0, 3) : analytics.bestTrips;
  const worstList = activeBand
    ? [...activeBand.trips].reverse().slice(0, 3)
    : analytics.worstTrips;

  if (computedTrips.length === 0) {
    return (
      <div className="stack">
        <div className="page-header" style={{ marginBottom: 0 }}>
          <div>
            <h1 className="page-title">Speed Insights</h1>
            <p className="page-subtitle">Find the speed band where your EV runs most efficiently.</p>
          </div>
        </div>
        <div className="card empty-state">
          <div className="empty-icon">
            <Gauge size={26} />
          </div>
          <h2 className="card-title">No trips yet</h2>
          <p className="card-desc">
            Upload your Suzuki Connect CSV or Excel trip history to see speed efficiency insights.
          </p>
          {onNavigate && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate('upload')}
            >
              <Upload size={16} />
              Upload Trip History
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Speed Insights</h1>
          <p className="page-subtitle">Find the speed band where your EV runs most efficiently.</p>
        </div>
      </div>

      {/* Controls */}
      <div className="routes-meta-bar">
        <div className="segmented" role="group" aria-label="Speed metric">
          <button
            id="insights-mode-avg"
            type="button"
            className={speedMode === 'avg' ? 'active' : ''}
            onClick={() => {
              setSpeedMode('avg');
              setSelectedBandKey(null);
            }}
          >
            Avg. Speed
          </button>
          <button
            id="insights-mode-max"
            type="button"
            className={speedMode === 'max' ? 'active' : ''}
            onClick={() => {
              setSpeedMode('max');
              setSelectedBandKey(null);
            }}
          >
            Max. Speed
          </button>
        </div>

        <div className="segmented" role="group" aria-label="Minimum trip distance">
          <button
            id="insights-min-1km"
            type="button"
            className={minDistanceKm === 1 ? 'active' : ''}
            onClick={() => setMinDistanceKm(1)}
          >
            ≥ 1 km
          </button>
          <button
            id="insights-min-5km"
            type="button"
            className={minDistanceKm === 5 ? 'active' : ''}
            onClick={() => setMinDistanceKm(5)}
          >
            ≥ 5 km
          </button>
        </div>
      </div>

      {/* Hero Callout */}
      <section className="hero-sweet-spot" aria-label="Efficiency sweet spot">
        <div className="sweet-spot-icon" aria-hidden="true">
          <Gauge size={22} />
        </div>
        <div>
          <p className="sweet-spot-eyebrow">
            {speedMode === 'avg' ? 'Average Speed' : 'Max Speed'} Sweet Spot
          </p>
          {analytics.sweetSpotBand &&
          analytics.sweetSpotBand.weightedEfficiencyKmPerKwh !== null ? (
            <>
              <h2 className="sweet-spot-title tabular">
                {analytics.sweetSpotBand.label} ·{' '}
                {analytics.sweetSpotBand.weightedEfficiencyKmPerKwh.toFixed(2)} km/kWh
              </h2>
              <p className="card-desc" style={{ marginTop: 4 }}>
                Based on {analytics.eligibleTripCount} eligible trips (≥ {minDistanceKm} km)
                {analytics.sweetSpotAdvantagePct !== null && analytics.worstBand
                  ? ` · +${analytics.sweetSpotAdvantagePct.toFixed(1)}% better than ${analytics.worstBand.shortLabel} km/h`
                  : ''}
                {analytics.excludedTripCount > 0
                  ? ` · ${analytics.excludedTripCount} short/blank skipped`
                  : ''}
              </p>
            </>
          ) : (
            <>
              <h2 className="sweet-spot-title">Need a few more trips</h2>
              <p className="card-desc" style={{ marginTop: 4 }}>
                At least 3 eligible trips (≥ {minDistanceKm} km) in a speed band are needed to
                highlight your sweet spot reliably.
              </p>
            </>
          )}
        </div>
      </section>

      {/* Bar Chart */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Efficiency by Speed Band</h2>
            <p className="card-desc">
              Weighted km/kWh across {speedMode === 'avg' ? 'average' : 'peak'} trip speeds. Tap a
              band below to filter Best / Worst trips.
            </p>
          </div>
          {activeBand && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSelectedBandKey(null)}
            >
              Clear Band ({activeBand.shortLabel})
            </button>
          )}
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
                width={42}
              />
              <Tooltip
                formatter={(value, _name, props) => {
                  const p = props?.payload as { trips?: number; km?: number } | undefined;
                  return [
                    `${Number(value).toFixed(2)} km/kWh (${p?.trips ?? 0} trips · ${p?.km ?? 0} km)`,
                    'Efficiency',
                  ];
                }}
                labelFormatter={(_label, payload) => {
                  const p = payload?.[0]?.payload as { fullLabel?: string } | undefined;
                  return p?.fullLabel ?? String(_label);
                }}
                contentStyle={{
                  borderRadius: 10,
                  border: '1px solid #DDE4E0',
                  boxShadow: '0 6px 18px rgba(15,32,26,0.08)',
                  fontSize: 13,
                }}
              />
              <Bar dataKey="efficiency" radius={[8, 8, 0, 0]} maxBarSize={56}>
                {chartData.map((entry) => {
                  const selected = selectedBandKey === entry.key;
                  const fill = entry.isSweetSpot
                    ? '#0F6B4F'
                    : selected
                      ? '#CF6724'
                      : '#94ABA2';
                  return (
                    <Cell
                      key={entry.key}
                      fill={fill}
                      fillOpacity={entry.trips === 0 ? 0.3 : 1}
                    />
                  );
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Interactive Band Cards */}
        <div className="band-grid" style={{ marginTop: 14 }}>
          {analytics.bands.map((b) => {
            const isSelected = selectedBandKey === b.key;
            return (
              <button
                key={b.key}
                id={`band-card-${b.key}`}
                type="button"
                className={`band-card ${b.isSweetSpot ? 'sweet' : ''} ${isSelected ? 'selected' : ''}`}
                disabled={b.tripCount === 0}
                onClick={() => setSelectedBandKey(isSelected ? null : b.key)}
              >
                <div className="band-card-top">
                  <span className="band-label">{b.shortLabel} km/h</span>
                  {b.isSweetSpot && (
                    <span className="badge badge-emerald" style={{ padding: '1px 7px', fontSize: '0.68rem' }}>
                      <Zap size={10} />
                      Best
                    </span>
                  )}
                </div>
                <div className="band-value tabular">
                  {b.weightedEfficiencyKmPerKwh !== null
                    ? `${b.weightedEfficiencyKmPerKwh.toFixed(2)}`
                    : '—'}
                </div>
                <div className="trip-meta" style={{ marginTop: 2 }}>
                  {b.tripCount} trip{b.tripCount === 1 ? '' : 's'} ·{' '}
                  {formatDistance(b.totalDistanceKm)}
                </div>
                {b.deltaVsWorstPct !== null && b.deltaVsWorstPct > 0 && (
                  <div className="text-emerald tabular" style={{ fontSize: '0.72rem', marginTop: 3 }}>
                    +{b.deltaVsWorstPct.toFixed(1)}% vs worst
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Best vs Worst Trips */}
      <div className="leg-grid">
        <div className="card stack" style={{ gap: 12 }}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <TrendingUp size={16} color="#0F6B4F" />
                Most Efficient {activeBand ? `(${activeBand.shortLabel})` : '(Top 3)'}
              </h2>
              <p className="card-desc">
                {activeBand ? 'Highest km/kWh in selected band' : 'Highest km/kWh overall'}
              </p>
            </div>
          </div>
          <TripMiniList trips={bestList} tone="emerald" />
        </div>

        <div className="card stack" style={{ gap: 12 }}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <TrendingDown size={16} color="#B25216" />
                Least Efficient {activeBand ? `(${activeBand.shortLabel})` : '(Bottom 3)'}
              </h2>
              <p className="card-desc">
                {activeBand ? 'Lowest km/kWh in selected band' : 'Lowest km/kWh overall'}
              </p>
            </div>
          </div>
          <TripMiniList trips={worstList} tone="amber" />
        </div>
      </div>
    </div>
  );
}
