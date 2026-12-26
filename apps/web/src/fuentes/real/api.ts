import { RUTAS, type Api, type Ruta } from '@electsun/contratos'
import { ErrorDatos, type Aviso, type Fuente } from './fuente.ts'

/**
 * Lo que contesta el servidor, comprobado. Si trae un campo que esta versión de la app no conoce, se quita y se avisa por la consola: el teléfono
 * puede ir una versión por detrás y no por eso se queda sin nada. Lo que falte o venga mal sí es un error.
 */
export function entiende(esquema: Ruta['salida'], cuerpo: unknown, que: string): unknown {
  let r = esquema.safeParse(cuerpo)
  for (let i = 0; !r.success && i < 5; i++) {
    const sobra = r.error.issues.flatMap((q) => (q.code === 'unrecognized_keys' ? q.keys.map((k) => [...q.path, k]) : [])); if (!sobra.length || sobra.length < r.error.issues.length) break
    console.error(`La API contesta campos que esta versión no conoce (${que}): ${[...new Set(sobra.map((p) => p.filter((k) => typeof k === 'string').join('.')))].slice(0, 6).join(', ')}`)
    const limpio = structuredClone(cuerpo); for (const p of sobra) { const en = p.slice(0, -1).reduce<unknown>((o, k) => (o as Record<PropertyKey, unknown> | undefined)?.[k], limpio); if (en) delete (en as Record<PropertyKey, unknown>)[p.at(-1)!] }
    cuerpo = limpio; r = esquema.safeParse(cuerpo)
  }
  if (!r.success) throw r.error
  return r.data
}

/** Cliente de la API. Las rutas, los métodos y los tipos salen de RUTAS. */
export function fuenteApi(base: string): Fuente {
  let token: string | null = null, vencio: () => void = () => {}
  const fotos = new Map<string, ReturnType<Fuente['foto']>>()
  const cabeceras = (extra?: Record<string, string>) => ({ ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra })
  /** El 401 de una sesión que ya se cambió no dice nada de la de ahora. */
  const caducada = (estado: number, usado: string | null) => { if (estado === 401 && usado && usado === token) vencio() }
  const leer = async (hacer: () => ReturnType<typeof fetch>, usado: string | null = null) => {
    let res: Awaited<ReturnType<typeof fetch>>
    try { res = await hacer() } catch (e) { if ((e as Error)?.name === 'AbortError') throw e; throw new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.') }
    const cuerpo = res.status === 204 ? null : await res.json().catch(() => null)
    caducada(res.status, usado)
    if (!res.ok) throw new ErrorDatos(res.status, cuerpo?.codigo ?? 'error', cuerpo?.mensaje ?? 'Algo falló en el servidor.', cuerpo?.faltan)
    return cuerpo
  }

  return {
    demo: false,
    ponerToken(t) { token = t; fotos.clear() },
    alVencer(f) { vencio = f },
    async cerrarSesion(t) {
      // Sin galletas: la de este navegador puede ser ya la de quien entró después.
      await leer(() => fetch(base + RUTAS.salir.ruta, { method: RUTAS.salir.metodo, headers: { authorization: `Bearer ${t}` }, credentials: 'omit' }))
    },
    async hayDemo() {
      // Fuera de la demostración esa entrada contesta 403. Dentro abre una sesión: se cierra y no se guarda, ni aquí ni en una galleta.
      const r = await fetch(base + RUTAS.entrarDemo.ruta, { method: RUTAS.entrarDemo.metodo, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rol: 'cliente' }), credentials: 'omit' })
      if (!r.ok) return false
      const s = RUTAS.entrarDemo.salida.parse(await r.json()); void this.cerrarSesion(s.token).catch(() => {}); return true
    },
    async pedir(nombre, p = {}) {
      const r: Ruta = RUTAS[nombre]
      const consulta = Object.entries(p.consulta ?? {}).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')
      const url = `${base}${r.ruta.replace(/:\w+/, encodeURIComponent(p.id ?? ''))}${consulta ? `?${consulta}` : ''}`
      const usado = nombre === 'entrar' || nombre === 'entrarDemo' ? null : token
      const cuerpo = await leer(() => fetch(url, { method: r.metodo, headers: cabeceras(p.entrada === undefined ? undefined : { 'content-type': 'application/json' }), body: p.entrada === undefined ? undefined : JSON.stringify(p.entrada), signal: p.senal ?? (r.metodo === 'GET' ? AbortSignal.timeout(MUDA) : undefined) }), usado)
      return entiende(r.salida, cuerpo, nombre) as never
    },
    async subirFoto(id, f, senal) {
      // La sesión se toma antes de esperar nada: la foto sale a nombre de quien la mandó.
      const usado = token, cab = cabeceras(), d = new FormData()
      const archivo = await fetch(f.uri).then((r) => r.blob()).catch(() => null)
      // Sin el archivo no hay nada que reintentar: se dice.
      if (!archivo) throw new ErrorDatos(410, 'foto_perdida', `La foto «${f.rotulo}» ya no está en el teléfono.`)
      for (const k of ['tipo', 'rotulo', 'campo', 'clienteId'] as const) d.append(k, f[k])
      // La hora en que se hizo, no la de cuando hubo señal. Antes del archivo: el servidor lee el formulario en orden.
      if (f.tomada) d.append('tomada', f.tomada)
      d.append('archivo', archivo, 'foto.jpg')
      return entiende(RUTAS.subirFoto.salida, await leer(() => fetch(`${base}/visitas/${id}/fotos`, { method: 'POST', headers: cab, body: d, signal: senal }), usado), 'subirFoto') as Api.Foto
    },
    foto(url) {
      // El mismo objeto para la misma foto: en la web, uno nuevo la vuelve a descargar en cada dibujo.
      let f = fotos.get(url)
      if (!f) fotos.set(url, f = { uri: url.startsWith('/api') ? base + url.slice(4) : url, headers: token ? cabeceras() : undefined })
      return f
    },
    escuchar(id, alLlegar) {
      const corte = new AbortController()
      void (async () => {
        for (let espera = 1000; !corte.signal.aborted; espera = Math.min(30_000, espera * 2)) {
          const usado = token
          // Con el teléfono sin cobertura la conexión se queda abierta y muda: si pasa el doble de un latido sin nada, se da por muerta.
          const intento = new AbortController(), matar = () => intento.abort(), oye = () => { clearTimeout(muda); muda = setTimeout(matar, SILENCIO) }
          let muda = setTimeout(matar, SILENCIO)
          try {
            const res = await fetch(`${base}/sistemas/${id}/vivo`, { headers: cabeceras({ accept: 'text/event-stream' }), signal: AbortSignal.any([corte.signal, intento.signal]) })
            if (res.status === 403 || res.status === 404) return
            if (res.status === 401) {
              caducada(401, usado)
              // Sin sesión no hay nada que oír; en cuanto entre de nuevo, se vuelve.
              while (token === usado && !corte.signal.aborted) await new Promise((r) => setTimeout(r, 1000))
              espera = 500
              continue
            }
            if (!res.ok || !res.body) throw new Error(String(res.status))
            espera = 1000
            const lector = res.body.getReader(), texto = new TextDecoder()
            for (let resto = ''; ;) {
              const { done, value } = await lector.read()
              if (done) break
              oye()
              const trozos = (resto + texto.decode(value, { stream: true })).split('\n\n')
              resto = trozos.pop()!
              for (const t of trozos) { const a = leerEvento(t); if (a) alLlegar(a) }
            }
          } catch { if (corte.signal.aborted) return } finally { clearTimeout(muda) }
          await pausa(espera)
        }
      })()
      return () => corte.abort()
    },
  }
}

/** Una lectura que no contesta en esto se da por perdida: si no, ocupa su sitio para siempre y lo demás espera. */
const MUDA = 60_000
/** El servidor late cada 25 s. */
const SILENCIO = 60_000
/** Espera, o hasta que el teléfono diga que volvió la red. */
const pausa = (ms: number) => new Promise<void>((r) => { const t = globalThis as unknown as { addEventListener?: Window['addEventListener']; removeEventListener?: Window['removeEventListener'] }, fin = () => { clearTimeout(q); t.removeEventListener?.('online', fin); r() }, q = setTimeout(fin, ms); t.addEventListener?.('online', fin) })

export function leerEvento(trozo: string): Aviso | null {
  let event = '', data = ''
  for (const l of trozo.split('\n')) {
    if (l.startsWith('event:')) event = l.slice(6).trim()
    else if (l.startsWith('data:')) data += l.slice(5).trim()
  }
  return data && (event === 'lectura' || event === 'situacion' || event === 'alerta' || event === 'monitoreo') ? ({ event, data: JSON.parse(data) } as Aviso) : null
}
