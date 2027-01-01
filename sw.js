// Network first, cached copy when offline + Web Share Target handler
const APP_CACHE = 'ps-v10';
const SHARE_CACHE = 'ps-share-v1';

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== APP_CACHE && k !== SHARE_CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);

  // Intercept Android/OS Share Target POST
  if (req.method === 'POST' && url.origin === location.origin && url.searchParams.has('share-target')) {
    e.respondWith((async () => {
      try {
        const formData = await req.formData();
        const cache = await caches.open(SHARE_CACHE);
        // Clear any previous leftover share items
        const oldKeys = await cache.keys();
        await Promise.all(oldKeys.map(k => cache.delete(k)));

        const files = formData.getAll('files').filter(f => f && f.size > 0);
        const title = (formData.get('title') || '').toString().trim();
        const text = (formData.get('text') || '').toString().trim();
        const link = (formData.get('url') || '').toString().trim();

        const manifest = { files: [], text: '' };
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          const key = `/__share__/file-${i}`;
          manifest.files.push({ key, name: f.name || `shared-${i + 1}`, type: f.type || 'application/octet-stream' });
          await cache.put(key, new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream' } }));
        }

        const noteParts = [title, text, link].filter(Boolean);
        // Deduplicate if url is already inside text
        const combined = noteParts.filter((v, i, a) => a.indexOf(v) === i).join('\n');
        if (combined) manifest.text = combined;

        await cache.put('/__share__/meta.json', new Response(JSON.stringify(manifest), {
          headers: { 'Content-Type': 'application/json' }
        }));
      } catch (err) {
        // Redirect even on error so the app recovers cleanly
      }
      return Response.redirect('./?shared=1', 303);
    })());
    return;
  }

  if (req.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(req).then(res => {
      const copy = res.clone();
      caches.open(APP_CACHE).then(c => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req))
  );
});
