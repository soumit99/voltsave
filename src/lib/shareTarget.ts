export const SHARE_CACHE_NAME = 'voltsave-share-target-v1';
export const SHARED_FILE_KEY = '__shared-trip-file';

export interface SharedTripFileResult {
  file: File | null;
  error: string | null;
}

export function getSharedFileCacheKey(baseUrl: string): string {
  const dirUrl = new URL('./', baseUrl);
  return new URL(SHARED_FILE_KEY, dirUrl).toString();
}

export async function consumeSharedTripFile(
  baseUrl: string = window.location.href
): Promise<SharedTripFileResult> {
  if (typeof caches === 'undefined') {
    return { file: null, error: 'Shared file storage is not available in this browser.' };
  }

  try {
    const cache = await caches.open(SHARE_CACHE_NAME);
    const cacheKey = getSharedFileCacheKey(baseUrl);
    const response = await cache.match(cacheKey);

    if (!response) {
      return { file: null, error: null };
    }

    const encodedName = response.headers.get('X-Shared-File-Name') ?? '';
    let fileName = 'shared-trips.csv';
    if (encodedName) {
      try {
        fileName = decodeURIComponent(encodedName) || fileName;
      } catch {
        fileName = encodedName;
      }
    }

    const headerType = response.headers.get('X-Shared-File-Type') ?? '';
    const blob = await response.blob();
    const file = new File([blob], fileName, {
      type: headerType || blob.type || 'application/octet-stream',
    });

    await cache.delete(cacheKey);
    return { file, error: null };
  } catch (err) {
    return {
      file: null,
      error: err instanceof Error ? err.message : 'Failed to load the shared file.',
    };
  }
}

export function stripSharedQueryParam(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('shared')) return;
    url.searchParams.delete('shared');
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore history API errors in restricted contexts
  }
}
