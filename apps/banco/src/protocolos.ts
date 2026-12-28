import { PROTOCOLO_LINK, type Perfil } from '@electsun/contratos'
import { vedado, VEDADOS } from '@electsun/modbus'
import { type Fuente, fuenteDe, HISTORIA, type Version } from '@electsun/perfiles'
import type { Combinacion } from '../../emulador/src/puesto.ts'

/** Por dónde se le habla. El perfil aún no lo dice todo (`docs/banco-link.md`, fase 2): el Bluetooth de la familia Senergy vive en código. */
export type Via = 'rs485' | 'bluetooth' | 'propia'
export interface EnPlanta { planta: string; escena: string; combinacion: string; modelo: string; puesta: boolean }
export interface ResumenProtocolo {
  id: string; marca: string; familia: string; modelos: string[]; version: string; tipoSistema: Perfil['tipoSistema']; estado: Perfil['estado']; hereda: string | null; vias: Via[]
  registros: number
  /** Cuántos registros se han leído y cuadrado en un equipo real, y de qué modelo. Lo visto en uno no vale para los demás. */
  vistos: { modelo: string; cuantos: number }[]
  /** Dónde se puede emular. Vacío: ninguna planta lo lleva. */
  plantas: EnPlanta[]
  confidencial: boolean
}
export interface FichaProtocolo extends ResumenProtocolo {
  perfil: Perfil
  /** De dónde salió, con cuántos registros respalda cada una. */
  fuentes: (Omit<Fuente, 'empieza'> & { ruta: string; registros: number })[]
  versiones: readonly Version[]
  /** Lo que nunca se pregunta a este equipo. */
  vedados: { desde: number; hasta: number; que: string }[]
}
export interface Protocolos { equipos: ResumenProtocolo[]; propio: typeof PROTOCOLO_LINK }

const POR_BLUETOOTH = new Set(['weco-xts'])

function resumen(p: Perfil, plantas: EnPlanta[]): ResumenProtocolo {
  return {
    id: p.id, marca: p.marca, familia: p.familia, modelos: p.modelos, version: p.version, tipoSistema: p.tipoSistema, estado: p.estado, hereda: p.hereda ?? null,
    vias: ['rs485', ...(p.comunicacion.tramaPropia ? ['propia' as const] : []), ...(POR_BLUETOOTH.has(p.id) ? ['bluetooth' as const] : [])],
    registros: p.registros.length,
    vistos: [
      ...(p.variantes ?? []).flatMap((v) => (v.vistos ? [{ modelo: v.modelo, cuantos: v.vistos.claves.length }] : [])),
      ...(p.registros.some((r) => r.confianza === 'equipo_real') ? [{ modelo: p.modelos[0]!, cuantos: p.registros.filter((r) => r.confianza === 'equipo_real').length }] : []),
    ],
    plantas, confidencial: p.registros.some((r) => r.fuentes.some((f) => fuenteDe(f)?.confidencial)),
  }
}

/** `lugares`: las plantas emuladas con lo que admite cada una. */
export function protocolos(perfiles: readonly Perfil[], lugares: readonly { nombre: string; escena: string; elegida: string; combinaciones: Combinacion[] }[]) {
  const de = (p: Perfil) => resumen(p, lugares.flatMap((l) => l.combinaciones.filter((c) => c.perfil === p.id).map((c) => ({ planta: l.nombre, escena: l.escena, combinacion: c.id, modelo: c.inversor.nombre, puesta: c.id === l.elegida }))))
  return {
    lista: (): Protocolos => ({ equipos: perfiles.map(de), propio: PROTOCOLO_LINK }),
    uno(id: string): FichaProtocolo | null {
      const p = perfiles.find((x) => x.id === id)
      if (!p) return null
      const cuenta = new Map<string, number>()
      for (const r of p.registros) for (const f of r.fuentes) cuenta.set(f, (cuenta.get(f) ?? 0) + 1)
      return {
        ...de(p), perfil: p, versiones: HISTORIA[p.id] ?? [],
        fuentes: [...cuenta].sort((a, b) => b[1] - a[1]).map(([ruta, registros]) => {
          const { empieza: _, ...f } = fuenteDe(ruta) ?? { empieza: '', nombre: ruta, clase: 'foro' as const, licencia: null }
          return { ...f, ruta, registros }
        }),
        vedados: VEDADOS.filter((v) => vedado(v.funcion, v.desde, 1, p) === v).map(({ desde, hasta, que }) => ({ desde, hasta, que })),
      }
    },
  }
}
