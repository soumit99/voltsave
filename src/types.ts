import type { RouteMetaMap } from './lib/routeMeta';

export interface VehicleMeta {
  username?: string;
  modelName?: string;
  registrationNumber?: string;
  durationLabel?: string;
}

export interface TripRecord {
  /** Unique key derived from Start Date + Start Time (ISO-like) to prevent duplicates */
  id: string;
  tripName: string;
  startDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM:SS
  endDate: string; // YYYY-MM-DD
  endTime: string; // HH:MM:SS
  startLocation: string;
  endLocation: string;
  distanceKm: number;
  travelTime: string; // hh:mm:ss
  maxSpeedKmh: number | null;
  avgSpeedKmh: number | null;
  avgEfficiencyKmPerKwh: number | null;
  drivingScore: number | null;
  batteryUsedPct: number | null;
  /** Optional raw import batch id */
  importedAt: string;
  vehicleModel?: string;
  registrationNumber?: string;
}

export interface FuelPriceEntry {
  /** YYYY-MM-DD */
  date: string;
  /** Petrol price in INR per litre */
  pricePerLitre: number;
  note?: string;
}

export interface AppSettings {
  id: 'default';
  petrolMileageKmpl: number;
  defaultPetrolPrice: number;
  electricityRatePerKwh: number;
  vehicleName: string;
  registrationNumber: string;
  cityLabel: string;
  currencySymbol: string;
}

export interface ImportBatch {
  id?: number;
  fileName: string;
  importedAt: string;
  totalRows: number;
  addedCount: number;
  skippedDuplicates: number;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  vehicleModel?: string;
  registrationNumber?: string;
}

export interface ComputedTrip extends TripRecord {
  petrolLitres: number;
  petrolPriceUsed: number;
  petrolPriceSource: 'exact' | 'historical' | 'default';
  petrolCost: number;
  evEnergyKwh: number | null;
  evCost: number;
  netSavings: number;
}

export interface ParsedFileResult {
  meta: VehicleMeta;
  trips: TripRecord[];
  warnings: string[];
  skippedInvalidRows: number;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
}

export interface BackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  settings: AppSettings;
  fuelPrices: FuelPriceEntry[];
  trips: TripRecord[];
  importBatches: ImportBatch[];
  routeMeta?: RouteMetaMap;
}

export type AppView = 'dashboard' | 'upload' | 'trips' | 'insights' | 'settings';
