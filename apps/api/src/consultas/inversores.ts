/** Cada inversor de un sistema por su lado: cómo va, su día y sus strings. */
import { and, eq } from 'drizzle-orm'
import { metricaDe, type Api } from '@electsun/contratos'
import { diariosInversor } from '../bd/esquema.ts'
import { abiertos, alertaApi, alertasActivas, leToca, nombresDeInversores, STRING_CAIDO, type Alerta } from '../alertas.ts'
import type { Ctx } from '../contexto.ts'
import { falta, medidoDe } from '../dominio/dato.ts'
import { CUBO_MS } from '../dominio/energia.ts'
import { entradasDe, GRUPO_SIN_VER, INVERSOR_FLOJO, STRING_FLOJO } from '../dominio/entradas.ts'
import { pvPropio } from '../dominio/planta.ts'
import { diaLocal, inicioDia, sumarDias } from '../dominio/tiempo.ts'
import { cadenas, punto } from './cadenas.ts'
import { kwDe, perfilDe, type Perfil } from './equipos.ts'
import { consolidar, cubosEntre, diasEntre, origenActual } from './historia.ts'
import { diasDeUno, noEsDeAqui, plantaDe, tramosDeUno, type Planta } from './planta.ts'
import { momentoDe } from './situacion.ts'
import type { Sistema } from './sistemas.ts'
import { lecturaDe, lecturaPara } from './vivo.ts'

/** Lo de un inversor en la lectura del sistema. Donde hay uno solo, es la del sistema. */
const suya = (l: Api.Lectura | null, id: string) => (l?.porInversor ? l.porInversor[id]! : l && { ts: l.ts, valores: l.valores, fallidas: l.fallidas, antigua: l.antigua })

/** Los strings a los que les pasa algo de eso, de los avisos abiertos. */
const conAviso = (activas: Alerta[], id: string, codigos: (codigo: string) => boolean) =>
  new Set(activas.filter((a) => codigos(a.codigo)).flatMap((a) => abiertos(a)?.filter((x) => x.inversorId === id).flatMap((x) => x.strings.map((s) => s.id)) ?? []))
/** El del equipo que nombra strings también los da por caídos. */
const SIN_CORRIENTE = (c: string) => c === STRING_CAIDO || ![STRING_FLOJO, INVERSOR_FLOJO, GRUPO_SIN_VER].includes(c)

function resumir(p: Planta, perfil: Perfil, l: Api.Lectura | null, activas: Alerta[], hoy: { puesto: string; pv: number | null; entero: boolean }[], rol: Api.Rol): Api.InversorSistema[] {
  const nombres = nombresDeInversores(p)
  return p.inversores.map((i, k): Api.InversorSistema => {
    const e = perfil.equipos.find((x) => x.id === i.id)!, S = perfil.strings.filter((s) => s.inversorId === i.id || p.inversores.length === 1), u = suya(l, i.id), seLee = !!u?.ts && !u.antigua, d = hoy.find((x) => x.puesto === i.puesto)
    return {
      id: i.id, nombre: nombres[k]!.nombre, marca: e.marca, modelo: e.modelo, potenciaKw: kwDe([e]),
      potenciaKwp: S.length && S.every((s) => s.wp) ? Math.round(S.reduce((a, s) => a + s.wp, 0) / 10) / 100 : null,
      seLee, ultimaLectura: u?.ts ?? null, vatios: seLee ? pvPropio(u.valores, i.entradas).w : null,
      hoyKwh: d?.entero ? d.pv : null, ...(d && !d.entero && d.pv !== null && { hoyVan: d.pv }),
      strings: S.length, sinCorriente: conAviso(activas, i.id, SIN_CORRIENTE).size, ...(rol !== 'cliente' && { flojos: conAviso(activas, i.id, (c) => c === STRING_FLOJO).size }), conPinza: i.conPinza,
    }
  })
}

const deHoy = (ctx: Ctx, s: Sistema) => ctx.bd.select({ puesto: diariosInversor.puesto, pv: diariosInversor.pv, entero: diariosInversor.entero }).from(diariosInversor)
  .where(and(eq(diariosInversor.sistemaId, s.id), eq(diariosInversor.dia, diaLocal(ctx.ahora(), s.zonaHoraria))))

/** Nulo: tiene uno, y lo suyo es lo del sistema. */
export async function inversoresDelSistema(ctx: Ctx, s: Sistema, perfil: Perfil, rol: Api.Rol): Promise<Api.InversorSistema[] | null> {
  const p = await plantaDe(ctx, s.id)
  if (p.inversores.length < 2) return null
  await consolidar(ctx, s.id)
  return resumir(p, perfil, await lecturaDe(ctx, s.id), await alertasActivas(ctx, s.id), await deHoy(ctx, s), rol)
}

export async function detalleInversor(ctx: Ctx, s: Sistema, inversorId: string, rol: Api.Rol, fecha?: string): Promise<Api.DetalleInversor> {
  const p = await plantaDe(ctx, s.id), k = p.inversores.findIndex((i) => i.id === inversorId), i = p.inversores[k], varios = p.inversores.length > 1
  if (!i) throw noEsDeAqui()
  await consolidar(ctx, s.id)
  const hoy = diaLocal(ctx.ahora(), s.zonaHoraria), dia = fecha && fecha < hoy ? fecha : hoy, desde = inicioDia(dia, s.zonaHoraria), hasta = inicioDia(sumarDias(dia, 1), s.zonaHoraria)
  const [perfil, l, activas, origen] = [await perfilDe(ctx, s.id), await lecturaDe(ctx, s.id), await alertasActivas(ctx, s.id), await origenActual(ctx, s.id)]
  const tramos = (await (varios ? tramosDeUno(ctx, s.id, i.puesto, desde, hasta) : cubosEntre(ctx, s.id, desde, hasta))).filter((c) => c.origen === origen), por = new Map(tramos.map((c) => [c.ts.getTime(), c]))
  const dias = varios ? await diasDeUno(ctx, s.id, i.puesto, dia, dia) : await diasEntre(ctx, s.id, dia, dia), d = dias.find((x) => x.origen === origen), entero = !!d && !('entero' in d && !d.entero)
  const instantes = Array.from({ length: Math.round((hasta.getTime() - desde.getTime()) / CUBO_MS) }, (_, n) => desde.getTime() + n * CUBO_MS)
  const deUnoSolo = async () => (await diasEntre(ctx, s.id, hoy, hoy)).map((x) => ({ puesto: i.puesto, pv: x.pv, entero: true }))
  const u = suya(l && lecturaPara(l, rol), i.id), salida = tramos.some((c) => c.medidas['inversor.potencia'] !== undefined), momento = await momentoDe(ctx, s.id)
  return {
    ...resumir(p, perfil, l, activas, varios ? await deHoy(ctx, s) : await deUnoSolo(), rol)[k]!,
    lectura: u?.ts ? { ts: u.ts, valores: u.valores, fallidas: u.fallidas, antigua: u.antigua } : null,
    dia: {
      fecha: dia, origen: tramos.length ? origen : null, ts: instantes.map((t) => new Date(t).toISOString()), pv: instantes.map((t) => por.get(t)?.pv ?? null),
      ...(salida && { salida: instantes.map((t) => por.get(t)?.medidas['inversor.potencia'] ?? null) }),
      generacionKwh: !d || d.pv === null ? falta('sin_datos') : medidoDe(entero ? d.pv : null, entero ? undefined : { valor: d.pv, leidos: 0, de: 1 }),
    },
    cadenas: await cadenas(ctx, s, 'dia', dia, i.id),
    alertas: activas.filter((a) => leToca(a, rol, ctx.funciones.apagadas) && (!varios || abiertos(a)?.some((x) => x.inversorId === i.id))).map((a) => alertaApi(a, rol, momento)),
  }
}

/**
 * El día de cada inversor y, si se piden, el de sus entradas. Sale de los tramos que ya se guardan, con los mismos huecos que
 * la historia del sistema. Con un solo inversor, lo suyo son los tramos del sistema.
 */
export async function historiaInversores(ctx: Ctx, s: Sistema, rol: Api.Rol, q: Api.ConsultaHistoriaInversores): Promise<Api.HistoriaInversores> {
  const p = await plantaDe(ctx, s.id), varios = p.inversores.length > 1, nombres = nombresDeInversores(p)
  if (q.inversor && !p.inversores.some((i) => i.id === q.inversor)) throw noEsDeAqui()
  const fecha = q.fecha ?? diaLocal(ctx.ahora(), s.zonaHoraria), desde = inicioDia(fecha, s.zonaHoraria), hasta = inicioDia(sumarDias(fecha, 1), s.zonaHoraria)
  const instantes = Array.from({ length: Math.round((hasta.getTime() - desde.getTime()) / CUBO_MS) }, (_, n) => desde.getTime() + n * CUBO_MS)
  const origen = await origenActual(ctx, s.id), entradas = q.strings ? entradasDe(await perfilDe(ctx, s.id)) : []
  const se = (clave: string) => rol !== 'cliente' || !!metricaDe(clave)?.cliente
  let hay = false
  const inversores: Api.HistoriaInversores['inversores'] = []
  for (const [k, i] of p.inversores.entries()) {
    if (q.inversor && i.id !== q.inversor) continue
    const tramos = await (varios ? tramosDeUno(ctx, s.id, i.puesto, desde, hasta) : cubosEntre(ctx, s.id, desde, hasta))
    const por = new Map(tramos.filter((c) => c.origen === origen).map((c) => [c.ts.getTime(), c])), suyos = instantes.map((t) => por.get(t))
    hay ||= por.size > 0
    const salida = se('inversor.potencia') && suyos.some((c) => c?.medidas['inversor.potencia'] !== undefined)
    inversores.push({
      id: i.id, nombre: nombres[k]!.nombre, pv: suyos.map((c) => c?.pv ?? null),
      ...(salida && { salida: suyos.map((c) => c?.medidas['inversor.potencia'] ?? null) }),
      ...(q.strings && {
        strings: entradas.filter((e) => !varios || e.inversorId === i.id).map((e) => {
          const P = suyos.map((c) => (c ? punto([c.medidas], e) : null))
          const curva = (clave: string, x: 'w' | 'v' | 'a') => P.map((y) => (se(`pv.${e.mppt}.${clave}`) ? y?.[x] ?? null : null))
          return { mppt: e.mppt, stringIds: e.ids, nombre: e.nombre, potenciaW: curva('potencia', 'w'), tensionV: curva('tension', 'v'), corrienteA: curva('corriente', 'a') }
        }),
      }),
    })
  }
  return { fecha, origen: hay ? origen : null, ts: instantes.map((t) => new Date(t).toISOString()), inversores }
}
