/** Lo que la app de Android pide: apuntar el teléfono, los avisos sin ver y qué canales quiere cada quien. */
import { and, desc, eq, gt, isNotNull, isNull, ne } from 'drizzle-orm'
import { canalApagado, type Api } from '@electsun/contratos'
import { marcarVistos } from '../avisos/enviar.ts'
import { canalesDe, canalGrave, REGLAS } from '../avisos/reglas.ts'
import { calladosDe, CLAVE_CALLADOS, escribir } from '../avisos/textos.ts'
import { avisos, preferencias } from '../bd/esquema.ts'
import { huella } from '../claves.ts'
import { apuntarAparato } from '../consultas/aparatos.ts'
import { sistemasDe, type Quien } from '../consultas/sistemas.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import type { Manejadores } from './tipos.ts'

const MAS = 100

async function nuevos(ctx: Ctx, u: Quien): Promise<Api.AvisoNuevo[]> {
  // Mirando como otro no hay avisos: son de una persona, y ahí no hay ninguna.
  if (u.solo) return []
  const filas = await ctx.bd.select().from(avisos).where(and(
    eq(avisos.usuarioId, u.id), isNotNull(avisos.liberado), isNull(avisos.visto), isNull(avisos.descartado), ne(avisos.que, 'repasar'), gt(avisos.caduca, ctx.ahora()),
  )).orderBy(desc(avisos.liberado), desc(avisos.creado)).limit(MAS)
  if (!filas.length) return []
  // El mismo filtro que sus pantallas, con lo que puede ver ahora y no cuando se apuntó.
  const ve = new Set((await sistemasDe(ctx, u)).map((s) => s.id)), callados = (await calladosDe(ctx, [u.id])).get(u.id)
  const dicho = await escribir(ctx, filas, [u], (_, s) => ve.has(s))
  return filas.flatMap((f) => {
    const c = dicho.get(f.numero)
    if (!c) return []
    const { canal, gravedad } = REGLAS[f.que as Api.QueAviso]
    return callados?.has(canal) ? [] : [{ numero: f.numero, que: f.que as Api.QueAviso, canal, gravedad, ...c }]
  })
}

async function ajustes(ctx: Ctx, u: Quien): Promise<Api.AjustesAvisos> {
  const callados = (await calladosDe(ctx, [u.id])).get(u.id)
  return { canales: canalesDe(u.rol).filter((c) => !canalApagado(c, ctx.funciones.apagadas)).map((canal) => ({ canal, quiere: !callados?.has(canal), grave: canalGrave(canal) })) }
}

export const avisosRutas: Manejadores<'registrarAparato' | 'avisosNuevos' | 'avisosVistos' | 'ajustesAvisos' | 'guardarAjustesAvisos'> = {
  async registrarAparato({ ctx, u, token, entrada }) {
    await apuntarAparato(ctx, u.id, huella(token), entrada)
    return null
  },
  async avisosNuevos({ ctx, u }) {
    return { avisos: await nuevos(ctx, u) }
  },
  async avisosVistos({ ctx, u, token, entrada }) {
    return { marcados: await marcarVistos(ctx, u.id, huella(token), { numeros: entrada.numeros }) }
  },
  async ajustesAvisos({ ctx, u }) {
    return ajustes(ctx, u)
  },
  async guardarAjustesAvisos({ ctx, u, entrada }) {
    const canales = [...new Set(entrada.callados)].filter((c) => canalesDe(u.rol).includes(c))
    const antes = (await calladosDe(ctx, [u.id])).get(u.id)
    if (!entrada.seguro && canales.some((c) => canalGrave(c) && !antes?.has(c))) {
      throw new ErrorHttp(409, 'callas_lo_grave', 'Si callas las fallas, no te avisará cuando haya una grave.')
    }
    // Lo que tenía callado de una función apagada no lo ve: se le guarda.
    const fila = { valor: { canales: [...canales, ...[...antes ?? []].filter((c) => canalApagado(c as Api.CanalAviso, ctx.funciones.apagadas) && !canales.includes(c as Api.CanalAviso))] }, puesta: ctx.ahora() }
    await ctx.bd.insert(preferencias).values({ usuarioId: u.id, clave: CLAVE_CALLADOS, ...fila }).onConflictDoUpdate({ target: [preferencias.usuarioId, preferencias.clave], set: fila })
    return ajustes(ctx, u)
  },
}
