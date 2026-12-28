import { ocultasDe } from '../consultas/alerta.ts'
import { and, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { CATALOGO } from '@electsun/catalogo'
import type { Api } from '@electsun/contratos'
import { alertas, asignaciones, clientes, equipos, sistemas, strings, usuarios } from '../bd/esquema.ts'
import { alertaApi, cerrarAlerta, leToca } from '../alertas.ts'
import { cargar, enAgenda, escribirVisita, puestasDe, visitaDe } from '../consultas/agenda.ts'
import { emitirSituacion, momentoDe } from '../consultas/situacion.ts'
import { CORREO_CON_CUENTA, CORREO_DE_EQUIPO, cuentaNueva, duenoDelCorreo, invitar, ponerCorreo } from '../consultas/cuentas.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import { exigir as exigirFuncion } from '../funciones.ts'
import { anotada } from '../dominio/acometida.ts'
import { revisar } from '../dominio/compatibilidad.ts'
import { anotarTarifa } from '../dominio/tarifa.ts'
import { diaLocal } from '../dominio/tiempo.ts'
import { revisarEquipoDetectado } from '../consultas/inversor.ts'
import { exigir, filaEquipo, inversoresDe, revisarVencimientos, unoPorUno } from '../consultas/equipos.ts'
import { historia } from '../consultas/historia.ts'
import { apuntar, apuntarHecho } from '../consultas/instalacion.ts'
import { ponerAveria } from '../consultas/averias.ts'
import { flota } from '../consultas/flota.ts'
import { calcularSalud, saludesDelDia } from '../consultas/salud.ts'
import { cancelableDe, cargarCuotas, cobradosDe, conCuota, sinCobro, type CuotaGuardada } from '../consultas/cuotas.ts'
import { apuntar as apuntarRegistro } from '../consultas/deshacer.ts'
import { apuntarCambios, conAcceso } from '../consultas/personal.ts'
import { detalleSistema, puedeVer, resumenSistema, rolDelDinero, sistemasDe, type Quien, type Sistema } from '../consultas/sistemas.ts'
import { lecturaDe, lecturaPara } from '../consultas/vivo.ts'
import { trasCambiarLaFicha } from './instalacion.ts'
import type { Manejadores } from './tipos.ts'

function avisosDe(e: Api.EntradaSistema) {
  const lista = e.equipos.map((x) => ({ equipo: exigir(x.catalogoId), cantidad: x.cantidad }))
  return revisar({
    inversores: lista.filter((x) => x.equipo.type === 'inverter'),
    paneles: lista.filter((x) => x.equipo.type === 'panel'),
    strings: e.strings.map((s) => { const i = e.equipos.find((x) => x.id && x.id === s.inversorId); return { nombre: s.nombre, mppt: s.mppt, enSerie: s.enSerie, panel: exigir(s.panelCatalogoId, 'panel'), inversorId: s.inversorId ?? null, inversor: i && exigir(i.catalogoId) } }),
  })
}

/** Con la agenda tomada: si no, a quien se le está quitando el acceso todavía se le podría asignar algo. */
export async function exigirTecnico(ctx: Ctx, id: string, pide?: Quien): Promise<void> {
  const [t] = await ctx.bd.select({ id: usuarios.id }).from(usuarios).where(and(eq(usuarios.id, id), eq(usuarios.rol, 'tecnico'), conAcceso))
  // Se lo quitaron mientras lo mandaba: como si llegara un momento después, y en su app se queda por subir.
  if (!t && pide?.id === id) throw new ErrorHttp(401, 'sin_sesion', 'Inicia sesión.')
  if (!t) throw new ErrorHttp(400, 'no_es_tecnico', 'Esa cuenta no es de un técnico con acceso.')
}

type Datos = NonNullable<Api.EditarSistema['cliente']>

/** Los datos del cliente. El correo es con el que entra: cambiarlo no puede darle a nadie lo de otro. */
async function editarCliente(tx: Ctx, u: Quien, s: Sistema, d: Datos, unir: boolean): Promise<void> {
  const [cliente] = await tx.bd.select().from(clientes).where(eq(clientes.id, s.clienteId))
  const correo = d.correo?.toLowerCase()
  if (correo && correo !== cliente!.correo?.toLowerCase()) {
    if (u.rol === 'tecnico' && cliente!.correo) throw new ErrorHttp(403, 'solo_oficina', 'El cliente ya tiene correo. Solo la oficina lo cambia.')
    const duenio = await duenoDelCorreo(tx, correo, cliente!.id)
    if (duenio) {
      if (u.rol === 'tecnico') throw CORREO_CON_CUENTA()
      const [de] = await tx.bd.select().from(clientes).where(eq(clientes.id, duenio))
      if (!unir) throw new ErrorHttp(409, 'correo_de_otro_cliente', `Ese correo ya es de ${de!.nombre}. Si es la misma persona, confirma para pasarle este sistema.`)
      await tx.bd.update(sistemas).set({ clienteId: duenio }).where(eq(sistemas.id, s.id))
      return
    }
    await ponerCorreo(tx, cliente!, correo, d.nombre ?? cliente!.nombre)
  }
  if (d.nombre === undefined && d.telefono === undefined) return
  await tx.bd.update(clientes).set({ nombre: d.nombre, telefono: d.telefono }).where(eq(clientes.id, cliente!.id))
  if (d.nombre) await tx.bd.update(usuarios).set({ nombre: d.nombre }).where(and(eq(usuarios.clienteId, cliente!.id), eq(usuarios.rol, 'cliente')))
}

async function tecnicosDe(ctx: Ctx, id?: string): Promise<Api.Tecnico[]> {
  const filas = await ctx.bd.select({
    id: usuarios.id, nombre: usuarios.nombre, correo: usuarios.correo, telefono: usuarios.telefono, provincias: usuarios.provincias, sistemas: count(asignaciones.sistemaId),
  }).from(usuarios).leftJoin(asignaciones, eq(asignaciones.tecnicoId, usuarios.id))
    .where(and(eq(usuarios.rol, 'tecnico'), conAcceso, id ? eq(usuarios.id, id) : undefined)).groupBy(usuarios.id).orderBy(usuarios.nombre)
  return filas.map((t) => ({ ...t, sistemas: Number(t.sistemas) }))
}

export const sistemasRutas: Manejadores<
  'sistemas' | 'crearSistema' | 'revisarSistema' | 'sistema' | 'cambiarEscena' | 'crearAcceso' | 'editarSistema' | 'editarContrato' | 'pararCuota' | 'editarEquipo' |
  'tecnicos' | 'editarTecnico' | 'asignarTecnico' | 'marcarAveria' | 'ahora' | 'historia' | 'salud' | 'alertas' | 'catalogo'
> = {
  async sistemas({ ctx, u }) {
    const lista = await sistemasDe(ctx, u)
    // Primero la salud: la flota lee la que esté guardada, y la de hoy puede faltar.
    const salud = await saludesDelDia(ctx, lista), { sistemas: suyos } = await flota(ctx, u), de = new Map(suyos.map((f) => [f.id, f]))
    return lista.map((s): Api.SistemaResumen => {
      const f = de.get(s.id)!
      return {
        id: s.id, nombre: s.nombre, tipo: s.tipo, escena: s.escena, sector: s.sector, provincia: s.provincia, potenciaKwp: f.potenciaKwp, salud: salud.get(s.id)!, alertasActivas: f.alertas,
        situacion: f.situacion, averiado: s.averia, monitoreo: f.monitoreo ? { ...f.monitoreo, llegaron: undefined } : null, cliente: f.cliente, foto: f.foto,
      }
    })
  },
  async revisarSistema({ entrada }) {
    return avisosDe(entrada)
  },
  async crearSistema({ ctx, u, entrada: e }) {
    const avisos = avisosDe(e)
    if (e.clienteId && u.rol !== 'administrador') throw new ErrorHttp(403, 'solo_oficina', 'La oficina es quien pone un sistema a un cliente que ya existe.')
    const correo = e.clienteId ? null : e.cliente.correo?.toLowerCase() ?? null
    if (e.tecnicoId && u.rol === 'tecnico' && e.tecnicoId !== u.id) throw new ErrorHttp(403, 'solo_oficina', 'Solo la oficina asigna a otro técnico.')
    const tecnicoId = u.rol === 'tecnico' ? u.id : e.tecnicoId
    // Los importes son cosa de la oficina.
    if (e.contrato) exigirFuncion(ctx, 'planes')
    if (e.contrato?.cuota && u.rol !== 'administrador') throw new ErrorHttp(403, 'solo_oficina', 'La cuota la anota la oficina.')
    const hoy = diaLocal(ctx.ahora(), 'America/Santo_Domingo')
    const contrato = e.contrato && conCuota(e.contrato, null, hoy, ctx.config.cuotaAutomatica)
    let ficha = false
    const sistema = await enAgenda(ctx, async ({ bd: tx }) => {
      if (e.id) {
        // Dos envíos del mismo alta a la vez: el segundo espera y se lleva el que hizo el primero.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${e.id}, 0))`)
        const [ya] = await tx.select().from(sistemas).where(eq(sistemas.id, e.id))
        if (ya && await puedeVer({ ...ctx, bd: tx }, u, ya.id)) return ya
        // Lo creó y después se le dio a otro: su alta entró, pero ya no lo ve.
        if (ya?.creadoPor === u.id) throw new ErrorHttp(409, 'ya_creado', 'Ese sistema ya está creado y ahora lo atiende otro.')
        if (ya) throw new ErrorHttp(409, 'ya_existe', 'Ese identificador ya es de otro sistema.')
      }
      if (tecnicoId) await exigirTecnico({ ...ctx, bd: tx }, tecnicoId, u)
      // Sin esto, el cliente se quedaría sin cuenta y sin que nadie lo sepa.
      const [ocupado] = correo ? await tx.select({ rol: usuarios.rol }).from(usuarios).where(eq(usuarios.correo, correo)) : []
      if (ocupado && ocupado.rol !== 'cliente') throw CORREO_DE_EQUIPO()
      // Mismo correo, mismo cliente.
      let [cliente] = e.clienteId || correo ? await tx.select().from(clientes).where(e.clienteId ? eq(clientes.id, e.clienteId) : eq(clientes.correo, correo!)) : []
      if (e.clienteId && !cliente) throw new ErrorHttp(400, 'cliente_desconocido', 'Ese cliente no existe.')
      // Con solo saber un correo, un técnico no se asigna el cliente de otro ni ve sus datos.
      if (cliente && u.rol === 'tecnico') {
        const [suyo] = await tx.select({ id: sistemas.id }).from(asignaciones).innerJoin(sistemas, eq(asignaciones.sistemaId, sistemas.id))
          .where(and(eq(asignaciones.tecnicoId, u.id), eq(sistemas.clienteId, cliente.id))).limit(1)
        if (!suyo) throw CORREO_CON_CUENTA()
      }
      if (cliente && !e.clienteId && (cliente.nombre !== e.cliente.nombre || (e.cliente.telefono && cliente.telefono !== e.cliente.telefono))) {
        avisos.push({ codigo: 'cliente_existente', gravedad: 'aviso', texto: `Ese correo ya era de ${cliente.nombre}: el sistema queda a su nombre, con sus datos de antes.` })
      }
      if (!cliente) {
        ;[cliente] = await tx.insert(clientes).values({ nombre: e.cliente.nombre, correo, telefono: e.cliente.telefono, desde: hoy }).returning()
        if (correo && !ocupado) await cuentaNueva({ ...ctx, bd: tx }, e.cliente.nombre, correo, cliente!.id)
      }
      const [s] = await tx.insert(sistemas).values({
        id: e.id, creadoPor: u.id, redPuesta: e.red ? ctx.ahora() : null, clienteId: cliente!.id, nombre: e.nombre, tipo: e.tipo, escena: e.escena, sector: e.sector,
        latitud: e.latitud, longitud: e.longitud, instalado: e.instalado,
        direccion: e.direccion || null, contrato, provincia: e.provincia || null, reservaPct: e.reservaPct ?? null, usoBateria: e.usoBateria ?? null,
        red: e.red ? anotada(e.red, u, diaLocal(ctx.ahora(), 'America/Santo_Domingo'), null) : null,
      }).returning()
      const suyos = [...e.equipos, ...e.strings].flatMap((x) => x.id ?? [])
      const [ajeno] = !suyos.length ? [] : [...await tx.select({ id: equipos.id }).from(equipos).where(inArray(equipos.id, suyos)), ...await tx.select({ id: strings.id }).from(strings).where(inArray(strings.id, suyos))]
      if (ajeno || new Set(suyos).size !== suyos.length) throw new ErrorHttp(409, 'ya_existe', 'Un equipo o un string trae un identificador que ya se usó.')
      const filas = unoPorUno(e.equipos.map((x, n) => ({ ...filaEquipo(s!.id, x, n), ...(x.id && { id: x.id }) }))).map((f, orden) => ({ ...f, orden }))
      const inversores = inversoresDe({ equipos: filas }), unico = inversores.length === 1 ? inversores[0]!.id : null
      if (e.strings.some((x) => x.inversorId && !inversores.some((i) => i.id === x.inversorId))) throw new ErrorHttp(400, 'inversor_desconocido', 'Un string dice un inversor que no está en la lista.')
      // Un panel que solo aparece en un string también es un equipo del sistema.
      for (const c of new Set(e.strings.map((x) => x.panelCatalogoId))) {
        if (filas.some((f) => f.catalogoId === c)) continue
        const cantidad = e.strings.filter((x) => x.panelCatalogoId === c).reduce((n, x) => n + x.enSerie, 0)
        filas.push(filaEquipo(s!.id, { catalogoId: c, cantidad, serie: null, instalado: e.instalado }, filas.length))
      }
      if (filas.length) await tx.insert(equipos).values(filas)
      if (e.strings.length) {
        await tx.insert(strings).values(e.strings.map(({ panelCatalogoId, ...x }) => ({
          ...x, sistemaId: s!.id, inversorId: x.inversorId ?? unico, panelId: filas.find((f) => f.catalogoId === panelCatalogoId)!.id,
        })))
      }
      if (tecnicoId) await tx.insert(asignaciones).values({ sistemaId: s!.id, tecnicoId })
      if (e.cambios?.length) {
        const r = await apuntar({ ...ctx, bd: tx }, s!, u, e.cambios)
        ficha = r.ficha
        for (const x of r.rechazados) avisos.push({ codigo: x.codigo, gravedad: 'aviso', texto: x.mensaje })
      }
      return ficha ? (await tx.select().from(sistemas).where(eq(sistemas.id, s!.id)))[0]! : s!
    })
    if (ficha) await trasCambiarLaFicha(ctx, sistema.id)
    else await revisarVencimientos(ctx, sistema.id)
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
    return invitar(ctx, u, s.clienteId)
  },
  async editarSistema({ ctx, u, s, entrada }) {
    const { cliente, unir, red, ...propios } = entrada
    // Los importes son cosa de la oficina.
    if (u.rol !== 'administrador' && (propios.tarifaKwh !== undefined || propios.costoInstalacion !== undefined)) {
      throw new ErrorHttp(403, 'solo_oficina', 'La tarifa y el costo los anota la oficina.')
    }
    await ctx.bd.transaction(async (tx) => {
      if (cliente) await editarCliente({ ...ctx, bd: tx }, u, s, cliente, unir ?? false)
      if (Object.values(propios).some((v) => v !== undefined) || red !== undefined) {
        await tx.update(sistemas).set({
          ...propios, direccion: propios.direccion === undefined ? undefined : propios.direccion || null,
          ...(propios.tarifaKwh === undefined ? {} : anotarTarifa(s, u.rol, diaLocal(ctx.ahora(), s.zonaHoraria), propios.tarifaKwh)),
          // Un precio escrito manda sobre los tramos.
          ...(typeof propios.tarifaKwh === 'number' && { facturaLuz: null }),
          ...(red !== undefined && { red: red && anotada(red, u, diaLocal(ctx.ahora(), s.zonaHoraria), s.red), redPuesta: ctx.ahora() }),
        }).where(eq(sistemas.id, s.id))
      }
    })
    const [nuevo] = await ctx.bd.select().from(sistemas).where(eq(sistemas.id, s.id))
    await emitirSituacion(ctx, s.id)
    return { sistema: await detalleSistema(ctx, nuevo!, u.rol), avisos: [] }
  },
  async editarContrato({ ctx, u, s, entrada }) {
    const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
    // Lo que estaba pendiente de apuntar con el contrato de antes se apunta antes de cambiarlo.
    await cargarCuotas(ctx, s.id)
    // Se lee y se guarda con el candado de los cobros: si el cliente los para a la vez, no se le vuelven a encender.
    const nuevo = await ctx.bd.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(7001)`)
      const [antes] = await tx.select({ contrato: sistemas.contrato }).from(sistemas).where(eq(sistemas.id, s.id)).for('update')
      const anterior = antes!.contrato
      const pendientes = anterior?.cuota ? sinCobro(anterior, await cobradosDe({ ...ctx, bd: tx }, s.id), hoy) : []
      const contrato = entrada.contrato && conCuota(entrada.contrato, anterior, hoy, ctx.config.cuotaAutomatica, pendientes)
      const parada = (anterior?.cuota as CuotaGuardada | null | undefined)?.parada
      if (parada && contrato?.cuota?.automatica && !entrada.reactivar) throw new ErrorHttp(409, 'parada_por_cliente', 'El cliente paró los cobros automáticos. Para volver a encenderlos, confírmalo.')
      return (await tx.update(sistemas).set({ contrato }).where(eq(sistemas.id, s.id)).returning())[0]!
    })
    // Renovado o quitado: el aviso del anterior termina. Si el nuevo también está por vencer, sale el suyo.
    if (s.contrato && s.contrato.vence !== entrada.contrato?.vence) await cerrarAlerta(ctx, s.id, 'contrato', ctx.ahora())
    await revisarVencimientos(ctx, s.id)
    await cargarCuotas(ctx, s.id)
    await emitirSituacion(ctx, s.id)
    return detalleSistema(ctx, nuevo!, u.rol)
  },
  async pararCuota({ ctx, u, s }) {
    // Lo que ya empezó se apunta antes: vale desde el período siguiente.
    await cargarCuotas(ctx, s.id)
    const nuevo = await ctx.bd.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(7001)`)
      const [fila] = await tx.select().from(sistemas).where(eq(sistemas.id, s.id)).for('update')
      const c = fila!.contrato, cuota = c?.cuota as CuotaGuardada | null | undefined
      if (!c || !cuota) throw new ErrorHttp(409, 'sin_cuota', 'Este sistema no tiene cuota.')
      // Repetido: ya está parado.
      if (!cuota.automatica && cuota.parada) return fila!
      if (!cuota.automatica) throw new ErrorHttp(409, 'no_automatica', 'Tu cuota no se apunta sola.')
      const cancelable = cancelableDe(cuota, diaLocal(ctx.ahora(), fila!.zonaHoraria))
      if (cancelable === 'no') throw new ErrorHttp(409, 'no_cancelable', 'Tu contrato no permite pararlo todavía. Habla con la oficina.')
      if (cancelable !== 'si') throw new ErrorHttp(409, 'sin_anotar', 'En tu contrato no está anotado si se puede parar. Habla con la oficina.')
      const { automatica: _, automaticaDesde: _d, ...resto } = cuota
      const parada = { cuando: ctx.ahora().toISOString(), quien: u.nombre }
      await apuntarRegistro({ ...ctx, bd: tx }, u, 'cuota_parada', s.id)
      return (await tx.update(sistemas).set({ contrato: { ...c, cuota: { ...resto, parada } as CuotaGuardada } }).where(eq(sistemas.id, s.id)).returning())[0]!
    })
    return detalleSistema(ctx, nuevo, u.rol)
  },
  async editarEquipo({ ctx, u, s, id, entrada }) {
    const [e] = await ctx.bd.select().from(equipos).where(eq(equipos.id, id))
    if (e!.retirado) throw new ErrorHttp(409, 'retirado', 'Ese equipo ya no está instalado.')
    const { serie, instalado, instaladoPor } = entrada, datos = Object.fromEntries(Object.entries({ serie, instalado, instaladoPor }).filter(([, v]) => v !== undefined))
    await ctx.bd.transaction(async (bd) => {
      if (Object.values(entrada).some((v) => v !== undefined)) await bd.update(equipos).set(entrada).where(eq(equipos.id, id))
      if (Object.keys(datos).length) await apuntarHecho({ ...ctx, bd }, s.id, u, [{ que: 'equipo', equipo: id, datos }])
    })
    await revisarVencimientos(ctx, s.id)
    await revisarEquipoDetectado(ctx, s.id)
    await emitirSituacion(ctx, s.id)
    return detalleSistema(ctx, s, u.rol)
  },
  async tecnicos({ ctx }) {
    return tecnicosDe(ctx)
  },
  async editarTecnico({ ctx, u, req, entrada: { telefono, provincias } }) {
    const id = z.uuid().safeParse((req.params as { tecnico: string }).tecnico).data
    if (!id) throw noExiste()
    await ctx.bd.transaction(async (tx) => {
      const [antes] = await tx.select().from(usuarios).where(and(eq(usuarios.id, id), eq(usuarios.rol, 'tecnico'), conAcceso)).for('update')
      if (!antes) throw noExiste()
      const nuevo = { ...(telefono !== undefined && { telefono }), ...(provincias && { provincias: [...new Set(provincias)] }) }
      await tx.update(usuarios).set(nuevo).where(eq(usuarios.id, id))
      await apuntarCambios({ ...ctx, bd: tx }, u, antes, nuevo)
    })
    return (await tecnicosDe(ctx, id))[0]!
  },
  async asignarTecnico({ ctx, u, s, entrada }) {
    const { tecnicoId } = entrada
    await enAgenda(ctx, async (tx) => {
      if (tecnicoId) await exigirTecnico(tx, tecnicoId)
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
    const nuevo = await ctx.bd.transaction((tx) => ponerAveria({ ...ctx, bd: tx }, s.id, entrada.averiado ? entrada.motivo.trim() : null))
    await emitirSituacion(ctx, s.id)
    await calcularSalud(ctx, nuevo)
    return resumenSistema(ctx, nuevo, u.rol)
  },
  async ahora({ ctx, u, s }) {
    const l = await lecturaDe(ctx, s.id)
    return l && lecturaPara(l, u.rol)
  },
  async historia({ ctx, u, s, consulta }) {
    return historia(ctx, s, rolDelDinero(u), consulta.periodo, consulta.fecha, consulta.corridos)
  },
  async salud({ ctx, u, s }) {
    return calcularSalud(ctx, s, { rol: u.rol })
  },
  async alertas({ ctx, u, s, consulta }) {
    const filas = await ctx.bd.select().from(alertas)
      .where(and(eq(alertas.sistemaId, s.id), consulta.activas ? isNull(alertas.hasta) : undefined))
      .orderBy(desc(alertas.desde)).limit(200)
    // Activas primero; `activas=false` deja solo las pasadas.
    const ahora = await momentoDe(ctx, s.id)
    const suyas = filas.filter((a) => leToca(a, u.rol, ctx.funciones.apagadas) && (consulta.activas !== false || a.hasta)), ocultas = await ocultasDe(ctx, u.id, suyas)
    return suyas.sort((a, b) => Number(!!a.hasta) - Number(!!b.hasta))
      .map((a) => ({ ...alertaApi(a, u.rol, ahora), ...(ocultas.has(a.id) && { oculta: true as const }) }))
  },
  async catalogo({ consulta }) {
    const q = consulta.q?.toLowerCase()
    // La potencia de lo que no es un panel se dice en kW; con las dos, se acababan mezclando.
    return CATALOGO.filter((c) => (!consulta.tipo || c.type === consulta.tipo) && (!q || c.displayName.toLowerCase().includes(q)))
      .map((c) => (c.type !== 'panel' && c.powerKW !== undefined ? { ...c, powerW: undefined } : c))
  },
}
