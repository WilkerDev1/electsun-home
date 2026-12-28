/** El gemelo ficticio de `datos/hogar.ts`: lo que en el prototipo iba escrito dentro de las tarjetas del cliente. */
import { mirando, negar, SOLO_MIRAS } from '../../../ui/mirar.ts'
import type { NombreIcono } from '../../../iconos'
import { enPalabras } from './dicho.ts'
import { anotadoDe } from './dinero.ts'
import { fechaHace } from './ficha.ts'
import { cotizacionesDe, dinero, facturasDe, visitasDe } from './papeles.ts'
import { duracion, reloj, type Apagon, type Dia } from './modelo.ts'
import { caidoDe, calleDe, historiaDe, HOY, mesesDe, PANEL, stringsDe, type Equipo, type Estado, type Sistema } from './sistemas.ts'

const SEM = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], semanaDe = (k: number) => (((2 - k) % 7) + 7) % 7
export const diaAtras = (k: number) => ({ n: HOY - k > 0 ? HOY - k : 31 + HOY - k, sem: SEM[semanaDe(k)]!, corta: fechaHace(k, false) })

export const estadoPropio = (s: Sistema, estado: Estado): Estado => (s.tipo === 'aislado' && estado === 'sinluz' ? 'normal' : estado)
export const haLeido = (_s: Sistema) => true
export const malo = (s: Sistema, estado: Estado): Equipo['id'] | null => (estado === 'falla' ? s.averia ?? 'paneles' : null)
export interface AvisoCasa { tono: 'mal' | 'cal'; icono: NombreIcono; titulo: string; detalle: string; lado: 'dura' | { t: string; boton: string; hace: 'pedir' | 'mirar' } | null; consejos: boolean; /** La que se abre al tocarlo. */ alerta?: string; /** Es leve: se puede quitar de la portada. */ cierra?: boolean }
export function avisoDe(s: Sistema, estado: Estado, ahora: number): AvisoCasa | null {
  const PEDIR = { t: 'Pide la revisión y va con las lecturas de hoy.', boton: 'Pedir revisión', hace: 'pedir' } as const
  if (estado === 'sinluz') return { tono: 'mal', icono: 'sinluz', titulo: 'Sin red eléctrica', detalle: `Hoy, ${reloj(ahora - 0.783)}, lleva 47 min`, lado: 'dura', consejos: true }
  if (estado === 'falla') return { tono: 'mal', icono: s.averia ? 'inversor' : 'panel', titulo: s.averia ? 'El inversor está parado' : `${stringsDe(s).length === 2 ? 'La mitad de los paneles' : 'Parte de los paneles'} sin producir`, detalle: `${s.averia ? '' : `Es el string ${caidoDe(s) + 1}. `}Hoy, 9:40 am, lleva ${duracion(Math.max(0.1, ahora - 9.67))}`, lado: PEDIR, consejos: false }
  if (estado === 'sindatos') return { tono: 'cal', icono: 'sindatos', titulo: 'Tu Link no responde', detalle: `Hoy, ${reloj(ahora - 0.95)}, lleva 57 min`, lado: { t: `Mira si el wifi de ${s.nombre} funciona.`, boton: 'Reconectar', hace: 'mirar' }, consejos: false }
  return null
}
export const pedirRevision = async (_s: Sistema): Promise<string | null> => noMirando()
export const pedirServicio = async (_s: Sistema, _tipo: string, _detalle: string): Promise<string | null> => noMirando()
const noMirando = () => (mirando ? (negar(), SOLO_MIRAS) : null)
export const mirarLink = (_s: Sistema) => {}

export interface AvisoLista { id: string; titulo: string; detalle: string; cuando: string; icono: NombreIcono; mal: boolean; pedir: boolean; sistema: string }
export const avisosAbiertos = (): AvisoLista[] => [
  { id: 'a1', titulo: 'Corte de red', detalle: 'La batería cubrió la casa 48 min.', cuando: 'Ayer, 6:24 am', icono: 'sinluz', mal: false, pedir: false, sistema: 'Villa Naco' },
  { id: 'a2', titulo: 'Tu plan vence el 10 feb', detalle: 'Plan Cuidado', cuando: '10 ene', icono: 'documento', mal: false, pedir: false, sistema: 'Villa Naco' },
]
export const sistemaDelAviso = (_id: string): string | null => null

export const faltaTarifa = (s: Sistema): { vieja: number | null } | null => (mirando?.sinDinero || anotadoDe(s).tarifa ? null : { vieja: null })
export interface Inversion { parte: number | null; anios: number | null; falta: 'tarifa' | 'costo' | null }
export function inversionDe(s: Sistema): Inversion { if (mirando?.sinDinero) return { parte: null, anios: null, falta: null }; const M = mesesDe(s), anual = M.slice(0, 11).reduce((a, x) => a + x.ahorro, 0) * (12 / 11); return { parte: s.ahorrado / s.costo, anios: (s.costo - s.ahorrado) / anual, falta: null } }
/** kg por kWh: el factor del SENI (2024) que usa la API en `consultas/analisis.ts`. */
const CO2_KG_KWH = 0.6277
export const co2De = (s: Sistema): number | null => mesesDe(s).at(-1)!.kwh * CO2_KG_KWH

export interface Barra { t: string; largo: string; v: number | null; e: number | null; rinde: number | null }
export function produccionDe(s: Sistema, p: 'sem' | 'mes' | 'anio', hoy: { v: number | null; e: number | null }): { d: Barra[]; total: number | null; parte: number | null } {
  const d: Barra[] = p === 'anio' ? mesesDe(s).map((x) => ({ t: x.mes[0]!, largo: x.mes, v: x.kwh, e: x.esperado, rinde: x.kwh / x.esperado })) : [...historiaDe(s).dias.slice(p === 'sem' ? -6 : -29).map((x) => { const f = diaAtras(x.k); return { t: p === 'sem' ? f.sem : String(f.n), largo: f.corta, v: x.pv, e: x.esperado, rinde: x.pv / x.esperado } }), { t: p === 'sem' ? 'hoy' : '12', largo: 'Hoy', ...hoy, rinde: hoy.v !== null && hoy.e ? hoy.v / hoy.e : null }]
  const total = d.reduce((a, x) => a + (x.v ?? 0), 0), e = d.reduce((a, x) => a + (x.e ?? 0), 0); return { d, total, parte: total / e }
}
export const calorDe = (s: Sistema, dias: number): { t: string; horas: (number | null)[] }[] => historiaDe(s).calor.slice(-dias).map((horas, j) => ({ t: String(diaAtras(dias - j).n), horas }))

export interface SemanaCalle { cortes: Apagon[]; horas: number | null; veces: number | null; cubrio: string | null; todos: boolean; dias: { n: number; t: string; leido: boolean; tramos: [number, number][] }[]; leidos: number; dice: string | null; hoy: number }
export function calleSemana(s: Sistema, estado: Estado, ahora: number): SemanaCalle {
  const cortes = [...s.apagones, ...(estado === 'sinluz' ? [{ dia: HOY, desde: ahora - 0.783, hasta: 24 }] : [])], todos = s.planta.bateriaKwh > 0
  return { cortes, horas: cortes.reduce((a, x) => a + (x.dia === HOY ? ahora : x.hasta) - x.desde, 0), veces: cortes.length, cubrio: todos && cortes.length ? 'Los cubrió todos' : null, todos, dias: Array.from({ length: 7 }, (_, i) => ({ n: HOY - 6 + i, t: i === 6 ? 'Hoy' : SEM[semanaDe(6 - i)]!, leido: true, tramos: [[0, 24]] })), leidos: 7, hoy: HOY, dice: null }
}
export const rangoRed = (_s: Sistema, _h = 0): { a?: number; b?: number; bueno?: [number, number] } => ({})
export const serieCalle = (s: Sistema, d: Dia): (number | null)[] => { const r = calleDe(s, 23.9, false).serie; return Array.from({ length: 144 }, (_, i) => (d.sinLuz[i] ? 0 : r[Math.floor(i / 3)]! + ((r[Math.min(47, Math.floor(i / 3) + 1)]! - r[Math.floor(i / 3)]!) * (i % 3)) / 3)) }

export const topesDe = (_s: Sistema): { temperatura: number | null; disipador: number | null; corriente: (i: number) => number | null } => ({ temperatura: 60, disipador: 80, corriente: () => PANEL.isc })
export const puestoDe = (s: Sistema, id: Equipo['id']): { serie: string | null; puesto: string | null } => ({ serie: `•••• ${1000 + ((s.id.length * 977 + id.length * 613) % 8999)}`, puesto: id === 'link' ? '9 dic 2025' : '15 dic 2025' })
export const saludDe = (s: Sistema, estado: Estado): { total: number | null; partes: { id: string; nombre: string; valor: number | null }[] } => (estado === 'falla' ? { total: 61, partes: s.salud.partes.map((p, i) => (i ? p : { ...p, valor: 48 })) } : s.salud)

export interface Cita { mes: string; dia: string; titulo: string; detalle: string; confirma: boolean }
export const citaDe = (s: Sistema): Cita | null => { const v = s.visita; return { mes: v.mes, dia: String(v.dia), titulo: `${v.semana[0]!.toUpperCase() + v.semana.slice(1)}${v.dicho ? `, ${enPalabras(v.dicho)}` : ''}`, detalle: `Mantenimiento con ${v.tecnico}`, confirma: false } }
export interface Papel { id: string; t: string; n: NombreIcono; d: string; f: string; i: string | null; e: string; tono: 'aviso' | 'gris' | 'bien' | 'mal'; de: 'visitas' | 'dinero' }
export function papelesDe(s: Sistema): Papel[] | null {
  const V = visitasDe(s, 11.6).L!, L: (Papel & { k: number })[] = [
    ...cotizacionesDe(s, 11.6).L!.map((c) => ({ k: c.enviada ?? 0, id: c.id, t: 'Cotización', n: 'factura' as const, d: c.motivo, f: fechaHace(-(c.enviada ?? 0), false), i: c.cubierto ? null : dinero(c.total, c.moneda), e: c.pide ? 'Espera tu respuesta' : c.estado === 'aceptada' ? 'Aceptada' : 'Cerrada', tono: c.pide ? 'aviso' as const : c.estado === 'aceptada' ? 'bien' as const : 'gris' as const, de: 'dinero' as const })),
    ...V.proximas.map((v) => ({ k: v.dia, id: v.id, t: 'Visita', n: 'visita' as const, d: v.que, f: `${v.n} ${v.mes}`, i: null, e: v.estado === 'confirmar' ? 'Por confirmar' : 'Programada', tono: v.estado === 'confirmar' ? 'aviso' as const : 'gris' as const, de: 'visitas' as const })),
    ...facturasDe(s).L!.map((q) => ({ k: q.emitida, id: q.id, t: 'Factura', n: 'billete' as const, d: q.concepto, f: fechaHace(-q.emitida, false), i: dinero(q.total, q.moneda), e: q.estado === 'pendiente' ? 'Por pagar' : 'Pagada', tono: q.estado === 'pendiente' ? 'aviso' as const : 'bien' as const, de: 'dinero' as const })),
    ...V.hechas.map((v) => ({ k: v.dia, id: v.id, t: 'Informe', n: 'documento' as const, d: v.que, f: `${v.n} ${v.mes}`, i: null, e: 'Listo', tono: 'bien' as const, de: 'visitas' as const })),
  ]
  return L.sort((a, b) => +(b.tono === 'aviso') - +(a.tono === 'aviso') || b.k - a.k).slice(0, 8)
}
export const firmaClima = (_s: Sistema): string | null => null
export const hayClima = (_s: Sistema): boolean => true
