/** El gemelo ficticio de `src/datos/app.ts`: lo que el prototipo escribía dentro de sus vistas, tal cual. */
import type { NombreEquipo } from '../../../dibujos/equipos'
import type { NombreIcono } from '../../../iconos'
import type { Conductor, Escaneo, Necesidad } from '../../../datos/app.ts'
import { cambiadosDe, cortesDe, fechaHace, REGISTROS, venceDe } from './ficha.ts'
import { cuantasAlertas } from './alertas.ts'
import { cuantoVence } from './vencer.ts'
import { CASO } from './casos.ts'
import { escaneoDe as seccionesDe } from './escaneo.ts'
import { agendaDe, calladoHace, diaFlota, estadoDe, FLOTA, JORNADA, sistemaDe, type Item, type Parada } from './flota.ts'
import { duracion, en, irradianciaLimpia, num, type Apagon, type Dia } from './modelo.ts'
import { cuando, fecha, itemDe, lee, TECNICOS, type Cotizacion, type Visita } from './negocio.ts'
import { diaVisita, quedanHoy } from './trabajos.ts'
import { cotizacionesDe, facturasDe, visitasDe } from './papeles.ts'
import { HOY, PANEL, SISTEMAS, stringsDe, type Estado, type Sistema } from './sistemas.ts'

export const tituloDia = (mes = false) => (mes ? 'Martes 12 de enero' : 'Martes 12')
export const titulosDia = () => ['Martes 12 de enero', 'Martes 12 ene', 'Mar 12 ene']
export const fechaEn = (d: number | null) => { if (d === null) return '—'; const M: [string, number][] = [['ene', 31], ['feb', 28], ['mar', 31], ['abr', 30]]; let n = 12 + d, i = 0; while (n > M[i]![1]) { n -= M[i]![1]; i++ } return `${n} ${M[i]![0]}` }
export const anioEn = (d: number) => new Date(Date.UTC(2027, 0, 12 + d)).getUTCFullYear()
export const mesesPorVenir = () => [{ v: 20, t: 'feb' }, { v: 48, t: 'mar' }, { v: 79, t: 'abr' }]
export const finDeSistema = (_s: Sistema, estado: Estado, ahora: number) => (estado === 'sindatos' ? ahora - 0.95 : ahora)

type Papel = 'cliente' | 'tecnico' | 'admin'
export const cuentaDe = (papel: Papel) => ({ cliente: { nombre: 'Laura Méndez', ini: 'LM', de: 'Cliente', correo: null }, tecnico: { nombre: 'Rafael Peña', ini: 'RP', de: 'Técnico', correo: null }, admin: { nombre: 'Marisol Then', ini: 'MT', de: 'Administradora', correo: null } })[papel]
export const yoId = () => 't1'
export const cuentasMenu = (papel: Papel, ahora: number): Record<string, number> => { if (papel === 'cliente') { const s = SISTEMAS[0]!; return { visitas: visitasDe(s, ahora).L!.proximas.filter((v) => v.estado === 'confirmar').length, cotizaciones: cotizacionesDe(s, ahora).L!.filter((q) => q.pide).length, facturas: facturasDe(s).L!.filter((f) => f.estado === 'pendiente').length } }; return { agenda: papel === 'tecnico' ? quedanHoy(ahora) : 0, alertas: cuantasAlertas(), garantias: cuantoVence() } }
export const avisosDe = (papel: Papel) => (papel === 'cliente' ? 2 : 5)
export const SISTEMA_INICIAL = () => new URLSearchParams(location.search).get('sistema') ?? 'villa'
export const nDe = (x: Item) => +x.id.slice(1)

type Clase = Necesidad['visual']
const claseDe = (x: Item): Clase => (x.averia ? 'inversor' : x.sinLink ? 'sinlink' : x.estado === 'falla' ? 'strings' : x.estado === 'sinluz' ? 'apagon' : x.estado === 'sindatos' ? 'mudo' : sistemaDe(x).calor ? 'calor' : sistemaDe(x).suelto ? 'suelto' : 'dias')
const GRAVEDAD: Clase[] = ['inversor', 'strings', 'apagon', 'suelto', 'calor', 'mudo', 'dias', 'sinlink'], ICONO: Record<Clase, NombreIcono> = { strings: 'panel', inversor: 'inversor', apagon: 'sinluz', mudo: 'sindatos', sinlink: 'link', calor: 'termometro', dias: 'sol', suelto: 'poste' }
export const necesitan = () => FLOTA.filter((x) => x.estado !== 'bien').sort((a, b) => GRAVEDAD.indexOf(claseDe(a)) - GRAVEDAD.indexOf(claseDe(b))).slice(0, 5)
export function necesidad(x: Item, ahora: number, mediodia: boolean): Necesidad {
  const visual = claseDe(x), D: Record<Clase, [string, string]> = { strings: [mediodia ? 'A las 12 pm' : `Hace ${num(Math.max(1, ahora - 9.67), 0)} h`, '−12 % hoy'], inversor: [`Hace ${duracion(Math.max(0.1, Math.round((ahora - 9.67) * 12) / 12))}`, 'sin producir'], apagon: ['Hace 1 h 12', 'le queda batería'], mudo: [`Hace ${duracion(Math.round(calladoHace(ahora) * 12) / 12)}`, `${num(calladoHace(ahora) * 360, 0)} en cola`], sinlink: ['Sin monitoreo', ''], calor: ['Límite, 45 °C', 'y subiendo'], dias: ['4 días seguidos', '−18 %'], suelto: [`Hace ${duracion(sistemaDe(x).suelto ?? 0)}`, 'con sol y batería'] }
  return { visual, icono: ICONO[visual], detalle: D[visual] }
}
export const calorDe = (_x: Item) => ({ v: 44, limite: 45, tope: 60 })
export function aguanta(x: Item, d: Dia, ahora: number) { const soc = en(d.soc, ahora) ?? 0; let e = ((soc - 8) / 100) * x.planta.bateriaKwh, t = 0; while (e > 0 && t < 24) { e -= (en(d.casa, (ahora + t) % 24) ?? 0.5) / 6; t += 1 / 6 } return t }
const DONDE = { falla: ['paneles', 'String 3 sin corriente'], sinluz: ['red', 'Sin red eléctrica'], sindatos: ['inversor', 'Link sin respuesta'], aviso: ['paneles', 'Produce 18 % menos'], bien: null } as const
export const donde = (x: Item): readonly ['paneles' | 'red' | 'inversor' | 'bateria', string] | null => (x.averia ? ['inversor', 'Inversor parado'] : x.sinLink ? ['inversor', 'Sin Electsun Link'] : DONDE[x.estado])
export const dabaAntes = (x: Item): number | null => en(diaFlota(x, 12).pv, 9.5)
/** En la demo todo está bajado, menos en su caso. */
export const porBajar = (id: string): { x: Item; cuando: string } | null => { if (CASO !== 'sinabrir') return null; const v = lee().visitas.find((q) => q.id === id); const d = v ? diaVisita(v) : 0; return v ? { x: itemDe(v.sistema), cuando: d > 0 ? cuando(v.dia) : 'Hoy' } : null }
export const ponPuesto = (_visita: string, _puesto: string) => {}
export const dibujoDe = (l: Parada['lleva'][number]): { d: NombreEquipo } | { i: NombreIcono } => ({ d: l.id as NombreEquipo })
export const unaBasta = (l: Parada['lleva'][number]) => ['multimetro', 'candado', 'guantes', 'cepillo'].includes(l.id)

export const ordenDe = (i: { id: string }) => +i.id.slice(1) + 1
export const SUELTA = true
export const AL_PAUSAR = 'Sigue donde la dejaste, en la tableta o en el teléfono'
export const fallaEnBateria = (x: Item) => x.nombre === 'Finca Constanza'
export const hayAgenda = () => true
export const modelosDe = (_eq: string): string[] => []
export const fechaVisita = (id: string) => fecha(diaVisita(lee().visitas.find((q) => q.id === id)!))
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export const proximaEn = (v: string) => { const m = parseInt(v); return `${MESES[(0 + m) % 12]} ${m >= 12 ? 2028 : 2027}` }
export const sinVisitaDe = (_id: string): string | null => null
export const sinTelefono = (x: Item) => `Llamando a ${x.cliente}`
export const avisaCliente = (_x: Item, texto: string) => { window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener') }
export const sinVisita = (): Parada => JORNADA[0]!
export const hayFlota = () => true
export const falloFlota = (): string | null => null
export const sinRedDe = (): string | null => null
export const alDiaDe = (): string | null => null
/** Los datos del prototipo no fallan. */
export const atasco = (): 'senal' | 'servidor' | 'fallo' | null => null
export const servidorMal = (): string | null => null
export const reintentar = () => {}
export const segunFalla = (telefono: string, _electsun?: string) => telefono
export const respaldo = (): string | null => null
export const oyeDatos = (_f: () => void) => () => {}
export const garantiasCerca = () => FLOTA.filter((x) => x.garantia <= 90 || +x.id.slice(1) % 5 === 1).map((x) => ({ x, v: x.garantia <= 90 ? x.garantia : (x.garantia % 84) + 4, que: ({ inversor: 'inversor', bateria: 'batería', medidor: 'medidor' } as Record<string, string>)[venceDe(x)] ?? '' }))
export const rangoV = (_v: number | null): { a: number; b: number; bueno: [number, number] } | undefined => ({ a: 44, b: 58, bueno: [48, 56] })
export const marcarLleva = (_visita: string, _id: string, _listo: boolean): Promise<string | null> => Promise.resolve(null)

export const fichaLista = (_x: Item): true | string | null => true
export const esNueva = (v: Visita) => v.id.startsWith('n')
export const encargadoDe = (x: Item) => TECNICOS.find((t) => t.provincias.includes(x.provincia))!.nombre
export const telefonoDe = (_x: Item) => null
export const marcarAveria = (_x: Item, _averiado: boolean) => Promise.resolve(null)
export function rejillaDe(x: Item, ahora: number) {
  const C = cortesDe(x, ahora)
  return (d: number, i: number) => { const h = i / 2; if ((d === 0 && h > ahora) || (x.desde !== undefined && (d > 0 || h + 0.5 < x.desde))) return null; const c = C.find((q) => q.dia === d && h + 0.25 > q.desde && h + 0.25 < q.hasta); return c ? (c.tarde ? 'tarde' : 'falta') : 'llego' }
}
export const cortesCalle = (s: Sistema, estado: Estado, ahora: number): Apagon[] => [...s.apagones, ...(estado === 'sinluz' ? [{ dia: HOY, desde: ahora - 1.2, hasta: 24 }] : [])]
/** El prototipo los calcula por la potencia: lo hace su `circuito.ts`. */
export const conductoresDe = (_s: Sistema): ((id: string) => Conductor | null) | null => null
export const textoConductor = (c: Conductor | null) => (c ? `${c.calibre}, ${c.proteccion} A` : '')
export const TOCA = { continua: 'Continua', alterna: 'Alterna', bateria: 'Batería' } as const
export const generadorDe = (_s: Sistema) => ({ kw: 0, v: 0 })
/** El prototipo la calcula en `circuito.ts`. */
export const alternaDe = (_s: Sistema, _tension: number | null): { v: number | null; kw: number | null } | null => null
/** El prototipo lo deduce en `circuito.ts`. */
export const modoDe = (_s: Sistema, _h: number): string | null | undefined => undefined
export const tension480 = (s: Sistema) => s.tipo === 'inyeccion' && s.planta.kwp > 25
export const nominalTexto = (_s: Sistema, tri: boolean) => (tri ? 'Trifásica, 277/480 V' : 'Fase dividida, 120/240 V')
export const rangoCalle = (_s: Sistema, tri: boolean): { a: number; b: number; bueno: [number, number] } | undefined => (tri ? { a: 400, b: 540, bueno: [432, 508] } : { a: 200, b: 270, bueno: [216, 254] })
export const nominalBateria = (_s: Sistema): string | null => '51.2 V'
export const limiteBateria = (_s: Sistema) => 45
export const filasDe = (s: Sistema, i: number) => ({ serie: stringsDe(s)[i] ?? 1, paralelo: 1 })
export const solDe = (s: Sistema, _a: (number | null)[], h: number) => irradianciaLimpia(h) * (1 - 0.3 * (s.planta.nubes ?? 0.2))
export const rangoTemp = (_s: Sistema, k: 'inversor.temperatura' | 'inversor.disipador.temperatura' | 'bateria.temperatura'): { a: number; b: number; bueno: [number, number] } | undefined => ({ 'inversor.temperatura': { a: 0, b: 90, bueno: [0, 65] as [number, number] }, 'inversor.disipador.temperatura': { a: 0, b: 100, bueno: [0, 80] as [number, number] }, 'bateria.temperatura': { a: 0, b: 60, bueno: [0, 45] as [number, number] } })[k]
export const electricoDe = (_s: Sistema, _i: number): { voc: number; isc: number; vmp: number; imp: number } | null => PANEL
export const numeroDe = (nombre: string | undefined, i: number) => nombre?.match(/[\d.]+$/)?.[0] ?? `${i + 1}`
export const haceDe = (t: string) => `hace ${t}`
export const puertoDe = (_x: Item) => '19200, dirección 1'
export const enlaceDe = (_s: Sistema): string => 'RS485'
export const datosGenerador = (_s: Sistema): [string, string][] => [['Estado', 'Parado'], ['Último arranque', fechaHace(9)], ['Arranca con la batería a', '20 %'], ['Lectura propia', '—']]
export const averiadoDe = (_x: Item) => false
export const correctivaDe = (_x: Item): string | null => 'corr'
export const escribeA = (x: Item): string | null => `Abriendo WhatsApp con ${x.cliente}`
export const escaneoDe = (x: Item, _uno?: unknown): Escaneo => { const C = cambiadosDe(x, 12); return { va: false, secciones: seccionesDe(x, sistemaDe(x), diaFlota(x, 12), 12, estadoDe(x)), total: REGISTROS, malos: C.map((c) => c.r), distintos: C.map((c) => ({ r: `${c.r}`, t: c.t, a: c.a, b: c.b })), cuando: '9 ene', error: null } }
export const escanea = (_x: Item, _uno?: unknown): Promise<string | null> => Promise.resolve(null)
export const pulsa = () => {}
export const nombresDe = (s: Sistema) => stringsDe(s).map((_, i) => `String ${i + 1}`)
export const panelDe = (_s: Sistema, _i: number) => PANEL
export const textoPaneles = (s: Sistema, i: number) => `${stringsDe(s)[i]} × ${PANEL.w} W`
export const saludDesde = (_x: Item) => '19 de enero'
export const ultimoDia = (_x: Item): { d: Dia; fin: number; t: string; n: number } | null => null
export const duerme = (_s: Sistema) => false
export const sinAhora = (_x: Item): { t: string; d: string; n: NombreIcono } | null => null
export const sinLecturas = (_x: Item) => false
export const estaSinLink = (_s: Sistema) => false
export const vivaDe = (_c: (number | null)[]): { h: number; v: number | null } | undefined => undefined
export const AGENDA = false
export const mesDeHoy = () => 'enero'
export const tecnicoDeItem = (x: Item): string | null => TECNICOS.find((t) => t.provincias.includes(x.provincia))!.id
export const suyosDe = (t: string): Item[] => FLOTA.filter((x) => tecnicoDeItem(x) === t)
export const verAvisos = () => {}
export const amperiosDe = (_s: Sistema, _h: number): { calle: number | null; casa: number | null; inversor: number | null } | null => null
export const porQueNoRinde = (_x: Item): string | null => null
export const rindeQue = () => 'de lo posible, hoy'
export const conQueCompara = (): string | null => null
export const esNuevo = (_x: Item) => false
export const huecoDe = (_x: Item, _i: number): 'antes' | 'medias' | 'sin' => 'sin'
export const sinRinde = (_x: Item, _i: number, _v: number | null | undefined) => 'sin lecturas'
export const elegidoDe = (que: 'tecnico' | 'cotizacion' | 'rinde'): string | null => ({ tecnico: 't2', cotizacion: 'c129', rinde: 's25' })[que]
export const seDeshace = (d: () => void): (() => void) | undefined => d
export const kmTexto = (km: number | null) => `≈ ${num(km, 0)} km`
export const recuerda = (_q: Cotizacion, x: Item): string | null => `Recordatorio listo para ${x.cliente}`
export const recuerdaA = (_q: Cotizacion, nombre: string, _telefono: string | null): string | null => `Recordatorio listo para ${nombre}`
export const ofrecePlan = (x: Item): string | null => `Oferta del Plan Cuidado lista para ${x.nombre}`
export const abre = (_sistema: string) => {}
export const llego = (_que: 'cotizaciones' | 'facturas' | 'contratos' | 'solicitudes') => true
export const lunes = () => -1
export const PUEDE = { todasLasSolicitudes: true }
export const SIN_ITEM = FLOTA[0]!
export const quienAnota = (papel: Papel) => (papel === 'admin' ? 'Oficina' : 'Rafael Peña')
