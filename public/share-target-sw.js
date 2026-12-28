// Handler PWA Web Share Target untuk menerima file gambar atau PDF dari menu Bagikan OS.
const SHARE_INBOX_CACHE = 'docscan-share-inbox';

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method === 'POST' &&
    url.origin === self.location.origin &&
    url.searchParams.has('share-target')
  ) {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const files = formData.getAll('shared_files').filter((item) => item instanceof File);

          const cache = await caches.open(SHARE_INBOX_CACHE);
          const oldKeys = await cache.keys();
          await Promise.all(oldKeys.map((key) => cache.delete(key)));

          const manifest = [];
          for (let i = 0; i < files.length; i += 1) {
            const file = files[i];
            const entryPath = `/__shared__/file_${i}`;
            const headers = new Headers({
              'Content-Type': file.type || 'application/octet-stream',
              'X-File-Name': encodeURIComponent(file.name || `shared_${i}`),
            });
            await cache.put(entryPath, new Response(file, { headers }));
            manifest.push({
              path: entryPath,
              name: file.name || `shared_${i}`,
              type: file.type || 'application/octet-stream',
            });
          }

          await cache.put(
            '/__shared__/manifest.json',
            new Response(JSON.stringify(manifest), {
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        } catch {
          // Biarkan redirect tetap berjalan agar aplikasi tidak macet.
        }
        return Response.redirect('/?shared=1', 303);
      })(),
    );
  }
});
