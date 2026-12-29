/** Lo que la app pide: apuntar el teléfono, los avisos sin ver y qué quiere cada quien que le avisen (`docs/avisos.md`). */
import { and, desc, eq, gt, isNotNull, isNull, ne } from 'drizzle-orm'
import { Api, avisoApagado } from '@electsun/contratos'
import { cargarSuyas, decisor } from '../avisos/ajustes.ts'
import { apuntarAvisos } from '../avisos/anotar.ts'
import { CUANTO_AVISA, decidir, GENERAL_DE, MIOS, modoDe, NIVELES, recoge, type DeUnSistema, type Suyas } from '../avisos/decidir.ts'
import { marcarVistos, volverAMirar } from '../avisos/enviar.ts'
import { REGLAS, temasDe } from '../avisos/reglas.ts'
import { escribir } from '../avisos/textos.ts'
import { asignaciones, avisos, avisosAjustes, avisosGrupos, avisosGruposSistemas, avisosSistemas, usuarios } from '../bd/esquema.ts'
import { huella } from '../claves.ts'
import { apuntarAparato, aparatosVivos } from '../consultas/aparatos.ts'
import { sistemasDe, type Quien, type Sistema } from '../consultas/sistemas.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import type { Manejadores } from './tipos.ts'

const MAS = 100
/** Grupos por persona. */
const GRUPOS = 20

async function nuevos(ctx: Ctx, u: Quien): Promise<Api.AvisoNuevo[]> {
  // Mirando como otro no hay avisos: son de una persona, y ahí no hay ninguna.
  if (u.solo) return []
  const filas = await ctx.bd.select().from(avisos).where(and(
    eq(avisos.usuarioId, u.id), isNotNull(avisos.liberado), isNull(avisos.visto), isNull(avisos.descartado), ne(avisos.que, 'repasar'), gt(avisos.caduca, ctx.ahora()),
  )).orderBy(desc(avisos.liberado), desc(avisos.creado)).limit(MAS)
  if (!filas.length) return []
  // El mismo filtro que sus pantallas, con lo que puede ver y quiere ahora y no cuando se apuntó.
  const ve = new Set((await sistemasDe(ctx, u)).map((s) => s.id))
  const dicho = await escribir(ctx, filas, [u], (_, s) => ve.has(s), await decisor(ctx, [u]))
  return filas.flatMap((f) => {
    const x = dicho.get(f.numero)
    if (!x) return []
    const que = f.que as Api.QueAviso, { tema, gravedad } = REGLAS[que]
    // Ya liberado, pero ahora hay pausa o es de noche: se entrega callado. Quitarlo de la lista lo borraría del teléfono que ya lo enseñó.
    return [{ numero: f.numero, que, tema, canal: x.espera ? 'silencio' : x.canal, gravedad, ...x.contenido }]
  })
}

/** Los temas de su papel, sin los de funciones apagadas. */
const temasVivos = (ctx: Ctx, u: Quien) => temasDe(u.rol).filter((t) => Object.entries(REGLAS).some(([que, r]) => r.tema === t && !avisoApagado(que, ctx.funciones.apagadas)))
const soloDe = <T>(temas: Api.TemaAviso[], de: Partial<Record<Api.TemaAviso, T>>): Partial<Record<Api.TemaAviso, T>> => Object.fromEntries(temas.flatMap((t) => (de[t] === undefined ? [] : [[t, de[t]]])))
const suyasDe = async (ctx: Ctx, u: Quien): Promise<Suyas> => (await cargarSuyas(ctx, [u.id])).get(u.id)!

/** Con quién atiende cada uno, que es lo que mira un filtro además de la ficha. */
async function conTecnicos(ctx: Ctx, L: Sistema[]): Promise<DeUnSistema[]> {
  const atienden = Map.groupBy(await ctx.bd.select().from(asignaciones), (x) => x.sistemaId)
  return L.map((s) => ({ id: s.id, tipo: s.tipo, provincia: s.provincia, tecnicos: (atienden.get(s.id) ?? []).map((x) => x.tecnicoId) }))
}

async function ajustes(ctx: Ctx, u: Quien): Promise<Api.AjustesAvisos> {
  const s = await suyasDe(ctx, u), temas = temasVivos(ctx, u)
  // De lo que dejó de ver no se le enseña ni el nombre.
  const visibles = await sistemasDe(ctx, u), nombre = new Map(visibles.map((x) => [x.id, x.nombre]))
  const paraFiltros = s.grupos.some((g) => g.criterio.de === 'filtro') ? await conTecnicos(ctx, visibles) : visibles.map((x) => ({ id: x.id }))
  const propias = [...s.sistemas].filter(([id]) => nombre.has(id)).sort(([a], [b]) => nombre.get(a)!.localeCompare(nombre.get(b)!, 'es', { numeric: true }))
  const telefonos = u.solo ? [] : await aparatosVivos(ctx, u.id)
  const niveles = Object.fromEntries(Api.NivelAviso.options.map((n) => [n, soloDe(temas, NIVELES[n])])) as Api.AjustesAvisos['niveles']
  return {
    temas: temas.map((tema) => ({ tema, grave: tema === 'fallas' })),
    niveles,
    general: s.general ?? GENERAL_DE[u.rol],
    mios: { sistemas: propias.filter(([, x]) => x.mio).map(([id]) => ({ id, nombre: nombre.get(id)! })), regla: s.mios ?? MIOS },
    grupos: s.grupos.map((g) => ({
      id: g.id, nombre: g.nombre, regla: g.regla,
      criterio: g.criterio.de === 'lista' ? { de: 'lista', sistemas: g.criterio.sistemas.filter((x) => nombre.has(x)) } : g.criterio,
      cuantos: paraFiltros.filter((x) => recoge(g.criterio, x)).length,
    })),
    sistemas: propias.flatMap(([sistemaId, x]) => (x.regla ? [{ sistemaId, nombre: nombre.get(sistemaId)!, regla: x.regla }] : [])),
    noche: s.noche,
    pausa: s.pausa && s.pausa > ctx.ahora() ? s.pausa.toISOString() : null,
    aparatos: { n: telefonos.length, despierta: !!ctx.despierta && telefonos.some((a) => a.ficha) },
  }
}

/** Callar las fallas, o dejarlas sin sonar, hay que decirlo dos veces. `antes` nula: sonaban. */
function confirmar(nueva: Api.ReglaAvisos, antes: Api.ReglaAvisos | null, seguro: boolean | undefined) {
  if (!seguro && CUANTO_AVISA[modoDe(nueva, 'fallas')] < CUANTO_AVISA[antes ? modoDe(antes, 'fallas') : 'suena']) {
    throw new ErrorHttp(409, 'callas_lo_grave', 'Si callas las fallas, no te avisará cuando haya una grave.')
  }
}

async function guardarGeneral(ctx: Ctx, u: Quien, d: Api.EntradaAvisosGeneral): Promise<void> {
  const s = await suyasDe(ctx, u)
  if (d.general) confirmar(d.general, s.general ?? GENERAL_DE[u.rol], d.seguro)
  if (d.mios) confirmar(d.mios, s.mios ?? MIOS, d.seguro)
  // Lo que tenía puesto de una función apagada no lo ve: se le guarda.
  const escondidos = temasDe(u.rol).filter((t) => !temasVivos(ctx, u).includes(t))
  const conLoEscondido = (nueva: Api.ReglaAvisos, antes: Api.ReglaAvisos | null): Api.ReglaAvisos => ({ ...nueva, cambios: { ...soloDe(escondidos, antes?.cambios ?? {}), ...nueva.cambios } })
  const cambia = {
    ...(d.general && { general: conLoEscondido(d.general, s.general) }),
    ...(d.mios && { mios: conLoEscondido(d.mios, s.mios) }),
    ...(d.noche !== undefined && { noche: d.noche }),
    ...(d.pausa !== undefined && { pausa: d.pausa === null ? null : new Date(d.pausa) }),
  }
  if (!Object.keys(cambia).length) return
  await ctx.bd.insert(avisosAjustes).values({ usuarioId: u.id, ...cambia }).onConflictDoUpdate({ target: avisosAjustes.usuarioId, set: cambia })
  await volverAMirar(ctx, u.id)
}

/** Crea o cambia un grupo mío. */
async function guardarGrupo(ctx: Ctx, u: Quien, d: Api.EntradaGrupoAvisos, id?: string): Promise<void> {
  const s = await suyasDe(ctx, u), antes = id ? s.grupos.find((g) => g.id === id) : undefined
  if (!id && s.grupos.length >= GRUPOS) throw new ErrorHttp(409, 'demasiados', 'Ya tienes demasiados grupos.')
  confirmar(d.regla, antes?.regla ?? null, d.seguro)
  const c = d.criterio
  // Nadie agrupa lo que no ve, ni pregunta por quién atiende qué si no es de la oficina.
  const lista = c.de === 'lista' ? [...new Set(c.sistemas)] : []
  if (lista.length) {
    const ve = new Set((await sistemasDe(ctx, u)).map((x) => x.id))
    if (lista.some((x) => !ve.has(x))) throw noExiste()
  }
  if (c.de === 'filtro' && c.tecnicoId !== undefined) {
    if (u.rol !== 'administrador') throw new ErrorHttp(403, 'sin_permiso', 'Tu cuenta no puede hacer esto.')
    const [t] = await ctx.bd.select({ id: usuarios.id }).from(usuarios).where(and(eq(usuarios.id, c.tecnicoId), eq(usuarios.rol, 'tecnico')))
    if (!t) throw noExiste()
  }
  const fila = {
    nombre: d.nombre, regla: d.regla, de: c.de,
    tipo: c.de === 'filtro' ? c.tipo ?? null : null, provincia: c.de === 'filtro' ? c.provincia ?? null : null, tecnicoId: c.de === 'filtro' ? c.tecnicoId ?? null : null,
  }
  await ctx.bd.transaction(async (tx) => {
    const suyo = id ?? (await tx.insert(avisosGrupos).values({ usuarioId: u.id, creado: ctx.ahora(), ...fila }).returning({ id: avisosGrupos.id }))[0]!.id
    if (id) await tx.update(avisosGrupos).set(fila).where(eq(avisosGrupos.id, id))
    await tx.delete(avisosGruposSistemas).where(eq(avisosGruposSistemas.grupoId, suyo))
    if (lista.length) await tx.insert(avisosGruposSistemas).values(lista.map((sistemaId) => ({ grupoId: suyo, sistemaId })))
  })
  await volverAMirar(ctx, u.id)
}

async function deSistema(ctx: Ctx, u: Quien, sistema: Sistema): Promise<Api.AvisosDeSistema> {
  const s = await suyasDe(ctx, u), propio = s.sistemas.get(sistema.id)
  const [con] = s.grupos.some((g) => g.criterio.de === 'filtro') ? await conTecnicos(ctx, [sistema]) : [{ id: sistema.id }]
  const d = decidir(u.rol, s, con!)
  return { mio: d.mio, propia: propio?.regla ?? null, de: d.de, grupos: d.grupos, modos: soloDe(temasVivos(ctx, u), d.modos), noche: d.noche.sistema }
}

export const avisosRutas: Manejadores<
  'registrarAparato' | 'avisosNuevos' | 'avisosVistos' | 'ajustesAvisos' | 'guardarAvisosGeneral' | 'crearGrupoAvisos' | 'guardarGrupoAvisos' |
  'borrarGrupoAvisos' | 'probarAviso' | 'avisosDeSistema' | 'guardarAvisosDeSistema'
> = {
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
  async guardarAvisosGeneral({ ctx, u, entrada }) {
    await guardarGeneral(ctx, u, entrada)
    return ajustes(ctx, u)
  },
  async crearGrupoAvisos({ ctx, u, entrada }) {
    await guardarGrupo(ctx, u, entrada)
    return ajustes(ctx, u)
  },
  async guardarGrupoAvisos({ ctx, u, id, entrada }) {
    await guardarGrupo(ctx, u, entrada, id)
    return ajustes(ctx, u)
  },
  async borrarGrupoAvisos({ ctx, u, id }) {
    await ctx.bd.delete(avisosGrupos).where(and(eq(avisosGrupos.id, id), eq(avisosGrupos.usuarioId, u.id)))
    await volverAMirar(ctx, u.id)
    return ajustes(ctx, u)
  },
  async probarAviso({ ctx, u }) {
    const n = (await aparatosVivos(ctx, u.id)).length
    if (n) {
      // Solo una a la vez, y con llave nueva para que vuelva a sonar.
      await ctx.bd.delete(avisos).where(and(eq(avisos.usuarioId, u.id), eq(avisos.que, 'prueba')))
      await apuntarAvisos(ctx, [{ usuarioId: u.id, que: 'prueba', llave: `prueba:${ctx.ahora().getTime()}` }])
    }
    return { aparatos: n }
  },
  async avisosDeSistema({ ctx, u, s }) {
    return deSistema(ctx, u, s)
  },
  async guardarAvisosDeSistema({ ctx, u, s, entrada }) {
    const [antes] = await ctx.bd.select().from(avisosSistemas).where(and(eq(avisosSistemas.usuarioId, u.id), eq(avisosSistemas.sistemaId, s.id)))
    if (entrada.regla) confirmar(entrada.regla, antes?.regla ?? null, entrada.seguro)
    const fila = { regla: entrada.regla === undefined ? antes?.regla ?? null : entrada.regla, mio: entrada.mio ?? antes?.mio ?? false }
    if (fila.regla || fila.mio) await ctx.bd.insert(avisosSistemas).values({ usuarioId: u.id, sistemaId: s.id, ...fila }).onConflictDoUpdate({ target: [avisosSistemas.usuarioId, avisosSistemas.sistemaId], set: fila })
    else await ctx.bd.delete(avisosSistemas).where(and(eq(avisosSistemas.usuarioId, u.id), eq(avisosSistemas.sistemaId, s.id)))
    await volverAMirar(ctx, u.id)
    return deSistema(ctx, u, s)
  },
}
