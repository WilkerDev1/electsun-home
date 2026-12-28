import { RUTAS, VER_COMO, type Api, type NombreApi as NombreRuta, type Ruta, type Salida } from '@electsun/contratos'
import { anotaPeticion } from '../../ui/errores.ts'
import { conAzar } from '../../ui/reintento.ts'
import { SOLO_MIRAS } from '../../ui/mirar.ts'
import { ErrorDatos, errorDe, type Aviso, type Fuente, type Peticion } from './fuente.ts'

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

/** Lo que un `<img>` o un enlace piden sin cabeceras: mirando como otro, lo lleva en la dirección. */
const DE_ARCHIVO = /^\/api\/(fotos|documentos)\//
function firmar(x: unknown, cola: string): unknown {
  if (typeof x === 'string') return DE_ARCHIVO.test(x) ? `${x}${x.includes('?') ? '&' : '?'}${cola}` : x
  if (Array.isArray(x)) return x.map((y) => firmar(y, cola))
  return x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, firmar(v, cola)])) : x
}

/** Las únicas rutas que, mirando como cliente, salen sin la cabecera. Son de la oficina y solo tocan la disposición de sus tarjetas; quién puede lo decide la API. */
const DE_OFICINA = ['vistaSistema', 'guardarVistaSistema', 'plantillasVista', 'crearPlantillaVista', 'editarPlantillaVista', 'borrarPlantillaVista', 'asignarPlantillaVista', 'sistemas'] as const
export type DeOficina = (typeof DE_OFICINA)[number]

/** Cliente de la API. Las rutas, los métodos y los tipos salen de RUTAS. */
export function fuenteApi(base: string): Fuente & { /** «Ver como»: desde aquí todo se pide así y solo se lee. Lo que cambie algo no sale. */ mirar(pedido: string, negar: () => void): void; /** Mirando, lo único que la oficina pide con su propia voz: ver y guardar lo que ve un cliente. */ propia<N extends DeOficina>(nombre: N, p?: Peticion<N>): Promise<Salida<N>> } {
  let mira: { pedido: string; negar: () => void } | null = null
  const soloMirar = () => { if (mira) { mira.negar(); throw new ErrorDatos(409, 'solo_mirar', SOLO_MIRAS) } }
  let token: string | null = null, vencio: () => void = () => {}
  const fotos = new Map<string, ReturnType<Fuente['foto']>>()
  const cabeceras = (extra?: Record<string, string>, como = mira) => ({ ...(token ? { authorization: `Bearer ${token}` } : {}), ...(como && { [VER_COMO]: como.pedido }), ...extra })
  /** El 401 de una sesión que ya se cambió no dice nada de la de ahora. */
  const caducada = (estado: number, usado: string | null) => { if (estado === 401 && usado && usado === token) vencio() }
  /** `que`: método y ruta de la tabla, para apuntar el fallo. Sin él, no se apunta. */
  const leer = async (hacer: () => ReturnType<typeof fetch>, usado: string | null = null, que?: [string, string], senal?: AbortSignal) => {
    // Cancelada a propósito sigue como está. Vencida la espera, unos navegadores dicen TimeoutError y otros AbortError: manda el motivo de la señal.
    const sinRed = (e: unknown): never => {
      const muda = [e, senal?.reason].some((x) => (x as Error | undefined)?.name === 'TimeoutError')
      if (!muda && (e as Error)?.name === 'AbortError') throw e
      if (que) anotaPeticion(...que, 0)
      throw new ErrorDatos(0, muda ? 'sin_respuesta' : 'sin_internet', 'No hay conexión a internet.')
    }
    let res: Awaited<ReturnType<typeof fetch>>
    try { res = await hacer() } catch (e) { return sinRed(e) }
    let roto = false
    const cuerpo = res.status === 204 ? null : await res.json().catch((e) => { if (['AbortError', 'TimeoutError'].includes((e as Error)?.name)) sinRed(e); roto = true; return null })
    caducada(res.status, usado)
    if (!res.ok && que) anotaPeticion(...que, res.status)
    if (!res.ok) throw errorDe(res.status, cuerpo, res.headers.get('retry-after'))
    // Un «bien» con una página en vez de datos no es de la API: lo dio otro por el camino. Si no es página, se cortó a medias.
    if (roto) throw /html/.test(res.headers.get('content-type') ?? '') ? errorDe(502, null) : new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.')
    return cuerpo
  }

  /** Una foto con sus datos. El archivo va el último: el servidor lee el formulario en orden. */
  const conFoto = async (de: Ruta['ruta'], id: string, f: { uri: string; rotulo: string }, datos: Record<string, string | undefined>, senal?: AbortSignal) => {
    soloMirar()
    const ruta = de.replace(':id', id)
    // La sesión se toma antes de esperar nada: la foto sale a nombre de quien la mandó.
    const usado = token, cab = cabeceras(), d = new FormData(), archivo = await fetch(f.uri).then((r) => r.blob()).catch(() => null)
    // Sin el archivo no hay nada que reintentar: se dice.
    if (!archivo) throw new ErrorDatos(410, 'foto_perdida', `La foto «${f.rotulo}» ya no está en el teléfono.`)
    for (const [k, v] of Object.entries(datos)) if (v !== undefined) d.append(k, v)
    d.append('archivo', archivo, 'foto.jpg')
    return leer(() => fetch(base + ruta, { method: 'POST', headers: cab, body: d, signal: senal }), usado, ['POST', de])
  }

  const pide = async (nombre: NombreRuta, p: Peticion<NombreRuta> = {}, propia = false) => {
    const r: Ruta = RUTAS[nombre], como = propia ? null : mira
    if (r.metodo !== 'GET' && !propia) soloMirar()
    const consulta = Object.entries(p.consulta ?? {}).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')
    // Las que llevan dos, «sistema/alerta», cada uno en su sitio.
    const dos = (r.ruta.match(/:\w+/g)?.length ?? 0) > 1, ids = dos ? (p.id ?? '').split('/') : [p.id ?? '']
    const url = `${base}${r.ruta.replace(/:\w+/g, () => encodeURIComponent(ids.shift() ?? ''))}${consulta ? `?${consulta}` : ''}`
    const usado = nombre === 'entrar' || nombre === 'entrarDemo' ? null : token
    const senal = p.senal ?? (r.metodo === 'GET' ? AbortSignal.timeout(MUDA) : undefined)
    const cuerpo = await leer(() => fetch(url, { method: r.metodo, headers: cabeceras(p.entrada === undefined ? undefined : { 'content-type': 'application/json' }, como), body: p.entrada === undefined ? undefined : JSON.stringify(p.entrada), signal: senal }), usado, [r.metodo, r.ruta], senal)
    try { const v = entiende(r.salida, cuerpo, nombre); return como ? firmar(v, `${VER_COMO}=${encodeURIComponent(como.pedido)}`) : v } catch (e) { anotaPeticion(r.metodo, `${r.ruta}: respuesta que no se entiende`, 200); throw e }
  }
  return {
    demo: false,
    async propia(nombre, p = {}) {
      if (!(DE_OFICINA as readonly string[]).includes(nombre)) throw new Error(`${nombre} no se pide con la voz de la oficina`)
      return await pide(nombre, p as never, true) as never
    },
    mirar(pedido, negar) { mira = { pedido, negar }; fotos.clear() },
    ponerToken(t) { token = t; fotos.clear() },
    alVencer(f) { vencio = f },
    async cerrarSesion(t) {
      // Sin galletas: la de este navegador puede ser ya la de quien entró después.
      await leer(() => fetch(base + RUTAS.salir.ruta, { method: RUTAS.salir.metodo, headers: { authorization: `Bearer ${t}` }, credentials: 'omit' }))
    },
    pedir: (nombre, p = {}) => pide(nombre, p as never) as never,
    // `tomada`: la hora en que se hizo, no la de cuando hubo señal.
    async subirFoto(id, f, senal) { return entiende(RUTAS.subirFoto.salida, await conFoto(RUTAS.subirFoto.ruta, id, f, { tipo: f.tipo, rotulo: f.rotulo, campo: f.campo, clienteId: f.clienteId, tomada: f.tomada }, senal), 'subirFoto') as Api.Foto },
    async subirFotoPieza(id, f, senal) { return entiende(RUTAS.subirFotoPieza.salida, await conFoto(RUTAS.subirFotoPieza.ruta, id, f, { pieza: f.pieza, que: f.que, rotulo: f.rotulo, clienteId: f.clienteId, tomada: f.tomada, lecturaId: f.lecturaId }, senal), 'subirFotoPieza') as Api.FotoPieza },
    // Como en las fotos, el archivo va el último: el servidor lee el formulario en orden.
    async subirDocumento(id, f, senal) {
      soloMirar()
      const usado = token, d = new FormData()
      for (const [k, v] of Object.entries({ nombre: f.nombre, tipo: f.tipo, ve: f.ve, clienteId: f.clienteId })) d.append(k, v)
      d.append('archivo', f.archivo, f.nombreArchivo)
      return entiende(RUTAS.subirDocumento.salida, await leer(() => fetch(`${base}/sistemas/${encodeURIComponent(id)}/documentos`, { method: 'POST', headers: cabeceras(), body: d, signal: senal }), usado, ['POST', RUTAS.subirDocumento.ruta]), 'subirDocumento') as Api.Documento
    },
    async contarProblema(datos, foto, senal) {
      soloMirar()
      // Sin apuntar su fallo: el reintento llenaría la lista con sus propios intentos.
      const usado = token, cab = cabeceras(), d = new FormData(), archivo = await foto?.().catch(() => null)
      d.append('datos', JSON.stringify(datos))
      if (archivo) d.append('archivo', archivo, 'foto.jpg')
      return entiende(RUTAS.contarProblema.salida, await leer(() => fetch(base + RUTAS.contarProblema.ruta, { method: 'POST', headers: cab, body: d, signal: senal }), usado), 'contarProblema') as { id: string }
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
          await pausa(conAzar(espera))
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
  return data && (event === 'lectura' || event === 'situacion' || event === 'alerta' || event === 'monitoreo' || event === 'funciones') ? ({ event, data: JSON.parse(data) } as Aviso) : null
}
