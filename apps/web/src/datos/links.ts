/** Los Electsun Link de los sistemas que ve quien está dentro. Sin claves ni códigos: el de vincular no lo manda nadie. */
import { conHora, deTs } from '../fuentes/real/adaptar/tiempo.ts'
import { rato } from '../fuentes/real/adaptar/historial.ts'
import { VIA } from '../fuentes/real/adaptar/flota.ts'
import { hora } from '../fuentes/real/tienda.ts'
import { DATOS, itemPor, zonaDe, type Item } from './flota.ts'

export interface LinkFila {
  id: string; x: Item | undefined; sistema: string; nombre: string; /** Nulo: ese sistema no tiene Link. */ enLinea: boolean | null
  /** «desde hace 3 h», en palabras; vacío si no se sabe. */ lleva: string; desde: string | null; /** Para ordenar: horas callado. */ callado: number
  inversor: string | null; version: string | null; via: string | null; dbm: number | null; /** Lo que tiene sin subir. Nulo: no se sabe. */ cola: number | null; llegan: number | null; ultima: string | null; tecnico: string | null
}
let hechas: LinkFila[] | null = null, de = -1
/** Una fila por Link: con varios inversores puede haber varios en el mismo sistema. Nulo mientras no llega. */
export function linksFlota(): LinkFila[] | null {
  const f = DATOS; if (!f) return null
  if (de === hora.version && hechas) return hechas
  de = hora.version
  return hechas = f.sistemas.flatMap((s): LinkFila[] => {
    const x = itemPor(s.id), m = s.monitoreo, z = zonaDe(s.id), cuando = (ts: string | null | undefined) => (ts ? conHora(deTs(ts, z), hora.dia) : null), base = { x, sistema: s.id, nombre: s.nombre, tecnico: s.tecnico?.nombre ?? null }
    if (!m) return [{ ...base, id: s.id, enLinea: null, lleva: '', desde: null, callado: 0, inversor: s.inversor ? `${s.inversor.marca} ${s.inversor.modelo}`.trim() : null, version: null, via: null, dbm: null, cola: null, llegan: null, ultima: null }]
    const arma = (id: string, enLinea: boolean, ultima: string | null, inversor: string | null, primero: boolean): LinkFila => {
      const d = primero && m.enLinea === enLinea ? m.desde ?? (enLinea ? null : ultima) : enLinea ? null : ultima, ms = d ? Math.max(0, hora.ms - Date.parse(d)) : NaN
      return { ...base, id, enLinea, lleva: d ? rato(ms) : '', desde: cuando(d), callado: enLinea ? -1 : Number.isFinite(ms) ? ms / 36e5 : 1e9, inversor, version: primero ? m.version ?? null : null, via: primero && m.salida ? VIA[m.salida] ?? null : null, dbm: primero && enLinea ? m.senalDbm ?? null : null, cola: primero ? m.enCola ?? null : null, llegan: primero ? m.llegaron?.dias30 ?? m.llegaron?.hoy ?? null : null, ultima: cuando(ultima) }
    }
    // Un Link que lee varios inversores en el cable es uno solo.
    const L = m.links ?? [], U = [...new Set(L.map((q) => q.linkId))], suInv = s.inversor ? `${s.inversor.marca} ${s.inversor.modelo}`.trim() : null
    if (U.length < 2) { const n = L.length; return [arma(s.id, m.enLinea, m.ultimaLectura, n > 1 ? `${n} inversores` : m.inversorDetectado ?? suInv, true)] }
    return U.map((k, i) => { const Q = L.filter((q) => q.linkId === k); return arma(`${s.id}-${i}`, Q.some((q) => q.enLinea), Q.map((q) => q.ultimaLectura).filter((t): t is string => !!t).sort().at(-1) ?? null, Q.length > 1 ? `${Q.length} inversores` : Q[0]!.inversorDetectado, k === m.linkId) })
  })
}
