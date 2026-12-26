import { randomBytes, randomUUID } from 'node:crypto'
import { and, count, desc, eq, inArray, isNull, ne } from 'drizzle-orm'
import { CATALOGO, equipo as delCatalogo, type EquipoCatalogo } from '@electsun/catalogo'
import type { Api } from '@electsun/contratos'
import { accesos, alertas, asignaciones, clientes, equipos, sistemas, strings, usuarios, visitas, type GarantiaGuardada } from '../bd/esquema.ts'
import { alertaApi, cerrarAlerta, leToca, revisarGrupos } from '../alertas.ts'
import { cargar, enAgenda, escribirVisita, puestasDe, visitaDe } from '../consultas/agenda.ts'
import { emitirSituacion, momentoDe } from '../consultas/situacion.ts'
import { cifrar, huella } from '../claves.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import { anotada } from '../dominio/acometida.ts'
import { revisar } from '../dominio/compatibilidad.ts'
import { diaLocal, sumarMeses } from '../dominio/tiempo.ts'
import { revisarEquipoDetectado } from '../consultas/inversor.ts'
import { perfilDe, revisarVencimientos } from '../consultas/equipos.ts'
import { historia } from '../consultas/historia.ts'
import { calcularSalud } from '../consultas/salud.ts'
import { cargarCuotas, conCuota } from '../consultas/cuotas.ts'
import { detalleSistema, resumenSistema, sistemasDe, type Quien, type Sistema } from '../consultas/sistemas.ts'
import { lecturaDe, lecturaPara } from '../consultas/vivo.ts'
import type { Manejadores } from './tipos.ts'

function exigir(catalogoId: string, tipo?: EquipoCatalogo['type']) {
  const c = delCatalogo(catalogoId)
  if (!c || (tipo && c.type !== tipo)) throw new ErrorHttp(400, 'equipo_desconocido', `No está en el catálogo${tipo ? ' como panel' : ''}: ${catalogoId}`)
  return c
}

function avisosDe(e: Api.EntradaSistema) {
  const lista = e.equipos.map((x) => ({ equipo: exigir(x.catalogoId), cantidad: x.cantidad }))
  return revisar({
    inversores: lista.filter((x) => x.equipo.type === 'inverter'),
    paneles: lista.filter((x) => x.equipo.type === 'panel'),
    strings: e.strings.map((s) => ({ nombre: s.nombre, mppt: s.mppt, enSerie: s.enSerie, panel: exigir(s.panelCatalogoId, 'panel') })),
  })
}

export async function exigirTecnico(ctx: Ctx, id: string): Promise<void> {
  const [t] = await ctx.bd.select({ id: usuarios.id }).from(usuarios).where(and(eq(usuarios.id, id), eq(usuarios.rol, 'tecnico')))
  if (!t) throw new ErrorHttp(400, 'no_es_tecnico', 'Esa cuenta no es de un técnico.')
}

const CORREO_DE_EQUIPO = () => new ErrorHttp(409, 'correo_de_equipo', 'Ese correo es de una cuenta de Electsun. Usa el del cliente.')
/** Con solo saber un correo, un técnico no se asigna el cliente de otro ni ve sus datos. */
const CORREO_CON_CUENTA = () => new ErrorHttp(409, 'correo_con_cuenta', 'Ese correo ya tiene cuenta. Pide a la oficina que te lo asigne.')

/** Cuenta sin clave utilizable hasta que se use un enlace de acceso. */
const cuentaNueva = async (tx: Ctx, nombre: string, correo: string, clienteId: string) =>
  tx.bd.insert(usuarios).values({ nombre, correo, rol: 'cliente', clienteId, claveHash: await cifrar(randomUUID()) })

type Datos = NonNullable<Api.EditarSistema['cliente']>

/** Los datos del cliente. El correo es con el que entra: cambiarlo no puede darle a nadie lo de otro. */
async function editarCliente(tx: Ctx, u: Quien, s: Sistema, d: Datos, unir: boolean): Promise<void> {
  const [cliente] = await tx.bd.select().from(clientes).where(eq(clientes.id, s.clienteId))
  const correo = d.correo?.toLowerCase()
  if (correo && correo !== cliente!.correo?.toLowerCase()) {
    if (u.rol === 'tecnico' && cliente!.correo) throw new ErrorHttp(403, 'solo_oficina', 'El cliente ya tiene correo. Solo la oficina lo cambia.')
    const [cuenta] = await tx.bd.select().from(usuarios).where(eq(usuarios.correo, correo))
    if (cuenta && cuenta.rol !== 'cliente') throw CORREO_DE_EQUIPO()
    const [otro] = await tx.bd.select().from(clientes).where(and(eq(clientes.correo, correo), ne(clientes.id, cliente!.id))).limit(1)
    const duenio = otro?.id ?? (cuenta && cuenta.clienteId !== cliente!.id ? cuenta.clienteId : null)
    if (duenio) {
      if (u.rol === 'tecnico') throw CORREO_CON_CUENTA()
      const [de] = await tx.bd.select().from(clientes).where(eq(clientes.id, duenio))
      if (!unir) throw new ErrorHttp(409, 'correo_de_otro_cliente', `Ese correo ya es de ${de!.nombre}. Si es la misma persona, confirma para pasarle este sistema.`)
      await tx.bd.update(sistemas).set({ clienteId: duenio }).where(eq(sistemas.id, s.id))
      return
    }
    await tx.bd.update(clientes).set({ correo }).where(eq(clientes.id, cliente!.id))
    const [suya] = await tx.bd.select().from(usuarios).where(and(eq(usuarios.clienteId, cliente!.id), eq(usuarios.rol, 'cliente'))).limit(1)
    if (suya) {
      await tx.bd.update(usuarios).set({ correo }).where(eq(usuarios.id, suya.id))
      // El enlace que hubiera salió para las señas de antes.
      await tx.bd.delete(accesos).where(eq(accesos.usuarioId, suya.id))
    } else await cuentaNueva(tx, d.nombre ?? cliente!.nombre, correo, cliente!.id)
  }
  if (d.nombre === undefined && d.telefono === undefined) return
  await tx.bd.update(clientes).set({ nombre: d.nombre, telefono: d.telefono }).where(eq(clientes.id, cliente!.id))
  if (d.nombre) await tx.bd.update(usuarios).set({ nombre: d.nombre }).where(and(eq(usuarios.clienteId, cliente!.id), eq(usuarios.rol, 'cliente')))
}

/** La lista entera de strings: los que llevan `id` siguen siendo los mismos, para que lo medido no se pierda. */
async function editarStrings(tx: Ctx, s: Sistema, lista: NonNullable<Api.EditarSistema['strings']>): Promise<Api.AvisoCompatibilidad[]> {
  const perfil = await perfilDe(tx, s.id)
  const paneles = new Map(perfil.equipos.filter((e) => e.tipo === 'panel').map((e) => [e.id, e]))
  const antes = new Set(perfil.strings.map((x) => x.id))
  for (const x of lista) {
    if (!paneles.has(x.panelId)) throw new ErrorHttp(400, 'equipo_ajeno', `${x.nombre}: ese panel no está en el sistema.`)
    if (x.id && !antes.has(x.id)) throw new ErrorHttp(400, 'string_ajeno', `${x.nombre}: ese string no es de este sistema.`)
  }
  const quedan = new Set(lista.map((x) => x.id))
  const fuera = [...antes].filter((id) => !quedan.has(id))
  if (fuera.length) await tx.bd.delete(strings).where(inArray(strings.id, fuera))
  for (const { id, ...x } of lista) {
    if (id) await tx.bd.update(strings).set(x).where(eq(strings.id, id))
    else await tx.bd.insert(strings).values({ ...x, sistemaId: s.id })
  }
  return revisar({
    inversores: perfil.equipos.filter((e) => e.tipo === 'inversor' && e.ficha).map((e) => ({ equipo: e.ficha!, cantidad: e.cantidad })),
    paneles: [...paneles.values()].filter((e) => e.ficha).map((e) => ({ equipo: e.ficha!, cantidad: e.cantidad })),
    strings: lista.flatMap((x) => {
      const panel = paneles.get(x.panelId)!.ficha
      return panel ? [{ nombre: x.nombre, mppt: x.mppt, enSerie: x.enSerie, panel }] : []
    }),
  })
}

export const TIPO_EQUIPO = { panel: 'panel', inverter: 'inversor', battery: 'bateria' } as const

/** La fila de un equipo del catálogo; la garantía sale de la ficha y la fecha de instalación. */
export function filaEquipo(sistemaId: string, x: { catalogoId: string; cantidad: number; serie: string | null; instalado: string | null; instaladoPor?: string | null; garantias?: GarantiaGuardada[] }, orden: number) {
  const c = exigir(x.catalogoId)
  const anios = typeof c.warrantyYears === 'number' ? c.warrantyYears : null
  const propias = x.garantias ?? []
  const deFicha: GarantiaGuardada[] = anios && x.instalado ? [{ concepto: 'Garantía de producto', vence: sumarMeses(x.instalado, anios * 12), condiciones: null }] : []
  // Lo que dice el papel manda sobre el catálogo en el mismo concepto, con o sin tildes y mayúsculas.
  const garantias = [...deFicha.filter((f) => !propias.some((p) => p.concepto.localeCompare(f.concepto, 'es', { sensitivity: 'base' }) === 0)), ...propias]
  return {
    id: randomUUID(), sistemaId, catalogoId: c.id, tipo: TIPO_EQUIPO[c.type], marca: c.brand, modelo: c.modelSeries,
    cantidad: x.cantidad, serie: x.serie, instalado: x.instalado, instaladoPor: x.instaladoPor ?? null, orden,
    garantias,
  }
}

export const sistemasRutas: Manejadores<
  'sistemas' | 'crearSistema' | 'revisarSistema' | 'sistema' | 'cambiarEscena' | 'crearAcceso' | 'editarSistema' | 'editarContrato' | 'editarEquipo' |
  'tecnicos' | 'asignarTecnico' | 'marcarAveria' | 'ahora' | 'historia' | 'salud' | 'alertas' | 'catalogo'
> = {
  async sistemas({ ctx, u }) {
    const lista = []
    for (const s of await sistemasDe(ctx, u)) lista.push(await resumenSistema(ctx, s, u.rol))
    return lista
  },
  async revisarSistema({ entrada }) {
    return avisosDe(entrada)
  },
  async crearSistema({ ctx, u, entrada: e }) {
    const avisos = avisosDe(e)
    const correo = e.cliente.correo?.toLowerCase() ?? null
    if (e.tecnicoId && u.rol === 'tecnico' && e.tecnicoId !== u.id) throw new ErrorHttp(403, 'solo_oficina', 'Solo la oficina asigna a otro técnico.')
    const tecnicoId = u.rol === 'tecnico' ? u.id : e.tecnicoId
    if (e.tecnicoId) await exigirTecnico(ctx, e.tecnicoId)
    // Los importes son cosa de la oficina.
    if (e.contrato?.cuota && u.rol !== 'administrador') throw new ErrorHttp(403, 'solo_oficina', 'La cuota la anota la oficina.')
    const hoy = diaLocal(ctx.ahora(), 'America/Santo_Domingo')
    const contrato = e.contrato && conCuota(e.contrato, null, hoy)
    const sistema = await ctx.bd.transaction(async (tx) => {
      // Sin esto, el cliente se quedaría sin cuenta y sin que nadie lo sepa.
      const [ocupado] = correo ? await tx.select({ rol: usuarios.rol }).from(usuarios).where(eq(usuarios.correo, correo)) : []
      if (ocupado && ocupado.rol !== 'cliente') throw CORREO_DE_EQUIPO()
      // Mismo correo, mismo cliente.
      let [cliente] = correo ? await tx.select().from(clientes).where(eq(clientes.correo, correo)) : []
      // Con solo saber un correo, un técnico no se asigna el cliente de otro ni ve sus datos.
      if (cliente && u.rol === 'tecnico') {
        const [suyo] = await tx.select({ id: sistemas.id }).from(asignaciones).innerJoin(sistemas, eq(asignaciones.sistemaId, sistemas.id))
          .where(and(eq(asignaciones.tecnicoId, u.id), eq(sistemas.clienteId, cliente.id))).limit(1)
        if (!suyo) throw CORREO_CON_CUENTA()
      }
      if (cliente && (cliente.nombre !== e.cliente.nombre || (e.cliente.telefono && cliente.telefono !== e.cliente.telefono))) {
        avisos.push({ codigo: 'cliente_existente', gravedad: 'aviso', texto: `Ese correo ya era de ${cliente.nombre}: el sistema queda a su nombre, con sus datos de antes.` })
      }
      if (!cliente) {
        ;[cliente] = await tx.insert(clientes).values({ nombre: e.cliente.nombre, correo, telefono: e.cliente.telefono }).returning()
        if (correo && !ocupado) await cuentaNueva({ ...ctx, bd: tx }, e.cliente.nombre, correo, cliente!.id)
      }
      const [s] = await tx.insert(sistemas).values({
        clienteId: cliente!.id, nombre: e.nombre, tipo: e.tipo, escena: e.escena, sector: e.sector,
        latitud: e.latitud, longitud: e.longitud, instalado: e.instalado,
        direccion: e.direccion || null, contrato, provincia: e.provincia || null,
        red: e.red ? anotada(e.red, u, diaLocal(ctx.ahora(), 'America/Santo_Domingo'), null) : null,
      }).returning()
      const filas = e.equipos.map((x, n) => filaEquipo(s!.id, x, n))
      // Un panel que solo aparece en un string también es un equipo del sistema.
      for (const c of new Set(e.strings.map((x) => x.panelCatalogoId))) {
        if (filas.some((f) => f.catalogoId === c)) continue
        const cantidad = e.strings.filter((x) => x.panelCatalogoId === c).reduce((n, x) => n + x.enSerie, 0)
        filas.push(filaEquipo(s!.id, { catalogoId: c, cantidad, serie: null, instalado: e.instalado }, filas.length))
      }
      await tx.insert(equipos).values(filas)
      if (e.strings.length) {
        await tx.insert(strings).values(e.strings.map(({ panelCatalogoId, ...x }) => ({
          ...x, sistemaId: s!.id, panelId: filas.find((f) => f.catalogoId === panelCatalogoId)!.id,
        })))
      }
      if (tecnicoId) await tx.insert(asignaciones).values({ sistemaId: s!.id, tecnicoId })
      return s!
    })
    await revisarVencimientos(ctx, sistema.id)
    await cargarCuotas(ctx, sistema.id)
    return { sistema: await detalleSistema(ctx, sistema, u.rol), avisos }
  },
  async sistema({ ctx, u, s }) {
    return detalleSistema(ctx, s, u.rol)
  },
  async cambiarEscena({ ctx, u, s, entrada }) {
    const [nuevo] = await ctx.bd.update(sistemas).set({ escena: entrada.escena }).where(eq(sistemas.id, s.id)).returning()
    return resumenSistema(ctx, nuevo!, u.rol)
  },
  async crearAcceso({ ctx, u, s }) {
    // Solo la cuenta de cliente de este sistema: nunca una de técnico o de oficina que tenga su correo.
    const [cuenta] = await ctx.bd.select({ id: usuarios.id, clavePuesta: usuarios.clavePuesta }).from(usuarios)
      .where(and(eq(usuarios.clienteId, s.clienteId), eq(usuarios.rol, 'cliente'))).limit(1)
    if (!cuenta) throw new ErrorHttp(409, 'sin_cuenta', 'Este cliente no tiene cuenta: le falta un correo propio.')
    // Quien va a la casa no puede quedarse con una cuenta que ya es de alguien.
    if (u.rol === 'tecnico' && cuenta.clavePuesta) throw new ErrorHttp(409, 'clave_ya_puesta', 'Este cliente ya puso su clave. Pide el enlace nuevo a la oficina.')
    const codigo = randomBytes(24).toString('base64url')
    const vence = new Date(ctx.ahora().getTime() + 72 * 3_600_000)
    const fila = { usuarioId: cuenta.id, huella: huella(codigo), vence, creadoPor: u.id, creado: ctx.ahora() }
    await ctx.bd.insert(accesos).values(fila).onConflictDoUpdate({ target: accesos.usuarioId, set: fila })
    return { enlace: `${ctx.config.urlApp}/acceso?c=${codigo}`, vence: vence.toISOString() }
  },
  async editarSistema({ ctx, u, s, entrada }) {
    const { cliente, strings: cadenas, unir, red, ...propios } = entrada
    // Los importes son cosa de la oficina.
    if (u.rol !== 'administrador' && (propios.tarifaKwh !== undefined || propios.costoInstalacion !== undefined)) {
      throw new ErrorHttp(403, 'solo_oficina', 'La tarifa y el costo los anota la oficina.')
    }
    const avisos = await ctx.bd.transaction(async (tx) => {
      const enTx = { ...ctx, bd: tx }
      if (cliente) await editarCliente(enTx, u, s, cliente, unir ?? false)
      if (Object.values(propios).some((v) => v !== undefined) || red !== undefined) {
        await tx.update(sistemas).set({
          ...propios, direccion: propios.direccion === undefined ? undefined : propios.direccion || null,
          red: red === undefined ? undefined : red && anotada(red, u, diaLocal(ctx.ahora(), s.zonaHoraria), s.red),
        }).where(eq(sistemas.id, s.id))
      }
      return cadenas ? editarStrings(enTx, s, cadenas) : []
    })
    const [nuevo] = await ctx.bd.select().from(sistemas).where(eq(sistemas.id, s.id))
    if (cadenas) {
      await revisarGrupos(ctx, s.id)
      await calcularSalud(ctx, nuevo!)
    }
    await emitirSituacion(ctx, s.id)
    return { sistema: await detalleSistema(ctx, nuevo!, u.rol), avisos }
  },
  async editarContrato({ ctx, u, s, entrada }) {
    const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
    const contrato = entrada.contrato && conCuota(entrada.contrato, s.contrato, hoy)
    // Lo que estaba pendiente de apuntar con el contrato de antes se apunta antes de cambiarlo.
    await cargarCuotas(ctx, s.id)
    const [nuevo] = await ctx.bd.update(sistemas).set({ contrato }).where(eq(sistemas.id, s.id)).returning()
    // Renovado o quitado: el aviso del anterior termina. Si el nuevo también está por vencer, sale el suyo.
    if (s.contrato && s.contrato.vence !== entrada.contrato?.vence) await cerrarAlerta(ctx, s.id, 'contrato', ctx.ahora())
    await revisarVencimientos(ctx, s.id)
    await cargarCuotas(ctx, s.id)
    await emitirSituacion(ctx, s.id)
    return detalleSistema(ctx, nuevo!, u.rol)
  },
  async editarEquipo({ ctx, u, s, id, entrada }) {
    const [e] = await ctx.bd.select().from(equipos).where(eq(equipos.id, id))
    if (e!.retirado) throw new ErrorHttp(409, 'retirado', 'Ese equipo ya no está instalado.')
    if (Object.values(entrada).some((v) => v !== undefined)) await ctx.bd.update(equipos).set(entrada).where(eq(equipos.id, id))
    await revisarVencimientos(ctx, s.id)
    await revisarEquipoDetectado(ctx, s.id)
    await emitirSituacion(ctx, s.id)
    return detalleSistema(ctx, s, u.rol)
  },
  async tecnicos({ ctx }) {
    const filas = await ctx.bd.select({ id: usuarios.id, nombre: usuarios.nombre, correo: usuarios.correo, sistemas: count(asignaciones.sistemaId) }).from(usuarios)
      .leftJoin(asignaciones, eq(asignaciones.tecnicoId, usuarios.id)).where(eq(usuarios.rol, 'tecnico')).groupBy(usuarios.id).orderBy(usuarios.nombre)
    return filas.map((t) => ({ ...t, sistemas: Number(t.sistemas) }))
  },
  async asignarTecnico({ ctx, u, s, entrada }) {
    const { tecnicoId } = entrada
    if (tecnicoId) await exigirTecnico(ctx, tecnicoId)
    await enAgenda(ctx, async (tx) => {
      await tx.bd.delete(asignaciones).where(eq(asignaciones.sistemaId, s.id))
      if (tecnicoId) await tx.bd.insert(asignaciones).values({ sistemaId: s.id, tecnicoId })
      // Lo que no ha empezado pasa con el sistema. Lo empezado lo termina quien lo empezó.
      const c = await cargar(tx), puestas = puestasDe(c.agenda)
      for (const f of c.filas.values()) {
        if (f.sistemaId === s.id && f.estado === 'programada' && puestas.get(f.id)?.parada.estado !== 'en_curso') await escribirVisita(tx, c, f.id, { ...visitaDe(f), tecnico: tecnicoId })
      }
    })
    await ctx.vivo.revisar()
    return detalleSistema(ctx, s, u.rol)
  },
  async marcarAveria({ ctx, u, s, entrada }) {
    const averia = entrada.averiado ? { motivo: entrada.motivo.trim(), desde: s.averia?.desde ?? ctx.ahora().toISOString() } : null
    const [nuevo] = await ctx.bd.update(sistemas).set({ averia }).where(eq(sistemas.id, s.id)).returning()
    await emitirSituacion(ctx, s.id)
    await calcularSalud(ctx, nuevo!)
    return resumenSistema(ctx, nuevo!, u.rol)
  },
  async ahora({ ctx, u, s }) {
    const l = await lecturaDe(ctx, s.id)
    return l && lecturaPara(l, u.rol)
  },
  async historia({ ctx, u, s, consulta }) {
    return historia(ctx, s, u.rol, consulta.periodo, consulta.fecha)
  },
  async salud({ ctx, u, s }) {
    return calcularSalud(ctx, s, ctx.ahora(), u.rol)
  },
  async alertas({ ctx, u, s, consulta }) {
    const filas = await ctx.bd.select().from(alertas)
      .where(and(eq(alertas.sistemaId, s.id), consulta.activas ? isNull(alertas.hasta) : undefined))
      .orderBy(desc(alertas.desde)).limit(200)
    // Activas primero; `activas=false` deja solo las pasadas.
    const ahora = await momentoDe(ctx, s.id)
    return filas.filter((a) => leToca(a, u.rol) && (consulta.activas !== false || a.hasta))
      .sort((a, b) => Number(!!a.hasta) - Number(!!b.hasta))
      .map((a) => alertaApi(a, u.rol, ahora))
  },
  async catalogo({ consulta }) {
    const q = consulta.q?.toLowerCase()
    // La potencia de lo que no es un panel se dice en kW; con las dos, se acababan mezclando.
    return CATALOGO.filter((c) => (!consulta.tipo || c.type === consulta.tipo) && (!q || c.displayName.toLowerCase().includes(q)))
      .map((c) => (c.type !== 'panel' && c.powerKW !== undefined ? { ...c, powerW: undefined } : c))
  },
}
