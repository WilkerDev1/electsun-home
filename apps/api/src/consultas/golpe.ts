/**
 * La inestabilidad en la red queda como un hecho para Electsun: un aviso de campo que nace ya cerrado, con la hora en que empezó,
 * cuánto duró el rato, cuántos saltos y el mayor. Ni el cliente lo ve ni cambia lo que se dice del sistema.
 */
import { and, desc, eq, lt } from 'drizzle-orm'
import { alertas, crudo, crudoInversor, sistemas } from '../bd/esquema.ts'
import { emitirAlerta } from '../alertas.ts'
import type { Ctx } from '../contexto.ts'
import { GOLPE_CALLE } from '../dominio/entradas.ts'
import { conSalto, GOLPE, saltoEntre, seConfirma, seCuenta, seMovio, seSolto, type PorVer, type Rato } from '../dominio/golpe.ts'
import { vaPorSuCuenta } from '../dominio/situacion.ts'
import { aLas } from '../dominio/tiempo.ts'
import { esSuModo } from './suelto.ts'

/** Lo último de cada clave antes de esta lectura, con su hora. */
export interface Previa { origen: string; valores: Record<string, [number | string, number]> }

/** Solo lo que se leyó hace un momento: un valor viejo no dice si cambió de golpe. */
const recientes = (previa: Previa, ts: number) =>
  Object.fromEntries(Object.entries(previa.valores).filter(([, [, t]]) => t < ts && ts - t <= GOLPE.huecoMs).map(([k, [v]]) => [k, v]))

/** ¿La casa ya venía cambiando justo antes de la última lectura? Sin saberlo, tampoco se cuenta. */
async function veniaQuieta(ctx: Ctx, sistemaId: string, puesto: string | undefined, origen: string, ts: Date): Promise<boolean> {
  const t = puesto ? crudoInversor : crudo
  const [ultima, ...otras] = await ctx.bd.select({ ts: t.ts, origen: t.origen, valores: t.valores }).from(t)
    .where(and(eq(t.sistemaId, sistemaId), lt(t.ts, ts), puesto ? eq(crudoInversor.puesto, puesto) : undefined)).orderBy(desc(t.ts)).limit(4)
  if (!ultima) return false
  const suyas = otras.filter((o) => o.origen === origen && ultima.ts.getTime() - o.ts.getTime() <= GOLPE.huecoMs)
  return seMovio(Object.assign({}, ...suyas.reverse().map((o) => o.valores)), ultima.valores) === false
}

/** `puesto`: con varios inversores, el que lleva la pinza. */
export async function vigilarGolpe(
  ctx: Ctx, sistemaId: string,
  x: { previa: Previa | undefined; origen: string; valores: Record<string, number | string>; ts: Date; rato: Rato | null; porVer: PorVer | null; puesto?: string },
): Promise<void> {
  // Nunca se compara una lectura real con una emulada: lo que estaba a medias era de la otra.
  if (!x.previa || x.previa.origen !== x.origen) {
    if (x.rato || x.porVer) await ctx.bd.update(sistemas).set({ golpe: null, golpePorVer: null }).where(eq(sistemas.id, sistemaId))
    return
  }
  const antes = recientes(x.previa, x.ts.getTime()), v = saltoEntre(antes, x.valores)
  // Los que funcionan sin la calle por diseño no «se sueltan».
  const propio = async () => vaPorSuCuenta(x.valores) === true && (await esSuModo(ctx, sistemaId))
  let rato = x.rato, porVer = x.porVer
  if (porVer) {
    const vale = seConfirma(porVer, antes, x.valores, x.ts)
    if (vale) rato = conSalto(rato, new Date(porVer.ts), porVer.v, porVer.yaSuelto === true)
    if (vale !== null) porVer = null
  }
  if (v !== null && await veniaQuieta(ctx, sistemaId, x.puesto, x.origen, x.ts)) porVer = { ts: x.ts.toISOString(), v, ...(vaPorSuCuenta(x.valores) === true && { yaSuelto: true }) }
  else if (v === null && rato && !rato.soltado) {
    const pasado = x.ts.getTime() - Date.parse(rato.hasta)
    const solto = pasado > 0 && pasado <= GOLPE.soltadoMs ? seSolto(antes, x.valores, rato) : null
    if (solto && (solto.sinLuz || !(await propio()))) rato = { ...rato, soltado: { ts: x.ts.toISOString(), ...solto } }
  }
  if (rato === x.rato && porVer === x.porVer) return
  if (rato && rato !== x.rato && seCuenta(rato)) rato = { ...rato, alertaId: await apuntar(ctx, sistemaId, rato) }
  await ctx.bd.update(sistemas).set({ golpe: rato, golpePorVer: porVer }).where(eq(sistemas.id, sistemaId))
}

async function apuntar(ctx: Ctx, sistemaId: string, r: Rato): Promise<string> {
  const [s] = await ctx.bd.select({ zona: sistemas.zonaHoraria }).from(sistemas).where(eq(sistemas.id, sistemaId))
  const minutos = Math.round((Date.parse(r.hasta) - Date.parse(r.desde)) / 60_000)
  const mayor = `${r.mayorV.toFixed(1)} V`
  const cuantos = r.saltos === 1 ? `1 salto de tensión de ${mayor}` : `${r.saltos} saltos de tensión en ${minutos ? `${minutos} min` : 'menos de un minuto'}, el mayor de ${mayor}`
  const despues = !r.soltado ? '' : ` A ${aLas(new Date(r.soltado.ts), s!.zona)} ${r.soltado.sinLuz ? 'se fue la luz.' : 'el inversor se soltó de la calle.'}`
  const fila = {
    titulo: 'Inestabilidad en la red',
    detalle: `${cuantos}, sin que la casa cambiara lo que gasta.${despues}`,
    tecnico: `red.tension: ${r.saltos} ≥ ${GOLPE.saltoV} V, mayor ${mayor}`,
    desde: new Date(r.desde), hasta: new Date(r.hasta),
    golpe: { saltos: r.saltos, mayorV: r.mayorV, ...(r.soltado && { soltado: r.soltado }) },
  }
  const [hay] = r.alertaId ? await ctx.bd.update(alertas).set(fila).where(eq(alertas.id, r.alertaId)).returning() : []
  const [a] = hay ? [hay] : await ctx.bd.insert(alertas).values({ ...fila, sistemaId, codigo: GOLPE_CALLE, clase: 'red', gravedad: 'info', asunto: 'aviso_equipo' }).returning()
  await emitirAlerta(ctx, a!)
  return a!.id
}
