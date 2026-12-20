// Keep the user's files, API responses and account pages out of the offline cache.
const root = self.registration.scope
const prefix = 'yanpi-' + new URL(root).pathname + '-'
const name = prefix + version
const assets = new Set(files.map(path => new URL(path, root).href))
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(name)
  await Promise.all([...assets].map(async path => {
    const response = await fetch(path.endsWith('/index.html') ? root : path, {cache:'reload', redirect:'error'})
    if (!response.ok || (!path.endsWith('.html') && response.headers.get('content-type')?.includes('html'))) throw Error('Unavailable asset')
    await cache.put(path, response)
  }))
})()))
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith(prefix) && key !== name) await caches.delete(key)
  await clients.claim()
})()))
self.addEventListener('fetch', e => {
  const path = e.request.url === root ? root + 'index.html' : e.request.url
  if (e.request.method !== 'GET' || !assets.has(path)) return
  e.respondWith(caches.open(name).then(async cache => await cache.match(path) || fetch(e.request)))
})
self.addEventListener('message', event => {
  if (event.data==='activate-yanpi') event.waitUntil(self.skipWaiting())
})
