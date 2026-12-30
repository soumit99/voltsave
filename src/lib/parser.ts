import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type { ParsedFileResult, TripRecord, VehicleMeta } from '../types';

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

export function normalizeDate(raw: unknown): string | null {
  if (raw == null) return null;

  // Handle Excel serial date numbers
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
    return null;
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${raw.getFullYear()}-${pad2(raw.getMonth() + 1)}-${pad2(raw.getDate())}`;
  }

  const s = String(raw).trim();
  if (!s) return null;

  // Format: 24/Nov/2026 or 24-Nov-2026 or 24 Nov 2026
  const mNamed = s.match(/^(\d{1,2})[/\-\s]([A-Za-z]{3,9})[/\-\s](\d{4})$/);
  if (mNamed) {
    const day = Number(mNamed[1]);
    const month = MONTH_MAP[mNamed[2].toLowerCase()];
    const year = mNamed[3];
    if (month && day >= 1 && day <= 31) {
      return `${year}-${month}-${pad2(day)}`;
    }
  }

  // Format: YYYY-MM-DD
  const mIso = s.match(/^(\d{4})[/\-](\d{1,2})[/\-](\d{1,2})/);
  if (mIso) {
    return `${mIso[1]}-${pad2(Number(mIso[2]))}-${pad2(Number(mIso[3]))}`;
  }

  // Format: DD/MM/YYYY or DD-MM-YYYY
  const mDmy = s.match(/^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})$/);
  if (mDmy) {
    const day = Number(mDmy[1]);
    const month = Number(mDmy[2]);
    const year = mDmy[3];
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  return null;
}

export function normalizeTime(raw: unknown): string {
  if (raw == null) return '00:00:00';
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const totalSeconds = Math.round(raw * 86400) % 86400;
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  }
  const s = String(raw).trim();
  const m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) {
    return `${pad2(Number(m[1]))}:${pad2(Number(m[2]))}:${pad2(Number(m[3] ?? 0))}`;
  }
  return s || '00:00:00';
}

function parseNullableNumber(raw: unknown): number | null {
  if (raw == null) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  const s = String(raw).trim();
  if (!s || s === '--' || s === '-' || s.toUpperCase() === 'NA' || s.toUpperCase() === 'N/A') {
    return null;
  }
  const cleaned = s.replace(/,/g, '').replace(/%$/, '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function extractMetaFromRow(cells: string[], meta: VehicleMeta): void {
  const first = cells.find((c) => c.trim().length > 0)?.trim() ?? '';
  if (!first) return;

  const lower = first.toLowerCase();
  if (lower.startsWith('username:')) {
    meta.username = first.slice(first.indexOf(':') + 1).trim();
  } else if (lower.startsWith('vehicle model name:')) {
    meta.modelName = first.slice(first.indexOf(':') + 1).trim();
  } else if (lower.startsWith('registration number:')) {
    meta.registrationNumber = first.slice(first.indexOf(':') + 1).trim();
  } else if (lower.startsWith('duration of data:')) {
    meta.durationLabel = first.slice(first.indexOf(':') + 1).trim();
  }
}

function isHeaderRow(row: unknown[]): boolean {
  const normalized = row.map((c) => String(c ?? '').toLowerCase().trim());
  const hasDistance = normalized.some((c) => c.includes('distance'));
  const hasStartDate = normalized.some((c) => c.includes('start date'));
  return hasDistance && hasStartDate;
}

function isFooterRow(firstCell: string): boolean {
  const lower = firstCell.toLowerCase().trim();
  return (
    lower.startsWith('note:') ||
    lower.startsWith('it is important') ||
    lower.startsWith('maruti suzuki') ||
    lower.startsWith('disclaimer:')
  );
}

function findColumnIndex(headers: string[], predicates: ((h: string) => boolean)[]): number {
  for (const predicate of predicates) {
    const idx = headers.findIndex(predicate);
    if (idx !== -1) return idx;
  }
  return -1;
}

export function buildTripId(startDate: string, startTime: string, registrationNumber?: string): string {
  const reg = (registrationNumber ?? '').trim().toUpperCase().replace(/\s+/g, '');
  return reg ? `${reg}|${startDate}T${startTime}` : `${startDate}T${startTime}`;
}

export function parseRowsMatrix(rows: unknown[][]): ParsedFileResult {
  const meta: VehicleMeta = {};
  const warnings: string[] = [];
  const trips: TripRecord[] = [];
  let skippedInvalidRows = 0;

  let headerRowIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const row = rows[i] ?? [];
    if (isHeaderRow(row)) {
      headerRowIdx = i;
      break;
    }
    extractMetaFromRow(
      row.map((c) => String(c ?? '')),
      meta
    );
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'Could not find Suzuki Connect column headers (expected columns like "Start Date" and "Distance Travelled(km)").'
    );
  }

  const rawHeaders = (rows[headerRowIdx] ?? []).map((c) => String(c ?? '').trim().toLowerCase());

  const col = {
    tripName: findColumnIndex(rawHeaders, [(h) => h.includes('trip name')]),
    startDate: findColumnIndex(rawHeaders, [(h) => h === 'start date', (h) => h.includes('start date')]),
    startTime: findColumnIndex(rawHeaders, [(h) => h === 'start time', (h) => h.includes('start time')]),
    endDate: findColumnIndex(rawHeaders, [(h) => h === 'end date', (h) => h.includes('end date')]),
    endTime: findColumnIndex(rawHeaders, [(h) => h === 'end time', (h) => h.includes('end time')]),
    startLocation: findColumnIndex(rawHeaders, [(h) => h.includes('start location')]),
    endLocation: findColumnIndex(rawHeaders, [(h) => h.includes('end location')]),
    distanceKm: findColumnIndex(rawHeaders, [(h) => h.includes('distance')]),
    travelTime: findColumnIndex(rawHeaders, [(h) => h.includes('travel time'), (h) => h.includes('duration')]),
    maxSpeed: findColumnIndex(rawHeaders, [(h) => h.includes('max') && h.includes('speed')]),
    avgSpeed: findColumnIndex(rawHeaders, [(h) => (h.includes('avg') || h.includes('average')) && h.includes('speed')]),
    avgEfficiency: findColumnIndex(rawHeaders, [(h) => h.includes('efficiency'), (h) => h.includes('km/kwh')]),
    drivingScore: findColumnIndex(rawHeaders, [(h) => h.includes('driving score'), (h) => h.includes('score')]),
    batteryUsed: findColumnIndex(rawHeaders, [(h) => h.includes('battery')]),
  };

  if (col.distanceKm === -1 || col.startDate === -1) {
    throw new Error('Missing required columns: "Start Date" and "Distance Travelled(km)".');
  }

  const importedAt = new Date().toISOString();
  const seenIds = new Set<string>();
  let missingEfficiencyCount = 0;

  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;

    const firstNonEmpty = row.map((c) => String(c ?? '').trim()).find((s) => s.length > 0) ?? '';
    if (!firstNonEmpty) continue;
    if (isFooterRow(firstNonEmpty)) break;

    const startDate = normalizeDate(row[col.startDate]);
    const distanceKm = parseNullableNumber(row[col.distanceKm]);

    if (!startDate || distanceKm === null || distanceKm < 0) {
      skippedInvalidRows++;
      continue;
    }

    const startTime = col.startTime !== -1 ? normalizeTime(row[col.startTime]) : '00:00:00';
    const endDate = (col.endDate !== -1 ? normalizeDate(row[col.endDate]) : null) ?? startDate;
    const endTime = col.endTime !== -1 ? normalizeTime(row[col.endTime]) : startTime;
    const id = buildTripId(startDate, startTime, meta.registrationNumber);

    if (seenIds.has(id)) {
      continue;
    }
    seenIds.add(id);

    const avgEfficiency = col.avgEfficiency !== -1 ? parseNullableNumber(row[col.avgEfficiency]) : null;
    if (avgEfficiency === null || avgEfficiency <= 0) {
      missingEfficiencyCount++;
    }

    trips.push({
      id,
      tripName: col.tripName !== -1 ? String(row[col.tripName] ?? 'Undefined').trim() || 'Undefined' : 'Undefined',
      startDate,
      startTime,
      endDate,
      endTime,
      startLocation: col.startLocation !== -1 ? String(row[col.startLocation] ?? '').trim() : '',
      endLocation: col.endLocation !== -1 ? String(row[col.endLocation] ?? '').trim() : '',
      distanceKm: Math.round(distanceKm * 1000) / 1000,
      travelTime: col.travelTime !== -1 ? String(row[col.travelTime] ?? '').trim() : '',
      maxSpeedKmh: col.maxSpeed !== -1 ? parseNullableNumber(row[col.maxSpeed]) : null,
      avgSpeedKmh: col.avgSpeed !== -1 ? parseNullableNumber(row[col.avgSpeed]) : null,
      avgEfficiencyKmPerKwh: avgEfficiency !== null && avgEfficiency > 0 ? avgEfficiency : null,
      drivingScore: col.drivingScore !== -1 ? parseNullableNumber(row[col.drivingScore]) : null,
      batteryUsedPct: col.batteryUsed !== -1 ? parseNullableNumber(row[col.batteryUsed]) : null,
      importedAt,
      vehicleModel: meta.modelName,
      registrationNumber: meta.registrationNumber,
    });
  }

  if (missingEfficiencyCount > 0) {
    warnings.push(
      `${missingEfficiencyCount} short trip${missingEfficiencyCount === 1 ? '' : 's'} had blank or invalid EV efficiency. EV cost uses your average efficiency fallback only when an electricity rate > ₹0 is set.`
    );
  }
  if (skippedInvalidRows > 0) {
    warnings.push(`Skipped ${skippedInvalidRows} incomplete or non-trip row${skippedInvalidRows === 1 ? '' : 's'}.`);
  }

  const dates = trips.map((t) => t.startDate).sort();
  return {
    meta,
    trips,
    warnings,
    skippedInvalidRows,
    dateRangeStart: dates[0] ?? null,
    dateRangeEnd: dates[dates.length - 1] ?? null,
  };
}

export function parseCsvText(text: string): ParsedFileResult {
  const result = Papa.parse<string[]>(text, {
    skipEmptyLines: false,
  });
  return parseRowsMatrix(result.data);
}

export async function parseTripFile(file: File): Promise<ParsedFileResult> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.csv') || file.type === 'text/csv') {
    const text = await file.text();
    return parseCsvText(text);
  }

  if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error('The Excel file has no sheets.');
    }
    const sheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '' });
    return parseRowsMatrix(rows);
  }

  throw new Error('Unsupported file format. Please upload a .csv, .xlsx, or .xls Suzuki Connect export.');
}
