const SHELL = 'my-music-shell-' + new URL(self.location.href).searchParams.get('v')
const DOWNLOADS = 'my-music-downloads-v1'
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL)
    const page = await fetch('/', { cache: 'reload' })
    if (!page.ok) throw new Error('Shell unavailable')
    const html = await page.clone().text()
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map(m => m[1])
    await cache.addAll([...assets, '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png'])
    await cache.put('/', page)
    await self.skipWaiting()
  })())
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('my-music-shell-') && key !== SHELL) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})
async function savedAudio(request) {
  const file = await (await caches.open(DOWNLOADS)).match(request.url)
  if (!file) return fetch(request)
  const range = request.headers.get('Range')
  if (!range) return file
  const blob = await file.blob()
  const m = /^bytes=(\d*)-(\d*)$/.exec(range)
  const start = m?.[1] ? Number(m[1]) : Math.max(0, blob.size - Number(m?.[2]))
  const end = m?.[1] && m[2] ? Math.min(Number(m[2]), blob.size - 1) : blob.size - 1
  if (!m || (!m[1] && !m[2]) || start > end) return new Response(null, {status:416, headers:{'Content-Range':'bytes */'+blob.size}})
  return new Response(blob.slice(start,end+1), { status:206, headers:{
    'Content-Type':blob.type, 'Content-Length':String(end-start+1), 'Accept-Ranges':'bytes', 'Content-Range':'bytes '+start+'-'+end+'/'+blob.size
  }})
}
self.addEventListener('fetch', event => {
  const req = event.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(async () => (await caches.open(SHELL)).match('/')))
  } else if (/^\/assets\/[^/]+\.mp3$/.test(url.pathname)) {
    event.respondWith(savedAudio(req))
  } else if (url.pathname.startsWith('/assets/') || /\.(png|webmanifest)$/.test(url.pathname)) {
    event.respondWith(caches.match(req).then(hit => hit || fetch(req)))
  }
})
