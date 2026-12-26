import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { and, asc, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm'
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import { equipo as delCatalogo } from '@electsun/catalogo'
import type { Api } from '@electsun/contratos'
import { campos, error, faltantes, PLANTILLA, sugeridos, type Hueco } from '@electsun/contratos/visita'
import { alertas, asignaciones, equipos, fotos, hallazgos, sistemas, solicitudes, strings, visitas } from '../bd/esquema.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import { diaLocal, inicioDia, sumarMeses } from '../dominio/tiempo.ts'
import { perfilDe, revisarVencimientos, type Equipo, type Perfil } from '../consultas/equipos.ts'
import { calcularSalud } from '../consultas/salud.ts'
import { sistemasDe, type Sistema } from '../consultas/sistemas.ts'
import { lecturaDe } from '../consultas/vivo.ts'
import { emitirSituacion, situacionDe } from '../consultas/situacion.ts'
import { calculoDe, contextoDe, detalleVisita, fotoApi, fotosDe, hallazgoApi, propuestaDe, resumenVisita, type Visita } from '../consultas/visitas.ts'
import { RUIDO_W } from '../dominio/situacion.ts'
import { guardarFoto } from '../fotos.ts'
import { filaEquipo, TIPO_EQUIPO } from './sistemas.ts'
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
  // Una correctiva sin más datos nace sabiendo lo que pasa ahora.
  if (!motivo && !alertaId && e.tipo === 'correctiva') {
    const ahora = s.averia ? null : await situacionDe(ctx, s)
    if (s.averia) motivo = s.averia.motivo
    else if (ahora!.tono === 'urgente' || ahora!.tono === 'aviso') { motivo = ahora!.fraseCampo; alertaId = ahora!.alertaId ?? undefined }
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

/** Solo avanza lo que aún no había empezado: quien leyó la visita antes de que se enviara no la devuelve atrás. */
const empezada = sql<Visita['estado']>`case when ${visitas.estado} = 'programada' then 'en_curso' else ${visitas.estado} end`

const guardar = async (ctx: Ctx, id: string, cambios: PgUpdateSetSource<typeof visitas>) =>
  (await ctx.bd.update(visitas).set(cambios).where(eq(visitas.id, id)).returning())[0]!

/** Comprueba un cambio contra lo que hay instalado y lo deja descrito. `salen` suma cuánto se quita de cada equipo. */
function describir(c: Api.EntradaCambioEquipo, hay: Equipo[], salen: Map<string, number>): Api.CambioEquipo {
  const mal = (texto: string) => new ErrorHttp(400, 'cambio_invalido', texto)
  const sale = c.accion === 'agregado' ? undefined : hay.find((e) => e.id === c.equipoId)
  if (c.accion !== 'agregado' && !sale) throw mal('Ese equipo no está en el sistema.')
  const entra = c.accion === 'retirado' ? undefined : delCatalogo(c.catalogoId ?? '')
  if (c.accion !== 'retirado' && !entra) throw mal('El equipo que entra no está en el catálogo.')
  if (sale && entra && TIPO_EQUIPO[entra.type] !== sale.tipo) throw mal('Se reemplaza por un equipo del mismo tipo.')
  if (sale) {
    const n = (salen.get(sale.id) ?? 0) + c.cantidad
    if (n > sale.cantidad) throw mal(`Solo hay ${sale.cantidad} de ${sale.marca} ${sale.modelo}.`)
    salen.set(sale.id, n)
  }
  const cuantos = c.cantidad > 1 ? `${c.cantidad} × ` : ''
  const viejo = sale && `${sale.marca} ${sale.modelo}`, nuevo = entra && `${entra.brand} ${entra.modelSeries}`
  return {
    ...c, equipoId: sale?.id ?? null, catalogoId: entra?.id ?? null,
    descripcion: c.accion === 'agregado' ? `Agregado: ${cuantos}${nuevo}` : c.accion === 'retirado' ? `Retirado: ${cuantos}${viejo}` : `Reemplazado: ${cuantos}${viejo} → ${nuevo}`,
  }
}

/** El perfil queda como quedó la casa. Lo que sale se conserva para el historial. */
async function aplicarCambios(tx: Ctx, s: Sistema, v: Visita): Promise<void> {
  const ahora = tx.ahora()
  let orden = 100
  for (const c of v.cambios) {
    const [sale] = c.equipoId ? await tx.bd.select().from(equipos).where(and(eq(equipos.id, c.equipoId), eq(equipos.sistemaId, s.id), isNull(equipos.retirado))) : []
    if (c.equipoId && (!sale || sale.cantidad < c.cantidad)) throw new ErrorHttp(409, 'equipo_cambiado', `El equipo cambió después de anotarlo: ${c.descripcion}`)
    let entra: string | undefined
    if (c.catalogoId) {
      const fila = filaEquipo(s.id, { catalogoId: c.catalogoId, cantidad: c.cantidad, serie: c.serie, instalado: diaLocal(ahora, s.zonaHoraria), garantias: c.garantias }, sale?.orden ?? ++orden)
      await tx.bd.insert(equipos).values({ ...fila, notas: c.nota })
      entra = fila.id
    }
    if (!sale) continue
    if (c.cantidad < sale.cantidad) {
      await tx.bd.update(equipos).set({ cantidad: sale.cantidad - c.cantidad }).where(eq(equipos.id, sale.id))
      await tx.bd.insert(equipos).values({ ...sale, id: randomUUID(), cantidad: c.cantidad, serie: null, retirado: ahora, notas: c.nota })
    } else {
      await tx.bd.update(equipos).set({ retirado: ahora, notas: c.nota ?? sale.notas }).where(eq(equipos.id, sale.id))
      // Los strings pasan al panel nuevo; sin relevo, se quitan.
      if (entra) await tx.bd.update(strings).set({ panelId: entra }).where(eq(strings.panelId, sale.id))
      else await tx.bd.delete(strings).where(eq(strings.panelId, sale.id))
    }
  }
}

/**
 * La visita resuelve el aviso que la originó, y lo de un equipo que ya no está se va con él.
 * Lo que el inversor siga diciendo vuelve solo: el Link lo repite cada minuto.
 */
async function cerrarAvisos(tx: Ctx, s: Sistema, v: Visita, sustituidos: Set<string>): Promise<void> {
  const abiertas = await tx.bd.select().from(alertas).where(and(eq(alertas.sistemaId, s.id), isNull(alertas.hasta)))
  const clases = new Set([...sustituidos].map((t) => (t === 'inversor' ? 'equipo' : t)))
  for (const a of abiertas) {
    if ((a.id === v.alertaId && a.clase !== 'garantia') || clases.has(a.clase)) await tx.bd.update(alertas).set({ hasta: tx.ahora() }).where(eq(alertas.id, a.id))
  }
}

export const visitasRutas: Manejadores<
  'visitas' | 'crearVisita' | 'visita' | 'pendientes' | 'empezarVisita' | 'responder' | 'subirFoto' | 'borrarFoto' | 'anotarHallazgo' | 'guardarCambios' | 'enviarVisita' | 'cerrarVisita'
> = {
  async visitas({ ctx, u, s }) {
    const todas = await ctx.bd.select().from(visitas).where(eq(visitas.sistemaId, s.id)).orderBy(asc(visitas.programada))
    // El cliente ve las cerradas y solo la próxima programada.
    const proxima = todas.find((v) => v.estado === 'programada')
    const visibles = u.rol === 'cliente' ? todas.filter((v) => v.estado === 'cerrada' || v === proxima) : todas
    const lista = []
    for (const v of visibles.reverse()) lista.push(await resumenVisita(ctx, v, u.rol))
    return u.rol === 'cliente' ? lista.map((v) => (v.estado === 'cerrada' ? v : { ...v, salud: null, resumen: null, avance: 0, portada: null })) : lista
  },
  async crearVisita({ ctx, u, s, entrada }) {
    const v = await programarVisita(ctx, s, { ...entrada, programada: new Date(entrada.programada), tecnicoId: u.rol === 'tecnico' ? u.id : undefined })
    return resumenVisita(ctx, v, u.rol)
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
    for (const v of filas) if (u.rol === 'administrador' || !v.tecnicoId || v.tecnicoId === u.id) lista.push(await resumenVisita(ctx, v, u.rol))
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
        for (const h of campos(v.plantilla, contextoDe(s.tipo, p))) {
          const x = l.valores[medidaDe(h, p, l.valores) ?? '']
          if (typeof x !== 'number' || respuestas[h.clave] !== undefined) continue
          respuestas[h.clave] = h.campo.unidad === 'kW' ? Math.round(x / 10) / 100 : Math.round(x * 100) / 100
        }
      }
    }
    const nueva = await guardar(ctx, id, { estado: empezada, tecnicoId: v.tecnicoId ?? u.id, lectura, respuestas })
    return detalleVisita(ctx, nueva, u.rol)
  },
  async responder({ ctx, u, s, id, entrada }) {
    const p = await perfilDe(ctx, s.id)
    const contexto = contextoDe(s.tipo, p)
    // La fila queda tomada mientras se mezcla: el autoguardado manda peticiones seguidas.
    const nueva = await ctx.bd.transaction(async (tx) => {
      const [v] = await tx.select().from(visitas).where(eq(visitas.id, id)).for('update')
      editable(v!, u.rol)
      const huecos = new Map(campos(v!.plantilla, contexto).map((h) => [h.clave, h]))
      const respuestas = { ...v!.respuestas }
      for (const [k, valor] of Object.entries(entrada.respuestas)) {
        const nota = k.endsWith(':nota')
        const h = huecos.get(nota ? k.slice(0, -5) : k)
        // La clave va aparte: la app necesita saber cuál sacar del lote para mandar las demás.
        const rechazar = (codigo: string, texto: string) => new ErrorHttp(400, codigo, texto, [{ campo: k, texto }])
        if (!h) throw rechazar('campo_desconocido', `La visita no tiene el campo ${k}.`)
        const mal = nota ? (valor === null || typeof valor === 'string' ? null : 'es un texto') : error(h.campo, valor)
        if (mal) throw rechazar('respuesta_invalida', `${h.etiqueta}: ${mal}.`)
        if (valor === null) delete respuestas[k]
        else respuestas[k] = valor
      }
      const piden = sugeridos(v!.plantilla, contexto, respuestas)
      const hay = await tx.select().from(hallazgos).where(and(eq(hallazgos.visitaId, id), isNotNull(hallazgos.campo)))
      // Los borradores siguen a las respuestas: si la respuesta se corrige, el borrador se va.
      for (const h of hay) if (h.estado === 'abierto' && !piden.some((p) => p.campo === h.campo)) await tx.delete(hallazgos).where(eq(hallazgos.id, h.id))
      const nuevos = piden.filter((p) => !hay.some((h) => h.campo === p.campo))
      if (nuevos.length) await tx.insert(hallazgos).values(nuevos.map((p) => ({ ...p, visitaId: id })))
      // Si el administrador corrige algo ya enviado, la salud calculada lo sigue.
      const saludCalculada = v!.estado === 'pendiente_validacion' ? calculoDe(p, respuestas) : v!.saludCalculada
      return (await tx.update(visitas).set({ respuestas, saludCalculada, estado: enCurso(v!) }).where(eq(visitas.id, id)).returning())[0]!
    })
    return detalleVisita(ctx, nueva, u.rol)
  },
  async subirFoto({ ctx, u, s, id, req }) {
    const v = await cargarVisita(ctx, id)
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
    const clienteId = textos.clienteId ? z.uuid().safeParse(textos.clienteId).data : null
    if (clienteId === undefined) throw new ErrorHttp(400, 'datos_invalidos', 'clienteId: se espera un UUID.')
    const repetida = async () => (clienteId ? (await ctx.bd.select().from(fotos).where(and(eq(fotos.visitaId, id), eq(fotos.clienteId, clienteId))))[0] : undefined)
    // Un reintento de la app: ya está guardada, aunque la visita se haya enviado entretanto.
    const previa = await repetida()
    if (previa) return fotoApi(previa)
    editable(v, u.rol)
    const tipo = (['antes', 'despues', 'danio', 'otro'] as const).find((t) => t === textos.tipo)
    if (!tipo) throw new ErrorHttp(400, 'tipo_de_foto', 'tipo: antes, despues, danio u otro.')
    const campo = textos.campo || null
    let hallazgoId: string | null = null
    if (campo?.startsWith('hallazgo:')) {
      const de = z.uuid().safeParse(campo.slice(9)).data
      const [h] = de ? await ctx.bd.select().from(hallazgos).where(and(eq(hallazgos.visitaId, id), eq(hallazgos.id, de))) : []
      if (!h) throw new ErrorHttp(400, 'campo_desconocido', 'Ese hallazgo no es de esta visita.')
      hallazgoId = h.id
    } else if (campo && !campos(v.plantilla, contextoDe(s.tipo, await perfilDe(ctx, s.id))).some((h) => h.clave === campo)) {
      throw new ErrorHttp(400, 'campo_desconocido', `La visita no tiene el campo ${campo}.`)
    }
    const guardada = await guardarFoto(ctx.config.datos, datos)
    const [f] = await ctx.bd.insert(fotos).values({
      visitaId: id, campo, hallazgoId, tipo, rotulo: (textos.rotulo ?? '').slice(0, 120), tomada: ctx.ahora(), clienteId, ...guardada,
    }).onConflictDoNothing().returning()
    if (!f) {
      // Dos a la vez: gana la primera y el archivo de sobra se borra.
      await rm(join(ctx.config.datos, 'fotos', guardada.archivo), { force: true })
      return fotoApi((await repetida())!)
    }
    await guardar(ctx, id, { estado: empezada })
    return fotoApi(f)
  },
  async borrarFoto({ ctx, id }) {
    const [f] = await ctx.bd.select().from(fotos).innerJoin(visitas, eq(fotos.visitaId, visitas.id)).where(eq(fotos.id, id))
    if (!f) throw noExiste()
    if (f.visitas.estado !== 'programada' && f.visitas.estado !== 'en_curso') throw new ErrorHttp(409, 'enviada', 'Solo se quita una foto con la visita en curso.')
    await ctx.bd.delete(fotos).where(eq(fotos.id, id))
    await rm(join(ctx.config.datos, 'fotos', f.fotos.archivo), { force: true })
    return null
  },
  async anotarHallazgo({ ctx, u, id, entrada }) {
    const v = await cargarVisita(ctx, id)
    const { clienteId } = entrada
    const repetido = async () => (clienteId ? (await ctx.bd.select().from(hallazgos).where(and(eq(hallazgos.visitaId, id), eq(hallazgos.clienteId, clienteId))))[0] : undefined)
    let h = await repetido()
    if (!h) {
      editable(v, u.rol)
      ;[h] = await ctx.bd.insert(hallazgos).values({ ...entrada, visitaId: id }).onConflictDoNothing().returning()
      h ??= (await repetido())!
    }
    return hallazgoApi(h, await fotosDe(ctx, id))
  },
  async guardarCambios({ ctx, u, s, id, entrada }) {
    const v = await cargarVisita(ctx, id)
    editable(v, u.rol)
    const { equipos: hay } = await perfilDe(ctx, s.id)
    const salen = new Map<string, number>()
    const nueva = await guardar(ctx, id, { cambios: entrada.map((c) => describir(c, hay, salen)), estado: empezada })
    return detalleVisita(ctx, nueva, u.rol)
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
    if (entrada.salud !== propuestaDe(await perfilDe(ctx, s.id), v).salud && !entrada.motivo?.trim()) {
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
      const enTx = { ...ctx, bd: tx }
      const sustituidos = new Set<string>()
      for (const c of x.cambios) {
        const [sale] = c.equipoId ? await tx.select({ tipo: equipos.tipo }).from(equipos).where(eq(equipos.id, c.equipoId)) : []
        if (sale) sustituidos.add(sale.tipo)
      }
      await aplicarCambios(enTx, s, x)
      await cerrarAvisos(enTx, s, x, sustituidos)
      // Lo averiado se arregló cambiándolo.
      if (sustituidos.size) await tx.update(sistemas).set({ averia: null }).where(eq(sistemas.id, s.id))
      const [pendiente] = await tx.select().from(visitas)
        .where(and(eq(visitas.sistemaId, s.id), eq(visitas.tipo, 'preventiva'), eq(visitas.estado, 'programada'), ne(visitas.id, id))).limit(1)
      const programada = new Date(inicioDia(proxima, s.zonaHoraria).getTime() + 9 * 3_600_000)
      if (!pendiente) {
        await tx.insert(visitas).values({ sistemaId: s.id, tipo: 'preventiva', estado: 'programada', programada, tecnicoId: v.tecnicoId, plantilla: PLANTILLA, motivo: 'Mantenimiento periódico' })
      } else if (v.tipo === 'preventiva') await tx.update(visitas).set({ programada }).where(eq(visitas.id, pendiente.id))
      const [como] = await tx.select().from(sistemas).where(eq(sistemas.id, s.id))
      await calcularSalud(enTx, como!)
      return x
    })
    if (nueva.cambios.length) await revisarVencimientos(ctx, s.id)
    await emitirSituacion(ctx, s.id)
    return detalleVisita(ctx, nueva, u.rol)
  },
}
