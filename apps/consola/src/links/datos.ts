import type { Perfil } from '@electsun/contratos'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ListaLinks } from '../../../banco/src/banco.ts'
import type { Camino } from '../../../banco/src/camino.ts'
import type { Apunte, Ficha } from '../../../banco/src/link.ts'
import type { FichaProtocolo, Protocolos, ResumenProtocolo, Via } from '../../../banco/src/protocolos.ts'
import type { Resultado } from '../../../banco/src/pruebas.ts'
import { anotar, CINTA_VACIA, type Cinta, type Trama } from '../bus/cinta'
import { escuchar, pedir } from '../datos'

export type { Apunte, Camino, Ficha, FichaProtocolo, ListaLinks, Protocolos, Resultado, ResumenProtocolo, Via }

/** Vuelve a pedir cada poco mientras se ve. `clave`: al cambiar, lo anterior no vale. */
function useCada<T>(ruta: string, ms: number) {
  const [x, poner] = useState<{ ruta: string; dato: T } | null>(null), [error, ponerError] = useState(false)
  const traer = useCallback(async () => { try { poner({ ruta, dato: await pedir<T>(ruta) }); ponerError(false) } catch { ponerError(true) } }, [ruta])
  useEffect(() => {
    void traer()
    if (!ms) return
    const t = setInterval(() => { if (!document.hidden) void traer() }, ms)
    return () => clearInterval(t)
  }, [traer, ms])
  return { dato: x?.ruta === ruta ? x.dato : null, error, traer }
}
export const useLinks = () => useCada<ListaLinks>('/links', 2000)
export const useProtocolos = () => useCada<Protocolos>('/protocolos', 0)
export const useProtocolo = (id: string) => useCada<FichaProtocolo>(`/protocolos/${encodeURIComponent(id)}`, 0)

/** Un Link en vivo: su ficha, su registro y lo que pasa por su cable, descifrado con el perfil que él mismo dice. */
export function useLink(id: string) {
  const [ficha, ponerFicha] = useState<Ficha | null>(null), [apuntes, ponerApuntes] = useState<Apunte[]>([]), [cortada, ponerCortada] = useState(false)
  const [cinta, ponerCinta] = useState<Cinta>(CINTA_VACIA), [perfil, ponerPerfil] = useState<Perfil | null>(null), ref = useRef<Perfil | null>(null), guardadas = useRef<Trama[]>([])
  const suyo = ficha?.vista?.equipo && ficha.esta ? `${ficha.vista.equipo.perfil}/${ficha.vista.equipo.serie}` : null
  useEffect(() => {
    let vivo = true, otra: ReturnType<typeof setTimeout> | undefined
    ref.current = null; ponerPerfil(null); ponerCinta(CINTA_VACIA)
    const traer = () => void pedir<Perfil>(`/links/${id}/perfil`).then((p) => {
      if (!vivo) return
      ref.current = p; ponerPerfil(p)
      // Lo que llegó antes de saber descifrarlo.
      ponerCinta(anotar(CINTA_VACIA, guardadas.current, p))
    }).catch(() => { if (vivo) otra = setTimeout(traer, 2000) })
    if (suyo) traer()
    return () => { vivo = false; clearTimeout(otra) }
  }, [id, suyo])
  useEffect(() => {
    ponerFicha(null); ponerApuntes([]); guardadas.current = []
    return escuchar(`/links/${id}/vivo`, {
      ficha: ponerFicha,
      registro: (x: Apunte[]) => ponerApuntes((a) => { const ultimo = a.at(-1)?.n ?? 0, n = x.filter((y) => y.n > ultimo); return n.length ? [...a, ...n].slice(-400) : a }),
      trafico: (t: Trama[]) => { guardadas.current = [...guardadas.current, ...t].slice(-80); ponerCinta((c) => anotar(c, t, ref.current)) },
    }, ponerCortada, 25_000)
  }, [id])
  return { ficha, apuntes, cinta, perfil, cortada }
}
export const probar = (id: string) => pedir<Ficha>(`/links/${id}/pruebas`, {})
export const anadir = (puerto: number, nombre: string) => pedir<Ficha>('/links', { puerto, ...(nombre.trim() && { nombre: nombre.trim() }) })
export const quitar = async (id: string) => { const r = await fetch(`/links/${id}`, { method: 'DELETE' }); if (!r.ok) throw new Error('No se pudo quitar') }
export const emular = (planta: string, combinacion: string) => pedir(`/plantas/${planta}`, { combinacion })

/** Dónde se está, en la dirección: así el botón Atrás y recargar funcionan solos. */
export function useSitio(): string[] {
  const de = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent), [s, poner] = useState(de)
  useEffect(() => { const f = () => poner(de()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return s
}
export const ir = (...x: string[]) => { location.hash = `#/${x.map(encodeURIComponent).join('/')}` }
