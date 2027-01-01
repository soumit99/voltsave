import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  Gauge,
  LayoutDashboard,
  List,
  Settings,
  ShieldCheck,
  UploadCloud,
  Zap,
} from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { InsightsView } from './components/InsightsView';
import { SettingsView } from './components/SettingsView';
import { TripsView, type TripsOpenIntent } from './components/TripsView';
import { UploadView } from './components/UploadView';
import {
  DEFAULT_SETTINGS,
  db,
  ensureDefaultSettings,
  requestPersistentStorage,
} from './db';
import { computeTrips } from './lib/calculations';
import {
  loadRouteMetaMap,
  saveRouteMetaMap,
  updateRouteMetaEntry,
  type RouteMeta,
  type RouteMetaMap,
} from './lib/routeMeta';
import { consumeSharedTripFile, stripSharedQueryParam } from './lib/shareTarget';
import type { AppView } from './types';

const NAV_ITEMS: { id: AppView; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'upload', label: 'Upload', icon: UploadCloud },
  { id: 'trips', label: 'Trips', icon: List },
  { id: 'insights', label: 'Insights', icon: Gauge },
];

export function App() {
  const [view, setView] = useState<AppView>('dashboard');
  const [toast, setToast] = useState<string | null>(null);
  const [storagePersisted, setStoragePersisted] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [dbTimedOut, setDbTimedOut] = useState(false);
  const [dbRetryKey, setDbRetryKey] = useState(0);
  const [sharedFile, setSharedFile] = useState<{ file: File; id: number } | null>(null);
  const [tripsIntent, setTripsIntent] = useState<TripsOpenIntent | null>(null);
  const [routeMetaMap, setRouteMetaMap] = useState<RouteMetaMap>(() => loadRouteMetaMap());
  const handledShareRef = useRef(false);

  const settingsQuery = useLiveQuery(() => db.settings.get('default'), [dbRetryKey]);
  const tripsQuery = useLiveQuery(() => db.trips.toArray(), [dbRetryKey]);
  const fuelPricesQuery = useLiveQuery(() => db.fuelPrices.toArray(), [dbRetryKey]);

  const settings = settingsQuery ?? DEFAULT_SETTINGS;
  const trips = tripsQuery ?? [];
  const fuelPrices = fuelPricesQuery ?? [];

  const isDashboardLoading = tripsQuery === undefined && !dbError && !dbTimedOut;
  const dashboardLoadError =
    tripsQuery === undefined
      ? (dbError ?? (dbTimedOut ? 'Local storage is taking longer than expected to respond.' : null))
      : null;

  useEffect(() => {
    let cancelled = false;
    let timeoutId: number | undefined;

    const initPromise = db.open().then(() => ensureDefaultSettings());
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = window.setTimeout(() => {
        reject(new Error('Opening local storage timed out.'));
      }, 5000);
    });

    void Promise.race([initPromise, timeoutPromise])
      .then(() => {
        if (!cancelled) setDbError(null);
      })
      .catch((err) => {
        if (!cancelled) {
          setDbError(err instanceof Error ? err.message : 'Could not open local IndexedDB storage.');
        }
      })
      .finally(() => {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      });

    void requestPersistentStorage().then(({ persisted }) => {
      if (!cancelled) setStoragePersisted(persisted);
    });

    return () => {
      cancelled = true;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, [dbRetryKey]);

  useEffect(() => {
    if (tripsQuery !== undefined) {
      setDbTimedOut(false);
      setDbError(null);
      return;
    }
    if (dbError) return;

    const timer = window.setTimeout(() => {
      setDbTimedOut(true);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [tripsQuery, dbError, dbRetryKey]);

  useEffect(() => {
    if (handledShareRef.current) return;
    const sharedParam = new URLSearchParams(window.location.search).get('shared');
    if (!sharedParam) return;

    handledShareRef.current = true;
    const currentUrl = window.location.href;
    setView('upload');
    stripSharedQueryParam();

    if (sharedParam === 'error') {
      setToast("Couldn't read the shared file. Please pick it manually.");
      return;
    }

    if (sharedParam === '1') {
      void consumeSharedTripFile(currentUrl).then(({ file, error }) => {
        if (file) {
          setSharedFile({ file, id: Date.now() });
        } else {
          setToast(error || 'No shared file found. Please pick it manually.');
        }
      });
    }
  }, []);

  const clearSharedFile = useCallback(() => {
    setSharedFile(null);
  }, []);

  const handleOpenRoute = useCallback((routeKey: string | null) => {
    setTripsIntent({ mode: 'routes', routeKey, nonce: Date.now() });
    setView('trips');
  }, []);

  const handleOpenInsights = useCallback(() => {
    setView('insights');
  }, []);

  const handleSaveRouteMeta = useCallback((routeKey: string, next: RouteMeta) => {
    setRouteMetaMap((prev) => saveRouteMetaMap(updateRouteMetaEntry(prev, routeKey, next)));
  }, []);

  const refreshRouteMeta = useCallback(() => {
    setRouteMetaMap(loadRouteMetaMap());
  }, []);

  const clearTripsIntent = useCallback(() => {
    setTripsIntent(null);
  }, []);

  const handleRetryDb = useCallback(() => {
    setDbError(null);
    setDbTimedOut(false);
    setDbRetryKey((k) => k + 1);
  }, []);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const computedTrips = useMemo(
    () => computeTrips(trips, fuelPrices, settings),
    [trips, fuelPrices, settings]
  );

  const existingTripIds = useMemo(() => new Set(trips.map((t) => t.id)), [trips]);

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <Zap size={19} />
          </div>
          <div className="brand-text">
            <span className="brand-name">VoltSave</span>
            <span className="brand-sub">EV vs Petrol Tracker</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                id={`nav-${item.id}`}
                type="button"
                className={`nav-item ${view === item.id ? 'active' : ''}`}
                onClick={() => setView(item.id)}
              >
                <Icon size={18} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <button
            id="nav-settings"
            type="button"
            className={`nav-item ${view === 'settings' ? 'active' : ''}`}
            onClick={() => setView('settings')}
            style={{ width: '100%', marginBottom: 6 }}
          >
            <Settings size={17} />
            Settings
          </button>
          <div className="sidebar-footer-title">
            <ShieldCheck size={15} color="#0F6B4F" />
            Offline &amp; Private
          </div>
          <p className="sidebar-footer-desc">
            {isDashboardLoading
              ? 'Loading local IndexedDB…'
              : `${trips.length} trip${trips.length === 1 ? '' : 's'} stored locally in IndexedDB.`}
            {storagePersisted ? ' Persistent storage is enabled.' : ''}
          </p>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="mobile-header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <Zap size={18} />
          </div>
          <div className="brand-text">
            <span className="brand-name">VoltSave</span>
            <span className="brand-sub">{settings.vehicleName || 'EV'} vs {settings.petrolMileageKmpl} km/L</span>
          </div>
        </div>
        <button
          id="header-settings-btn"
          type="button"
          className={`icon-btn header-icon-btn ${view === 'settings' ? 'active' : ''}`}
          aria-label="Settings"
          title="Settings"
          onClick={() => setView('settings')}
        >
          <Settings size={17} />
        </button>
      </header>

      {/* Main Content */}
      <main className="main-area">
        {view === 'dashboard' && (
          <DashboardView
            computedTrips={computedTrips}
            settings={settings}
            routeMetaMap={routeMetaMap}
            isLoading={isDashboardLoading}
            loadError={dashboardLoadError}
            onRetry={handleRetryDb}
            onOpenRoute={handleOpenRoute}
            onOpenInsights={handleOpenInsights}
            onNavigate={setView}
          />
        )}
        {view === 'upload' && (
          <UploadView
            settings={settings}
            existingTripIds={existingTripIds}
            sharedFile={sharedFile}
            onSharedFileConsumed={clearSharedFile}
            onNavigate={setView}
            onNotify={notify}
          />
        )}
        {view === 'trips' && (
          <TripsView
            computedTrips={computedTrips}
            settings={settings}
            routeMetaMap={routeMetaMap}
            onSaveRouteMeta={handleSaveRouteMeta}
            openIntent={tripsIntent}
            onOpenIntentHandled={clearTripsIntent}
            onNavigate={setView}
            onNotify={notify}
          />
        )}
        {view === 'insights' && (
          <InsightsView
            computedTrips={computedTrips}
            settings={settings}
            onNavigate={setView}
          />
        )}
        {view === 'settings' && (
          <SettingsView
            settings={settings}
            fuelPrices={fuelPrices}
            tripCount={trips.length}
            storagePersisted={storagePersisted}
            onRouteMetaChanged={refreshRouteMeta}
            onNotify={notify}
          />
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="bottom-nav" aria-label="Mobile navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              id={`mobile-nav-${item.id}`}
              type="button"
              className={`bottom-nav-btn ${view === item.id ? 'active' : ''}`}
              onClick={() => setView(item.id)}
            >
              <Icon size={20} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <CheckCircle2 size={16} color="#5EEAD4" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
