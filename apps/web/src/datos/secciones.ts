import type { Api } from '@electsun/contratos'
import { contadorDe, diaVacio, valor, vanDe } from '../fuentes/real/adaptar/dia.ts'
import { corta, deTs, diaDe, fechaDe, larga, conHora, partes, relojDe } from '../fuentes/real/adaptar/tiempo.ts'
import { rato } from '../fuentes/real/adaptar/historial.ts'
import { enLinea, falloDe, hora, leer } from '../fuentes/real/tienda.ts'
import { diasLeidos, SEMANA_LEIDA } from './inicio.ts'
import { loDice, propiaDe, type Parte } from './equipo.ts'
import { abiertas, diaAtras, haLeido, hayClima, rangoRed, tramosDe } from './hogar.ts'
import { balance, N, num, PONE, reloj, SALE, suma, sumaEntera, type Dia, type Van } from './modelo.ts'
import { calleDe, cieloDe, climaDe, diaDeSistema, fichaDe, lecturasDe, sueltoDesde, type Cielo, type Estado, type Sistema } from './sistemas.ts'

/**
 * Lo que enseñan Energía, La calle y Clima, cada una en un solo objeto. Las pantallas no calculan nada: lo reciben hecho.
 * Junto a cada dato va la ruta de la API de la que sale. Lo que no se sabe es nulo.
 */

export type Bal = ReturnType<typeof balance>
export type Periodo = 'dia' | 'semana' | 'mes' | 'anio'
/** Lo que gasta la casa a una hora, de media, y quién se lo da. `planta`: la planta eléctrica. `sin`: medido, pero no se sabe de dónde salió. */
export interface HoraCasa { h: number; kw: number; sol: number; bateria: number; calle: number; planta: number; sin: number }
/** Por qué no hay nada que enseñar: aún llega, no hay conexión y ese periodo no se guardó, el servidor no lo dio, o ese sistema no lo tiene. */
export type Falta = 'cargando' | 'sinred' | 'fallo' | 'nada' | null

const RATO = 30 * 60_000, SEM = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const bat = (s: Sistema) => s.planta.bateriaKwh > 0, red = (s: Sistema) => s.tipo !== 'aislado'
/** La primera lectura del sistema: antes no hay nada, ni se esperaba. */
const primeraDe = (s: Sistema) => { const p = s.id ? fichaDe(s.id)?.puesta?.primeraLectura : undefined; return p ? deTs(p, hora.zona) : null }
/** Hasta qué día tiene sentido ir hacia atrás. La API solo da la primera lectura de los sistemas recién puestos en marcha; del resto lo dicen los 12 últimos días y los meses del año. */
function primerDia(s: Sistema): number {
  const p = primeraDe(s); if (p) return p.dia
  const D = (leer('calor', calorDe(s, 'carga'), RATO)?.dias ?? []).filter((d) => d.horas.some((v) => v !== null)).map((d) => diaDe(d.fecha)), a = hora.dia - FILAS + 1, corto = D.length ? Math.min(...D) : hora.dia
  const A = leer('historia', { id: s.id, consulta: consultaDe('anio', 0) }, 2 * RATO)?.puntos.filter((x) => x.pv !== null || x.carga !== null).map((x) => primero(mesesAtras(deTs(x.ts, hora.zona).dia))) ?? [], largo = A.length ? Math.min(...A) : corto
  return largo < primero(mesesAtras(a)) || corto === a ? Math.min(largo, corto) : corto
}
const calorDe = (s: Sistema, dato: 'pv' | 'carga') => ({ id: s.id, consulta: { dato, desde: fechaDe(hora.dia - FILAS + 1) } })
const diaLargo = (k: number) => (k === 0 ? 'Hoy' : k === 1 ? 'Ayer' : larga(hora.dia - k, true)), otroAnio = (dia: number) => partes(dia).anio !== partes(hora.dia).anio
/** El primer día del mes de hace `m` meses. */
const primero = (m: number) => { const p = partes(hora.dia); return Math.round(Date.UTC(p.anio, p.mes - m, 1) / 864e5) }
const mesesAtras = (dia: number) => { const p = partes(dia), h = partes(hora.dia); return (h.anio - p.anio) * 12 + h.mes - p.mes }
const mesLargo = (dia: number) => `${MESES[partes(dia).mes]}${otroAnio(dia) ? ` ${partes(dia).anio}` : ''}`

// ── Energía ──
export interface TramoE {
  id: string; /** Días o meses que hace. */ k: number; /** Bajo la barra. */ t: string; largo: string
  /** `/historia` → `puntos`. Nulo: no se midió. */ pv: number | null; casa: number | null
  /** Faltó algún inversor. Un día: `pv` es lo que sumaron los demás. Un mes: cuántos días. */ van?: Van | null; faltan?: number
  /** `puntos[].cargaCalculada`: lleva «≈». */ calculada: boolean
  /** `puntos[].origen`. `sin`: lo que ninguna medida explica. */ origen: { sol: number; bateria: number; calle: number; planta: number; sin: number } | null
  /** `/rendimiento` → `puntos[].esperadoKwh`. */ esperado: number | null
  /** `/ahorro` → `puntos[].compradoKwh` y `entregadoKwh`. */ comprado: number | null; vendido: number | null
}
/** Una rejilla de día por hora: `/calor?dato=pv` y `?dato=carga`. */
export interface Rejilla { filas: { t: string; largo: string; horas: (number | null)[] }[]; max: number; leyendo?: boolean }
export interface VistaEnergia {
  periodo: Periodo; paso: number; titulo: string; hayAntes: boolean; bateria: boolean; calle: boolean
  /** `/historia` → `totales`: `pv`, `carga`, `importada`, `exportada`. */
  total: { pv: number | null; casa: number | null; comprado: number | null; vendido: number | null; calculada: boolean; /** El día, con algún inversor sin saberse. */ van?: Van | null; /** Días de ese periodo a los que les faltó alguno. */ faltan?: number }
  /** `/ahorro` → `cambio.generacion` y `cambio.consumo`, como fracción. */
  cambio: { pv: number | null; casa: number | null; con: string } | null
  /** Solo hoy: lo que lleva y lo que falta según `/pronostico`. Lo mismo que dice el inicio. */ previsto: number | null
  /** `/rendimiento` → `frenteALoEsperado`. */ frente: number | null
  /** `/historia` → `repartoEnergia`. `perdida` es la columna `resto`. */ balance: Bal | null
  /** Solo en un día: `/historia?periodo=dia` → `puntos`. */ curvas: Dia | null
  tramos: TramoE[]
  /** `/rendimiento` → `pico`, `kwhPorKwp` y `record`. */
  pico: { kw: number; cuando: string } | null; pleno: number | null; record: { kwh: number; cuando: string } | null
  /** `/ahorro` → `propia`. */ propia: Parte[]; /** Lo dice el propio inversor; si no, lleva «≈». */ dicho: boolean
  /** `/reloj?dias=14`. `dias`: los que entran en la cuenta. */ reloj: { dias: number; horas: (HoraCasa | null)[]; /** Aún viene de camino: que esté vacío no dice nada. */ leyendo?: boolean }
  calor: { pv: Rejilla; casa: Rejilla }
}
/** Lo que se le pide al servidor para ese periodo. La semana y el año son corridos: los 7 días y los 12 meses que acaban ahí. */
function consultaDe(periodo: Periodo, paso: number) {
  if (periodo === 'dia') return { periodo, fecha: fechaDe(hora.dia - paso) }
  if (periodo === 'mes') return { periodo, ...(paso ? { fecha: fechaDe(primero(paso)) } : {}) }
  return { periodo, corridos: 'true', ...(paso ? { fecha: fechaDe(hora.dia - 7 * paso) } : {}) }
}
const porFecha = <T extends { fecha: string }>(L: readonly T[] | undefined) => new Map((L ?? []).map((p) => [diaDe(p.fecha), p]))
const origenDe = (o: Api.Punto['origen'], casa: number | null): TramoE['origen'] => (o ? { sol: o.solar, bateria: o.bateria, calle: o.red, planta: o.generador ?? 0, sin: Math.max(0, o.sinOrigen ?? (casa ?? 0) - o.solar - o.bateria - o.red - (o.generador ?? 0)) } : null)
/** Qué falta para poder enseñar Energía. Nulo: está. */
export function faltaEnergia(s: Sistema, periodo: Periodo, paso: number): Falta {
  if (s.id && fichaDe(s.id) && !haLeido(s)) return 'nada'
  const p = { id: s.id, consulta: consultaDe(periodo, paso) }
  return s.id && leer('historia', p, paso ? 2 * RATO : 5 * 60_000) ? null : sinEllo(s.id ? falloDe('historia', p) : null)
}
export const sinEllo = (e: { estado: number } | null): Falta => (!enLinea() ? 'sinred' : e && e.estado !== 0 ? 'fallo' : 'cargando')
/** Los del mapa de calor. Más filas no se leen de un vistazo. */
const FILAS = 12
export function vistaEnergia(s: Sistema, hoy: Dia, ahora: number, estado: Estado, periodo: Periodo, paso: number): VistaEnergia | null {
  if (faltaEnergia(s, periodo, paso)) return null
  const id = s.id, consulta = consultaDe(periodo, paso), h = leer('historia', { id, consulta }, paso ? 2 * RATO : 5 * 60_000)!, R = leer('rendimiento', { id, consulta }, RATO), A = leer('ahorro', { id, consulta }, RATO), P = primeraDe(s), d0 = primerDia(s), i = Math.round((estado === 'sindatos' ? 24 : ahora) * 6), sinHoy = !hoy.pv.some((v) => v !== null)
  const curvas = periodo !== 'dia' ? null : paso ? diaDeSistema(id, hora.dia - paso) : hoy, b = curvas ? balance(curvas, paso ? N : i) : balance({ ...diaVacio(), contador: contadorDe(h) }), T = h.totales
  // Los días de antes de la primera lectura se quedan en su sitio, vacíos: el periodo no cambia de forma. Los que no han llegado, no.
  const deR = porFecha(R?.puntos), deA = porFecha(A?.puntos), tramos = periodo === 'dia' ? [] : h.puntos.flatMap((p): TramoE[] => {
    const dia = deTs(p.ts, hora.zona).dia, anio = periodo === 'anio', k = anio ? mesesAtras(dia) : hora.dia - dia; if (k < 0) return []
    const q = deR.get(dia), e = (anio ? primero(k - 1) > (P?.dia ?? d0) : dia >= (P?.dia ?? d0)) ? q?.esperadoKwh ?? null : null, a = deA.get(dia)
    return [{ id: `${periodo}${k}`, k, t: periodo === 'semana' ? SEM[partes(dia).semana]! : anio ? MESES[partes(dia).mes]![0]! : String(partes(dia).n), largo: anio ? mesLargo(dia) : diaLargo(k), pv: p.pv ?? p.van?.pv?.valor ?? null, ...(p.pv === null && p.van?.pv && { van: vanDe(p.van.pv) }), ...(p.diasIncompletos && { faltan: p.diasIncompletos }), casa: p.carga, calculada: p.cargaCalculada !== false, origen: origenDe(p.origen, p.carga), esperado: e === null ? null : anio ? q?.esperadoAlDiaKwh ?? e * parteDelMes(k, P?.dia ?? 0) : k ? e : esperadoHoy(hoy, i, P), comprado: valor(a?.compradoKwh), vendido: valor(a?.entregadoKwh) }]
  })
  const total = curvas ? { pv: b.sol, casa: b.casa, comprado: b.comprada, vendido: b.solCalle, calculada: !curvas.contador?.casaMedida, van: b.van } : { pv: T.pv ?? T.van?.pv?.valor ?? null, casa: T.carga, comprado: T.importada, vendido: T.exportada, calculada: T.cargaCalculada !== false, van: vanDe(T.pv === null ? T.van?.pv : null), faltan: T.diasIncompletos ?? 0 }
  const c = A && { pv: valor(A.cambio.generacion), casa: valor(A.cambio.consumo) }, hasta = A ? diaDe(A.anterior.hasta) : 0, resta = curvas && !paso && hoy.esperado.some((x) => x !== null) ? sumaEntera(hoy.esperado.slice(i)) : null, ultimo = periodo === 'dia' ? hora.dia - paso : periodo === 'semana' ? hora.dia - 7 * paso - 6 : primero(paso)
  return {
    periodo, paso, titulo: periodo === 'dia' ? diaLargo(paso) : periodo === 'mes' ? mesLargo(primero(paso)) : periodo === 'anio' ? 'Últimos 12 meses' : paso ? `${corta(ultimo, false)} a ${corta(ultimo + 6, false)}` : 'Últimos 7 días', hayAntes: periodo !== 'anio' && ultimo - 1 >= d0, bateria: bat(s), calle: red(s),
    total: red(s) ? total : { ...total, comprado: null, vendido: null },
    cambio: c && (c.pv !== null || c.casa !== null) ? { ...c, con: periodo === 'dia' ? (paso ? 'el día antes' : 'ayer a esta hora') : periodo === 'semana' ? 'la semana antes' : periodo === 'anio' ? 'el año antes' : paso ? MESES[partes(hasta).mes]!.toLowerCase() : `el ${corta(hasta, false)}` } : null,
    previsto: resta === null || b.sol === null || b.van ? null : b.sol + resta, frente: valor(R?.frenteALoEsperado), balance: b.sol === null && b.casa === null ? null : b, curvas, tramos,
    pico: R?.pico ? { kw: R.pico.w / 1000, cuando: cuandoPico(R.pico.ts, periodo) } : null, pleno: valor(R?.kwhPorKwp), record: R?.record && diasLeidos(s) >= SEMANA_LEIDA ? { kwh: R.record.kwh, cuando: corta(diaDe(R.record.fecha), otroAnio(diaDe(R.record.fecha))) } : null,
    propia: propiaDe(s, balance(hoy, i), sinHoy), dicho: loDice(s), reloj: relojDeCasa(s), calor: { pv: rejillaDe(s, 'pv', d0), casa: rejillaDe(s, 'carga', d0) },
  }
}
const cuandoPico = (ts: string, p: Periodo) => { const t = deTs(ts, hora.zona); return p === 'dia' ? relojDe(t.h) : p === 'semana' ? `${SEM[partes(t.dia).semana]} ${partes(t.dia).n}` : corta(t.dia, false) }
/** Lo que se esperaba de hoy hasta ahora, desde la primera lectura si fue hoy. */
const esperadoHoy = (d: Dia, i: number, p: { dia: number; h: number } | null) => (d.esperado.some((x) => x !== null) ? sumaEntera(d.esperado.slice(p?.dia === hora.dia ? Math.ceil(p.h * 6) : 0, i)) : null)
/** Qué parte del mes ha contado: el de la puesta en marcha empieza a medias y el de ahora no ha acabado. */
const parteDelMes = (k: number, puesta: number) => { const a = primero(k), z = primero(k - 1); return Math.min(1, Math.max(0, (Math.min(z, hora.dia + hora.h / 24) - Math.max(a, puesta)) / (z - a))) }
/** A qué hora se gasta, de media en dos semanas. */
export function relojDeCasa(s: Sistema): VistaEnergia['reloj'] {
  const q = leer('relojCasa', { id: s.id, consulta: { dias: 14 } }, 2 * RATO), horas = Array<HoraCasa | null>(24).fill(null)
  for (const x of q?.horas ?? []) if (x.kwh !== null) { const o = origenDe(x.origenConsumo, x.kwh); horas[x.hora] = { h: x.hora, kw: x.kwh, ...(o ?? { sol: 0, bateria: 0, calle: 0, planta: 0, sin: x.kwh }) } }
  return { dias: q?.dias ?? 0, horas, leyendo: !q && !falloDe('relojCasa', { id: s.id, consulta: { dias: 14 } }) }
}
function rejillaDe(s: Sistema, dato: 'pv' | 'carga', puesta: number): Rejilla {
  const n = Math.min(FILAS, Math.max(1, hora.dia - puesta + 1)), q = leer('calor', calorDe(s, dato), RATO), M = porFecha(q?.dias)
  const filas = Array.from({ length: n }, (_, j) => { const k = n - 1 - j; return { t: k ? String(partes(hora.dia - k).n) : 'Hoy', largo: diaLargo(k), horas: M.get(hora.dia - k)?.horas ?? Array<null>(24).fill(null) } })
  return { filas, leyendo: !q && !falloDe('calor', calorDe(s, dato)), max: Math.max(0.1, ...filas.flatMap((f) => f.horas.map((v) => v ?? 0))) }
}

// ── La calle ──
export interface CorteV { id: string; /** Días que hace que empezó. */ k: number; desde: number; /** Más de 24 si acabó otro día. */ hasta: number; /** Sigue sin luz. */ abierto: boolean; /** `/calle` → `cortes[].cubrio`: si la casa siguió con luz. Nulo: no se sabe. Sin batería, `no`. */ cubrio: 'si' | 'no' | null; cuando: string; dura: string }
/** Un rato con luz en la calle en que el inversor se soltó de ella: la casa fue por su cuenta. No es un corte y no cuenta como tal. */
export interface SueltoV { id: string; k: number; desde: number; hasta: number; abierto: boolean; cuando: string; dura: string; /** El aviso junta varias veces: va de la primera a la última, y no se dibuja. */ varias: boolean }
export interface ColumnaC { id: string; /** Días o meses que hace. */ k: number; t: string; largo: string; /** `/calle` → `puntos[].minutosSinLuz`. Nulo: no se leyó. */ min: number | null; cortes: number | null; /** `/calle` → `puntos[].leido`: los ratos del día con lecturas; lo demás va vacío, porque ahí no se sabe. Nulo: no consta a qué horas se leyó. */ leido: { desde: number; hasta: number }[] | null }
export type PeriodoC = 'semana' | 'mes' | 'anio'
/** Una medida de hoy, con su escala. `bueno`: solo con la red de la casa confirmada. */
export interface MedidaC { v: (number | null)[]; min: number | null; max: number | null; a: number; b: number; bueno: [number, number] | null }
export interface VistaCalle {
  periodo: PeriodoC; titulo: string; bateria: boolean
  /** `/calle` → `leidas`: de cada 100 horas del periodo, cuántas se leyeron. Nulo: no consta. */ leido: number | null
  /** `situacion.calle` y la última lectura. `suelto`: hay luz, pero el inversor va por su cuenta. No es un corte. `desde`: ya con su día. */
  ahora: { estado: 'conluz' | 'sinluz' | 'suelto' | 'sindato'; desde: string | null; dura: string | null; v: number | null; hz: number | null }
  /** `/calle?corridos=true` → `horasSinLuz`, `apagones`, `masLargoMin`, `cubrio`. */
  horas: number | null; cuantos: number | null; largo: number | null; cubrio: { si: number; no: number; noSeSabe: number } | null
  /** `/calle` → `cortes`, del más nuevo al más viejo. */ cortes: CorteV[]
  /** `/alertas` → `suelto_de_calle`, del más nuevo al más viejo. */ sueltos: SueltoV[]
  columnas: ColumnaC[]; /** Cortes que tocaron cada hora del día, sacados de `cortes`. */ porHora: number[]; /** Solo en el año: cuántos por mes y hora. */ rejilla: number[][] | null
  /** Las curvas de hoy del inversor. */ tension: MedidaC; hz: MedidaC
  /** `/ahorro` → `puntos[].compradoKwh` y `entregadoKwh`. */ compra: { id: string; t: string; largo: string; de: number | null; a: number | null }[]; comprado: number | null; vendido: number | null
}
const consultaCalle = (periodo: PeriodoC) => ({ periodo, corridos: 'true' }), cadaCalle = (e: Estado) => (e === 'sinluz' ? 60_000 : RATO)
export function faltaCalle(s: Sistema, estado: Estado, periodo: PeriodoC): Falta {
  if (s.id && fichaDe(s.id) && !haLeido(s)) return 'nada'
  const p = { id: s.id, consulta: consultaCalle(periodo) }
  return s.id && leer('calle', p, cadaCalle(estado)) ? null : sinEllo(s.id ? falloDe('calle', p) : null)
}
/** «Martes 24, 5:16 a 5:27 pm», o «Hoy, 7:18 pm» si sigue. */
function cuandoCorte(a: { dia: number; h: number }, b: { dia: number; h: number } | null) {
  const k = hora.dia - a.dia, ini = `${k < 2 ? diaLargo(k) : larga(a.dia)}, ${relojDe(a.h)}`; if (!b) return ini
  return (b.dia === a.dia ? `${ini} a ${relojDe(b.h)}` : `${ini} a ${b.dia === hora.dia ? 'hoy' : larga(b.dia).toLowerCase()}, ${relojDe(b.h)}`).replace(/\s(am|pm)( a \S+\s\1)$/, '$2')
}
/** Los trozos de un corte, uno por cada día que tocó. */
export const trozosDe = (c: Pick<CorteV, 'k' | 'desde' | 'hasta'>) => Array.from({ length: Math.max(1, Math.ceil(c.hasta / 24 - 1e-6)) }, (_, j) => ({ k: c.k - j, desde: j ? 0 : c.desde, hasta: Math.min(24, c.hasta - 24 * j) }))
export function vistaCalle(s: Sistema, hoy: Dia, ahora: number, estado: Estado, periodo: PeriodoC): VistaCalle | null {
  if (faltaCalle(s, estado, periodo)) return null
  const id = s.id, consulta = consultaCalle(periodo), q = leer('calle', { id, consulta }, cadaCalle(estado))!, A = leer('ahorro', { id, consulta }, RATO), P = primeraDe(s), sinLuz = estado === 'sinluz', suelto = sueltoDesde(id), bateria = bat(s), anio = periodo === 'anio'
  const aviso = sinLuz && !q.cortes.some((c) => !c.hasta) ? abiertas(id).find((a) => a.asunto === 'apagon')?.desde : undefined
  // El que acaba de empezar lo dice el aviso, antes de que el periodo se vuelva a pedir.
  const cortes = [...(aviso ? [{ desde: aviso, hasta: null, cubrio: null } as Pick<Api.Calle['cortes'][number], 'desde' | 'hasta' | 'cubrio'>] : []), ...q.cortes].map((c): CorteV => {
    const a = deTs(c.desde, hora.zona), b = c.hasta ? deTs(c.hasta, hora.zona) : null, ms = (c.hasta ? Date.parse(c.hasta) : hora.ms) - Date.parse(c.desde)
    return { id: c.desde, k: hora.dia - a.dia, desde: a.h, hasta: b ? (b.dia - a.dia) * 24 + b.h : (hora.dia - a.dia) * 24 + ahora, abierto: !b, cubrio: bateria ? c.cubrio ?? null : 'no', cuando: cuandoCorte(a, b), dura: rato(ms) }
  })
  const vistos = new Set<string>(), sueltos = [...abiertas(id), ...(leer('alertas', { id }, 5 * 60_000) ?? [])].filter((a) => a.asunto === 'suelto_de_calle' && !vistos.has(a.id) && vistos.add(a.id)).sort((x, y) => y.desde.localeCompare(x.desde)).map((c): SueltoV => {
    const a = deTs(c.desde, hora.zona), b = c.hasta ? deTs(c.hasta, hora.zona) : null, v = / (\d+ veces)/.exec(c.titulo)?.[1]
    return { id: c.id, k: hora.dia - a.dia, desde: a.h, hasta: b ? (b.dia - a.dia) * 24 + b.h : (hora.dia - a.dia) * 24 + ahora, abierto: !b, cuando: cuandoCorte(a, b), dura: v ?? rato((c.hasta ? Date.parse(c.hasta) : hora.ms) - Date.parse(c.desde)), varias: !!v }
  }).filter((c) => (anio ? mesesAtras(hora.dia - c.k) < 12 : c.k < (periodo === 'semana' ? 7 : 30)))
  const trozos = cortes.flatMap((c) => trozosDe(c)), llenos = (p: Api.Calle['puntos'][number], dia: number): ColumnaC['leido'] => {
    if (!p.leido) return null; const de = P?.dia === dia ? P.h : 0, a = dia === hora.dia ? ahora : 24
    return p.leido.length ? tramosDe(p.leido, dia, s.tipo === 'inyeccion').flatMap(([x, y]) => (Math.min(a, y) > Math.max(de, x) ? [{ desde: Math.max(de, x), hasta: Math.min(a, y) }] : [])) : []
  }
  const nuevos = aviso && deTs(aviso, hora.zona).dia === hora.dia ? 1 : 0, columnas = q.puntos.map((p): ColumnaC => { const dia = diaDe(p.fecha), k = anio ? mesesAtras(dia) : hora.dia - dia, mio = nuevos && k === 0; return { id: `${periodo}${k}`, k, t: anio ? MESES[partes(dia).mes]![0]! : periodo === 'mes' ? String(partes(dia).n) : k ? SEM[partes(dia).semana]! : 'hoy', largo: anio ? mesLargo(dia) : diaLargo(k), min: mio ? (p.minutosSinLuz ?? 0) + Math.round((hora.ms - Date.parse(aviso!)) / 60_000) : p.minutosSinLuz, cortes: mio ? (p.cortes ?? 0) + 1 : p.cortes, leido: anio ? null : llenos(p, dia) } }).filter((c) => c.k >= 0 && (anio || !P || c.k <= Math.max(6, hora.dia - P.dia)))
  const porHora = (L: typeof trozos) => Array.from({ length: 24 }, (_, h) => L.filter((c) => c.desde < h + 1 && c.hasta > h).length), l = q.leidas, extra = aviso ? (hora.ms - Date.parse(aviso)) / 36e5 : 0, largo = valor(q.masLargoMin)
  const r = calleDe(s, ahora, sinLuz), hay = r.tension !== null && r.tension > 60, g = rangoRed(s, ahora), F = lecturasDe(s, hoy).map((x, j) => (hoy.sinLuz[j] || (x.calleHz ?? 0) < 40 ? null : x.calleHz!)), f = F.filter((v): v is number => v !== null), nominal = f.length ? (f[f.length >> 1]! < 55 ? 50 : 60) : 60, deA = porFecha(A?.puntos), C = q.cubrio
  const luz = suelto !== null ? 'suelto' as const : sinLuz ? 'sinluz' as const : hay || fichaDe(id)?.sistema.situacion.calle === 'con_luz' ? 'conluz' as const : 'sindato' as const, desde = suelto ?? (sinLuz ? Date.parse(cortes.find((c) => c.abierto)?.id ?? '') : NaN)
  return {
    periodo, bateria, titulo: !anio && P && hora.dia - P.dia < (periodo === 'semana' ? 6 : 29) ? (P.dia === hora.dia ? 'Desde hoy' : `Desde el ${larga(P.dia).toLowerCase()}`) : periodo === 'semana' ? 'Últimos 7 días' : periodo === 'mes' ? 'Últimos 30 días' : 'Últimos 12 meses', leido: l && l.de > 0 && !l.diasSinTramos ? Math.min(100, (l.horas / l.de) * 100) : null,
    ahora: { estado: estado === 'sindatos' ? 'sindato' : luz, desde: Number.isFinite(desde) ? MAY(cuandoEs(desde)) : null, dura: Number.isFinite(desde) ? rato(hora.ms - desde) : null, v: hay && estado !== 'sindatos' ? r.tension : null, hz: hay && estado !== 'sindatos' && (r.frecuencia ?? 0) > 40 ? r.frecuencia : null },
    horas: valor(q.horasSinLuz) === null && !aviso ? null : (valor(q.horasSinLuz) ?? 0) + extra, cuantos: valor(q.apagones) === null && !aviso ? null : (valor(q.apagones) ?? 0) + (aviso ? 1 : 0), largo: largo === null && !aviso ? null : Math.max((largo ?? 0) / 60, extra),
    cubrio: bateria && C ? { ...C, noSeSabe: C.noSeSabe + (aviso ? 1 : 0) } : null, cortes, sueltos, columnas, porHora: porHora(trozos), rejilla: anio ? columnas.map((c) => porHora(trozos.filter((t) => mesesAtras(hora.dia - t.k) === c.k))) : null,
    tension: { v: r.serie.map((v, j) => (hoy.sinLuz[j] || v === null || v < 60 ? null : v)), min: r.min, max: r.max, a: g.a ?? 100, b: g.b ?? 270, bueno: g.bueno ?? null },
    hz: { v: F, min: f.length ? Math.min(...f) : null, max: f.length ? Math.max(...f) : null, a: nominal - 1.6, b: nominal + 1.4, bueno: [nominal - 0.7, nominal + 0.5] },
    compra: columnas.map((c) => { const p = deA.get(anio ? primero(c.k) : hora.dia - c.k); return { id: c.id, t: c.t, largo: c.largo, de: valor(p?.compradoKwh), a: valor(p?.entregadoKwh) } }), comprado: valor(A?.actual.compradoKwh), vendido: valor(A?.actual.entregadoKwh),
  }
}
const MAY = (t: string) => t[0]!.toUpperCase() + t.slice(1)
/** Hoy, solo la hora; otro día, también cuál. */
const cuandoEs = (ms: number) => conHora(deTs(new Date(ms).toISOString(), hora.zona), hora.dia)
const fueEl = (ms: number) => { const t = deTs(new Date(ms).toISOString(), hora.zona); return t.dia === hora.dia ? relojDe(t.h) : conHora(t, hora.dia) }

// ── Clima ──
export interface HoraV { /** Horas desde las 12 am de hoy: mañana a las 3 pm es 39. */ q: number; temp: number | null; /** De 0 a 1. */ nubes: number | null; mm: number | null; cielo: Cielo | null; /** `/pronostico` → `horas`: hoy y mañana. */ kwh: number | null; bajo: number | null; alto: number | null; /** Lo que la casa suele gastar a esa hora: `/reloj`. */ casa: number | null }
export interface DiaV { id: string; t: string; largo: string; /** Días que faltan; negativo, ya pasó. */ en: number; kwh: number | null; bajo: number | null; alto: number | null; /** Lo que dio. Hoy, lo que lleva. */ fue: number | null; /** Lo que se dijo antes de que pasara: `/pronostico` → `pasados`. */ dicho: number | null; cielo: Cielo | null; min: number | null; max: number | null; mm: number | null }
export interface VistaClima {
  sector: string
  /** `/clima` → `ahora`. La fuente no mide el sol: `sol` lleva «≈». */
  ahora: { temp: number | null; sensacion: number | null; humedad: number | null; nubes: number | null; viento: number | null; rumbo: number | null; de: string; uv: number | null; sol: number | null; cielo: Cielo } | null
  sale: number; pone: number; horas: HoraV[]
  /** Cuándo el techo dará más de lo que la casa suele gastar: `/pronostico` → `horas` menos `/reloj`. */ sobra: { t: string; desde: number; hasta: number; kwh: number }[]
  /** Lo que pasó, hoy y los seis que vienen. `/pronostico` → `pasados` y `dias`; temperatura y lluvia, `/clima` → `dias`. */ dias: DiaV[]
  /** `/pronostico` → `margen`, como fracción, y los días de los que sale (`base.diasDeError`). */ margen: number | null; deDias: number
  /** `/clima` → `atribucion`: va siempre a la vista. Vacía si la fuente no la pide. */ fuente: string; /** Hora de lo último que llegó, si está atrasado. */ atrasado: string | null
}
const RUMBOS = ['norte', 'nordeste', 'este', 'sudeste', 'sur', 'sudoeste', 'oeste', 'noroeste']
export function faltaClima(s: Sistema): Falta {
  if (!s.id || !leer('clima', { id: s.id }, RATO)) return sinEllo(s.id ? falloDe('clima', { id: s.id }) : null)
  return hayClima(s) ? null : 'nada'
}
export function vistaClima(s: Sistema, hoy: Dia, ahora: number, estado: Estado, senal: boolean): VistaClima | null {
  if (faltaClima(s)) return null
  const id = s.id, C = leer('clima', { id }, RATO)!, P = leer('pronostico', { id }, RATO), c = climaDe(s, ahora), ini = Math.floor(ahora), gasto = relojDeCasa(s), en = (ts: string) => { const t = deTs(ts, hora.zona); return (t.dia - hora.dia) * 24 + t.h }
  const K = new Map((P?.horas ?? []).map((x) => [Math.round(en(x.ts)), x])), W = C.horas.map((x) => ({ q: en(x.ts), x }))
  const horas = Array.from({ length: 48 - ini }, (_, i): HoraV => {
    // Más lejos la fuente habla de seis en seis horas: el cielo vale para todas; los grados y la lluvia, no.
    const q = ini + i, w = W.findLast((y) => y.q <= q + 0.01 && y.q + y.x.horas > q + 0.01), justo = w && (w.x.horas === 1 || Math.abs(w.q - q) < 0.5) ? w.x : null, k = K.get(q)
    return { q, temp: justo?.temperaturaC ?? null, nubes: w?.x.nubes ?? null, mm: w?.x.horas === 1 ? w.x.lluviaMm : null, cielo: w ? cieloDe(w.x.condicion, q % 24) : null, kwh: k?.kwh ?? null, bajo: k?.bajo ?? null, alto: k?.alto ?? null, casa: gasto.horas[q % 24]?.kw ?? null }
  })
  if (horas[0]) Object.assign(horas[0], { temp: c.temp ?? horas[0].temp, cielo: c.cielo })
  const van = balance(hoy, Math.round((estado === 'sindatos' ? 24 : ahora) * 6)).sol, D = porFecha(C.dias), E = porFecha(P?.dias), lluvia = (n: number) => D.get(n)?.lluviaMm ?? null
  const dias: DiaV[] = [
    ...(P?.pasados ?? []).map((p): DiaV => { const n = diaDe(p.fecha), k = hora.dia - n; return { id: `p${k}`, t: MAY(diaAtras(k).sem), largo: diaLargo(k), en: -k, kwh: null, bajo: null, alto: null, fue: p.realKwh, dicho: p.dichoKwh, cielo: null, min: null, max: null, mm: null } }).filter((d) => d.en < 0),
    ...Array.from({ length: 7 }, (_, i) => hora.dia + i).filter((n) => D.has(n) || E.has(n)).map((n): DiaV => { const w = D.get(n), e = E.get(n), i = n - hora.dia; return { id: `d${i}`, t: i ? MAY(SEM[partes(n).semana]!) : 'Hoy', largo: i ? (i === 1 ? 'Mañana' : larga(n)) : 'Hoy', en: i, kwh: valor(e?.kwh), bajo: e?.bajo ?? null, alto: e?.alto ?? null, fue: i ? null : van, dicho: null, cielo: w ? cieloDe(w.condicion, null) : null, min: redondo(w?.temperaturaMinC), max: redondo(w?.temperaturaMaxC), mm: lluvia(n) } })]
  const sobra = [0, 1].flatMap((d) => { const L = horas.filter((q) => Math.floor(q.q / 24) === d && q.kwh !== null && q.casa !== null && q.kwh - q.casa > 0.3); return L.length > 1 ? [{ t: d ? 'Mañana' : 'Hoy', desde: L[0]!.q % 24, hasta: (L.at(-1)!.q % 24) + 1, kwh: L.reduce((a, q) => a + q.kwh! - q.casa!, 0) }] : [] })
  return { sobra, sector: s.sector, ahora: C.ahora && { temp: c.temp, sensacion: c.sensacion, humedad: c.humedad, nubes: c.nubes, viento: c.viento, rumbo: c.rumbo, de: c.rumbo === null ? '' : RUMBOS[Math.round(c.rumbo / 45) % 8]!, uv: c.uv, sol: c.irradiancia, cielo: c.cielo }, sale: SALE, pone: PONE, horas, dias, margen: valor(P?.margen), deDias: P?.base.diasDeError ?? 0, fuente: C.atribucion ?? '', atrasado: (C.atrasado || !senal) && C.obtenido ? fueEl(Date.parse(C.obtenido)).toLowerCase() : null }
}
const redondo = (v: number | null | undefined) => (v == null ? null : Math.round(v))
export { num, reloj }
