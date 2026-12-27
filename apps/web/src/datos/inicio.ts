/**
 * El inicio del cliente en escritorio, tal como viene: qué tarjetas y en qué orden según lo que esa casa tiene que contar.
 * Una tarjeta sin nada que contar no se pone vacía: se encoge, se junta con otra o espera a tener algo. Cada tramo cierra sus 24 columnas.
 */
import type { Puesta } from '../panel/rejilla.ts'
import { deTs, partes } from '../fuentes/real/adaptar/tiempo.ts'
import { hora } from '../fuentes/real/tienda.ts'
import { fechaHace } from './ficha.ts'
import { citaDe, faltaTarifa, haLeido, hayClima, papelesDe } from './hogar.ts'
import { misSolicitudes } from './mio.ts'
import type { Van } from './modelo.ts'
import { diasDeEnergia, fichaDe, mesesDe, type Sistema } from './sistemas.ts'

export interface Hay {
  /** Días con lecturas. Cero: todavía no ha llegado ninguna. */ dias: number
  /** Hay pronóstico de su zona. */ clima: boolean; bateria: boolean; calle: boolean; link: boolean
  /** Hay tarifa anotada, y se sabe quién la dijo. */ tarifa: boolean
  plan: boolean; visita: boolean; /** Cuántos renglones trae «Servicio y papeles». */ papeles: number
}
/** Con menos de una semana, una gráfica de 30 días o de horas por día es un marco vacío. */
export const SEMANA_LEIDA = 7
/** Cuándo empezó solo lo dice el servidor de los recién puestos en marcha; los demás llevan tiempo. */
export const diasLeidos = (s: Sistema) => { if (!haLeido(s)) return 0; const p = fichaDe(s.id)?.puesta?.primeraLectura; return p ? Math.max(1, hora.dia - deTs(p, hora.zona).dia + 1) : 345 }
export const hayDe = (s: Sistema): Hay => ({ dias: diasLeidos(s), clima: hayClima(s), bateria: s.planta.bateriaKwh > 0, calle: s.tipo !== 'aislado', link: s.equipos.some((e) => e.id === 'link'), tarifa: !faltaTarifa(s), plan: !!s.contrato.nombre, visita: !!citaDe(s), papeles: papelesDe(s)?.length ?? 0 })

const P = (...L: [id: string, t: number][]): Puesta[] => L.map(([id, t]) => ({ id, t }))
/**
 * El inicio contesta lo de hoy y nada más: qué pasa ahora, cómo va el día, cuánto llevo este mes, qué viene y qué espera respuesta.
 * Entre cinco y ocho piezas, y como mucho pantalla y media a 1440 × 900. Lo demás vive en su página y en «Personalizar».
 */
export function fabricaDe(h: Hay): Puesta[] {
  // Ni una lectura: la casa, el cielo y sus equipos.
  if (!h.dias) return h.clima ? P(['casa', 1], ['clima', 2], ['horas', 0], ['equipos', 0], ['pendiente', 2]) : P(['casa', 1], ['pendiente', 2], ['equipos', 2])
  const arriba = P(['ahora', 0], ['casa', 0], h.bateria ? ['bateria', 2] : h.dias >= SEMANA_LEIDA ? ['mes', 1] : ['semana', 0])
  // Con pocos días, un mes de barras es un marco vacío: su sitio lo toma el balance de hoy.
  if (h.dias < SEMANA_LEIDA) return [...arriba, ...P(['dia', 3], ['balance', 0]), ...(h.bateria ? P(['semana', 4], ['pendiente', 2]) : P(['equipos', 0], ['pendiente', 2]))]
  return h.bateria ? [...arriba, ...P(['dia', 3], ['mes', 0], ['semana', 3], ['balance', 2], ['pendiente', 1])] : [...arriba, ...P(['dia', 3], ['balance', 0], ['semana', 4], ['pendiente', 2])]
}

export interface Pendiente { id: string; que: 'cotizacion' | 'factura' | 'visita' | 'plan' | 'tarifa' | 'servicio'; t: string; d: string; /** Lo que se lee a la derecha. */ v?: string; /** Espera una respuesta: es lo único con color. */ pide?: boolean; ve: string; /** Cuál abre, si es uno solo. */ de?: string; nombre: string }
/** Este mes, día a día. `v` nulo: ese día no se leyó, o aún no llega. */
export interface MesI { titulo: string; dias: { largo: string; v: number | null }[]; /** Cuántos días tiene. */ de: number; total: number | null; /** Pesos ahorrados; nulo sin tarifa. */ ahorro: number | null; /** Días a los que les faltó algún inversor. */ faltan: number }
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export function mesDe(s: Sistema, hoy: { v: number | null; van?: Van | null }): MesI {
  const h = partes(hora.dia), M = new Map(diasDeEnergia(s.id).map((d) => [d.k, d])), dias = Array.from({ length: h.n }, (_, i) => { const k = h.n - 1 - i, d = M.get(k); return { largo: k ? fechaHace(k, false) : 'Hoy', v: k ? d?.pv ?? d?.van?.v ?? null : hoy.v, van: k ? !!d?.van : !!hoy.van } }), V = dias.filter((d) => d.v !== null)
  return { titulo: MESES[h.mes]!, dias, de: new Date(Date.UTC(h.anio, h.mes + 1, 0)).getUTCDate(), total: V.length ? V.reduce((a, d) => a + d.v!, 0) : null, ahorro: mesesDe(s).at(-1)?.ahorro ?? null, faltan: dias.filter((d) => d.van).length }
}
/** Lo que espera algo del cliente o le viene encima, en ese orden. Sin nada, la puerta para pedir servicio. */
export function pendientesDe(s: Sistema, h: Hay): Pendiente[] {
  const L: Pendiente[] = (papelesDe(s) ?? []).filter((p) => p.tono === 'aviso').slice(0, 2).map((p) => { const cot = p.t === 'Cotización'; return { id: p.id, que: cot ? 'cotizacion' : 'factura', t: p.d, d: cot ? 'Cotización' : `${p.e}, ${p.f}`, ...(p.i && { v: p.i }), pide: true, ve: cot ? 'cotizaciones' : 'facturas', de: p.id, nombre: cot ? 'Cotizaciones' : 'Facturas' } }), v = citaDe(s), c = s.contrato
  if (h.dias && !h.tarifa) L.push({ id: 't', que: 'tarifa', t: '¿A cuánto te sale el kWh?', d: 'Con eso sale tu ahorro', pide: !L.length, ve: 'dinero', nombre: 'Ahorro' })
  if (v) L.push({ id: 'v', que: 'visita', t: v.titulo, d: v.confirma ? '¿Te viene bien ese día?' : `${v.dia} ${v.mes}. ${v.detalle}`, pide: v.confirma, ve: 'visitas', nombre: 'Visitas e informes' })
  if (h.plan && c.queda < 45) L.push({ id: 'p', que: 'plan', t: c.nombre, d: `${c.queda < 0 ? 'Venció' : 'Vence'} el ${c.vence}`, ...(c.queda >= 0 && { v: c.queda === 1 ? '1 día' : `${c.queda} días` }), ve: 'visitas', nombre: 'Visitas e informes' })
  // Lo que acaba de pedir y aún no tiene día: sin esto, el inicio le dice que no hay nada y lo pide otra vez.
  const S = misSolicitudes(), pedido = Array.isArray(S) ? S.find((q) => q.de === s.id && q.estado === 'enviada') : undefined
  if (pedido) L.push({ id: 's', que: 'servicio', t: pedido.detalle || pedido.que, d: 'Pedido. La oficina te contacta', ve: 'ayuda', nombre: 'Ayuda' })
  else if (!v) L.push({ id: 's', que: 'servicio', t: 'Pedir servicio', d: h.papeles ? 'Sin visitas agendadas' : 'Sin visitas ni papeles', ve: 'pedir', nombre: 'Pedir servicio' })
  return L.slice(0, 4)
}
