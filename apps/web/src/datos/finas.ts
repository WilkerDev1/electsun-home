import type { Fina } from '../graficas/ventana.ts'
import type { Peticion } from '../fuentes/real/fuente.ts'
import { msDe } from '../fuentes/real/adaptar/tiempo.ts'
import { hora, mandar } from '../fuentes/real/tienda.ts'
import { FLOTA, sistemaDe } from './flota.ts'
import { claveDe } from './parametros.ts'
import { SISTEMAS, type Sistema } from './sistemas.ts'

/** Las lecturas entre dos horas de un día, para acercar una gráfica. `paso`: cada cuánto hace falta un punto, en horas. `otroDia`: número del día, si no es hoy. */
export interface PideFinas { sistema: string; ids: string[]; desde: number; hasta: number; paso: number; dia: Record<string, (number | null)[]>; ahora: number; otroDia?: number; senal?: AbortSignal }

const POTENCIA: Record<string, string> = { pv: 'pv.potencia', casa: 'carga.potencia', bat: 'bateria.potencia', bateria: 'bateria.potencia', calle: 'red.potencia' }
/** La métrica de cada curva. Las que se calculan de varias no tienen detalle. */
export const claveFina = (s: Sistema, id: string) => (POTENCIA[id] ? { clave: POTENCIA[id], k: 1 / 1000 } : claveDe(s, id))
/** De esta curva no hay más que la del día. */
const SOLO_DIA = (q: PideFinas): Fina => ({ desde: q.desde, paso: q.paso, v: [], tramos: true })
const POR_VEZ = 8, HORA = 3_600_000, /** Más ratos sueltos que estos en lo que se ve no se piden: ya se está mirando de lejos. */ RATOS = 4

async function pide(q: PideFinas): Promise<Record<string, Fina>> {
  const s = SISTEMAS.find((x) => x.id === q.sistema) ?? FLOTA.filter((x) => x.id === q.sistema).map(sistemaDe)[0], dia = q.otroDia ?? hora.dia, z = hora.zona
  const r: Record<string, Fina> = Object.fromEntries(q.ids.map((id) => [id, SOLO_DIA(q)])), ini = msDe(dia, q.desde, z), fin = Math.min(msDe(dia, q.hasta, z), hora.ms)
  const C = s ? q.ids.flatMap((id) => { const c = claveFina(s, id); return c && q.dia[id]?.some((v) => v !== null) ? [{ id, ...c }] : [] }) : []
  if (!C.length || fin <= ini) return r
  const claves = [...new Set(C.map((c) => c.clave))], T = Array.from({ length: Math.ceil(claves.length / POR_VEZ) }, (_, i) => claves.slice(i * POR_VEZ, (i + 1) * POR_VEZ).join()), cada = Math.max(20, Math.min(2000, Math.ceil((q.hasta - q.desde) / q.paso)))
  const trae = (de: number, a = fin) => Promise.all(T.map((t) => mandar('detalleSeries', { id: q.sistema, senal: q.senal, consulta: { claves: t, desde: new Date(de).toISOString(), hasta: new Date(a).toISOString(), puntos: cada } as Peticion<'detalleSeries'>['consulta'] })))
  const R = await trae(ini), crudo = Date.parse(R[0]?.guardado.lecturas.desde ?? ''), solo = R[0]?.fuente === 'tramos'
  // De una parte solo quedan medias y de otra hay lecturas (las últimas, o las de alrededor de una alerta): cada parte, con lo mejor que queda de ella.
  const partes = !solo ? [] : [...(R[0]!.guardado.lecturas.ratos ?? []).map((r) => [Math.max(ini, Date.parse(r.desde)), Math.min(fin, Date.parse(r.hasta))] as const), ...(crudo > ini && crudo < fin ? [[crudo, fin] as const] : [])].filter(([a, b]) => b - a > 5000).slice(-RATOS)
  const L = (await Promise.all(partes.map(async ([a, b]) => ({ a, b, R: await trae(a, b) })))).filter((x) => x.R[0]?.fuente === 'lecturas'), hora0 = (d: { desde: string }) => q.desde + (Date.parse(d.desde) - ini) / HORA
  R.forEach((d, n) => d.series.forEach((e) => { for (const { id, k } of C.filter((c) => c.clave === e.clave)) {
    // De noche los strings marcan 0 V, y sin luz la calle 0 Hz: no es una lectura que comparar.
    const cero = /^v\d|^hz$/.test(id), de = (V: (number | null)[]) => V.map((v) => (v === null || (cero && v === 0) ? null : v * k)), f: Fina = { desde: q.desde, hasta: q.desde + (fin - ini) / HORA, paso: e.pasoS ? e.pasoS / 3600 : q.paso, t: e.t.map((t) => hora0(d) + t / 3600), v: de(e.valores), tramos: solo }
    if (e.agrupada && e.minimos && e.maximos) { f.min = de(e.minimos); f.max = de(e.maximos) }
    for (const x of L) {
      const p = x.R[n]!.series.find((y) => y.clave === e.clave); if (!p?.t.length) continue
      const en = (ms: number, tope: number) => { const i = f.t!.findIndex((t) => t >= q.desde + (ms - ini) / HORA); return i < 0 ? tope : i }, m = en(x.a, f.t!.length), z = x.b >= fin ? f.t!.length : Math.max(m, en(x.b, f.t!.length)), cose = <T,>(V: T[], de: T[]) => [...V.slice(0, m), ...de, ...V.slice(z)], nada = f.v.map(() => null), finos = p.agrupada && p.minimos && p.maximos
      if (finos || f.min) { f.min = cose(f.min ?? nada, finos ? de(p.minimos!) : de(p.valores).map(() => null)); f.max = cose(f.max ?? nada, finos ? de(p.maximos!) : de(p.valores).map(() => null)) }
      f.v = cose(f.v, de(p.valores)); f.t = cose(f.t!, p.t.map((t) => hora0(x.R[n]!) + t / 3600)); f.paso = p.pasoS ? p.pasoS / 3600 : q.paso; f.tramos = false
    }
    r[id] = f
  } }))
  return r
}
export const fuenteFina: { pide: (q: PideFinas) => Promise<Record<string, Fina>> } = { pide }
