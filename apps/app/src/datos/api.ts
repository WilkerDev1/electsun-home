import { fetch } from 'expo/fetch'
import { RUTAS, type Ruta } from '@electsun/contratos'
import { ErrorDatos, type Aviso, type Fuente } from './fuente'

/** Cliente de la API. Las rutas, los métodos y los tipos salen de RUTAS. */
export function fuenteApi(base: string): Fuente {
  let token: string | null = null
  const cabeceras = (extra?: Record<string, string>) => ({ ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra })

  return {
    demo: false,
    ponerToken(t) { token = t },
    async pedir(nombre, p = {}) {
      const r: Ruta = RUTAS[nombre]
      const consulta = Object.entries(p.consulta ?? {}).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')
      const url = `${base}${r.ruta.replace(':id', encodeURIComponent(p.id ?? ''))}${consulta ? `?${consulta}` : ''}`
      let res: Awaited<ReturnType<typeof fetch>>
      try {
        res = await fetch(url, { method: r.metodo, headers: cabeceras(p.entrada === undefined ? undefined : { 'content-type': 'application/json' }), body: p.entrada === undefined ? undefined : JSON.stringify(p.entrada) })
      } catch { throw new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.') }
      const cuerpo = res.status === 204 ? null : await res.json().catch(() => null)
      if (!res.ok) throw new ErrorDatos(res.status, cuerpo?.codigo ?? 'error', cuerpo?.mensaje ?? 'Algo falló en el servidor.', cuerpo?.faltan)
      return r.salida.parse(cuerpo) as never
    },
    escuchar(id, alLlegar) {
      const corte = new AbortController()
      void (async () => {
        for (let espera = 1000; !corte.signal.aborted; espera = Math.min(30_000, espera * 2)) {
          try {
            const res = await fetch(`${base}/sistemas/${id}/vivo`, { headers: cabeceras({ accept: 'text/event-stream' }), signal: corte.signal })
            if (res.status === 401 || res.status === 403 || res.status === 404) return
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
  return data && (event === 'lectura' || event === 'alerta' || event === 'monitoreo') ? ({ event, data: JSON.parse(data) } as Aviso) : null
}
