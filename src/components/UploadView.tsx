import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileSpreadsheet, RefreshCw, UploadCloud } from 'lucide-react';
import { db } from '../db';
import { fetchTodayPetrolPrice, type LivePetrolPrice } from '../lib/fuelPriceApi';
import { parseTripFile } from '../lib/parser';
import { formatCurrency, formatDisplayDate, formatDistance } from '../lib/formatters';
import type { AppSettings, AppView, ParsedFileResult } from '../types';

interface UploadViewProps {
  settings: AppSettings;
  existingTripIds: Set<string>;
  sharedFile?: { file: File; id: number } | null;
  onSharedFileConsumed?: () => void;
  onNavigate: (view: AppView) => void;
  onNotify: (msg: string) => void;
}

export function UploadView({
  settings,
  existingTripIds,
  sharedFile,
  onSharedFileConsumed,
  onNavigate,
  onNotify,
}: UploadViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const userEditedPriceRef = useRef(false);
  const consumedShareIdRef = useRef<number | null>(null);

  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<ParsedFileResult | null>(null);

  const [applyPrice, setApplyPrice] = useState(String(settings.defaultPetrolPrice));
  const [savePriceForDates, setSavePriceForDates] = useState(true);

  const [fetchingPrice, setFetchingPrice] = useState(false);
  const [livePrice, setLivePrice] = useState<LivePetrolPrice | null>(null);
  const [priceFetchError, setPriceFetchError] = useState<string | null>(null);

  const [lastImportResult, setLastImportResult] = useState<{
    added: number;
    skipped: number;
    fileName: string;
    totalSaved: number;
  } | null>(null);

  const loadLivePrice = useCallback(
    async (options?: { forceRefresh?: boolean; overwriteInput?: boolean }) => {
      setFetchingPrice(true);
      setPriceFetchError(null);
      try {
        const result = await fetchTodayPetrolPrice(settings.cityLabel || 'Goa', {
          forceRefresh: options?.forceRefresh,
        });
        setLivePrice(result);
        if (options?.overwriteInput || !userEditedPriceRef.current) {
          setApplyPrice(String(result.price));
        }
      } catch (err) {
        setLivePrice(null);
        setPriceFetchError(
          err instanceof Error
            ? `${err.message} Using your saved default (${settings.currencySymbol}${settings.defaultPetrolPrice}/L) — you can edit it below.`
            : `Offline or unable to reach fuel feed. Using ${settings.currencySymbol}${settings.defaultPetrolPrice}/L.`
        );
      } finally {
        setFetchingPrice(false);
      }
    },
    [settings.cityLabel, settings.currencySymbol, settings.defaultPetrolPrice]
  );

  const handleFile = useCallback(
    async (file: File) => {
      setError(null);
      setLastImportResult(null);
      setParsing(true);
      userEditedPriceRef.current = false;
      setApplyPrice(String(settings.defaultPetrolPrice));

      try {
        const result = await parseTripFile(file);
        if (result.trips.length === 0) {
          throw new Error('No valid trips found in this file.');
        }
        setFileName(file.name);
        setPreview(result);
        void loadLivePrice();
      } catch (err) {
        setPreview(null);
        setError(err instanceof Error ? err.message : 'Failed to read file.');
      } finally {
        setParsing(false);
      }
    },
    [loadLivePrice, settings.defaultPetrolPrice]
  );

  useEffect(() => {
    if (!sharedFile || consumedShareIdRef.current === sharedFile.id) return;
    consumedShareIdRef.current = sharedFile.id;
    onSharedFileConsumed?.();
    onNotify(`Loaded shared file: ${sharedFile.file.name}`);
    void handleFile(sharedFile.file);
  }, [sharedFile, onSharedFileConsumed, onNotify, handleFile]);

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
  const validPrice =
    Number.isFinite(numericPrice) && numericPrice > 0
      ? numericPrice
      : settings.defaultPetrolPrice;
  const estimatedNewPetrolCost =
    (totalNewDistance / (settings.petrolMileageKmpl || 17)) * validPrice;

  async function confirmImport() {
    if (!preview) return;
    setImporting(true);
    setError(null);

    try {
      const savePromise = db.transaction(
        'rw',
        [db.trips, db.fuelPrices, db.settings, db.importBatches],
        async () => {
          if (newTrips.length > 0) {
            await db.trips.bulkPut(newTrips);
          }

          if (savePriceForDates && preview.dateRangeStart && validPrice > 0) {
            const uniqueDates = [...new Set(preview.trips.map((t) => t.startDate))];
            const existingPrices = await db.fuelPrices.bulkGet(uniqueDates);
            const sourceNote =
              livePrice && Math.abs(validPrice - livePrice.price) < 0.001
                ? `Live rate (${livePrice.cityName}, ${livePrice.asOf})`
                : `Imported with ${fileName}`;
            const toPut = uniqueDates
              .filter((_, idx) => !existingPrices[idx])
              .map((date) => ({
                date,
                pricePerLitre: validPrice,
                note: sourceNote,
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
              registrationNumber:
                preview.meta.registrationNumber || current.registrationNumber,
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
        }
      );

      let timeoutId: number | undefined;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = window.setTimeout(() => {
          reject(
            new Error(
              'Saving timed out because local storage was busy. Please close and reopen the app, then try importing again.'
            )
          );
        }, 12000);
      });

      try {
        await Promise.race([savePromise, timeoutPromise]);
      } finally {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      }

      const verifiedTotal = await db.trips.count();
      const summary = {
        added: newTrips.length,
        skipped: duplicateCount,
        fileName,
        totalSaved: verifiedTotal,
      };
      setLastImportResult(summary);
      setPreview(null);
      onNotify(
        `Imported ${summary.added} new trips (${summary.skipped} duplicates skipped). ${verifiedTotal} total saved.`
      );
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
              . <strong>{lastImportResult.totalSaved}</strong> total trip
              {lastImportResult.totalSaved === 1 ? '' : 's'} verified in IndexedDB.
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

          <div className="form-grid form-grid-2" style={{ alignItems: 'start' }}>
            <div className="field">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <label htmlFor="upload-petrol-price">
                  Petrol price for new dates ({settings.currencySymbol}/L)
                </label>
                <button
                  id="refresh-live-price-btn"
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                  disabled={fetchingPrice}
                  onClick={() => {
                    userEditedPriceRef.current = false;
                    void loadLivePrice({ forceRefresh: true, overwriteInput: true });
                  }}
                >
                  <RefreshCw size={12} />
                  {fetchingPrice ? 'Fetching...' : 'Refresh live'}
                </button>
              </div>
              <input
                id="upload-petrol-price"
                type="number"
                step="0.01"
                min="1"
                className="input tabular"
                value={applyPrice}
                onChange={(e) => {
                  userEditedPriceRef.current = true;
                  setApplyPrice(e.target.value);
                }}
              />
              {fetchingPrice && !livePrice && (
                <p className="field-hint">
                  Fetching today&apos;s petrol rate for {settings.cityLabel || 'Goa'}...
                </p>
              )}
              {livePrice && (
                <p className="field-hint">
                  Live rate for <strong>{livePrice.cityName}</strong> ({livePrice.state}):{' '}
                  <strong>
                    {settings.currencySymbol}
                    {livePrice.price.toFixed(2)}/L
                  </strong>{' '}
                  as of {formatDisplayDate(livePrice.asOf)}
                  {livePrice.stale ? ' (carried)' : ''} · Source:{' '}
                  <a
                    href={livePrice.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: 'var(--emerald-700)', textDecoration: 'underline' }}
                  >
                    fuelrate.in
                  </a>
                  . You can still edit the value above.
                </p>
              )}
              {!fetchingPrice && priceFetchError && (
                <p className="field-hint" style={{ color: 'var(--amber-700)' }}>
                  {priceFetchError}
                </p>
              )}
              <p className="field-hint">
                Applies only to trip dates with no saved price yet; existing dates keep their saved rates.
              </p>
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.86rem',
                color: 'var(--ink-secondary)',
                paddingTop: 28,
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
        <p className="card-desc" style={{ marginTop: 8 }}>
          <strong>Tip:</strong> On Android (after installing VoltSave), you can share a Suzuki Connect{' '}
          <strong>.csv</strong> or <strong>.xlsx</strong> file directly to <strong>VoltSave</strong> from your Files or Download manager.
        </p>
      </div>
    </div>
  );
}
