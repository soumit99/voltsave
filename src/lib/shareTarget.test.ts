import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  consumeSharedTripFile,
  getSharedFileCacheKey,
  SHARE_CACHE_NAME,
} from './shareTarget';

describe('shareTarget utilities', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds the cache key relative to the app directory (supports GitHub Pages subpath)', () => {
    expect(getSharedFileCacheKey('https://soumit99.github.io/voltsave/?shared=1')).toBe(
      'https://soumit99.github.io/voltsave/__shared-trip-file'
    );
    expect(getSharedFileCacheKey('http://127.0.0.1:4173/?shared=1')).toBe(
      'http://127.0.0.1:4173/__shared-trip-file'
    );
  });

  it('consumes and deletes a shared file from Cache Storage', async () => {
    const mockDelete = vi.fn().mockResolvedValue(true);
    const mockMatch = vi.fn().mockResolvedValue(
      new Response('hello,csv', {
        headers: {
          'Content-Type': 'text/csv',
          'X-Shared-File-Name': encodeURIComponent('Trip History (Nov).csv'),
          'X-Shared-File-Type': 'text/csv',
        },
      })
    );
    const mockOpen = vi.fn().mockResolvedValue({ match: mockMatch, delete: mockDelete });

    vi.stubGlobal('caches', { open: mockOpen });

    const result = await consumeSharedTripFile('https://soumit99.github.io/voltsave/?shared=1');
    expect(mockOpen).toHaveBeenCalledWith(SHARE_CACHE_NAME);
    expect(mockMatch).toHaveBeenCalledWith('https://soumit99.github.io/voltsave/__shared-trip-file');
    expect(mockDelete).toHaveBeenCalledWith('https://soumit99.github.io/voltsave/__shared-trip-file');
    expect(result.error).toBeNull();
    expect(result.file).not.toBeNull();
    expect(result.file?.name).toBe('Trip History (Nov).csv');
    expect(result.file?.type).toBe('text/csv');
    expect(await result.file?.text()).toBe('hello,csv');
  });

  it('returns null file when cache has no shared entry', async () => {
    vi.stubGlobal('caches', {
      open: vi.fn().mockResolvedValue({
        match: vi.fn().mockResolvedValue(undefined),
        delete: vi.fn(),
      }),
    });

    const result = await consumeSharedTripFile('https://soumit99.github.io/voltsave/?shared=1');
    expect(result).toEqual({ file: null, error: null });
  });

  it('handles Cache Storage errors gracefully', async () => {
    vi.stubGlobal('caches', {
      open: vi.fn().mockRejectedValue(new Error('Storage blocked')),
    });

    const result = await consumeSharedTripFile('https://soumit99.github.io/voltsave/?shared=1');
    expect(result).toEqual({ file: null, error: 'Storage blocked' });
  });
});
