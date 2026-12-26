import { and, asc, eq, inArray, isNotNull, ne } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { alertas, asignaciones, fotos, hallazgos, solicitudes, visitas } from '../bd/esquema.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import { campos, error, faltantes, PLANTILLA, sugeridos } from '../dominio/visita.ts'
import { diaLocal, inicioDia, sumarMeses } from '../dominio/tiempo.ts'
import { perfilDe } from '../consultas/equipos.ts'
import { calcularSalud } from '../consultas/salud.ts'
import { sistemasDe, type Sistema } from '../consultas/sistemas.ts'
import { lecturaDe } from '../consultas/vivo.ts'
import { calculoDe, contextoDe, detalleVisita, fotoApi, fotosDe, hallazgoApi, resumenVisita, type Visita } from '../consultas/visitas.ts'
import { guardarFoto } from '../fotos.ts'
import type { Manejadores } from './tipos.ts'

export async function cargarVisita(ctx: Ctx, id: string): Promise<Visita> {
  const [v] = await ctx.bd.select().from(visitas).where(eq(visitas.id, id))
  if (!v) throw noExiste()
  return v
}

/** Cerrada no se toca. Enviada, solo el administrador mientras la valida. */
function editable(v: Visita, rol: Api.Rol) {
  if (v.estado === 'cerrada' || v.estado === 'cancelada') throw new ErrorHttp(409, 'bloqueada', 'La visita ya está cerrada y no admite cambios.')
  if (v.estado === 'pendiente_validacion' && rol !== 'administrador') throw new ErrorHttp(409, 'enviada', 'Ya se envió: espera la validación.')
}

const enCurso = (v: Visita) => (v.estado === 'programada' ? 'en_curso' : v.estado)

/** Nace sabiendo el porqué: de la alerta, la solicitud o el hallazgo que la originó. */
export async function programarVisita(
  ctx: Ctx, s: Sistema, e: { tipo: Api.VisitaResumen['tipo']; programada: Date; motivo?: string; alertaId?: string; solicitudId?: string; hallazgoId?: string; tecnicoId?: string },
): Promise<Visita> {
  const ajeno = () => new ErrorHttp(400, 'origen_ajeno', 'Ese origen no es de este sistema.')
  let { motivo, alertaId } = e
  if (e.solicitudId) {
    const [x] = await ctx.bd.select().from(solicitudes).where(and(eq(solicitudes.id, e.solicitudId), eq(solicitudes.sistemaId, s.id)))
    if (!x) throw ajeno()
    alertaId ??= x.alertaId ?? undefined
    motivo ||= x.detalle || `Solicitud de ${x.tipo}`
  }
  if (alertaId) {
    const [a] = await ctx.bd.select().from(alertas).where(and(eq(alertas.id, alertaId), eq(alertas.sistemaId, s.id)))
    if (!a) throw ajeno()
    motivo ||= a.titulo
  }
  if (e.hallazgoId) {
    const [h] = await ctx.bd.select({ titulo: hallazgos.titulo }).from(hallazgos).innerJoin(visitas, eq(hallazgos.visitaId, visitas.id))
      .where(and(eq(hallazgos.id, e.hallazgoId), eq(visitas.sistemaId, s.id)))
    if (!h) throw ajeno()
    motivo ||= h.titulo
  }
  const [asignado] = e.tecnicoId ? [] : await ctx.bd.select().from(asignaciones).where(eq(asignaciones.sistemaId, s.id)).limit(1)
  return ctx.bd.transaction(async (tx) => {
    const [v] = await tx.insert(visitas).values({
      sistemaId: s.id, tipo: e.tipo, estado: 'programada', programada: e.programada, tecnicoId: e.tecnicoId ?? asignado?.tecnicoId ?? null,
      plantilla: PLANTILLA, motivo: motivo ?? null, alertaId: alertaId ?? null, solicitudId: e.solicitudId ?? null, hallazgoId: e.hallazgoId ?? null,
    }).returning()
    if (e.solicitudId) await tx.update(solicitudes).set({ estado: 'en_proceso' }).where(eq(solicitudes.id, e.solicitudId))
    return v!
  })
}

const guardar = async (ctx: Ctx, id: string, cambios: Partial<typeof visitas.$inferInsert>) =>
  (await ctx.bd.update(visitas).set(cambios).where(eq(visitas.id, id)).returning())[0]!

export const visitasRutas: Manejadores<
  'visitas' | 'crearVisita' | 'visita' | 'pendientes' | 'empezarVisita' | 'responder' | 'subirFoto' | 'anotarHallazgo' | 'enviarVisita' | 'cerrarVisita'
> = {
  async visitas({ ctx, u, s }) {
    const todas = await ctx.bd.select().from(visitas).where(eq(visitas.sistemaId, s.id)).orderBy(asc(visitas.programada))
    // El cliente ve las cerradas y solo la próxima programada.
    const proxima = todas.find((v) => v.estado === 'programada')
    const visibles = u.rol === 'cliente' ? todas.filter((v) => v.estado === 'cerrada' || v === proxima) : todas
    const lista = []
    for (const v of visibles.reverse()) lista.push(await resumenVisita(ctx, v))
    return u.rol === 'cliente' ? lista.map((v) => (v.estado === 'cerrada' ? v : { ...v, salud: null, resumen: null, avance: 0, portada: null })) : lista
  },
  async crearVisita({ ctx, u, s, entrada }) {
    const v = await programarVisita(ctx, s, { ...entrada, programada: new Date(entrada.programada), tecnicoId: u.rol === 'tecnico' ? u.id : undefined })
    return resumenVisita(ctx, v)
  },
  async visita({ ctx, u, id }) {
    const v = await cargarVisita(ctx, id)
    if (u.rol === 'cliente' && v.estado !== 'cerrada') throw noExiste()
    return detalleVisita(ctx, v, u.rol)
  },
  async pendientes({ ctx, u }) {
    const mios = (await sistemasDe(ctx, u)).map((s) => s.id)
    if (!mios.length) return []
    const estados = u.rol === 'administrador' ? ['programada', 'en_curso', 'pendiente_validacion'] as const : ['programada', 'en_curso'] as const
    const filas = await ctx.bd.select().from(visitas).where(and(inArray(visitas.sistemaId, mios), inArray(visitas.estado, [...estados]))).orderBy(asc(visitas.programada))
    const lista = []
    for (const v of filas) if (u.rol === 'administrador' || !v.tecnicoId || v.tecnicoId === u.id) lista.push(await resumenVisita(ctx, v))
    return lista
  },
  async empezarVisita({ ctx, u, s, id }) {
    const v = await cargarVisita(ctx, id)
    editable(v, u.rol)
    let { lectura, respuestas } = v
    if (!lectura) {
      const l = await lecturaDe(ctx, s.id)
      if (l && !l.antigua) {
        lectura = l
        respuestas = { ...respuestas }
        const p = await perfilDe(ctx, s.id)
        const baterias = p.equipos.filter((e) => e.tipo === 'bateria').length
        for (const h of campos(v.plantilla, contextoDe(s.tipo, p))) {
          // Con varias baterías una sola lectura no dice cuál es cuál.
          if (h.campo.tipo !== 'medicion_inversor' || !h.campo.metrica || (h.campo.repetirPor && baterias > 1)) continue
          const x = l.valores[h.campo.metrica]
          if (typeof x === 'number' && respuestas[h.clave] === undefined) respuestas[h.clave] = h.campo.unidad === 'kW' ? Math.round(x / 10) / 100 : x
        }
      }
    }
    const nueva = await guardar(ctx, id, { estado: enCurso(v), tecnicoId: v.tecnicoId ?? u.id, lectura, respuestas })
    return detalleVisita(ctx, nueva, u.rol)
  },
  async responder({ ctx, u, s, id, entrada }) {
    const contexto = contextoDe(s.tipo, await perfilDe(ctx, s.id))
    // La fila queda tomada mientras se mezcla: el autoguardado manda peticiones seguidas.
    const nueva = await ctx.bd.transaction(async (tx) => {
      const [v] = await tx.select().from(visitas).where(eq(visitas.id, id)).for('update')
      editable(v!, u.rol)
      const huecos = new Map(campos(v!.plantilla, contexto).map((h) => [h.clave, h]))
      const respuestas = { ...v!.respuestas }
      for (const [k, valor] of Object.entries(entrada.respuestas)) {
        const nota = k.endsWith(':nota')
        const h = huecos.get(nota ? k.slice(0, -5) : k)
        if (!h) throw new ErrorHttp(400, 'campo_desconocido', `La visita no tiene el campo ${k}.`)
        const mal = nota ? (valor === null || typeof valor === 'string' ? null : 'es un texto') : error(h.campo, valor)
        if (mal) throw new ErrorHttp(400, 'respuesta_invalida', `${h.etiqueta}: ${mal}.`)
        if (valor === null) delete respuestas[k]
        else respuestas[k] = valor
      }
      const piden = sugeridos(v!.plantilla, contexto, respuestas)
      const hay = await tx.select().from(hallazgos).where(and(eq(hallazgos.visitaId, id), isNotNull(hallazgos.campo)))
      // Los borradores siguen a las respuestas: si la respuesta se corrige, el borrador se va.
      for (const h of hay) if (h.estado === 'abierto' && !piden.some((p) => p.campo === h.campo)) await tx.delete(hallazgos).where(eq(hallazgos.id, h.id))
      const nuevos = piden.filter((p) => !hay.some((h) => h.campo === p.campo))
      if (nuevos.length) await tx.insert(hallazgos).values(nuevos.map((p) => ({ ...p, visitaId: id })))
      return (await tx.update(visitas).set({ respuestas, estado: enCurso(v!) }).where(eq(visitas.id, id)).returning())[0]!
    })
    return detalleVisita(ctx, nueva, u.rol)
  },
  async subirFoto({ ctx, u, s, id, req }) {
    const v = await cargarVisita(ctx, id)
    editable(v, u.rol)
    if (!req.isMultipart()) throw new ErrorHttp(400, 'sin_archivo', 'Se espera multipart con un archivo.')
    const textos: Record<string, string> = {}
    let datos: Buffer | undefined
    for await (const parte of req.parts()) {
      if (parte.type === 'file') {
        if (datos) throw new ErrorHttp(400, 'un_archivo', 'Una foto por petición.')
        datos = await parte.toBuffer()
      } else textos[parte.fieldname] = String(parte.value)
    }
    if (!datos) throw new ErrorHttp(400, 'sin_archivo', 'Falta el archivo.')
    const tipo = (['antes', 'despues', 'danio', 'otro'] as const).find((t) => t === textos.tipo)
    if (!tipo) throw new ErrorHttp(400, 'tipo_de_foto', 'tipo: antes, despues, danio u otro.')
    const campo = textos.campo || null
    let hallazgoId: string | null = null
    if (campo?.startsWith('hallazgo:')) {
      const [h] = await ctx.bd.select().from(hallazgos).where(and(eq(hallazgos.visitaId, id), eq(hallazgos.id, campo.slice(9))))
      if (!h) throw new ErrorHttp(400, 'campo_desconocido', 'Ese hallazgo no es de esta visita.')
      hallazgoId = h.id
    } else if (campo && !campos(v.plantilla, contextoDe(s.tipo, await perfilDe(ctx, s.id))).some((h) => h.clave === campo)) {
      throw new ErrorHttp(400, 'campo_desconocido', `La visita no tiene el campo ${campo}.`)
    }
    const guardada = await guardarFoto(ctx.config.datos, datos)
    const [f] = await ctx.bd.insert(fotos).values({
      visitaId: id, campo, hallazgoId, tipo, rotulo: (textos.rotulo ?? '').slice(0, 120), tomada: ctx.ahora(), ...guardada,
    }).returning()
    if (v.estado === 'programada') await guardar(ctx, id, { estado: 'en_curso' })
    return fotoApi(f!)
  },
  async anotarHallazgo({ ctx, u, id, entrada }) {
    const v = await cargarVisita(ctx, id)
    editable(v, u.rol)
    const [h] = await ctx.bd.insert(hallazgos).values({ ...entrada, visitaId: id }).returning()
    return hallazgoApi(h!, [])
  },
  async enviarVisita({ ctx, u, s, id }) {
    const v = await cargarVisita(ctx, id)
    editable(v, u.rol)
    const p = await perfilDe(ctx, s.id)
    const faltan = faltantes(v.plantilla, contextoDe(s.tipo, p), v.respuestas, (await fotosDe(ctx, id)).map((f) => f.campo))
    if (faltan.length) throw new ErrorHttp(422, 'visita_incompleta', `Falta: ${faltan.map((f) => f.texto).join('; ')}`, faltan)
    const calculo = calculoDe(p, v.respuestas)
    const nueva = await guardar(ctx, id, { estado: 'pendiente_validacion', saludCalculada: calculo })
    return detalleVisita(ctx, nueva, u.rol)
  },
  async cerrarVisita({ ctx, u, s, id, entrada }) {
    const v = await cargarVisita(ctx, id)
    if (v.estado !== 'pendiente_validacion') throw new ErrorHttp(409, 'no_enviada', 'Solo se cierra una visita enviada y sin cerrar.')
    if (entrada.salud !== (v.saludCalculada?.puntaje ?? null) && !entrada.motivo?.trim()) {
      throw new ErrorHttp(422, 'falta_motivo', 'Si cambias la salud calculada, explica por qué.')
    }
    const meses = parseInt(String(v.respuestas.proxima_visita ?? ''), 10) || 6
    const cerrada = ctx.ahora()
    const proxima = sumarMeses(diaLocal(cerrada, s.zonaHoraria), meses)

    // Cierre, origen resuelto, próxima visita y salud: o todo o nada.
    const nueva = await ctx.bd.transaction(async (tx) => {
      const [x] = await tx.update(visitas)
        .set({ estado: 'cerrada', cerrada, resumen: entrada.resumen, salud: entrada.salud, motivoAjuste: entrada.motivo, proxima })
        .where(and(eq(visitas.id, id), eq(visitas.estado, 'pendiente_validacion'))).returning()
      if (!x) throw new ErrorHttp(409, 'no_enviada', 'La visita ya se cerró.')
      if (v.solicitudId) await tx.update(solicitudes).set({ estado: 'cerrada' }).where(eq(solicitudes.id, v.solicitudId))
      if (v.hallazgoId) await tx.update(hallazgos).set({ estado: 'resuelto' }).where(eq(hallazgos.id, v.hallazgoId))
      const [pendiente] = await tx.select().from(visitas)
        .where(and(eq(visitas.sistemaId, s.id), eq(visitas.tipo, 'preventiva'), eq(visitas.estado, 'programada'), ne(visitas.id, id))).limit(1)
      const programada = new Date(inicioDia(proxima, s.zonaHoraria).getTime() + 9 * 3_600_000)
      if (!pendiente) {
        await tx.insert(visitas).values({ sistemaId: s.id, tipo: 'preventiva', estado: 'programada', programada, tecnicoId: v.tecnicoId, plantilla: PLANTILLA, motivo: 'Mantenimiento periódico' })
      } else if (v.tipo === 'preventiva') await tx.update(visitas).set({ programada }).where(eq(visitas.id, pendiente.id))
      await calcularSalud({ ...ctx, bd: tx }, s)
      return x
    })
    return detalleVisita(ctx, nueva, u.rol)
  },
}
