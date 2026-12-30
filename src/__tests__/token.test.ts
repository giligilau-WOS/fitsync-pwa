import { afterEach, describe, expect, it, vi } from 'vitest';

const KEY = 'fitsync_google_token_v1';

/** The app as it starts with `stored` on the phone. */
async function openApp(stored: string | null) {
  const store = new Map<string, string>(stored === null ? [] : [[KEY, stored]]);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  vi.resetModules();
  return { store, sheets: await import('../services/googleSheets') };
}

afterEach(() => vi.unstubAllGlobals());

describe('Google sign-in', () => {
  it('is still there after the app is reopened, until it expires', async () => {
    const valid = JSON.stringify({ value: 'abc', expiresAt: Date.now() + 60_000 });
    expect((await openApp(valid)).sheets.getCachedGoogleToken()).toBe('abc');

    const expired = await openApp(JSON.stringify({ value: 'abc', expiresAt: Date.now() - 1 }));
    expect(expired.sheets.getCachedGoogleToken()).toBeNull();
    expect(expired.store.has(KEY)).toBe(false);
  });

  it('ignores anything unreadable', async () => {
    for (const stored of [null, '', '{', 'null', '{"value":"abc"}', '{"expiresAt":1}']) {
      expect((await openApp(stored)).sheets.getCachedGoogleToken()).toBeNull();
    }
  });

  it.each([401, 403])('is forgotten when Google refuses it (%i)', async (status) => {
    const valid = JSON.stringify({ value: 'abc', expiresAt: Date.now() + 60_000 });
    const { store, sheets } = await openApp(valid);
    vi.stubGlobal('fetch', async () => new Response('no', { status }));
    await expect(sheets.pullAllFromGoogleSheets('sheet', 'abc')).rejects.toThrow();
    expect(sheets.getCachedGoogleToken()).toBeNull();
    expect(store.has(KEY)).toBe(false);
  });
});
