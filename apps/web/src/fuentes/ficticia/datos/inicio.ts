/**
 * El inicio del cliente en escritorio, tal como viene: qué tarjetas y en qué orden según lo que esa casa tiene que contar.
 * Una tarjeta sin nada que contar no se pone vacía: se encoge, se junta con otra o espera a tener algo. Cada tramo cierra sus 24 columnas.
 */
import type { Puesta } from '../../../panel/rejilla.ts'
import { CASO } from './casos.ts'
import { enPalabras } from './dicho.ts'
import { fechaHace } from './ficha.ts'
import { historiaDe, HOY, mesesDe, type Sistema } from './sistemas.ts'

export interface Hay {
  /** Días con lecturas. Cero: todavía no ha llegado ninguna. */ dias: number
  clima: boolean; bateria: boolean; calle: boolean; link: boolean
  /** Hay tarifa anotada, y se sabe quién la dijo. */ tarifa: boolean
  plan: boolean; visita: boolean; /** Cuántos renglones trae «Servicio y papeles». */ papeles: number
}
/** Con menos de una semana, una gráfica de 30 días o de horas por día es un marco vacío. */
export const SEMANA_LEIDA = 7
export const hayDe = (s: Sistema): Hay => { const nada = CASO === 'nuevo' || CASO === 'sinpapeles'; return { dias: CASO === 'nuevo' ? 1 : 345, clima: true, bateria: s.planta.bateriaKwh > 0, calle: s.tipo !== 'aislado', link: s.equipos.some((e) => e.id === 'link'), tarifa: CASO !== 'nuevo' && CASO !== 'sintarifa', plan: !nada, visita: !nada, papeles: nada ? 0 : 5 } }

const P = (...L: [id: string, t: number][]): Puesta[] => L.map(([id, t]) => ({ id, t }))
/**
 * El inicio contesta lo de hoy y nada más: qué pasa ahora, cómo va el día, cuánto llevo este mes, qué viene y qué espera respuesta.
 * Entre cinco y ocho piezas, y como mucho pantalla y media a 1440 × 900. Lo demás vive en su página y en «Personalizar».
 */
export function fabricaDe(h: Hay): Puesta[] {
  // Ni una lectura: la casa, el cielo y sus equipos.
  if (!h.dias) return P(['casa', 1], ['clima', 2], ['horas', 0], ['equipos', 0], ['pendiente', 2])
  const arriba = P(['ahora', 0], ['casa', 0], h.bateria ? ['bateria', 2] : h.dias >= SEMANA_LEIDA ? ['mes', 1] : ['semana', 0])
  // Con pocos días, un mes de barras es un marco vacío: su sitio lo toma el balance de hoy.
  if (h.dias < SEMANA_LEIDA) return [...arriba, ...P(['dia', 3], ['balance', 0]), ...(h.bateria ? P(['semana', 4], ['pendiente', 2]) : P(['equipos', 0], ['pendiente', 2]))]
  return h.bateria ? [...arriba, ...P(['dia', 3], ['mes', 0], ['semana', 3], ['balance', 2], ['pendiente', 1])] : [...arriba, ...P(['dia', 3], ['balance', 0], ['semana', 4], ['pendiente', 2])]
}

export interface Pendiente { id: string; que: 'cotizacion' | 'factura' | 'visita' | 'plan' | 'tarifa' | 'servicio'; t: string; d: string; /** Lo que se lee a la derecha. */ v?: string; /** Espera una respuesta: es lo único con color. */ pide?: boolean; ve: string; nombre: string }
/** Este mes, día a día. `v` nulo: ese día no se leyó, o aún no llega. */
export interface MesI { titulo: string; dias: { largo: string; v: number | null }[]; /** Cuántos días tiene. */ de: number; total: number | null; /** Pesos ahorrados; nulo sin tarifa. */ ahorro: number | null; /** Días a los que les faltó algún inversor. */ faltan: number }
export function mesDe(s: Sistema, hoy: { v: number | null }): MesI { const D = historiaDe(s).dias, dias = Array.from({ length: HOY }, (_, i) => { const k = HOY - 1 - i; return { largo: k ? fechaHace(k, false) : 'Hoy', v: k ? D.find((d) => d.k === k)?.pv ?? null : hoy.v } }); return { titulo: 'enero', dias, de: 31, total: dias.reduce((a, d) => a + (d.v ?? 0), 0), ahorro: hayDe(s).tarifa ? mesesDe(s).at(-1)!.ahorro : null, faltan: 0 } }
/** Lo que espera algo del cliente o le viene encima, en ese orden. Sin nada, la puerta para pedir servicio. */
export function pendientesDe(s: Sistema, h: Hay): Pendiente[] {
  const L: Pendiente[] = [], v = s.visita, c = s.contrato
  if (h.papeles > 0) L.push({ id: 'c', que: 'cotizacion', t: 'Protector de sobretensión', d: 'Cotización', v: 'RD$ 10,620', pide: true, ve: 'cotizaciones', nombre: 'Cotizaciones' })
  if (!h.tarifa) L.push({ id: 't', que: 'tarifa', t: '¿A cuánto te sale el kWh?', d: 'Con eso sale tu ahorro', pide: !L.length, ve: 'dinero', nombre: 'Ahorro' })
  if (h.visita) L.push({ id: 'v', que: 'visita', t: `${v.semana[0]!.toUpperCase()}${v.semana.slice(1)} ${v.dia} de enero${v.dicho ? `, ${enPalabras(v.dicho)}` : ''}`, d: `Mantenimiento con ${v.tecnico}`, ve: 'visitas', nombre: 'Visitas e informes' })
  if (h.plan && c.queda < 45) L.push({ id: 'p', que: 'plan', t: c.nombre, d: `Vence el ${c.vence}`, v: `${c.queda} días`, ve: 'documentos', nombre: 'Documentos' })
  if (!h.visita) L.push({ id: 's', que: 'servicio', t: 'Pedir servicio', d: h.papeles ? 'Sin visitas agendadas' : 'Sin visitas ni papeles', ve: 'pedir', nombre: 'Pedir servicio' })
  return L
}
