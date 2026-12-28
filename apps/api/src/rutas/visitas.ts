import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { and, asc, eq, inArray, isNotNull, isNull, notInArray, or, sql } from 'drizzle-orm'
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import { equipo as delCatalogo } from '@electsun/catalogo'
import type { Api } from '@electsun/contratos'
import { campos, error, faltantes, PLANTILLA, sinHoja, sugeridos, type Contexto, type Hueco } from '@electsun/contratos/visita'
import { alertas, asignaciones, campoVisita, cotizaciones, equipos, fotos, hallazgos, hechosVisita, linkInversores, sistemas, solicitudes, strings, visitas, usuarios } from '../bd/esquema.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import { estuvoApagada } from '../funciones.ts'
import { diaLocal, horaDelDia, sumarMeses, ZONA } from '../dominio/tiempo.ts'
import { revisarPlanta } from '../consultas/planta.ts'
import { fijarInversorDelLink, filaEquipo, instalado, nombreDe, perfilDe, revisarVencimientos, TIPO_EQUIPO, unoPorUno, type Equipo, type Perfil } from '../consultas/equipos.ts'
import { ponerAveria } from '../consultas/averias.ts'
import { calcularSalud } from '../consultas/salud.ts'
import { sistemasDe, tecnicoDe, VISITA_ABIERTA, type Sistema } from '../consultas/sistemas.ts'
import { cargarVisita, dondeAnota, dondeLee, exigirQueVaya, faltaEl } from '../consultas/quien-va.ts'
import { lecturaDe, lecturaDeEntonces } from '../consultas/vivo.ts'
import { revisarEquipoDetectado } from '../consultas/inversor.ts'
import { emitirSituacion, situacionDe } from '../consultas/situacion.ts'
import { ordenA, type Agenda, type Visita as EnAgenda } from '@electsun/agenda'
import { anotarHecho, anotarTermine, cargar, conHora, enAgenda, enlazarSolicitudes, escribirVisita, porLosQueIba, puestasDe, SIN_DESHACER, SIN_EMPEZAR, vanA, visitaDe } from '../consultas/agenda.ts'
import { darPorResueltos, deTipo, mesesDe } from '../consultas/motivos.ts'
import { campoDe, mezclarCampo } from '../consultas/campo.ts'
import { calculoDe, contextoDe, detalleVisita, fotoApi, fotosDe, hallazgoApi, llevarDe, perfilVisita, propuestaDe, resumenVisita, type Visita, hojaDe } from '../consultas/visitas.ts'
import { RUIDO_W } from '../dominio/situacion.ts'
import { guardarFoto, leerSubida } from '../fotos.ts'
import { apuntarHecho } from '../consultas/instalacion.ts'
import { quitarFotoPieza } from './instalacion.ts'
import { exigirTecnico } from './sistemas.ts'
import type { Manejadores } from './tipos.ts'

/** Cerrada no se toca. Enviada, solo el administrador mientras la valida. */
export function editable(v: Visita, rol: Api.Rol) {
  if (v.estado === 'cerrada' || v.estado === 'cancelada') throw new ErrorHttp(409, 'bloqueada', 'La visita ya está cerrada y no admite cambios.')
  if (v.estado === 'pendiente_validacion' && rol !== 'administrador') throw new ErrorHttp(409, 'enviada', 'Ya se envió: espera la validación.')
}

/** Para anotar en ella. Si fueron varios, que uno la envíe no deja fuera al que aún no ha dicho que terminó. */
export async function admite(ctx: Ctx, v: Visita, u: { id: string; rol: Api.Rol }): Promise<void> {
  if (v.estado === 'pendiente_validacion' && u.rol === 'tecnico' && (await faltaEl(ctx, v, u.id))) return
  editable(v, u.rol)
}

/** Lo primero que se anota la empieza. */
const enCurso = (ctx: Ctx, v: Visita, cuando = ctx.ahora()) => ({ estado: v.estado === 'programada' ? 'en_curso' as const : v.estado, empezada: v.empezada ?? cuando })

/** La hora que dice un aparato. Si va adelantado, o no la dice, ahora. */
const horaDe = (ctx: Ctx, dicha: string | undefined) => new Date(Math.min(ctx.ahora().getTime(), Date.parse(dicha ?? '') || Infinity))
/** Lo que se empezó hace más que esto no se rellena con lo que el inversor dice ahora. */
const DE_AHORA_MS = 10 * 60_000

/** Una fecha de antes de hoy no se agenda. */
function exigirDia(ctx: Ctx, s: Sistema, cuando: Date): void {
  if (diaLocal(cuando, s.zonaHoraria) < diaLocal(ctx.ahora(), s.zonaHoraria)) throw new ErrorHttp(400, 'fecha_pasada', 'Esa fecha ya pasó.')
}

/** Se guarda cómo era el sistema la primera vez que la visita se toca, y siempre antes de aplicar sus cambios. */
async function asegurarFoto(ctx: Ctx, v: Visita): Promise<Visita> {
  // De una cerrada sin foto ya no se sabe cómo era: lo de hoy no vale.
  if (v.sistemaInicial || v.estado === 'cerrada' || v.estado === 'cancelada') return v
  const sistemaInicial = await instalado(ctx, v.sistemaId)
  await ctx.bd.update(visitas).set({ sistemaInicial }).where(and(eq(visitas.id, v.id), isNull(visitas.sistemaInicial)))
  return { ...v, sistemaInicial }
}

/**
 * Lo que la visita puede contestar y lo que se le exige. Si alguien corrigió el sistema a media visita, se admite lo de
 * antes y lo de ahora, y solo se exige lo que está en los dos: nadie se queda sin poder enviar.
 */
async function contextos(ctx: Ctx, s: Sistema, v: Visita) {
  const antes = await perfilVisita(ctx, v), hoy = await perfilDe(ctx, s.id)
  const a = contextoDe(s.tipo, antes), b = contextoDe(s.tipo, hoy)
  const junta = <T extends { id: string }>(x: T[], y: T[]) => [...x, ...y.filter((i) => !x.some((j) => j.id === i.id))]
  const amplio: Contexto = { tipo: s.tipo, string: junta(a.string, b.string), bateria: junta(a.bateria, b.bateria) }
  const hayHoy = new Set([...b.string, ...b.bateria].map((i) => i.id))
  return {
    perfil: antes, exigido: a, amplio,
    perfiles: { equipos: junta(antes.equipos, hoy.equipos), strings: junta(antes.strings, hoy.strings) },
    sigue: (clave: string) => { const de = clave.split('#')[1]?.split(':')[0]; return !de || hayHoy.has(de) },
  }
}

/** De qué equipo habla lo anotado en un campo: el de la fila repetida, o el inversor en sus pasos. */
function equipoDelCampo(plantilla: Api.Plantilla, p: Pick<Perfil, 'equipos' | 'strings'>, clave: string, tipo: Api.Hallazgo['tipo']): string | null {
  if (tipo === 'monitoreo') return null
  const [campo, de] = clave.split('#')
  if (de) return p.equipos.find((e) => e.id === de)?.id ?? p.strings.find((x) => x.id === de)?.panelId ?? null
  if (!plantilla.pasos.find((x) => x.campos.some((c) => c.id === campo))?.id.startsWith('inversor')) return null
  const inversores = p.equipos.filter((e) => e.tipo === 'inversor')
  return inversores.length === 1 ? inversores[0]!.id : null
}

/** La «mejora o expansión propuesta» del cierre es un hallazgo: sin él no se puede cotizar. */
export const RECOMENDACION = 'recomendacion'

/** Los borradores siguen a las respuestas: si una se corrige, su borrador se va. */
async function ponerBorradores(tx: Ctx, v: Visita, c: Awaited<ReturnType<typeof contextos>>, respuestas: Record<string, Api.Respuesta>, soloAnadir = false): Promise<void> {
  const piden: ReturnType<typeof sugeridos> = sugeridos(v.plantilla, c.amplio, respuestas)
  const texto = typeof respuestas[RECOMENDACION] === 'string' ? respuestas[RECOMENDACION].trim() : ''
  if (texto) {
    const titulo = texto.length > 80 ? `${texto.slice(0, 79).trimEnd()}…` : texto
    piden.push({ campo: RECOMENDACION, tipo: 'mejora', severidad: 'baja', titulo, descripcion: texto })
  }
  const hay = await tx.bd.select().from(hallazgos).where(and(eq(hallazgos.visitaId, v.id), isNotNull(hallazgos.campo)))
  for (const h of soloAnadir ? [] : hay) {
    if (h.estado !== 'abierto') continue
    const pide = piden.find((p) => p.campo === h.campo)
    if (!pide) await tx.bd.delete(hallazgos).where(eq(hallazgos.id, h.id))
    else if (h.campo === RECOMENDACION && h.descripcion !== pide.descripcion) await tx.bd.update(hallazgos).set({ titulo: pide.titulo, descripcion: pide.descripcion }).where(eq(hallazgos.id, h.id))
  }
  const nuevos = piden.filter((p) => !hay.some((h) => h.campo === p.campo))
  if (nuevos.length) await tx.bd.insert(hallazgos).values(nuevos.map((p) => ({ ...p, visitaId: v.id, equipoId: equipoDelCampo(v.plantilla, c.perfiles, p.campo, p.tipo) })))
}

/** La visita que tiene anotado ese cambio de equipo. */
export async function visitaDelCambio(ctx: Ctx, cambioId: string): Promise<Visita | undefined> {
  const [v] = await ctx.bd.select().from(visitas).where(sql`${visitas.cambios} @> ${JSON.stringify([{ id: cambioId }])}::jsonb`).limit(1)
  return v
}

/** Las solicitudes que se resuelven con esta visita: la que la pidió y las demás del mismo aviso. */
async function enlazar(tx: Ctx, v: Visita, alertaId: string | undefined, solicitudId: string | undefined): Promise<void> {
  const suyas = { estado: 'en_proceso' as const, visitaId: v.id }
  if (solicitudId) await tx.bd.update(solicitudes).set(suyas).where(eq(solicitudes.id, solicitudId))
  if (!alertaId) return
  // Una ampliación o una consulta no se resuelven arreglando el aviso que había al pedirlas.
  await tx.bd.update(solicitudes).set(suyas).where(and(
    eq(solicitudes.sistemaId, v.sistemaId), eq(solicitudes.alertaId, alertaId), eq(solicitudes.estado, 'enviada'), notInArray(solicitudes.tipo, ['expansion', 'otro']),
  ))
}

/**
 * Nace sabiendo el porqué: de la alerta, la solicitud o el hallazgo que la originó. Un aviso no tiene dos visitas abiertas.
 * Es la puerta de antes: pone una visita donde se le diga. La agenda propone, y pasa por `rutas/agenda.ts`.
 */
export async function programarVisita(
  ctx: Ctx, s: Sistema, e: { id?: string; tipo: Api.VisitaResumen['tipo']; programada: Date; motivo?: string; alertaId?: string; solicitudId?: string; hallazgoId?: string; tecnicoId?: string | null; duracionMin?: number; soloSiNoTiene?: boolean },
): Promise<Visita> {
  const ajeno = () => new ErrorHttp(400, 'origen_ajeno', 'Ese origen no es de este sistema.')
  let { motivo, alertaId } = e
  if (e.solicitudId) {
    const [x] = await ctx.bd.select().from(solicitudes).where(and(eq(solicitudes.id, e.solicitudId), eq(solicitudes.sistemaId, s.id)))
    if (!x) throw ajeno()
    alertaId ??= x.alertaId ?? undefined
    motivo ||= x.detalle || `Solicitud de ${x.tipo}`
  }
  if (e.hallazgoId) {
    const [h] = await ctx.bd.select({ titulo: hallazgos.titulo }).from(hallazgos).innerJoin(visitas, eq(hallazgos.visitaId, visitas.id))
      .where(and(eq(hallazgos.id, e.hallazgoId), eq(visitas.sistemaId, s.id)))
    if (!h) throw ajeno()
    motivo ||= h.titulo
  }
  // Una correctiva sin más datos nace sabiendo lo que pasa ahora.
  if (!motivo && !alertaId && e.tipo === 'correctiva') {
    const ahora = s.averia ? null : await situacionDe(ctx, s)
    if (s.averia) motivo = s.averia.motivo
    else if (ahora!.tono === 'urgente' || ahora!.tono === 'aviso') { motivo = ahora!.fraseCampo; alertaId = ahora!.alertaId ?? undefined }
  }
  const tecnicoId = e.tecnicoId !== undefined ? e.tecnicoId : ((await tecnicoDe(ctx, s.id))?.id ?? null)
  return enAgenda(ctx, async (tx) => {
    const id = e.id ?? randomUUID(), { agenda } = await cargar(tx)
    // Con la agenda tomada: dos reintentos a la vez no la crean dos veces.
    const [repetida] = e.id ? await tx.bd.select().from(visitas).where(and(eq(visitas.id, id), eq(visitas.sistemaId, s.id))) : []
    if (repetida) return repetida
    if (tecnicoId) await exigirTecnico(tx, tecnicoId)
    const [a] = alertaId ? await tx.bd.select().from(alertas).where(and(eq(alertas.id, alertaId), eq(alertas.sistemaId, s.id))) : []
    if (alertaId && !a) throw ajeno()
    const [ya] = a ? await tx.bd.select().from(visitas).where(and(eq(visitas.alertaId, a.id), inArray(visitas.estado, [...VISITA_ABIERTA]))).limit(1) : []
    if (ya) { await enlazar(tx, ya, alertaId, e.solicitudId); return ya }
    // Solo quien lo pide: la segunda visita de una casa es legítima, y quien no sabe preguntar la sigue creando.
    const [pendiente] = e.soloSiNoTiene ? await tx.bd.select().from(visitas).where(and(eq(visitas.sistemaId, s.id), inArray(visitas.estado, ['programada', 'en_curso']))).orderBy(asc(visitas.dia), asc(visitas.orden)).limit(1) : []
    if (pendiente) {
      const [quien] = pendiente.tecnicoId ? await tx.bd.select({ nombre: usuarios.nombre }).from(usuarios).where(eq(usuarios.id, pendiente.tecnicoId)) : []
      throw new ErrorHttp(409, 'ya_tiene', 'Esta casa ya tiene una visita pendiente.', undefined, { visita: { id: pendiente.id, tipo: pendiente.tipo, dia: pendiente.dia, tecnico: quien?.nombre ?? null } })
    }
    const [cotizada] = e.hallazgoId ? await tx.bd.select({ id: cotizaciones.id }).from(cotizaciones).where(and(eq(cotizaciones.hallazgoId, e.hallazgoId), eq(cotizaciones.estado, 'aceptada'))).limit(1) : []
    const suyos = [
      a && `alerta:${a.id}:${a.gravedad}:${a.reabierta}`, e.solicitudId && `solicitud:${e.solicitudId}`, e.hallazgoId && (cotizada ? `cotizacion:${cotizada.id}` : `hallazgo:${e.hallazgoId}`),
      e.tipo === 'preventiva' && agenda.motivos.find((m) => m.tipo === 'mantenimiento' && m.casa === s.id && !m.resuelto)?.id,
    ].filter((m): m is string => !!m)
    const [v] = await tx.bd.insert(visitas).values({
      id, sistemaId: s.id, tipo: e.tipo, estado: 'programada', tecnicoId, dia: diaLocal(e.programada, ZONA), orden: ordenDe(agenda, tecnicoId, e.programada, id),
      motivos: suyos.length ? suyos : [`visita:${id}`], plantilla: PLANTILLA, motivo: motivo || a?.titulo || null,
      alertaId: a?.id ?? null, solicitudId: e.solicitudId ?? null, hallazgoId: e.hallazgoId ?? null, duracionMin: e.duracionMin ?? null,
    }).returning()
    await enlazar(tx, v!, alertaId, e.solicitudId)
    return v!
  })
}

/**
 * El sitio que le toca en el día de su técnico a la hora pedida: la hora no se guarda, se calcula, así que se pone donde en
 * la agenda se vería a esa hora. Sin técnico no hay día que recorrer: se guarda la hora para ordenarlas.
 */
const ordenDe = (a: Agenda, tecnico: string | null, programada: Date, id: string): number => {
  const minuto = Math.round(horaDelDia(programada, ZONA) * 60)
  return tecnico ? ordenA(a, { tecnico, dia: diaLocal(programada, ZONA), minuto, menos: id }) : minuto
}

/** ¿Ya no está como la veía quien manda el cambio? Solo se mira lo que dice. */
const cambioDesde = (v: EnAgenda, era: NonNullable<Api.EntradaMoverVisita['era']>): boolean =>
  (era.dia !== undefined && era.dia !== v.dia)
  || (era.tecnicoId !== undefined && era.tecnicoId !== v.tecnico)
  || (era.dicho !== undefined && (era.dicho?.desde !== v.dicho?.desde || era.dicho?.hasta !== v.dicho?.hasta))
  || (era.confirmada !== undefined && era.confirmada !== !!v.confirmada)

/** Qué medida del inversor rellena este hueco (`*` es el MPPT del string). Nada si no se sabe de quién sería. */
function medidaDe(h: Hueco, p: Perfil, valores: Record<string, number | string>): string | null {
  const { metrica, repetirPor } = h.campo
  if (!metrica) return null
  // Con varias baterías una sola lectura no dice cuál es cuál.
  if (repetirPor === 'bateria') return p.equipos.filter((e) => e.tipo === 'bateria').length > 1 ? null : metrica
  if (repetirPor !== 'string') return metrica
  const s = p.strings.find((x) => h.clave.endsWith(`#${x.id}`))
  // De noche un cero no dice nada del string. Y dos en un MPPT dan una sola corriente; la tensión sí es la de cada uno.
  if (!s || !(Number(valores['pv.potencia']) > RUIDO_W)) return null
  if (metrica.endsWith('.corriente') && p.strings.filter((x) => x.mppt === s.mppt).length > 1) return null
  return metrica.replace('*', String(s.mppt))
}

/** Lo que una lectura contesta a este hueco, en la unidad del campo. Nulo si no lo contesta: nunca un cero puesto. */
function delInversor(h: Hueco, p: Perfil, l: Api.Lectura): number | null {
  const x = l.valores[medidaDe(h, p, l.valores) ?? '']
  return typeof x !== 'number' ? null : h.campo.unidad === 'kW' ? Math.round(x / 10) / 100 : Math.round(x * 100) / 100
}

/** Solo avanza lo que aún no había empezado: quien leyó la visita antes de que se enviara no la devuelve atrás. */
const empezada = (ctx: Ctx, v: Visita, cuando = ctx.ahora()) => ({ estado: sql<Visita['estado']>`case when ${visitas.estado} = 'programada' then 'en_curso' else ${visitas.estado} end`, empezada: v.empezada && v.empezada < cuando ? v.empezada : cuando })

const guardar = async (ctx: Ctx, id: string, cambios: PgUpdateSetSource<typeof visitas>) =>
  (await ctx.bd.update(visitas).set(cambios).where(eq(visitas.id, id)).returning())[0]!

/** Lo que se quitó, para que repetirlo no sea un error. */
const sinRepetir = (id: string) => sql`${visitas.quitados} || ${JSON.stringify([id])}::jsonb`

/** Comprueba un cambio contra lo que hay instalado y lo deja descrito. `salen` suma cuánto se quita de cada equipo. */
function describir(c: Api.EntradaCambioEquipo, hay: Equipo[], salen: Map<string, number>): Api.CambioEquipo {
  const mal = (texto: string) => new ErrorHttp(400, 'cambio_invalido', texto)
  const sale = c.accion === 'agregado' ? undefined : hay.find((e) => e.id === c.equipoId)
  if (c.accion !== 'agregado' && !sale) throw mal('Ese equipo no está en el sistema.')
  const entra = c.accion === 'retirado' ? undefined : delCatalogo(c.catalogoId ?? '')
  // Lo que dice la placa de uno que no está en el catálogo.
  const placa = c.accion === 'retirado' || c.catalogoId ? null : c.modelo ?? null
  if (c.catalogoId && c.modelo) throw mal('O es uno del catálogo o se escribe su modelo, no las dos cosas.')
  if (c.accion !== 'retirado' && !entra && !placa) throw mal(c.catalogoId ? 'El equipo que entra no está en el catálogo.' : 'Falta qué equipo entra: uno del catálogo, o su modelo.')
  if (placa && !sale && !c.tipo) throw mal('Falta decir qué es: panel, inversor, batería u otro.')
  if (sale && ((entra && TIPO_EQUIPO[entra.type] !== sale.tipo) || (placa && c.tipo && c.tipo !== sale.tipo))) throw mal('Se reemplaza por un equipo del mismo tipo.')
  if (sale) {
    const n = (salen.get(sale.id) ?? 0) + c.cantidad
    if (n > sale.cantidad) throw mal(`Solo hay ${sale.cantidad} de ${nombreDe(sale)}.`)
    salen.set(sale.id, n)
  }
  const cuantos = c.cantidad > 1 ? `${c.cantidad} × ` : ''
  const viejo = sale && nombreDe(sale), nuevo = entra ? `${entra.brand} ${entra.modelSeries}` : placa && nombreDe({ marca: c.marca ?? '', modelo: placa })
  const { modelo: _m, marca: _c, tipo: _t, ...resto } = c
  return {
    ...resto, equipoId: sale?.id ?? null, catalogoId: entra?.id ?? null, ...(placa && { modelo: placa, marca: c.marca ?? null, tipo: c.tipo ?? (sale!.tipo === 'monitoreo' ? 'otro' : sale!.tipo) }),
    descripcion: c.accion === 'agregado' ? `Agregado: ${cuantos}${nuevo}` : c.accion === 'retirado' ? `Retirado: ${cuantos}${viejo}` : `Reemplazado: ${cuantos}${viejo} → ${nuevo}`,
  }
}

/** El perfil queda como quedó la casa. Lo que sale se conserva para el historial. */
async function aplicarCambios(tx: Ctx, s: Sistema, v: Visita, instaladoPor: string | null): Promise<void> {
  const ahora = tx.ahora()
  let orden = 100
  for (const c of v.cambios) {
    const [sale] = c.equipoId ? await tx.bd.select().from(equipos).where(and(eq(equipos.id, c.equipoId), eq(equipos.sistemaId, s.id), isNull(equipos.retirado))) : []
    if (c.equipoId && (!sale || sale.cantidad < c.cantidad)) throw new ErrorHttp(409, 'equipo_cambiado', `El equipo cambió después de anotarlo: ${c.descripcion}`)
    let entra: string | undefined
    if (c.catalogoId || c.modelo) {
      const fila = c.catalogoId ? filaEquipo(s.id, { catalogoId: c.catalogoId, cantidad: c.cantidad, serie: c.serie, instalado: diaLocal(ahora, s.zonaHoraria), garantias: c.garantias }, sale?.orden ?? ++orden)
        : {
          id: randomUUID(), sistemaId: s.id, catalogoId: null, tipo: sale?.tipo ?? c.tipo!, marca: c.marca ?? '', modelo: c.modelo!, cantidad: c.cantidad, serie: c.serie,
          instalado: diaLocal(ahora, s.zonaHoraria), orden: sale?.orden ?? ++orden, garantias: c.garantias ?? [],
        }
      // Dos inversores iguales son dos equipos; lo que se sustituye pasa al primero.
      await tx.bd.insert(equipos).values(unoPorUno([{ ...fila, notas: c.nota, instaladoPor }]).map((x) => ({ ...x, ...(x.id === fila.id && { reemplazaA: c.accion === 'reemplazado' ? sale?.id : null, conPinza: sale?.conPinza ?? false }) })))
      entra = fila.id
    }
    if (!sale) continue
    if (c.cantidad < sale.cantidad) {
      await tx.bd.update(equipos).set({ cantidad: sale.cantidad - c.cantidad }).where(eq(equipos.id, sale.id))
      await apuntarHecho(tx, s.id, null, [{ que: 'equipo', equipo: sale.id, datos: { cantidad: sale.cantidad - c.cantidad } }])
      await tx.bd.insert(equipos).values({ ...sale, id: randomUUID(), cantidad: c.cantidad, serie: null, retirado: ahora, notas: c.nota })
    } else {
      await tx.bd.update(equipos).set({ retirado: ahora, notas: c.nota ?? sale.notas, conPinza: false }).where(eq(equipos.id, sale.id))
      if (sale.tipo === 'inversor') {
        // Sus strings y su Link siguen donde estaban, con el que quedó en su sitio.
        const suyos = await tx.bd.update(strings).set({ inversorId: entra ?? null }).where(eq(strings.inversorId, sale.id)).returning({ id: strings.id })
        await apuntarHecho(tx, s.id, null, suyos.map((x) => ({ que: 'string', string: x.id, datos: { inversorId: entra ?? null } })))
        if (entra) await tx.bd.update(linkInversores).set({ inversorId: entra }).where(eq(linkInversores.inversorId, sale.id))
        else await tx.bd.delete(linkInversores).where(eq(linkInversores.inversorId, sale.id))
      }
      // Los strings pasan al panel nuevo; sin relevo, se quitan.
      if (entra) {
        const pasan = await tx.bd.update(strings).set({ panelId: entra }).where(eq(strings.panelId, sale.id)).returning({ id: strings.id })
        await apuntarHecho(tx, s.id, null, pasan.map((x) => ({ que: 'string', string: x.id, datos: { panelId: entra } })))
      }
      else await apuntarHecho(tx, s.id, null, (await tx.bd.delete(strings).where(eq(strings.panelId, sale.id)).returning({ id: strings.id })).map((x) => ({ que: 'quitar_string', string: x.id })))
    }
  }
}

/** Lo de un equipo que ya no está se va con él. Lo que el inversor siga diciendo vuelve solo: el Link lo repite cada minuto. */
async function cerrarAvisosDe(tx: Ctx, s: Sistema, sustituidos: Set<string>): Promise<void> {
  const clases = [...sustituidos].map((t) => (t === 'inversor' ? 'equipo' : t)).filter((c) => c === 'equipo' || c === 'bateria' || c === 'comunicacion')
  if (clases.length) await tx.bd.update(alertas).set({ hasta: tx.ahora() }).where(and(eq(alertas.sistemaId, s.id), isNull(alertas.hasta), inArray(alertas.clase, clases)))
}

/**
 * Lo que el técnico dijo al terminar o, si no lo marcó, aquello por lo que iba. Queda anotado: es lo que dice a la agenda
 * que la visita acabó y qué vuelve a estar por agendar.
 */
async function terminar(tx: Ctx, v: Visita, cuando: Date, resueltos?: string[], quien = v.tecnicoId): Promise<string[]> {
  // La agenda trae uno por visita: el del último en irse.
  const { agenda } = await cargar(tx), dicho = agenda.hechos.find((h) => h.visita === v.id && h.que === 'termine')
  if (dicho && !resueltos) return dicho.resueltos ?? []
  const enlazadas = await tx.bd.select({ id: solicitudes.id }).from(solicitudes).where(and(eq(solicitudes.visitaId, v.id), eq(solicitudes.estado, 'en_proceso')))
  const hechos = resueltos ?? porLosQueIba(agenda, v.id, enlazadas.map((x) => x.id))
  if (dicho) await tx.bd.update(hechosVisita).set({ resueltos: hechos, dijo: 'oficina' }).where(eq(hechosVisita.id, dicho.id))
  else if (quien) await anotarHecho(tx, { id: randomUUID(), visitaId: v.id, tecnicoId: quien, que: 'termine', cuando, resueltos: hechos, dijo: resueltos ? 'oficina' : 'nadie' })
  return hechos
}

export const visitasRutas: Manejadores<
  'visitas' | 'crearVisita' | 'visita' | 'pendientes' | 'moverVisita' | 'cancelarVisita' | 'empezarVisita' | 'releerVisita' | 'prepararVisita' | 'responder' | 'campoVisita' | 'guardarCampo' | 'subirFoto' | 'borrarFoto' |
  'anotarHallazgo' | 'agregarCambio' | 'quitarCambio' | 'guardarCambios' | 'enviarVisita' | 'cerrarVisita'
> = {
  async visitas({ ctx, u, s }) {
    const todas = (await conHora(ctx, await ctx.bd.select().from(visitas).where(and(eq(visitas.sistemaId, s.id), SIN_DESHACER)))).sort((a, b) => a.programada.getTime() - b.programada.getTime())
    const visibles = u.rol === 'cliente' ? todas.filter((v) => v.estado !== 'cancelada') : todas
    const lista = []
    for (const v of visibles.reverse()) lista.push(await resumenVisita(ctx, v, u.rol))
    // De lo que aún no se ha validado, el cliente solo sabe que existe, cuándo y por qué.
    return u.rol === 'cliente' ? lista.map((v) => (v.estado === 'cerrada' ? v : { ...v, salud: null, resumen: null, avance: 0, portada: null })) : lista
  },
  async crearVisita({ ctx, u, s, entrada: { clienteId, ...entrada } }) {
    // Antes que nada: un reintento de hace días no puede fallar porque su fecha ya pasó.
    const ya = clienteId ? (await ctx.bd.select().from(visitas).where(eq(visitas.id, clienteId)))[0] : undefined
    if (ya) {
      if (ya.sistemaId !== s.id) throw new ErrorHttp(409, 'id_usado', 'Ese identificador ya está usado.')
      return resumenVisita(ctx, ya, u.rol)
    }
    const programada = new Date(entrada.programada)
    exigirDia(ctx, s, programada)
    let { tecnicoId } = entrada
    if (u.rol === 'tecnico') {
      if (tecnicoId && tecnicoId !== u.id) throw new ErrorHttp(403, 'solo_oficina', 'Solo la oficina asigna a otro técnico.')
      tecnicoId = u.id
    }
    const v = await programarVisita(ctx, s, { ...entrada, programada, tecnicoId, ...(clienteId && { id: clienteId }) })
    return resumenVisita(ctx, v, u.rol)
  },
  async visita({ ctx, u, id }) {
    const v = await dondeLee(ctx, id, u)
    if (u.rol === 'cliente' && v.estado !== 'cerrada') throw noExiste()
    return detalleVisita(ctx, v, u.rol)
  },
  async pendientes({ ctx, u }) {
    const mios = (await sistemasDe(ctx, u)).map((s) => s.id)
    if (!mios.length) return []
    const estados = u.rol === 'administrador' ? VISITA_ABIERTA : (['programada', 'en_curso'] as const)
    const filas = (await conHora(ctx, await ctx.bd.select().from(visitas).where(and(inArray(visitas.sistemaId, mios), inArray(visitas.estado, [...estados]))))).sort((a, b) => a.programada.getTime() - b.programada.getTime())
    // Las que no tienen técnico, solo las de sus sistemas asignados.
    const asignados = new Set((await ctx.bd.select({ id: asignaciones.sistemaId }).from(asignaciones).where(eq(asignaciones.tecnicoId, u.id))).map((a) => a.id))
    const lista = []
    for (const v of filas) if (u.rol === 'administrador' || vanA(v).includes(u.id) || (!v.tecnicoId && asignados.has(v.sistemaId))) lista.push(await resumenVisita(ctx, v, u.rol))
    return lista
  },
  async moverVisita({ ctx, u, s, id, entrada }) {
    const v = await cargarVisita(ctx, id)
    exigirQueVaya(v, u)
    editable(v, 'administrador')
    const sinTrabajo = () => new ErrorHttp(409, 'ya_empezada', 'La visita ya tiene trabajo anotado: no se mueve. Se puede cancelar.')
    if (v.estado === 'pendiente_validacion' || (v.estado === 'en_curso' && v.trabajada)) throw sinTrabajo()
    const { tecnicoId, era } = entrada
    if (entrada.programada === undefined && tecnicoId === undefined) throw new ErrorHttp(400, 'datos_invalidos', 'Falta la fecha o el técnico.')
    if (tecnicoId !== undefined && tecnicoId !== v.tecnicoId) {
      if (u.rol !== 'administrador') throw new ErrorHttp(403, 'solo_oficina', 'Solo la oficina cambia de técnico.')
    }
    const programada = entrada.programada === undefined ? undefined : new Date(entrada.programada)
    if (programada) exigirDia(ctx, s, programada)
    const nueva = await enAgenda(ctx, async (tx) => {
      const [x] = await tx.bd.select().from(visitas).where(eq(visitas.id, id))
      if (tecnicoId && tecnicoId !== x!.tecnicoId) await exigirTecnico(tx, tecnicoId)
      if (x!.estado !== 'programada' && !(x!.estado === 'en_curso' && !x!.trabajada)) throw sinTrabajo()
      // Vuelve a estar por empezar: lo que rellenó el monitoreo aquel día, y el «llegué» de entonces, no valen para otro.
      if (x!.estado === 'en_curso') await tx.bd.delete(hechosVisita).where(and(eq(hechosVisita.visitaId, id), inArray(hechosVisita.que, ['salgo', 'llegue'])))
      const c = await cargar(tx)
      // El técnico marcó que está allí, aunque aún no haya anotado nada.
      if (puestasDe(c.agenda).get(id)?.parada.estado === 'en_curso') throw sinTrabajo()
      const antes = visitaDe(x!), dia = programada ? diaLocal(programada, ZONA) : antes.dia, mismo = dia === antes.dia
      const tecnico = tecnicoId === undefined ? antes.tecnico : tecnicoId
      if (era && cambioDesde(antes, era)) {
        // Un reintento de un cambio de día o de técnico que ya se hizo no es un choque. Cualquier otra diferencia sí.
        const cambiaDia = era.dia !== undefined && era.dia !== dia, cambiaTecnico = tecnicoId !== undefined && era.tecnicoId !== undefined && era.tecnicoId !== tecnicoId
        if (!(cambiaDia || cambiaTecnico) || antes.dia !== dia || antes.tecnico !== tecnico) throw new ErrorHttp(409, 'cambio', 'La visita ya no es la que veías. Mira cómo quedó.')
        return x!
      }
      await escribirVisita(tx, c, id, {
        ...antes, dia, tecnico, orden: programada ? ordenDe(c.agenda, tecnico, programada, id) : antes.orden,
        dicho: mismo ? antes.dicho : null, confirmada: mismo ? antes.confirmada : null,
      })
      return (await tx.bd.update(visitas).set(SIN_EMPEZAR).where(eq(visitas.id, id)).returning())[0]!
    })
    await ctx.vivo.revisar()
    return resumenVisita(ctx, nueva, u.rol)
  },
  async cancelarVisita({ ctx, u, id, entrada }) {
    const v = await cargarVisita(ctx, id)
    exigirQueVaya(v, u)
    editable(v, u.rol)
    const nueva = await enAgenda(ctx, async (tx) => {
      const [x] = await tx.bd.update(visitas).set({ estado: 'cancelada', cancelada: ctx.ahora(), motivoCancelada: entrada.motivo })
        .where(and(eq(visitas.id, id), eq(visitas.estado, v.estado))).returning()
      if (!x) throw new ErrorHttp(409, 'bloqueada', 'La visita cambió mientras se cancelaba.')
      // Lo que la pidió vuelve a estar por atender. El aviso se queda sin visita.
      await enlazarSolicitudes(tx, id, [])
      return x
    })
    await ctx.vivo.revisar()
    return resumenVisita(ctx, nueva, u.rol)
  },
  async empezarVisita({ ctx, u, s, id: pedida, entrada }) {
    const cuando = horaDe(ctx, entrada?.cuando)
    let v = await dondeAnota(ctx, pedida, u)
    const { id } = v
    await admite(ctx, v, u)
    v = await asegurarFoto(ctx, v)
    let { lectura, respuestas, delInversor: puestas } = v
    if (!lectura) {
      const l = ctx.ahora().getTime() - cuando.getTime() > DE_AHORA_MS ? await lecturaDeEntonces(ctx, s.id, cuando) : await lecturaDe(ctx, s.id)
      if (l && !l.antigua) {
        lectura = l
        respuestas = { ...respuestas }
        puestas = []
        const p = await perfilVisita(ctx, v)
        for (const h of campos(hojaDe(ctx, { ...v, empezada: v.empezada ?? cuando }, []).plantilla, contextoDe(s.tipo, p))) {
          const x = delInversor(h, p, l)
          if (x === null || respuestas[h.clave] !== undefined) continue
          respuestas[h.clave] = x
          puestas.push(h.clave)
        }
      }
    }
    const nueva = await enAgenda(ctx, async (tx) => {
      const x = await guardar(tx, id, { ...empezada(ctx, v, cuando), tecnicoId: v.tecnicoId ?? u.id, lectura, respuestas, delInversor: puestas })
      // Retomarla no es volver a llegar. Si la agenda ya la tiene en marcha, no hay nada que añadir.
      const { agenda } = await cargar(tx), p = puestasDe(agenda).get(id)
      const suyos = agenda.hechos.filter((h) => h.visita === id), otroMas = u.rol === 'tecnico' && vanA(x).length > 1 && !suyos.some((h) => h.que === 'llegue' && h.tecnico === u.id)
      if ((p?.parada.estado !== 'en_curso' || otroMas) && !suyos.some((h) => h.que === 'termine')) await anotarHecho(tx, { id: randomUUID(), visitaId: id, tecnicoId: u.rol === 'tecnico' ? u.id : x.tecnicoId!, que: 'llegue', cuando, dijo: u.rol === 'tecnico' ? 'tecnico' : 'oficina' })
      return x
    })
    return detalleVisita(ctx, nueva, u.rol)
  },
  async prepararVisita({ ctx, u, id, entrada }) {
    // Cuánto tardará cuenta en la agenda.
    const nueva = await enAgenda(ctx, async ({ bd: tx }) => {
      // La fila queda tomada: las marcas de un teléfono que vuelve a tener señal llegan seguidas.
      const [v] = await tx.select().from(visitas).where(eq(visitas.id, id)).for('update')
      exigirQueVaya(v!, u)
      if (v!.estado === 'cerrada' || v!.estado === 'cancelada') throw new ErrorHttp(409, 'bloqueada', 'La visita ya está cerrada y no admite cambios.')
      let llevar = v!.llevar
      if (entrada.llevar || entrada.nuevos) {
        const lista = [...(await llevarDe({ ...ctx, bd: tx }, v!))!]
        for (const [clave, x] of Object.entries(entrada.llevar ?? {})) {
          const i = lista.findIndex((y) => y.id === clave)
          // Lo que ya no está (se quitó, o dejó de proponerse) no vuelve por una marca atrasada.
          if (i < 0) continue
          if (x.quitar) lista.splice(i, 1)
          else lista[i] = { ...lista[i]!, ...(x.listo !== undefined && { listo: x.listo }), ...(x.cantidad !== undefined && { cantidad: x.cantidad }) }
        }
        for (const n of entrada.nuevos ?? []) if (!lista.some((y) => y.id === n.id)) lista.push({ ...n, por: 'mano' })
        if (lista.length > 100) throw new ErrorHttp(400, 'datos_invalidos', 'Son demasiadas cosas para una visita.')
        llevar = lista
      }
      return (await tx.update(visitas).set({ llevar, ...(entrada.duracionMin !== undefined && { duracionMin: entrada.duracionMin }) }).where(eq(visitas.id, id)).returning())[0]!
    })
    return detalleVisita(ctx, nueva, u.rol)
  },
  async releerVisita({ ctx, u, s, id: pedida }) {
    const comprobar = (v: Visita) => {
      if (v.estado !== 'en_curso') throw new ErrorHttp(409, 'no_en_curso', 'Solo se vuelve a leer mientras la visita está en curso.')
      if (v.tecnicoId && v.tecnicoId !== u.id) throw new ErrorHttp(403, 'no_es_tu_visita', 'Solo la lee quien atiende la visita.')
    }
    const vista = await dondeAnota(ctx, pedida, u), { id } = vista
    comprobar(vista)
    const l = await lecturaDe(ctx, s.id)
    if (!l || l.antigua) throw new ErrorHttp(409, 'sin_lectura', 'Sin respuesta del inversor: no hay una lectura reciente.')
    const c = await contextos(ctx, s, await asegurarFoto(ctx, vista))
    const nueva = await ctx.bd.transaction(async (tx) => {
      const [v] = await tx.select().from(visitas).where(eq(visitas.id, id)).for('update')
      comprobar(v!)
      // La misma de antes (dos toques seguidos, o nada nuevo desde entonces) no se apunta dos veces.
      if (v!.lectura?.ts === l.ts) return v!
      const p = await perfilVisita({ ...ctx, bd: tx }, v!)
      const huecos = campos(v!.plantilla, contextoDe(s.tipo, p))
      // De una visita de antes de anotarlo: es del inversor lo que sigue como lo dejó su lectura.
      const suyas = new Set(v!.delInversor ?? huecos.filter((h) => v!.lectura && v!.respuestas[h.clave] === delInversor(h, p, v!.lectura)).map((h) => h.clave))
      const respuestas = { ...v!.respuestas }
      for (const h of huecos) {
        const x = delInversor(h, p, l)
        if (x === null || (respuestas[h.clave] !== undefined && !suyas.has(h.clave))) continue
        respuestas[h.clave] = x
        suyas.add(h.clave)
      }
      await ponerBorradores({ ...ctx, bd: tx }, v!, c, respuestas)
      const lecturasAnteriores = v!.lectura ? [...v!.lecturasAnteriores, v!.lectura] : v!.lecturasAnteriores
      return (await tx.update(visitas).set({ lectura: l, lecturasAnteriores, delInversor: [...suyas], respuestas }).where(eq(visitas.id, id)).returning())[0]!
    })
    return detalleVisita(ctx, nueva, u.rol)
  },
  async responder({ ctx, u, s, id: pedida, entrada }) {
    const vista = await dondeAnota(ctx, pedida, u), { id } = vista, cuando = horaDe(ctx, entrada.hecho)
    const c = await contextos(ctx, s, await asegurarFoto(ctx, vista))
    // La fila queda tomada mientras se mezcla: el autoguardado manda peticiones seguidas.
    const nueva = await ctx.bd.transaction(async (tx) => {
      const [v] = await tx.select().from(visitas).where(eq(visitas.id, id)).for('update')
      await admite({ ...ctx, bd: tx }, v!, u)
      const huecos = new Map(campos(v!.plantilla, c.amplio).map((h) => [h.clave, h]))
      const respuestas = { ...v!.respuestas }, respondidas = { ...v!.respondidas }
      for (const [k, valor] of Object.entries(entrada.respuestas)) {
        const nota = k.endsWith(':nota')
        const h = huecos.get(nota ? k.slice(0, -5) : k)
        // La clave va aparte: la app necesita saber cuál sacar del lote para mandar las demás.
        const rechazar = (codigo: string, texto: string) => new ErrorHttp(400, codigo, texto, [{ campo: k, texto }])
        if (!h) throw rechazar('campo_desconocido', `La visita no tiene el campo ${k}.`)
        const mal = nota ? (valor === null || typeof valor === 'string' ? null : 'es un texto') : error(h.campo, valor)
        if (mal) throw rechazar('respuesta_invalida', `${h.etiqueta}: ${mal}.`)
        // Una vieja que sale tarde de otro aparato no pisa la nueva.
        const previa = respondidas[k]
        if (previa && Date.parse(previa.cuando) > cuando.getTime()) continue
        respondidas[k] = { cuando: cuando.toISOString(), quien: u.id }
        if (valor === null) delete respuestas[k]
        else respuestas[k] = valor
      }
      await ponerBorradores({ ...ctx, bd: tx }, v!, c, respuestas)
      // Si el administrador corrige algo ya enviado, la salud calculada lo sigue.
      const saludCalculada = v!.estado === 'pendiente_validacion' ? calculoDe(c.perfil, respuestas) : v!.saludCalculada
      const trabajada = v!.trabajada || Object.keys(entrada.respuestas).length > 0
      const puestas = v!.delInversor?.filter((k) => !(k in entrada.respuestas)) ?? null
      return (await tx.update(visitas).set({ respuestas, respondidas, saludCalculada, trabajada, delInversor: puestas, ...enCurso(ctx, v!, cuando) }).where(eq(visitas.id, id)).returning())[0]!
    })
    return detalleVisita(ctx, nueva, u.rol)
  },
  async campoVisita({ ctx, u, id }) {
    const v = await dondeLee(ctx, id, u)
    if (u.rol === 'cliente' && v.estado !== 'cerrada') throw noExiste()
    return campoDe(ctx, v, u.rol)
  },
  async guardarCampo({ ctx, u, id: pedida, entrada }) {
    const vista = await dondeAnota(ctx, pedida, u), { id } = vista
    await asegurarFoto(ctx, vista)
    return ctx.bd.transaction(async (tx) => {
      const [v] = await tx.select().from(visitas).where(eq(visitas.id, id)).for('update')
      exigirQueVaya(v!, u)
      let bloqueo: ErrorHttp | null = null
      try { await admite({ ...ctx, bd: tx }, v!, u) } catch (e) { bloqueo = e as ErrorHttp }
      const { respuesta, escritas } = await mezclarCampo({ ...ctx, bd: tx }, id, u.id, entrada, bloqueo)
      // Mirar un paso no es haber hecho nada.
      if (escritas.some((k) => k !== 'paso')) await tx.update(visitas).set({ trabajada: true, ...enCurso(ctx, v!, horaDe(ctx, entrada.hecho)) }).where(eq(visitas.id, id))
      return respuesta
    })
  },
  async subirFoto({ ctx, u, s, id: pedida, req }) {
    const v = await dondeAnota(ctx, pedida, u), { id } = v
    const { datos, textos } = await leerSubida(req)
    const clienteId = textos.clienteId ? z.uuid().safeParse(textos.clienteId).data : null
    if (clienteId === undefined) throw new ErrorHttp(400, 'datos_invalidos', 'clienteId: se espera un UUID.')
    const repetida = async () => (clienteId ? (await ctx.bd.select().from(fotos).where(and(eq(fotos.visitaId, id), eq(fotos.clienteId, clienteId))))[0] : undefined)
    // Un reintento de la app: ya está guardada, aunque la visita se haya enviado entretanto.
    const previa = await repetida()
    if (previa) return fotoApi(previa)
    await admite(ctx, v, u)
    const tipo = (['antes', 'despues', 'danio', 'otro'] as const).find((t) => t === textos.tipo)
    if (!tipo) throw new ErrorHttp(400, 'tipo_de_foto', 'tipo: antes, despues, danio u otro.')
    let campo = textos.campo || null
    let hallazgoId: string | null = null
    if (campo?.startsWith('hallazgo:')) {
      const de = z.uuid().safeParse(campo.slice(9)).data
      const [h] = de ? await ctx.bd.select().from(hallazgos).where(and(eq(hallazgos.visitaId, id), eq(hallazgos.id, de))) : []
      // La foto de uno que se quitó mientras subía se queda en la visita, sin él.
      if (!h && !v.quitados.includes(de ?? '')) throw new ErrorHttp(400, 'campo_desconocido', 'Ese hallazgo no es de esta visita.')
      hallazgoId = h?.id ?? null
      if (!h) campo = null
    } else if (campo && !campos(v.plantilla, (await contextos(ctx, s, v)).amplio).some((h) => h.clave === campo)) {
      throw new ErrorHttp(400, 'campo_desconocido', `La visita no tiene el campo ${campo}.`)
    }
    await asegurarFoto(ctx, v)
    const guardada = await guardarFoto(ctx.config.datos, datos)
    const [f] = await ctx.bd.insert(fotos).values({
      visitaId: id, campo, hallazgoId, tipo, rotulo: (textos.rotulo ?? '').slice(0, 120), tomada: horaDe(ctx, textos.tomada), recibida: ctx.ahora(), clienteId, ...guardada,
    }).onConflictDoNothing().returning()
    if (!f) {
      // Dos a la vez: gana la primera y el archivo de sobra se borra.
      await rm(join(ctx.config.datos, 'fotos', guardada.archivo), { force: true })
      return fotoApi((await repetida())!)
    }
    await guardar(ctx, id, { ...empezada(ctx, v, horaDe(ctx, textos.tomada)), trabajada: true })
    return fotoApi(f)
  },
  async borrarFoto({ ctx, u, id }) {
    if (await quitarFotoPieza(ctx, u, id)) return null
    const [f] = await ctx.bd.select().from(fotos).innerJoin(visitas, eq(fotos.visitaId, visitas.id)).where(eq(fotos.id, id))
    // Repetido: ya no estaba. El acceso ya se comprobó con la visita que la tuvo.
    if (!f) return null
    exigirQueVaya(f.visitas, u)
    if (f.visitas.estado !== 'programada' && f.visitas.estado !== 'en_curso') throw new ErrorHttp(409, 'enviada', 'Solo se quita una foto con la visita en curso.')
    await ctx.bd.delete(fotos).where(eq(fotos.id, id))
    await ctx.bd.update(visitas).set({ quitados: sinRepetir(id) }).where(eq(visitas.id, f.visitas.id))
    await ctx.bd.delete(campoVisita).where(and(eq(campoVisita.visitaId, f.visitas.id), eq(campoVisita.clave, `marcas.${id}`)))
    await rm(join(ctx.config.datos, 'fotos', f.fotos.archivo), { force: true })
    return null
  },
  async anotarHallazgo({ ctx, u, id: pedida, entrada }) {
    let v = await dondeAnota(ctx, pedida, u)
    const { id } = v, { clienteId, equipoId } = entrada
    const repetido = async () => (clienteId ? (await ctx.bd.select().from(hallazgos).where(and(eq(hallazgos.visitaId, id), eq(hallazgos.clienteId, clienteId))))[0] : undefined)
    let h = await repetido()
    if (!h) {
      await admite(ctx, v, u)
      if (clienteId && v.quitados.includes(clienteId)) throw new ErrorHttp(409, 'quitado', 'Ese hallazgo ya se quitó.')
      if (equipoId && ![...(await perfilVisita(ctx, v)).equipos, ...(await perfilDe(ctx, v.sistemaId)).equipos].some((e) => e.id === equipoId)) {
        throw new ErrorHttp(400, 'equipo_ajeno', 'Ese equipo no es de este sistema.')
      }
      v = await asegurarFoto(ctx, v)
      // Su identificador es el que ya le puso el teléfono: así se corrige o se le ponen fotos sin esperar esta respuesta.
      ;[h] = await ctx.bd.insert(hallazgos).values({ ...entrada, ...(clienteId && { id: clienteId }), visitaId: id }).onConflictDoNothing().returning()
      h ??= await repetido() ?? (await ctx.bd.insert(hallazgos).values({ ...entrada, visitaId: id }).returning())[0]!
      await guardar(ctx, id, { trabajada: true })
    }
    return hallazgoApi(h, await fotosDe(ctx, id), u.rol)
  },
  async agregarCambio({ ctx, u, s, id: pedida, entrada }) {
    const { clienteId, ...cambio } = entrada
    const { equipos: hay } = await perfilDe(ctx, s.id)
    const { id } = await asegurarFoto(ctx, await dondeAnota(ctx, pedida, u))
    const nueva = await ctx.bd.transaction(async (tx) => {
      // Con la fila tomada, dos a la vez suman sus cambios en vez de pisarse.
      const [v] = await tx.select().from(visitas).where(eq(visitas.id, id)).for('update')
      if (clienteId && v!.cambios.some((c) => c.id === clienteId)) return v!
      await admite({ ...ctx, bd: tx }, v!, u)
      const salen = new Map<string, number>()
      for (const c of v!.cambios) if (c.equipoId) salen.set(c.equipoId, (salen.get(c.equipoId) ?? 0) + c.cantidad)
      const cambios = [...v!.cambios, { ...describir(cambio, hay, salen), id: clienteId ?? randomUUID() }]
      return (await tx.update(visitas).set({ cambios, trabajada: true, ...enCurso(ctx, v!) }).where(eq(visitas.id, id)).returning())[0]!
    })
    return detalleVisita(ctx, nueva, u.rol)
  },
  async quitarCambio({ ctx, u, id }) {
    const de = await visitaDelCambio(ctx, id)
    if (!de) {
      // Repetido: ya no estaba.
      const [tuvo] = await ctx.bd.select().from(visitas).where(sql`${visitas.quitados} ? ${id}`).limit(1)
      if (!tuvo) throw noExiste()
      return detalleVisita(ctx, tuvo, u.rol)
    }
    exigirQueVaya(de, u)
    const nueva = await ctx.bd.transaction(async (tx) => {
      const [v] = await tx.select().from(visitas).where(eq(visitas.id, de.id)).for('update')
      await admite({ ...ctx, bd: tx }, v!, u)
      return (await tx.update(visitas).set({ cambios: v!.cambios.filter((c) => c.id !== id), quitados: sinRepetir(id) }).where(eq(visitas.id, de.id)).returning())[0]!
    })
    return detalleVisita(ctx, nueva, u.rol)
  },
  async guardarCambios({ ctx, u, s, id: pedida, entrada }) {
    let v = await dondeAnota(ctx, pedida, u)
    const { id } = v
    await admite(ctx, v, u)
    v = await asegurarFoto(ctx, v)
    const { equipos: hay } = await perfilDe(ctx, s.id)
    const salen = new Map<string, number>()
    // Lo que no cambió conserva su identificador.
    const libres = [...v.cambios]
    const igual = (a: Api.EntradaCambioEquipo) => (b: Api.CambioEquipo) => a.accion === b.accion && a.equipoId === b.equipoId && a.catalogoId === b.catalogoId && a.cantidad === b.cantidad && a.serie === b.serie && (a.modelo ?? null) === (b.modelo ?? null) && (a.marca ?? null) === (b.marca ?? null)
    const cambios = entrada.map((c) => {
      const nuevo = describir(c, hay, salen)
      const i = libres.findIndex(igual(nuevo))
      return { ...nuevo, id: (i < 0 ? undefined : libres.splice(i, 1)[0]!.id) ?? randomUUID() }
    })
    const nueva = await guardar(ctx, id, { cambios, ...empezada(ctx, v), trabajada: v.trabajada || cambios.length > 0 })
    return detalleVisita(ctx, nueva, u.rol)
  },
  async enviarVisita({ ctx, u, s, id: pedida, entrada }) {
    const { termine } = entrada ?? {}
    if (termine && (termine.que !== 'termine' || termine.visita !== pedida)) throw new ErrorHttp(400, 'datos_invalidos', 'termine: es el «terminé» de esta visita.')
    let v = await dondeAnota(ctx, pedida, u)
    const { id } = v
    const terminado = async (tx: Ctx, x: Visita) => {
      const tecnicoId = u.rol === 'tecnico' ? u.id : termine?.tecnico ?? x.tecnicoId
      if (termine && tecnicoId) await anotarTermine(tx, x, { id: termine.id, tecnicoId, cuando: new Date(termine.cuando), resueltos: termine.resueltos!, nota: termine.nota ?? null, dijo: u.rol === 'tecnico' ? 'tecnico' : 'oficina' })
    }
    // El informe ya había llegado y se perdió la respuesta: queda lo que dice de cómo terminó, y se contesta igual.
    if (termine && v.enviada && v.estado !== 'cancelada') {
      await enAgenda(ctx, (tx) => terminado(tx, v))
      return detalleVisita(ctx, await cargarVisita(ctx, id), u.rol)
    }
    await admite(ctx, v, u)
    v = await asegurarFoto(ctx, v)
    const c = await contextos(ctx, s, v)
    // La que se empezó sin el formulario, o lo tuvo apagado a medias, se envía con lo de cualquier visita: nadie se queda sin poder mandar.
    const exigida = estuvoApagada(ctx, 'hoja', v.empezada ?? ctx.ahora()) ? sinHoja(v.plantilla) : v.plantilla
    const faltan = faltantes(exigida, c.exigido, v.respuestas, (await fotosDe(ctx, id)).map((f) => f.campo)).filter((f) => c.sigue(f.campo))
    // Quien ya no la lleva se fue de la casa: entra con lo que tenga, y se dice qué falta.
    if (faltan.length && !v.llego) throw new ErrorHttp(422, 'visita_incompleta', `Falta: ${faltan.map((f) => f.texto).join('; ')}`, faltan)
    await ponerBorradores(ctx, v, c, v.respuestas)
    const nueva = await enAgenda(ctx, async (tx) => {
      const x = await guardar(tx, id, { estado: 'pendiente_validacion', enviada: ctx.ahora(), trabajada: true, tecnicoId: v.tecnicoId ?? u.id, saludCalculada: calculoDe(c.perfil, v.respuestas), ...(v.llego && { llego: { ...v.llego, faltan: faltan.map((f) => f.texto) } }) })
      if (termine) await terminado(tx, x)
      else await terminar(tx, x, x.enviada!, undefined, u.rol === 'tecnico' ? u.id : x.tecnicoId)
      return x
    })
    return detalleVisita(ctx, nueva, u.rol)
  },
  async cerrarVisita({ ctx, u, s, id, entrada }) {
    let v = await cargarVisita(ctx, id)
    if (v.estado !== 'pendiente_validacion') throw new ErrorHttp(409, 'no_enviada', 'Solo se cierra una visita enviada y sin cerrar.')
    v = await asegurarFoto(ctx, v)
    const c = await contextos(ctx, s, v)
    const encontrados = await ctx.bd.select().from(hallazgos).where(eq(hallazgos.visitaId, id))
    if (entrada.salud !== propuestaDe(c.perfil, v, encontrados).salud && !entrada.motivo?.trim()) {
      throw new ErrorHttp(422, 'falta_motivo', 'Si cambias la salud calculada, explica por qué.')
    }
    const cerrada = ctx.ahora()

    // Cierre, orígenes resueltos y salud: o todo o nada.
    const nueva = await enAgenda(ctx, async (enTx) => {
      const tx = enTx.bd
      const resueltos = await terminar(enTx, v, v.enviada ?? cerrada, entrada.resueltos)
      const [x] = await tx.update(visitas)
        .set({
          estado: 'cerrada', cerrada, resumen: entrada.resumen, salud: entrada.salud, motivoAjuste: entrada.motivo,
          // Si iba por sí misma y no quedó resuelta, sigue por agendar: no hay solicitud ni aviso que lo recuerde.
          sinResolver: v.motivos.includes(`visita:${id}`) && !resueltos.includes(`visita:${id}`),
        })
        .where(and(eq(visitas.id, id), eq(visitas.estado, 'pendiente_validacion'))).returning()
      if (!x) throw new ErrorHttp(409, 'no_enviada', 'La visita ya se cerró.')
      // Las visitas enviadas antes de que la recomendación fuera un hallazgo. Lo que el administrador ya revisó no se toca.
      await ponerBorradores(enTx, x, c, x.respuestas, true)
      await darPorResueltos(enTx, v, resueltos)
      await tx.update(hallazgos).set({ estado: 'resuelto' }).where(and(eq(hallazgos.visitaId, id), eq(hallazgos.queda, 'aqui'), eq(hallazgos.estado, 'abierto')))
      // Lo que no se resolvió deja de estar en marcha: vuelve a esperar.
      await enlazarSolicitudes(enTx, id, [])
      const sustituidos = new Set<string>()
      for (const cambio of x.cambios) {
        const [sale] = cambio.equipoId ? await tx.select({ tipo: equipos.tipo }).from(equipos).where(eq(equipos.id, cambio.equipoId)) : []
        if (sale) sustituidos.add(sale.tipo)
      }
      const [hizo] = x.tecnicoId ? await tx.select({ nombre: usuarios.nombre }).from(usuarios).where(eq(usuarios.id, x.tecnicoId)) : []
      await aplicarCambios(enTx, s, x, hizo?.nombre ?? null)
      // Quien hizo la puesta en marcha es quien instaló lo que no diga otra cosa.
      if (x.tipo === 'puesta_en_marcha' && hizo) {
        await tx.update(equipos).set({ instaladoPor: hizo.nombre }).where(and(eq(equipos.sistemaId, s.id), isNull(equipos.instaladoPor), isNull(equipos.retirado)))
      }
      await cerrarAvisosDe(enTx, s, sustituidos)
      // Lo averiado se arregló cambiándolo.
      if (sustituidos.size) await ponerAveria(enTx, s.id, null)
      // El calendario se cuenta desde el último mantenimiento hecho. Una visita sin él ni lo mueve ni propone otra.
      const iba = deTipo(v.motivos, 'mantenimiento').length > 0
      const hecho = deTipo(resueltos, 'mantenimiento').length > 0 || (!iba && v.tipo !== 'correctiva' && (resueltos.length > 0 || !v.motivos.length))
      const tipo = v.tipo === 'puesta_en_marcha' ? v.tipo : hecho ? 'preventiva' : 'correctiva'
      const [anotada] = await tx.update(visitas).set({ tipo, proxima: hecho ? sumarMeses(diaLocal(cerrada, s.zonaHoraria), mesesDe(v.respuestas.proxima_visita)) : null }).where(eq(visitas.id, id)).returning()
      const [como] = await tx.select().from(sistemas).where(eq(sistemas.id, s.id))
      await calcularSalud(enTx, como!)
      return anotada!
    })
    if (nueva.cambios.length) {
      await revisarVencimientos(ctx, s.id)
      await fijarInversorDelLink(ctx, s.id)
      await revisarPlanta(ctx, s.id)
      await revisarEquipoDetectado(ctx, s.id)
    }
    await emitirSituacion(ctx, s.id)
    await ctx.vivo.revisar()
    return detalleVisita(ctx, nueva, u.rol)
  },
}
