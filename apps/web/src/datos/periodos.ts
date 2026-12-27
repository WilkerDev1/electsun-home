import { contadorDe, diaVacio } from '../fuentes/real/adaptar/dia.ts'
import { deTs, fechaDe, larga, medianoche, nombreDia, nombreMes, partes } from '../fuentes/real/adaptar/tiempo.ts'
import type { Peticion } from '../fuentes/real/fuente.ts'
import { falloDe, hora, leer, mandar } from '../fuentes/real/tienda.ts'
import type { Fina } from '../graficas/ventana.ts'
import { claveFina, fuenteFina } from './finas.ts'
import { FLOTA, sistemaDe } from './flota.ts'
import { balance, N, type Curva } from './modelo.ts'
import { sinEllo, type Bal, type Falta } from './secciones.ts'
import { diaDeSistema, finDe, SISTEMAS, type Estado, type Sistema } from './sistemas.ts'

/** Varios días seguidos de una vez, para dibujarlos en línea, y de qué está hecho uno de ellos (o un mes). */

// ── Días seguidos ──
/** `k0`: hace cuántos días fue el primero. Las horas se cuentan desde su medianoche. `lecturas`: el detalle, de 48 h como mucho. `base`: lo del periodo entero, si ya se tiene. */
export interface PideDias { sistema: string; ids: string[]; k0: number; desde: number; hasta: number; lecturas?: boolean; base?: Record<string, Fina>; ahora: number; senal?: AbortSignal }
const POR_VEZ = 8, HORA = 3_600_000
/** Una petición por cada ocho curvas, sean los días que sean: el servidor da las medias que caben en 800 puntos. */
async function pide(q: PideDias): Promise<Record<string, Fina>> {
  const s = SISTEMAS.find((x) => x.id === q.sistema) ?? FLOTA.filter((x) => x.id === q.sistema).map(sistemaDe)[0], dia0 = hora.dia - q.k0
  // Sin lecturas en todo el periodo no hay detalle que pedir; con la base vacía no se sabe: puede que solo queden las de los últimos días.
  if (q.lecturas) return fuenteFina.pide({ sistema: q.sistema, ids: q.ids, desde: q.desde, hasta: q.hasta, paso: (q.hasta - q.desde) / 700, dia: Object.fromEntries(q.ids.map((id) => [id, q.base?.[id]?.v.length ? q.base[id].v : [0]])), ahora: q.ahora, otroDia: dia0, senal: q.senal })
  const cero = medianoche(dia0, hora.zona), ini = cero + q.desde * HORA, fin = Math.min(cero + q.hasta * HORA, hora.ms), nada = (): Fina => ({ desde: q.desde, hasta: q.hasta, paso: 1, t: [], v: [] })
  const r: Record<string, Fina> = Object.fromEntries(q.ids.map((id) => [id, nada()])); if (!s || fin <= ini) return r
  const C = q.ids.flatMap((id) => { const c = claveFina(s, id); return c ? [{ id, ...c }] : [] }), claves = [...new Set(C.map((c) => c.clave))]
  const R = await Promise.all(Array.from({ length: Math.ceil(claves.length / POR_VEZ) }, (_, i) => mandar('series', { id: q.sistema, senal: q.senal, consulta: { claves: claves.slice(i * POR_VEZ, (i + 1) * POR_VEZ).join(), desde: new Date(ini).toISOString(), hasta: new Date(fin).toISOString() } as Peticion<'series'>['consulta'] })))
  // Por días solo quedan medias del día entero: una línea con ellas diría que de noche hay sol.
  for (const d of R) if (d.intervaloMin < 1440) for (const e of d.series) for (const { id, k } of C.filter((c) => c.clave === e.clave)) {
    const paso = d.intervaloMin / 60, cae = /^v\d|^hz$/.test(id), a = (Date.parse(d.desde) - cero) / HORA, z = (Date.parse(d.hasta) - cero) / HORA
    // Cada media va en la mitad de su rato; la de ahora, en la mitad de lo que lleva. De noche los strings marcan 0 V, y sin luz la calle 0 Hz: no es una lectura, y la media de al lado lleva parte de esos ceros.
    r[id] = { desde: a, hasta: z, paso, t: d.ts.map((ts) => { const t = (Date.parse(ts) - cero) / HORA; return (t + Math.min(z, t + paso)) / 2 }), v: e.valores.map((v, i) => (v === null || (cae && (v === 0 || (paso >= 0.25 && (e.valores[i - 1] === 0 || e.valores[i + 1] === 0)))) ? null : v * k)) }
  }
  return r
}
export const fuenteDias: { pide: (q: PideDias) => Promise<Record<string, Fina>> } = { pide }

/** Qué día fue hace `k`, contado desde 1970: no cambia al pasar la medianoche. */
export const diaDeHace = (k: number) => hora.dia - k

// ── De qué está hecho un día o un mes ──
export interface Compuesto {
  /** Cambia con el día: sirve de clave. */ id: string
  /** Hoy o este mes, que aún no acaban: hasta qué hora va. */ hasta: number | null
  /** Qué parte se leyó, de 0 a 1. Nula si se leyó entero. */ leido: number | null
  /** `/historia` → `totales` y `repartoEnergia`. Nulo: no se leyó nada. */ b: Bal | null
  /** Lo que gastó la casa sale de los demás totales: lleva «≈». */ calculada: boolean
  /** En un mes, a cuántos días les falta algún inversor. */ faltan: number
  /** Las curvas de ese día, cada diez minutos. */ curvas: { pv: Curva; casa: Curva; hasta: number } | null
  /** Los días de ese mes. */ dias: { t: string; pv: number | null; casa: number | null }[] | null
}
const RATO = 30 * 60_000, MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
/** Por debajo, lo que falta ya se nota: es la raya del servidor. */
const ENTERO = 0.9
const primero = (m: number) => { const p = partes(hora.dia); return Math.round(Date.UTC(p.anio, p.mes - m, 1) / 864e5) }
/** Cómo se llama ese día o ese mes: «Jueves 24 de diciembre», «jue 24», «24». */
export function nombreDe(que: 'dia' | 'mes', k: number): { largo: string; medio: string; corto: string } {
  const dia = que === 'dia' ? hora.dia - k : primero(k), p = partes(dia); if (que === 'mes') return { largo: `${MESES[p.mes]}${p.anio === partes(hora.dia).anio ? '' : ` ${p.anio}`}`, medio: nombreMes(p.mes), corto: MESES[p.mes]![0]! }
  return { largo: k === 0 ? 'Hoy' : k === 1 ? 'Ayer' : larga(dia, true), medio: k ? `${nombreDia(dia).slice(0, 3).toLowerCase()} ${p.n}` : 'hoy', corto: String(p.n) }
}
/** `k`: hace cuántos días o meses. Una sola petición, la de ese día o ese mes. */
export function compuestoDe(s: Sistema, estado: Estado, que: 'dia' | 'mes', k: number): Compuesto | Exclude<Falta, null> {
  if (!s.id) return 'nada'
  const dia = que === 'dia' ? hora.dia - k : primero(k), p = { id: s.id, consulta: que === 'dia' ? { periodo: 'dia' as const, fecha: fechaDe(dia) } : { periodo: 'mes' as const, ...(k ? { fecha: fechaDe(dia) } : {}) } }, h = leer('historia', p, k ? 2 * RATO : 5 * 60_000)
  if (!h) return sinEllo(falloDe('historia', p)) ?? 'cargando'
  const T = h.totales, hoy = !k, d = que === 'dia' ? diaDeSistema(s.id, dia) : null, fin = hoy ? finDe(s.id, estado) : 24, i = hoy ? Math.round(fin * 6) : N, b = d ? balance(d, i) : balance({ ...diaVacio(), contador: contadorDe(h) })
  const total = d ? b : { ...b, sol: T.pv ?? T.van?.pv?.valor ?? null }, vacio = total.sol === null && total.casa === null && total.comprada === null
  return {
    id: `${que}${k}`, hasta: hoy ? fin : null, leido: h.cobertura < ENTERO ? h.cobertura : null,
    b: vacio ? null : total, calculada: d?.contador ? !d.contador.casaMedida : T.cargaCalculada !== false, faltan: d ? 0 : T.diasIncompletos ?? 0,
    curvas: d && [...d.pv, ...d.casa].some((v) => v !== null) ? { pv: d.pv, casa: d.casa, hasta: i } : null,
    dias: d ? null : h.puntos.map((q) => ({ t: String(partes(deTs(q.ts, hora.zona).dia).n), pv: q.pv ?? q.van?.pv?.valor ?? null, casa: q.carga })),
  }
}
