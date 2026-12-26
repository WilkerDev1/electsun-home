import { fetch } from 'expo/fetch'
import { RUTAS, type Api, type Ruta } from '@electsun/contratos'
import { Platform } from 'react-native'
import { ErrorDatos, type Aviso, type Fuente } from './fuente'

/** Cliente de la API. Las rutas, los métodos y los tipos salen de RUTAS. */
export function fuenteApi(base: string): Fuente {
  let token: string | null = null, vencio: () => void = () => {}
  const fotos = new Map<string, ReturnType<Fuente['foto']>>()
  const cabeceras = (extra?: Record<string, string>) => ({ ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra })
  /** El 401 de una sesión que ya se cambió no dice nada de la de ahora. */
  const caducada = (estado: number, usado: string | null) => { if (estado === 401 && usado && usado === token) vencio() }
  const leer = async (hacer: () => ReturnType<typeof fetch>, usado: string | null = null) => {
    let res: Awaited<ReturnType<typeof fetch>>
    try { res = await hacer() } catch { throw new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.') }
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
    async pedir(nombre, p = {}) {
      const r: Ruta = RUTAS[nombre]
      const consulta = Object.entries(p.consulta ?? {}).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')
      const url = `${base}${r.ruta.replace(':id', encodeURIComponent(p.id ?? ''))}${consulta ? `?${consulta}` : ''}`
      const usado = nombre === 'entrar' || nombre === 'entrarDemo' ? null : token
      const cuerpo = await leer(() => fetch(url, { method: r.metodo, headers: cabeceras(p.entrada === undefined ? undefined : { 'content-type': 'application/json' }), body: p.entrada === undefined ? undefined : JSON.stringify(p.entrada) }), usado)
      return r.salida.parse(cuerpo) as never
    },
    async subirFoto(id, f) {
      // La sesión se toma antes de esperar nada: la foto sale a nombre de quien la mandó.
      const usado = token, cab = cabeceras(), d = new FormData()
      if (Platform.OS === 'web') {
        const archivo = await globalThis.fetch(f.uri).then((r) => r.blob()).catch(() => null)
        // Sin el archivo no hay nada que reintentar: se dice.
        if (!archivo) throw new ErrorDatos(410, 'foto_perdida', `La foto «${f.rotulo}» ya no está en el teléfono.`)
        d.append('archivo', archivo, 'foto.jpg')
      } else d.append('archivo', { uri: f.uri, name: 'foto.jpg', type: 'image/jpeg' } as unknown as Blob)
      for (const k of ['tipo', 'rotulo', 'campo', 'clienteId'] as const) d.append(k, f[k])
      return RUTAS.subirFoto.salida.parse(await leer(() => globalThis.fetch(`${base}/visitas/${id}/fotos`, { method: 'POST', headers: cab, body: d }) as never, usado)) as Api.Foto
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
          try {
            const res = await fetch(`${base}/sistemas/${id}/vivo`, { headers: cabeceras({ accept: 'text/event-stream' }), signal: corte.signal })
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
              const trozos = (resto + texto.decode(value, { stream: true })).split('\n\n')
              resto = trozos.pop()!
              for (const t of trozos) { const a = leerEvento(t); if (a) alLlegar(a) }
            }
          } catch { if (corte.signal.aborted) return }
          await new Promise((r) => setTimeout(r, espera))
        }
      })()
      return () => corte.abort()
    },
  }
}

export function leerEvento(trozo: string): Aviso | null {
  let event = '', data = ''
  for (const l of trozo.split('\n')) {
    if (l.startsWith('event:')) event = l.slice(6).trim()
    else if (l.startsWith('data:')) data += l.slice(5).trim()
  }
  return data && (event === 'lectura' || event === 'situacion' || event === 'alerta' || event === 'monitoreo') ? ({ event, data: JSON.parse(data) } as Aviso) : null
}
