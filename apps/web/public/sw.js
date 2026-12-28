// La app se abre sin señal: aquí se guarda la cáscara (la página, el código, la letra y los dibujos). Los datos no pasan
// por aquí: la copia de lo leído y lo que falta por subir los lleva la propia app, y /api nunca se toca.
const CAJA = 'electsun-web-1'
const DE_LA_APP = /^\/(assets|escenas)\//
// Con la huella en el nombre no cambian nunca.
const FIJO = /^\/assets\//
// Vite nombra un trozo como «/assets/x», «assets/x» o «./x», según desde dónde lo pida.
// El motor del mapa con calles no se guarda de antemano: pesa y sin señal no hay calles que enseñar.
const APARTE = /^\/assets\/(Calles|maplibre-gl-worker)-/
const nombrados = (t) => [...t.matchAll(/(?:\/?assets\/|\.\/)([\w.$-]+-[\w-]{8}\.(?:js|css|ttf|woff2|webp|avif|png|svg))/g)].map((m) => `/assets/${m[1]}`).filter((u) => !APARTE.test(u))

/** La página y todo lo que nombra, también los trozos que solo se piden al abrir cada pantalla. */
async function guardarTodo() {
  const caja = await caches.open(CAJA), pagina = await fetch('/index.html', { cache: 'no-store' })
  if (!pagina.ok) throw new Error('sin página')
  const porVer = nombrados(await pagina.clone().text()), vistos = new Set()
  while (porVer.length) {
    await Promise.all(porVer.splice(0, 6).map(async (u) => {
      if (vistos.has(u)) return
      vistos.add(u)
      let r = await caja.match(u)
      if (!r) {
        r = await fetch(u)
        if (r.status === 404) return
        if (!r.ok) throw new Error(u)
        await caja.put(u, r.clone())
      }
      if (/\.(js|css)$/.test(u)) porVer.push(...nombrados(await r.text()))
    }))
  }
  // La página se guarda al final: solo vale si todo lo que pide ya está. Lo de versiones anteriores se va.
  await caja.put('/index.html', pagina)
  for (const p of await caja.keys()) { const r = new URL(p.url).pathname; if (FIJO.test(r) && !vistos.has(r)) await caja.delete(p) }
}

self.addEventListener('install', (e) => e.waitUntil(guardarTodo().then(() => self.skipWaiting())))
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const c of await caches.keys()) if (c.startsWith('electsun-') && c !== CAJA) await caches.delete(c)
  await self.clients.claim()
})()))

/** La página que llega es de otra versión: se guarda entera por detrás. */
async function actualizar(r) {
  if (!r.ok || !r.headers.get('content-type')?.includes('text/html')) return
  const guardada = await (await caches.open(CAJA)).match('/index.html')
  if (!guardada || (await guardada.text()) !== (await r.text())) await guardarTodo()
}

/** La página más nueva si la red contesta pronto; si no, la guardada. En una azotea una señal mala no puede dejarla en blanco. */
async function pagina(red) {
  const caja = await caches.open(CAJA), guardada = await caja.match('/index.html')
  if (!guardada) return red
  const plazo = new Promise((listo) => setTimeout(() => listo(guardada.clone()), 4000))
  return Promise.race([red.then((r) => (r.ok ? r : guardada.clone())).catch(() => guardada.clone()), plazo])
}

async function recurso(peticion, fijo) {
  const caja = await caches.open(CAJA), guardado = await caja.match(peticion)
  if (guardado && fijo) return guardado
  try {
    const r = await fetch(peticion)
    if (r.status === 200) await caja.put(peticion, r.clone())
    // Con el servidor caído contesta el de delante con un error: vale más lo guardado.
    return r.status >= 500 && guardado ? guardado : r
  } catch (x) {
    if (guardado) return guardado
    throw x
  }
}

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api')) return
  if (e.request.mode === 'navigate') {
    const red = fetch(e.request)
    // Se apunta ya: si la red tarda más que el plazo, cuando llegue el evento ya no admite `waitUntil` y la versión nueva
    // no se guardaría nunca.
    e.waitUntil(red.then((r) => actualizar(r.clone())).catch(() => {}))
    return e.respondWith(pagina(red))
  }
  if (DE_LA_APP.test(u.pathname)) e.respondWith(recurso(e.request, FIJO.test(u.pathname)))
})
