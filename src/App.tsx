import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  LayoutDashboard,
  List,
  Settings,
  ShieldCheck,
  UploadCloud,
  Zap,
} from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { SettingsView } from './components/SettingsView';
import { TripsView } from './components/TripsView';
import { UploadView } from './components/UploadView';
import {
  DEFAULT_SETTINGS,
  db,
  ensureDefaultSettings,
  requestPersistentStorage,
} from './db';
import { computeTrips } from './lib/calculations';
import type { AppView } from './types';

const NAV_ITEMS: { id: AppView; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'upload', label: 'Upload', icon: UploadCloud },
  { id: 'trips', label: 'Trips', icon: List },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function App() {
  const [view, setView] = useState<AppView>('dashboard');
  const [toast, setToast] = useState<string | null>(null);
  const [storagePersisted, setStoragePersisted] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [dbRetryKey, setDbRetryKey] = useState(0);

  const settingsQuery = useLiveQuery(async () => {
    try {
      return await db.settings.get('default');
    } catch (err) {
      setDbError(err instanceof Error ? err.message : 'Failed to read settings from local storage.');
      return undefined;
    }
  }, [dbRetryKey]);

  const tripsQuery = useLiveQuery(async () => {
    try {
      const rows = await db.trips.toArray();
      setDbError(null);
      return rows;
    } catch (err) {
      setDbError(err instanceof Error ? err.message : 'Failed to read trips from local storage.');
      return undefined;
    }
  }, [dbRetryKey]);

  const fuelPricesQuery = useLiveQuery(async () => {
    try {
      return await db.fuelPrices.toArray();
    } catch (err) {
      setDbError(err instanceof Error ? err.message : 'Failed to read fuel prices from local storage.');
      return undefined;
    }
  }, [dbRetryKey]);

  const isLoadingDb = tripsQuery === undefined && !dbError;
  const settings = settingsQuery ?? DEFAULT_SETTINGS;
  const trips = tripsQuery ?? [];
  const fuelPrices = fuelPricesQuery ?? [];

  useEffect(() => {
    void ensureDefaultSettings().catch((err) => {
      setDbError(err instanceof Error ? err.message : 'Could not initialize local database.');
    });
    void requestPersistentStorage().then(({ persisted }) => {
      setStoragePersisted(persisted);
    });
  }, [dbRetryKey]);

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
          <div className="sidebar-footer-title">
            <ShieldCheck size={15} color="#0F6B4F" />
            Offline &amp; Private
          </div>
          <p className="sidebar-footer-desc">
            {isLoadingDb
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
        <span className="badge badge-emerald">Offline</span>
      </header>

      {/* Main Content */}
      <main className="main-area">
        {dbError ? (
          <div className="card empty-state" role="alert">
            <h1 className="empty-title">Couldn&apos;t read local data</h1>
            <p className="empty-desc">
              {dbError} Your saved data has not been cleared—tap Retry to reopen IndexedDB.
            </p>
            <button
              id="retry-db-btn"
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setDbError(null);
                setDbRetryKey((k) => k + 1);
              }}
            >
              Retry
            </button>
          </div>
        ) : isLoadingDb ? (
          <div className="card empty-state" aria-busy="true">
            <h1 className="empty-title">Loading your trips…</h1>
            <p className="empty-desc">Opening local IndexedDB storage on this device.</p>
          </div>
        ) : (
          <>
            {view === 'dashboard' && (
              <DashboardView
                computedTrips={computedTrips}
                settings={settings}
                onNavigate={setView}
              />
            )}
            {view === 'upload' && (
              <UploadView
                settings={settings}
                existingTripIds={existingTripIds}
                onNavigate={setView}
                onNotify={notify}
              />
            )}
            {view === 'trips' && (
              <TripsView
                computedTrips={computedTrips}
                settings={settings}
                onNavigate={setView}
                onNotify={notify}
              />
            )}
            {view === 'settings' && (
              <SettingsView
                settings={settings}
                fuelPrices={fuelPrices}
                tripCount={trips.length}
                storagePersisted={storagePersisted}
                onNotify={notify}
              />
            )}
          </>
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
