import { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileSpreadsheet, UploadCloud } from 'lucide-react';
import { db } from '../db';
import { parseTripFile } from '../lib/parser';
import { formatCurrency, formatDisplayDate, formatDistance } from '../lib/formatters';
import type { AppSettings, AppView, ParsedFileResult } from '../types';

interface UploadViewProps {
  settings: AppSettings;
  existingTripIds: Set<string>;
  onNavigate: (view: AppView) => void;
  onNotify: (msg: string) => void;
}

export function UploadView({
  settings,
  existingTripIds,
  onNavigate,
  onNotify,
}: UploadViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<ParsedFileResult | null>(null);
  const [applyPrice, setApplyPrice] = useState(String(settings.defaultPetrolPrice));
  const [savePriceForDates, setSavePriceForDates] = useState(true);
  const [lastImportResult, setLastImportResult] = useState<{
    added: number;
    skipped: number;
    fileName: string;
  } | null>(null);

  async function handleFile(file: File) {
    setError(null);
    setLastImportResult(null);
    setParsing(true);
    try {
      const result = await parseTripFile(file);
      if (result.trips.length === 0) {
        throw new Error('No valid trips found in this file.');
      }
      setFileName(file.name);
      setPreview(result);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Failed to read file.');
    } finally {
      setParsing(false);
    }
  }

  function onFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      void handleFile(file);
    }
    e.target.value = '';
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  }

  const newTrips = preview ? preview.trips.filter((t) => !existingTripIds.has(t.id)) : [];
  const duplicateCount = preview ? preview.trips.length - newTrips.length : 0;
  const totalNewDistance = newTrips.reduce((sum, t) => sum + t.distanceKm, 0);
  const numericPrice = Number(applyPrice);
  const validPrice = Number.isFinite(numericPrice) && numericPrice > 0 ? numericPrice : settings.defaultPetrolPrice;
  const estimatedNewPetrolCost =
    (totalNewDistance / (settings.petrolMileageKmpl || 17)) * validPrice;

  async function confirmImport() {
    if (!preview) return;
    setImporting(true);
    setError(null);

    try {
      await db.transaction('rw', [db.trips, db.fuelPrices, db.settings, db.importBatches], async () => {
        if (newTrips.length > 0) {
          await db.trips.bulkPut(newTrips);
        }

        if (savePriceForDates && preview.dateRangeStart && validPrice > 0) {
          const uniqueDates = [...new Set(preview.trips.map((t) => t.startDate))];
          const existingPrices = await db.fuelPrices.bulkGet(uniqueDates);
          const toPut = uniqueDates
            .filter((_, idx) => !existingPrices[idx])
            .map((date) => ({
              date,
              pricePerLitre: validPrice,
              note: `Imported with ${fileName}`,
            }));
          if (toPut.length > 0) {
            await db.fuelPrices.bulkPut(toPut);
          }
        }

        if (preview.meta.modelName || preview.meta.registrationNumber) {
          const current = (await db.settings.get('default')) ?? settings;
          await db.settings.put({
            ...current,
            vehicleName: preview.meta.modelName || current.vehicleName,
            registrationNumber: preview.meta.registrationNumber || current.registrationNumber,
          });
        }

        await db.importBatches.add({
          fileName,
          importedAt: new Date().toISOString(),
          totalRows: preview.trips.length,
          addedCount: newTrips.length,
          skippedDuplicates: duplicateCount,
          dateRangeStart: preview.dateRangeStart,
          dateRangeEnd: preview.dateRangeEnd,
          vehicleModel: preview.meta.modelName,
          registrationNumber: preview.meta.registrationNumber,
        });
      });

      const summary = { added: newTrips.length, skipped: duplicateCount, fileName };
      setLastImportResult(summary);
      setPreview(null);
      onNotify(`Imported ${summary.added} new trips (${summary.skipped} duplicates skipped).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save trips to IndexedDB.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="stack">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Upload Trip History</h1>
          <p className="page-subtitle">
            Drop a Suzuki Connect CSV or Excel (.xlsx / .xls) file. Duplicates are skipped automatically.
          </p>
        </div>
      </div>

      {/* Dropzone */}
      <div
        id="upload-dropzone"
        role="button"
        tabIndex={0}
        className={`dropzone ${dragging ? 'dragging' : ''}`}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <input
          ref={inputRef}
          id="trip-file-input"
          type="file"
          accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
          style={{ display: 'none' }}
          onChange={onFileInputChange}
        />
        <div className="dropzone-icon">
          <UploadCloud size={28} />
        </div>
        <h2 className="dropzone-title">
          {parsing ? 'Reading file...' : 'Tap to choose or drop Suzuki Connect file'}
        </h2>
        <p className="dropzone-sub">
          Supports <strong>.csv</strong>, <strong>.xlsx</strong>, and <strong>.xls</strong> exports
          straight from the Suzuki Connect app.
        </p>
      </div>

      {error && (
        <div className="alert alert-danger" role="alert">
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{error}</span>
        </div>
      )}

      {lastImportResult && (
        <div className="card">
          <div className="alert alert-emerald" style={{ marginBottom: 14 }}>
            <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>Import complete:</strong> Added <strong>{lastImportResult.added}</strong> new
              trip{lastImportResult.added === 1 ? '' : 's'} from{' '}
              <strong>{lastImportResult.fileName}</strong>
              {lastImportResult.skipped > 0
                ? ` (${lastImportResult.skipped} duplicate${lastImportResult.skipped === 1 ? '' : 's'} skipped)`
                : ''}
              .
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              id="goto-dashboard-after-import"
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate('dashboard')}
            >
              View Savings Dashboard
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onNavigate('trips')}
            >
              Inspect Imported Trips
            </button>
          </div>
        </div>
      )}

      {preview && (
        <div className="card stack" style={{ gap: 16 }}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <FileSpreadsheet size={22} color="#0F6B4F" />
              <div>
                <h2 className="card-title">{fileName}</h2>
                <p className="card-desc">
                  {preview.meta.modelName ? `${preview.meta.modelName} · ` : ''}
                  {preview.meta.registrationNumber ? `${preview.meta.registrationNumber} · ` : ''}
                  {preview.dateRangeStart && preview.dateRangeEnd
                    ? `${formatDisplayDate(preview.dateRangeStart)} – ${formatDisplayDate(preview.dateRangeEnd)}`
                    : ''}
                </p>
              </div>
            </div>
            <span className="badge badge-emerald">{preview.trips.length} rows parsed</span>
          </div>

          <div className="kpi-grid" style={{ marginBottom: 0 }}>
            <div className="kpi-card">
              <div className="kpi-label">New Trips</div>
              <div className="kpi-value emerald tabular">{newTrips.length}</div>
              <div className="kpi-sub">Ready to save</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Duplicates Skipped</div>
              <div className="kpi-value tabular">{duplicateCount}</div>
              <div className="kpi-sub">Already in database</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">New Distance</div>
              <div className="kpi-value tabular">{formatDistance(totalNewDistance)}</div>
              <div className="kpi-sub">Will be added</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Est. Petrol Avoided</div>
              <div className="kpi-value amber tabular">
                {formatCurrency(estimatedNewPetrolCost, settings.currencySymbol)}
              </div>
              <div className="kpi-sub">At {settings.petrolMileageKmpl} km/L</div>
            </div>
          </div>

          {preview.warnings.map((w, idx) => (
            <div key={idx} className="alert alert-amber">
              <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{w}</span>
            </div>
          ))}

          <div className="form-grid form-grid-2" style={{ alignItems: 'end' }}>
            <div className="field">
              <label htmlFor="upload-petrol-price">
                Petrol price for these dates ({settings.currencySymbol}/L)
              </label>
              <input
                id="upload-petrol-price"
                type="number"
                step="0.01"
                min="1"
                className="input tabular"
                value={applyPrice}
                onChange={(e) => setApplyPrice(e.target.value)}
              />
              <p className="field-hint">
                Existing saved dates won&apos;t be overwritten; you can fine-tune individual dates in Settings.
              </p>
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.86rem',
                color: 'var(--ink-secondary)',
                paddingBottom: 10,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={savePriceForDates}
                onChange={(e) => setSavePriceForDates(e.target.checked)}
              />
              Save this rate for trip dates with no price yet
            </label>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              id="confirm-import-btn"
              type="button"
              className="btn btn-primary"
              disabled={importing || newTrips.length === 0}
              onClick={() => void confirmImport()}
            >
              {importing
                ? 'Saving...'
                : newTrips.length > 0
                  ? `Import ${newTrips.length} New Trip${newTrips.length === 1 ? '' : 's'}`
                  : 'All Trips Already Imported'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={importing}
              onClick={() => setPreview(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Format guide */}
      <div className="card">
        <h2 className="card-title">How duplicate detection works</h2>
        <p className="card-desc" style={{ marginTop: 6 }}>
          Each trip is uniquely identified by its <strong>Registration Number + Start Date + Start Time</strong>.
          You can safely upload overlapping weekly exports or re-upload an entire month—existing trips will never be double-counted.
        </p>
      </div>
    </div>
  );
}
