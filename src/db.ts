import Dexie, { type Table } from 'dexie';
import {
  clearRouteMetaMap,
  loadRouteMetaMap,
  sanitizeRouteMetaMap,
  saveRouteMetaMap,
} from './lib/routeMeta';
import type {
  AppSettings,
  BackupPayload,
  FuelPriceEntry,
  ImportBatch,
  TripRecord,
} from './types';

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'default',
  petrolMileageKmpl: 17,
  defaultPetrolPrice: 104,
  electricityRatePerKwh: 0,
  vehicleName: 'e VITARA',
  registrationNumber: '',
  cityLabel: 'Goa',
  currencySymbol: '₹',
};

export class VoltSaveDB extends Dexie {
  trips!: Table<TripRecord, string>;
  fuelPrices!: Table<FuelPriceEntry, string>;
  settings!: Table<AppSettings, 'default'>;
  importBatches!: Table<ImportBatch, number>;

  constructor() {
    super('VoltSaveDB');
    this.version(1).stores({
      trips: 'id, startDate, endDate, importedAt',
      fuelPrices: 'date',
      settings: 'id',
      importBatches: '++id, importedAt',
    });
  }
}

export const db = new VoltSaveDB();

export async function ensureDefaultSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('default');
  if (existing) return existing;
  await db.settings.put(DEFAULT_SETTINGS);
  return DEFAULT_SETTINGS;
}

export async function requestPersistentStorage(): Promise<{
  persisted: boolean;
  supported: boolean;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return { persisted: false, supported: false };
  }
  try {
    const alreadyPersisted = await navigator.storage.persisted();
    if (alreadyPersisted) return { persisted: true, supported: true };
    const granted = await navigator.storage.persist();
    return { persisted: granted, supported: true };
  } catch {
    return { persisted: false, supported: true };
  }
}

export async function getStorageEstimate(): Promise<{
  usageBytes: number;
  quotaBytes: number;
  persisted: boolean;
} | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return null;
  }
  try {
    const [est, persisted] = await Promise.all([
      navigator.storage.estimate(),
      navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(false),
    ]);
    return {
      usageBytes: est.usage ?? 0,
      quotaBytes: est.quota ?? 0,
      persisted,
    };
  } catch {
    return null;
  }
}

export async function exportBackup(): Promise<BackupPayload> {
  const [settings, fuelPrices, trips, importBatches] = await Promise.all([
    ensureDefaultSettings(),
    db.fuelPrices.orderBy('date').toArray(),
    db.trips.orderBy('startDate').toArray(),
    db.importBatches.orderBy('importedAt').toArray(),
  ]);
  const routeMeta = loadRouteMetaMap();

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    settings,
    fuelPrices,
    trips,
    importBatches,
    ...(Object.keys(routeMeta).length > 0 ? { routeMeta } : {}),
  };
}

export async function importBackup(
  payload: unknown,
  mode: 'merge' | 'replace' = 'merge'
): Promise<{ tripsAdded: number; pricesImported: number; routeMetaImported: number }> {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid backup file: expected a JSON object.');
  }
  const data = payload as Partial<BackupPayload>;
  if (!Array.isArray(data.trips)) {
    throw new Error('Invalid backup file: missing trips array.');
  }
  const rawTrips = data.trips;

  const txResult = await db.transaction(
    'rw',
    [db.trips, db.fuelPrices, db.settings, db.importBatches],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          db.trips.clear(),
          db.fuelPrices.clear(),
          db.importBatches.clear(),
        ]);
      }

      if (data.settings && typeof data.settings === 'object') {
        await db.settings.put({
          ...DEFAULT_SETTINGS,
          ...data.settings,
          id: 'default',
        });
      }

      let pricesImported = 0;
      if (Array.isArray(data.fuelPrices) && data.fuelPrices.length > 0) {
        const validPrices = data.fuelPrices.filter(
          (p) => p && typeof p.date === 'string' && typeof p.pricePerLitre === 'number'
        );
        if (validPrices.length > 0) {
          await db.fuelPrices.bulkPut(validPrices);
          pricesImported = validPrices.length;
        }
      }

      const validTrips = rawTrips.filter(
        (t): t is TripRecord =>
          Boolean(
            t &&
              typeof t.id === 'string' &&
              typeof t.startDate === 'string' &&
              typeof t.distanceKm === 'number'
          )
      );

      let tripsAdded = 0;
      if (mode === 'replace') {
        await db.trips.bulkPut(validTrips);
        tripsAdded = validTrips.length;
      } else {
        const existingIds = new Set(await db.trips.toCollection().primaryKeys());
        const newTrips = validTrips.filter((t) => !existingIds.has(t.id));
        if (newTrips.length > 0) {
          await db.trips.bulkPut(newTrips);
        }
        tripsAdded = newTrips.length;
      }

      if (Array.isArray(data.importBatches) && data.importBatches.length > 0) {
        if (mode === 'replace') {
          const sanitized = data.importBatches.map(({ id: _omit, ...rest }) => rest);
          await db.importBatches.bulkAdd(sanitized);
        }
      }

      return { tripsAdded, pricesImported };
    }
  );

  let routeMetaImported = 0;
  if (data.routeMeta) {
    const incoming = sanitizeRouteMetaMap(data.routeMeta);
    const merged = mode === 'replace' ? incoming : { ...loadRouteMetaMap(), ...incoming };
    saveRouteMetaMap(merged);
    routeMetaImported = Object.keys(incoming).length;
  } else if (mode === 'replace') {
    clearRouteMetaMap();
  }

  return { ...txResult, routeMetaImported };
}

export async function clearAllData(): Promise<void> {
  await db.transaction('rw', [db.trips, db.fuelPrices, db.importBatches], async () => {
    await Promise.all([
      db.trips.clear(),
      db.fuelPrices.clear(),
      db.importBatches.clear(),
    ]);
  });
  clearRouteMetaMap();
}
