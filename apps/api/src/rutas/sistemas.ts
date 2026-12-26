import { randomBytes, randomUUID } from 'node:crypto'
import { and, desc, eq, isNull } from 'drizzle-orm'
import { CATALOGO, equipo as delCatalogo, type EquipoCatalogo } from '@electsun/catalogo'
import type { Api } from '@electsun/contratos'
import { accesos, alertas, asignaciones, clientes, equipos, sistemas, strings, usuarios, type GarantiaGuardada } from '../bd/esquema.ts'
import { alertaApi } from '../alertas.ts'
import { emitirSituacion, momentoDe } from '../consultas/situacion.ts'
import { cifrar, huella } from '../claves.ts'
import { ErrorHttp } from '../contexto.ts'
import { revisar } from '../dominio/compatibilidad.ts'
import { sumarMeses } from '../dominio/tiempo.ts'
import { revisarVencimientos } from '../consultas/equipos.ts'
import { historia } from '../consultas/historia.ts'
import { calcularSalud } from '../consultas/salud.ts'
import { detalleSistema, resumenSistema, sistemasDe } from '../consultas/sistemas.ts'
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

export const TIPO_EQUIPO = { panel: 'panel', inverter: 'inversor', battery: 'bateria' } as const

/** La fila de un equipo del catálogo; la garantía sale de la ficha y la fecha de instalación. */
export function filaEquipo(sistemaId: string, x: { catalogoId: string; cantidad: number; serie: string | null; instalado: string | null; garantias?: GarantiaGuardada[] }, orden: number) {
  const c = exigir(x.catalogoId)
  const anios = typeof c.warrantyYears === 'number' ? c.warrantyYears : null
  const propias = x.garantias ?? []
  const deFicha: GarantiaGuardada[] = anios && x.instalado ? [{ concepto: 'Garantía de producto', vence: sumarMeses(x.instalado, anios * 12), condiciones: null }] : []
  // Lo que dice el papel manda sobre el catálogo en el mismo concepto, con o sin tildes y mayúsculas.
  const garantias = [...deFicha.filter((f) => !propias.some((p) => p.concepto.localeCompare(f.concepto, 'es', { sensitivity: 'base' }) === 0)), ...propias]
  return {
    id: randomUUID(), sistemaId, catalogoId: c.id, tipo: TIPO_EQUIPO[c.type], marca: c.brand, modelo: c.modelSeries,
    cantidad: x.cantidad, serie: x.serie, instalado: x.instalado, orden,
    garantias,
  }
}

export const sistemasRutas: Manejadores<
  'sistemas' | 'crearSistema' | 'revisarSistema' | 'sistema' | 'cambiarEscena' | 'crearAcceso' | 'marcarAveria' | 'ahora' | 'historia' | 'salud' | 'alertas' | 'catalogo'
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
    const sistema = await ctx.bd.transaction(async (tx) => {
      // Mismo correo, mismo cliente.
      let [cliente] = correo ? await tx.select().from(clientes).where(eq(clientes.correo, correo)) : []
      // Con solo saber un correo, un técnico no se asigna el cliente de otro ni ve sus datos.
      if (cliente && u.rol === 'tecnico') {
        const [suyo] = await tx.select({ id: sistemas.id }).from(asignaciones).innerJoin(sistemas, eq(asignaciones.sistemaId, sistemas.id))
          .where(and(eq(asignaciones.tecnicoId, u.id), eq(sistemas.clienteId, cliente.id))).limit(1)
        if (!suyo) throw new ErrorHttp(409, 'correo_con_cuenta', 'Ese correo ya tiene cuenta. Pide a la oficina que te lo asigne.')
      }
      if (!cliente) {
        ;[cliente] = await tx.insert(clientes).values({ nombre: e.cliente.nombre, correo, telefono: e.cliente.telefono }).returning()
        if (correo && !(await tx.select().from(usuarios).where(eq(usuarios.correo, correo))).length) {
          // Cuenta sin clave utilizable hasta que se le asigne una.
          await tx.insert(usuarios).values({ nombre: e.cliente.nombre, correo, rol: 'cliente', clienteId: cliente!.id, claveHash: await cifrar(randomUUID()) })
        }
      }
      const [s] = await tx.insert(sistemas).values({
        clienteId: cliente!.id, nombre: e.nombre, tipo: e.tipo, escena: e.escena, sector: e.sector,
        latitud: e.latitud, longitud: e.longitud, instalado: e.instalado,
        direccion: e.direccion || null, contrato: e.contrato,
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
      if (u.rol === 'tecnico') await tx.insert(asignaciones).values({ sistemaId: s!.id, tecnicoId: u.id })
      return s!
    })
    await revisarVencimientos(ctx, sistema.id)
    return { sistema: await detalleSistema(ctx, sistema, u.rol), avisos }
  },
  async sistema({ ctx, u, s }) {
    return detalleSistema(ctx, s, u.rol)
  },
  async cambiarEscena({ ctx, u, s, entrada }) {
    const [nuevo] = await ctx.bd.update(sistemas).set({ escena: entrada.escena }).where(eq(sistemas.id, s.id)).returning()
    return resumenSistema(ctx, nuevo!, u.rol)
  },
  async crearAcceso({ ctx, s }) {
    // Solo la cuenta de cliente de este sistema: nunca una de técnico o de oficina que tenga su correo.
    const [cuenta] = await ctx.bd.select({ id: usuarios.id }).from(usuarios).where(and(eq(usuarios.clienteId, s.clienteId), eq(usuarios.rol, 'cliente'))).limit(1)
    if (!cuenta) throw new ErrorHttp(409, 'sin_cuenta', 'Este cliente no tiene cuenta: le falta un correo propio.')
    const codigo = randomBytes(24).toString('base64url')
    const vence = new Date(ctx.ahora().getTime() + 72 * 3_600_000)
    const fila = { usuarioId: cuenta.id, huella: huella(codigo), vence }
    await ctx.bd.insert(accesos).values(fila).onConflictDoUpdate({ target: accesos.usuarioId, set: fila })
    return { enlace: `${ctx.config.urlApp}/acceso?c=${codigo}`, vence: vence.toISOString() }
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
    return filas.filter((a) => consulta.activas !== false || a.hasta)
      .sort((a, b) => Number(!!a.hasta) - Number(!!b.hasta))
      .map((a) => alertaApi(a, u.rol, ahora))
  },
  async catalogo({ consulta }) {
    const q = consulta.q?.toLowerCase()
    return CATALOGO.filter((c) => (!consulta.tipo || c.type === consulta.tipo) && (!q || c.displayName.toLowerCase().includes(q)))
  },
}
