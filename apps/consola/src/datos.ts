import type { Perfil } from '@electsun/contratos'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Detalle, Dia, Trafico } from '../../emulador/src/detalle.ts'
import type { Entrada } from '../../emulador/src/servidor.ts'
import { anotar, CINTA_VACIA, type Cinta } from './bus/cinta'

export type { Detalle, Dia, Entrada, Trafico }
export interface PlantaListada { nombre: string; modelo: string; marca: string }

const pedir = async <T,>(ruta: string, cuerpo?: unknown): Promise<T> => {
  const r = await fetch(ruta, cuerpo === undefined ? undefined : { method: 'POST', body: JSON.stringify(cuerpo) })
  const x = (await r.json()) as T & { mensaje?: string }
  if (!r.ok) throw new Error(x.mensaje ?? `Error ${r.status}`)
  return x
}
export const listar = () => pedir<PlantaListada[]>('/plantas')
export const verDetalle = (n: string) => pedir<Detalle>(`/plantas/${n}/detalle`)
export const verPerfil = (n: string) => pedir<Perfil>(`/plantas/${n}/perfil`)

/** Todo lo que llega de una planta, en vivo. Con la pestaña oculta se cuelga: el emulador no trabaja para nadie. */
export function usePlanta(nombre: string | null) {
  const [detalle, ponerDetalle] = useState<Detalle | null>(null)
  const [cinta, ponerCinta] = useState<Cinta>(CINTA_VACIA)
  const [perfil, ponerPerfil] = useState<Perfil | null>(null)
  const [cortada, ponerCortada] = useState(false)
  const [aviso, ponerAviso] = useState<string | null>(null)
  const refPerfil = useRef<Perfil | null>(null)

  useEffect(() => {
    if (!nombre) return
    let vivo = true, fuente: EventSource | null = null
    refPerfil.current = null
    ponerCinta(CINTA_VACIA)
    void verPerfil(nombre).then((p) => { if (vivo) { refPerfil.current = p; ponerPerfil(p) } }).catch(() => {})
    const abrir = () => {
      fuente = new EventSource(`/plantas/${nombre}/vivo`)
      fuente.addEventListener('detalle', (e) => { ponerCortada(false); ponerDetalle(JSON.parse((e as MessageEvent<string>).data) as Detalle) })
      fuente.addEventListener('trafico', (e) => { const t = JSON.parse((e as MessageEvent<string>).data) as Trafico[]; ponerCinta((c) => anotar(c, t, refPerfil.current)) })
      fuente.onerror = () => {
        ponerCortada(true)
        // Si el servidor rechaza la conexión el navegador no reintenta por su cuenta.
        if (fuente?.readyState === EventSource.CLOSED) { fuente = null; setTimeout(() => { if (vivo && !document.hidden && !fuente) abrir() }, 2000) }
      }
    }
    const alVer = () => { if (document.hidden) { fuente?.close(); fuente = null } else if (!fuente) abrir() }
    alVer()
    document.addEventListener('visibilitychange', alVer)
    return () => { vivo = false; fuente?.close(); document.removeEventListener('visibilitychange', alVer) }
  }, [nombre])

  const mandar = useCallback(async (e: Entrada) => {
    try { await pedir(`/plantas/${nombre}`, e); ponerAviso(null) } catch (x) { ponerAviso((x as Error).message) }
  }, [nombre])
  const preguntar = useCallback(async (activo: boolean) => {
    try { await pedir(`/plantas/${nombre}/lector`, { activo }); ponerAviso(null) } catch (x) { ponerAviso((x as Error).message) }
  }, [nombre])
  // Lo de la planta anterior no se enseña con el nombre de la nueva.
  return { detalle: detalle?.nombre === nombre ? detalle : null, cinta, perfil, cortada, aviso, mandar, preguntar }
}

/** La curva del día simulado. Se vuelve a pedir cuando se cierra un tramo de cinco minutos, y como mucho una vez por segundo. */
export function useDia(nombre: string | null, hora: string | undefined): Dia | null {
  const [dia, poner] = useState<Dia | null>(null), ultima = useRef(0)
  const tramo = hora ? Math.floor(Date.parse(hora) / 300_000) : null
  useEffect(() => {
    if (!nombre || tramo === null) return
    let vivo = true
    const t = setTimeout(() => {
      ultima.current = performance.now()
      void pedir<Dia>(`/plantas/${nombre}/dia`).then((d) => { if (vivo) poner(d) }).catch(() => {})
    }, Math.max(0, 1000 - (performance.now() - ultima.current)))
    return () => { vivo = false; clearTimeout(t) }
  }, [nombre, tramo])
  return dia
}
