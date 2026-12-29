// Loaded by the service worker. App versions that still ship registerSW.js never reload
// themselves, so when this worker replaces one of them, reload the open page for it.
// Newer versions do this in UpdateBanner, which avoids interrupting typing.
let replacesOldApp = Promise.resolve(false);

self.addEventListener('install', () => {
  replacesOldApp = caches
    .match(new URL('registerSW.js', self.registration.scope).href, { ignoreSearch: true })
    .then(Boolean, () => false);
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    replacesOldApp.then(async (isOld) => {
      if (!isOld) return;
      await self.clients.claim(); // only pages this worker controls can be reloaded
      const pages = await self.clients.matchAll({ type: 'window' });
      // Not awaited: the page load waits for this worker to finish activating.
      for (const page of pages) page.navigate(page.url).catch(() => {});
    }),
  );
});
