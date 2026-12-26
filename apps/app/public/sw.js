// La app se abre sin señal: aquí se guarda la cáscara (la página, el código, la letra y los dibujos). Los datos no pasan
// por aquí: la copia de cada visita y lo que falta por subir los lleva la propia app, y /api nunca se toca.
const CAJA = 'electsun-app-1'
const DE_LA_APP = /^\/(_expo|assets|escenas)\/|^\/favicon\.ico$/
// Con la huella en el nombre no cambian nunca.
const FIJO = /^\/(_expo|assets)\//
const NOMBRADO = /\/(?:_expo|assets)\/[^"'`\s\\)]+\.(?:js|css|ttf|woff2|webp|avif|png|svg)/g

/** La página y todo lo que nombra, también los trozos que solo se piden al abrir cada pantalla. */
async function guardarTodo() {
  const caja = await caches.open(CAJA), pagina = await fetch('/index.html', { cache: 'no-store' })
  if (!pagina.ok) throw new Error('sin página')
  const porVer = (await pagina.clone().text()).match(NOMBRADO) ?? [], vistos = new Set()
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
      if (u.endsWith('.js')) porVer.push(...((await r.text()).match(NOMBRADO) ?? []))
    }))
  }
  // La página se guarda al final: solo vale si todo lo que pide ya está. Lo de versiones anteriores se va.
  await caja.put('/index.html', pagina)
  for (const p of await caja.keys()) { const r = new URL(p.url).pathname; if (r.startsWith('/_expo/') && !vistos.has(r)) await caja.delete(p) }
}

self.addEventListener('install', (e) => e.waitUntil(guardarTodo().then(() => self.skipWaiting())))
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const c of await caches.keys()) if (c.startsWith('electsun-app-') && c !== CAJA) await caches.delete(c)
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
    return r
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
