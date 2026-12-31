/* Service Worker handler for Android Web Share Target POST uploads */
const SHARE_CACHE_NAME = 'voltsave-share-target-v1';
const SHARED_FILE_KEY = '__shared-trip-file';

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'POST') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (!url.pathname.endsWith('/share-target')) return;

  const basePath = url.pathname.slice(0, -'share-target'.length) || '/';

  event.respondWith(
    (async () => {
      try {
        const formData = await request.formData();
        let file = formData.get('file');

        // Fallback if a share sender uses another field name for the attachment.
        if (!(file instanceof File)) {
          for (const value of formData.values()) {
            if (value instanceof File) {
              file = value;
              break;
            }
          }
        }

        if (!(file instanceof File)) {
          return Response.redirect(`${basePath}?shared=error`, 303);
        }

        const cache = await caches.open(SHARE_CACHE_NAME);
        const cacheKey = new URL(SHARED_FILE_KEY, `${self.location.origin}${basePath}`).toString();
        const headers = new Headers({
          'Content-Type': file.type || 'application/octet-stream',
          'X-Shared-File-Name': encodeURIComponent(file.name || 'shared-trips.csv'),
          'X-Shared-File-Type': file.type || '',
          'X-Shared-Timestamp': String(Date.now()),
        });

        const bytes = await file.arrayBuffer();
        await cache.put(cacheKey, new Response(bytes, { headers }));

        return Response.redirect(`${basePath}?shared=1`, 303);
      } catch (err) {
        console.error('VoltSave share-target handler failed:', err);
        return Response.redirect(`${basePath}?shared=error`, 303);
      }
    })()
  );
});
