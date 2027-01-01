import { useRef, useState } from 'react';
import {
  Download,
  HardDrive,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { clearAllData, db, exportBackup, importBackup } from '../db';
import { formatDisplayDate } from '../lib/formatters';
import type { AppSettings, FuelPriceEntry } from '../types';

interface SettingsViewProps {
  settings: AppSettings;
  fuelPrices: FuelPriceEntry[];
  tripCount: number;
  storagePersisted: boolean;
  onRouteMetaChanged?: () => void;
  onNotify: (msg: string) => void;
}

interface WeeklyPriceGroup {
  weekStart: string;
  weekEnd: string;
  label: string;
  dates: string[];
  minPrice: number;
  maxPrice: number;
  note?: string;
}

function getIsoWeekStart(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() - day + 1);
  return dt.toISOString().slice(0, 10);
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function formatWeekLabel(weekStart: string, weekEnd: string): string {
  const [sy, sm, sd] = weekStart.split('-').map(Number);
  const [ey, em, ed] = weekEnd.split('-').map(Number);
  const startDt = new Date(Date.UTC(sy, sm - 1, sd));
  const endDt = new Date(Date.UTC(ey, em - 1, ed));
  const startStr = startDt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: sy !== ey ? 'numeric' : undefined,
    timeZone: 'UTC',
  });
  const endStr = endDt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return `${startStr} – ${endStr}`;
}

function groupFuelPricesByWeek(entries: FuelPriceEntry[]): WeeklyPriceGroup[] {
  const map = new Map<string, FuelPriceEntry[]>();
  for (const entry of entries) {
    const start = getIsoWeekStart(entry.date);
    const list = map.get(start) ?? [];
    list.push(entry);
    map.set(start, list);
  }

  return [...map.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([weekStart, list]) => {
      const weekEnd = addDays(weekStart, 6);
      const prices = list.map((e) => e.pricePerLitre);
      const uniqueNotes = [...new Set(list.map((e) => e.note).filter(Boolean))];
      return {
        weekStart,
        weekEnd,
        label: formatWeekLabel(weekStart, weekEnd),
        dates: list.map((e) => e.date),
        minPrice: Math.min(...prices),
        maxPrice: Math.max(...prices),
        note: uniqueNotes.length === 1 ? uniqueNotes[0] : undefined,
      };
    });
}

export function SettingsView({
  settings,
  fuelPrices,
  tripCount,
  storagePersisted,
  onRouteMetaChanged,
  onNotify,
}: SettingsViewProps) {
  const backupInputRef = useRef<HTMLInputElement>(null);

  const [mileage, setMileage] = useState(String(settings.petrolMileageKmpl));
  const [defaultPetrol, setDefaultPetrol] = useState(String(settings.defaultPetrolPrice));
  const [elecRate, setElecRate] = useState(String(settings.electricityRatePerKwh));
  const [cityLabel, setCityLabel] = useState(settings.cityLabel);
  const [vehicleName, setVehicleName] = useState(settings.vehicleName);

  const [newPriceDate, setNewPriceDate] = useState(new Date().toISOString().slice(0, 10));
  const [newPriceValue, setNewPriceValue] = useState(String(settings.defaultPetrolPrice));
  const [newPriceNote, setNewPriceNote] = useState('');

  const [confirmClear, setConfirmClear] = useState(false);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    const m = Number(mileage);
    const p = Number(defaultPetrol);
    const el = Number(elecRate);
    if (!Number.isFinite(m) || m <= 0) {
      onNotify('Petrol mileage must be greater than 0.');
      return;
    }
    if (!Number.isFinite(p) || p <= 0) {
      onNotify('Petrol price must be greater than 0.');
      return;
    }
    if (!Number.isFinite(el) || el < 0) {
      onNotify('Electricity rate cannot be negative.');
      return;
    }
    try {
      await db.settings.put({
        ...settings,
        petrolMileageKmpl: m,
        defaultPetrolPrice: p,
        electricityRatePerKwh: el,
        cityLabel: cityLabel.trim() || 'Local',
        vehicleName: vehicleName.trim() || 'EV',
      });
      onNotify('Savings settings updated.');
    } catch (err) {
      onNotify(err instanceof Error ? `Failed to save settings: ${err.message}` : 'Failed to save settings.');
    }
  }

  async function addFuelPrice(e: React.FormEvent) {
    e.preventDefault();
    const val = Number(newPriceValue);
    if (!newPriceDate || !Number.isFinite(val) || val <= 0) {
      onNotify('Enter a valid date and petrol price.');
      return;
    }
    try {
      await db.fuelPrices.put({
        date: newPriceDate,
        pricePerLitre: Math.round(val * 100) / 100,
        note: newPriceNote.trim() || undefined,
      });
      setNewPriceNote('');
      onNotify(`Saved ${settings.currencySymbol}${val.toFixed(2)}/L for ${formatDisplayDate(newPriceDate)}.`);
    } catch (err) {
      onNotify(err instanceof Error ? `Failed to save fuel price: ${err.message}` : 'Failed to save fuel price.');
    }
  }

  async function deleteFuelPriceWeek(week: WeeklyPriceGroup) {
    try {
      await db.fuelPrices.bulkDelete(week.dates);
      onNotify(`Removed ${week.dates.length} saved date${week.dates.length === 1 ? '' : 's'} for ${week.label}.`);
    } catch (err) {
      onNotify(err instanceof Error ? `Failed to remove saved prices: ${err.message}` : 'Failed to remove saved prices.');
    }
  }

  async function handleExportBackup() {
    try {
      const payload = await exportBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `voltsave-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Backup JSON downloaded.');
    } catch (err) {
      onNotify(err instanceof Error ? `Failed to export backup: ${err.message}` : 'Failed to export backup.');
    }
  }

  async function handleImportBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const result = await importBackup(parsed, 'merge');
      onRouteMetaChanged?.();
      const routeSuffix =
        result.routeMetaImported > 0
          ? `, and ${result.routeMetaImported} saved route label${result.routeMetaImported === 1 ? '' : 's'}`
          : '';
      onNotify(
        `Restored ${result.tripsAdded} trips, ${result.pricesImported} fuel price entries${routeSuffix}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Invalid JSON backup file.');
    }
  }

  async function handleClearAll() {
    try {
      await clearAllData();
      onRouteMetaChanged?.();
      setConfirmClear(false);
      onNotify('All local trip history and saved fuel prices cleared.');
    } catch (err) {
      onNotify(err instanceof Error ? `Failed to clear data: ${err.message}` : 'Failed to clear data.');
    }
  }

  const weeklyPrices = groupFuelPricesByWeek(fuelPrices);

  return (
    <div className="stack">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Settings &amp; Backup</h1>
          <p className="page-subtitle">
            Customize your petrol car baseline, track daily fuel prices, and back up your data.
          </p>
        </div>
      </div>

      {/* Rates & Baseline */}
      <form className="card stack" style={{ gap: 16 }} onSubmit={(e) => void saveSettings(e)}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="card-title">Comparison Rates</h2>
            <p className="card-desc">
              Updating these recalculates your entire dashboard immediately.
            </p>
          </div>
        </div>

        <div className="form-grid form-grid-3">
          <div className="field">
            <label htmlFor="setting-mileage">Petrol Car Mileage (km/L)</label>
            <input
              id="setting-mileage"
              type="number"
              step="0.1"
              min="1"
              className="input tabular"
              value={mileage}
              onChange={(e) => setMileage(e.target.value)}
            />
            <p className="field-hint">Default: 17 km/L</p>
          </div>

          <div className="field">
            <label htmlFor="setting-petrol-price">
              Default Petrol Price ({settings.currencySymbol}/L)
            </label>
            <input
              id="setting-petrol-price"
              type="number"
              step="0.01"
              min="1"
              className="input tabular"
              value={defaultPetrol}
              onChange={(e) => setDefaultPetrol(e.target.value)}
            />
            <p className="field-hint">Fallback when a date has no saved rate</p>
          </div>

          <div className="field">
            <label htmlFor="setting-elec-rate">
              EV Electricity Rate ({settings.currencySymbol}/kWh)
            </label>
            <input
              id="setting-elec-rate"
              type="number"
              step="0.1"
              min="0"
              className="input tabular"
              value={elecRate}
              onChange={(e) => setElecRate(e.target.value)}
            />
            <p className="field-hint">Set to 0 for gross petrol avoided / solar charging</p>
          </div>
        </div>

        <div className="form-grid form-grid-2">
          <div className="field">
            <label htmlFor="setting-vehicle-name">EV Model Name</label>
            <input
              id="setting-vehicle-name"
              type="text"
              className="input"
              value={vehicleName}
              onChange={(e) => setVehicleName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="setting-city">City / State Label</label>
            <input
              id="setting-city"
              type="text"
              className="input"
              value={cityLabel}
              onChange={(e) => setCityLabel(e.target.value)}
            />
          </div>
        </div>

        <div>
          <button id="save-settings-btn" type="submit" className="btn btn-primary">
            <Save size={16} />
            Save Rates
          </button>
        </div>
      </form>

      {/* Petrol Price History (Weekly Display) */}
      <div className="card stack" style={{ gap: 16 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="card-title">Petrol Price History</h2>
            <p className="card-desc">
              Grouped weekly for display. Daily rates stay saved in the database so each trip uses its exact date rate.
            </p>
          </div>
          <span className="badge badge-neutral">
            {weeklyPrices.length} {weeklyPrices.length === 1 ? 'week' : 'weeks'}
          </span>
        </div>

        <form className="form-grid form-grid-3" style={{ alignItems: 'end' }} onSubmit={(e) => void addFuelPrice(e)}>
          <div className="field">
            <label htmlFor="price-date">Effective Date</label>
            <input
              id="price-date"
              type="date"
              className="input"
              value={newPriceDate}
              onChange={(e) => setNewPriceDate(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="price-value">Petrol Price ({settings.currencySymbol}/L)</label>
            <input
              id="price-value"
              type="number"
              step="0.01"
              min="1"
              className="input tabular"
              value={newPriceValue}
              onChange={(e) => setNewPriceValue(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              className="input"
              placeholder="Note (optional)"
              value={newPriceNote}
              onChange={(e) => setNewPriceNote(e.target.value)}
            />
            <button id="add-price-btn" type="submit" className="btn btn-secondary">
              <Plus size={16} />
              Add
            </button>
          </div>
        </form>

        {weeklyPrices.length > 0 ? (
          <div className="price-list">
            {weeklyPrices.slice(0, 60).map((week) => {
              const sameRate = Math.abs(week.maxPrice - week.minPrice) < 0.005;
              const rateText = sameRate
                ? `${settings.currencySymbol}${week.minPrice.toFixed(2)}/L`
                : `${settings.currencySymbol}${week.minPrice.toFixed(2)} – ${settings.currencySymbol}${week.maxPrice.toFixed(2)}/L`;
              return (
                <div key={week.weekStart} className="price-row">
                  <div>
                    <strong style={{ fontSize: '0.88rem' }}>{week.label}</strong>
                    <div className="trip-meta">
                      {week.dates.length} {week.dates.length === 1 ? 'day' : 'days'} saved
                      {week.note ? ` · ${week.note}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="badge badge-amber tabular">{rateText}</span>
                    <button
                      type="button"
                      className="icon-btn danger"
                      aria-label={`Delete saved prices for week ${week.label}`}
                      title={`Delete ${week.dates.length} saved date${week.dates.length === 1 ? '' : 's'}`}
                      onClick={() => void deleteFuelPriceWeek(week)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="field-hint">
            No date-specific prices saved yet. All trips use your default rate of{' '}
            <strong>
              {settings.currencySymbol}
              {settings.defaultPetrolPrice.toFixed(2)}/L
            </strong>
            .
          </p>
        )}
      </div>

      {/* Backup & Storage */}
      <div className="card stack" style={{ gap: 16 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="card-title">Backup &amp; Local Storage</h2>
            <p className="card-desc">
              {tripCount} trip{tripCount === 1 ? '' : 's'} stored locally in IndexedDB on this device.
            </p>
          </div>
          <span className={`badge ${storagePersisted ? 'badge-emerald' : 'badge-neutral'}`}>
            {storagePersisted ? <ShieldCheck size={14} /> : <HardDrive size={14} />}
            {storagePersisted ? 'Persistent Storage On' : 'Standard Local Storage'}
          </span>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            id="export-backup-btn"
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleExportBackup()}
          >
            <Download size={16} />
            Export Backup (JSON)
          </button>

          <button
            id="import-backup-btn"
            type="button"
            className="btn btn-secondary"
            onClick={() => backupInputRef.current?.click()}
          >
            <Upload size={16} />
            Restore Backup (JSON)
          </button>
          <input
            ref={backupInputRef}
            id="backup-file-input"
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={(e) => void handleImportBackup(e)}
          />

          {!confirmClear ? (
            <button
              id="clear-data-btn"
              type="button"
              className="btn btn-danger"
              onClick={() => setConfirmClear(true)}
            >
              <Trash2 size={16} />
              Clear All Data
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button
                id="confirm-clear-data-btn"
                type="button"
                className="btn btn-danger"
                onClick={() => void handleClearAll()}
              >
                Confirm Clear
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setConfirmClear(false)}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
