import { describe, expect, it } from 'vitest';
import {
  findPinnedRouteKey,
  sanitizeRouteMetaMap,
  updateRouteMetaEntry,
} from './routeMeta';

describe('routeMeta helpers', () => {
  it('saves customName, tag, and enforces a single pinned route', () => {
    let map = updateRouteMetaEntry({}, 'PIN:403711__PIN:403722', {
      customName: '  Office Commute  ',
      tag: 'commute',
      pinned: true,
    });
    expect(map['PIN:403711__PIN:403722']).toEqual({
      customName: 'Office Commute',
      tag: 'commute',
      pinned: true,
    });
    expect(findPinnedRouteKey(map)).toBe('PIN:403711__PIN:403722');

    // Pinning another route unpins the first while keeping its name & tag
    map = updateRouteMetaEntry(map, 'PIN:403702__PIN:403711', {
      customName: 'Home Trip',
      tag: 'highway',
      pinned: true,
    });
    expect(map['PIN:403711__PIN:403722']).toEqual({
      customName: 'Office Commute',
      tag: 'commute',
    });
    expect(findPinnedRouteKey(map)).toBe('PIN:403702__PIN:403711');
  });

  it('removes entry when reset to empty metadata', () => {
    const start = {
      'PIN:403711__PIN:403722': { customName: 'Office', tag: 'commute' as const, pinned: true },
    };
    const next = updateRouteMetaEntry(start, 'PIN:403711__PIN:403722', {});
    expect(next).toEqual({});
    expect(findPinnedRouteKey(next)).toBeNull();
  });

  it('sanitizes invalid backup payloads cleanly', () => {
    const cleaned = sanitizeRouteMetaMap({
      valid: { customName: 'Work', tag: 'commute', pinned: true },
      badTag: { customName: 'Weekend', tag: 'invalid-tag' },
      empty: { customName: '   ', pinned: false },
      notObj: 'oops',
    });
    expect(cleaned).toEqual({
      valid: { customName: 'Work', tag: 'commute', pinned: true },
      badTag: { customName: 'Weekend' },
    });
  });
});
