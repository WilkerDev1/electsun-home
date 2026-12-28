/**
 * Las tablas del escritorio y el buscador global. Cada una parte de lo que la cuenta puede ver (los sistemas de
 * `sistemasDe`) y recorta por rol igual que la ruta del sistema: lo ajeno no entra ni en las filas, ni en los
 * desplegables, ni en las cuentas. El buscador de texto corre sobre lo ya recortado: con una serie entera, un cliente
 * no encuentra lo que solo ve enmascarada.
 */
import { and, asc, eq, inArray, isNotNull, isNull, ne, or } from 'drizzle-orm'
import { encendida, type Api } from '@electsun/contratos'
import { conHora, SIN_DESHACER } from './agenda.ts'
import { paraOficina, visitasDeCotizaciones } from './cotizaciones.ts'
import { apuntadasDe } from './cuotas.ts'
import { visitaDeCotizacion } from './para-cliente.ts'
import { anotarEntregas, plazosDe } from './deshacer.ts'
import { alertaApi, leToca } from '../alertas.ts'
import { alertas, asignaciones, clientes, cotizaciones, equipos, facturas, fotos, solicitudes, strings, usuarios, visitas } from '../bd/esquema.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import { esta } from '../funciones.ts'
import { redondo } from '../dominio/dato.ts'
import { diaLocal, sumarDias, ZONA } from '../dominio/tiempo.ts'
import { ESTADO_SISTEMA, etiqueta, GRAVEDAD } from '../etiquetas.ts'
import { armarPerfil, enmascarar, estadoGarantia, nombreDe } from './equipos.ts'
import { accesosDe, contactosDe, resumenDe } from './clientes.ts'
import { imagenDe } from './ficha.ts'
import { flota } from './flota.ts'
import { conSistema, sistemasDe, VISITA_ABIERTA, type Quien, type Sistema } from './sistemas.ts'
import { conceptoDe, periodoDe } from '../rutas/servicios.ts'
import { armarResumen } from './visitas.ts'

/** El tope de un CSV: más que cualquier tabla real de este negocio. Por encima no se corta: se pide filtrar. */
export const TOPE_CSV = 100_000

// ── El motor común ─────────────────────────────────────────────────────────
export const normal = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** Todas las palabras, en cualquier orden. */
export function coincide(q: string | undefined, textos: (string | null | undefined)[]): boolean {
  if (!q) return true
  const todo = normal(textos.filter(Boolean).join(' '))
  return normal(q).split(/\s+/).every((p) => todo.includes(p))
}

/** Ningún identificador: para un `in` que no debe encontrar nada. */
const NINGUNO = '00000000-0000-0000-0000-000000000000'

type Orden = string | number | null | undefined
interface Consulta { q?: string; orden?: string; pagina: number; porPagina: number; formato: 'json' | 'csv' }
type Opcion = [valor: string, etiqueta: string] | null

interface Tabla<F> {
  /** Desempata siempre igual: sin esto, una fila podría salir en dos páginas. */
  clave: (f: F) => string
  porDefecto: string
  orden: Record<string, (f: F) => Orden>
  texto: (f: F) => (string | null | undefined)[]
  filtros: (((f: F) => boolean) | false)[]
  opciones: Record<string, (f: F) => Opcion>
}

const comparar = new Intl.Collator('es', { numeric: true, sensitivity: 'base' })

export function paginar<F>(todas: F[], c: Consulta, t: Tabla<F>) {
  const pedido = c.orden || t.porDefecto
  const alReves = pedido.startsWith('-')
  const campo = alReves ? pedido.slice(1) : pedido
  const valor = Object.hasOwn(t.orden, campo) ? t.orden[campo]! : null
  if (!valor) throw new ErrorHttp(400, 'orden_invalido', `Se puede ordenar por: ${Object.keys(t.orden).join(', ')}.`)

  const opciones: Record<string, { valor: string; etiqueta: string; n: number }[]> = {}
  for (const [nombre, de] of Object.entries(t.opciones)) {
    const cuenta = new Map<string, { valor: string; etiqueta: string; n: number }>()
    for (const f of todas) {
      const o = de(f)
      if (!o) continue
      const hay = cuenta.get(o[0])
      if (hay) hay.n++
      else cuenta.set(o[0], { valor: o[0], etiqueta: o[1], n: 1 })
    }
    opciones[nombre] = [...cuenta.values()].sort((a, b) => comparar.compare(a.etiqueta, b.etiqueta))
  }

  const filtradas = todas.filter((f) => t.filtros.every((pasa) => !pasa || pasa(f)) && (!c.q || coincide(c.q, t.texto(f))))
  filtradas.sort((a, b) => {
    const x = valor(a), y = valor(b)
    const vacioX = x === null || x === undefined || x === '', vacioY = y === null || y === undefined || y === ''
    // Lo que no se sabe va al final en los dos sentidos: ni primero ni como un cero.
    const r = vacioX || vacioY ? Number(vacioX) - Number(vacioY)
      : (typeof x === 'number' && typeof y === 'number' ? x - y : comparar.compare(String(x), String(y))) * (alReves ? -1 : 1)
    return r || (t.clave(a) < t.clave(b) ? -1 : 1)
  })

  const csv = c.formato === 'csv'
  // Un archivo cortado sin avisar pasaría por completo.
  if (csv && filtradas.length > TOPE_CSV) throw new ErrorHttp(400, 'csv_grande', 'Son demasiadas filas para un archivo: filtra por sistema o por fechas.')
  const porPagina = csv ? TOPE_CSV : c.porPagina, pagina = csv ? 1 : c.pagina
  return { filtradas, filas: filtradas.slice((pagina - 1) * porPagina, pagina * porPagina), totalFilas: filtradas.length, pagina, porPagina, opciones }
}

const igual = <F>(pedido: string | undefined, de: (f: F) => string | null) => pedido !== undefined && ((f: F) => de(f) === pedido)
const entre = <F>(desde: string | undefined, hasta: string | undefined, dia: (f: F) => string) =>
  (desde !== undefined || hasta !== undefined) && ((f: F) => (!desde || dia(f) >= desde) && (!hasta || dia(f) <= hasta))
const siNo = (x: boolean): Opcion => (x ? ['true', 'Sí'] : ['false', 'No'])
const opcion = (x: string | null): Opcion => (x === null ? null : [x, etiqueta(x)])
const propia = (x: string | null): Opcion => (x === null ? null : [x, x])

/** Los sistemas de la cuenta, o solo los de un cliente, por id, con sus ids listos para un `in`. */
async function alcance(ctx: Ctx, u: Quien, clienteId?: string) {
  const lista = await sistemasDe(ctx, u, clienteId)
  const porId = new Map(lista.map((s) => [s.id, s]))
  return { lista, porId, ids: lista.length ? [...porId.keys()] : [NINGUNO] }
}
/** Los nombres de cliente solo van a quien atiende: al cliente no le hace falta el suyo en cada fila. */
async function nombresCliente(ctx: Ctx, u: Quien): Promise<Map<string, string>> {
  if (u.rol === 'cliente') return new Map()
  return new Map((await ctx.bd.select({ id: clientes.id, nombre: clientes.nombre }).from(clientes)).map((c) => [c.id, c.nombre]))
}

// ── Sistemas ───────────────────────────────────────────────────────────────
const GRAVEDAD_ESTADO: Record<Api.EstadoFlota, number> = { falla: 0, aviso: 1, sin_conexion: 2, sin_datos: 3, bien: 4 }

export async function listaSistemas(ctx: Ctx, u: Quien, c: Api.ConsultaSistemas): Promise<Api.PaginaSistemas> {
  const { lista, porId, ids } = await alcance(ctx, u)
  const f = await flota(ctx, u)
  const asignados = c.tecnico && u.rol !== 'cliente'
    ? new Set((await ctx.bd.select({ s: asignaciones.sistemaId }).from(asignaciones).where(and(eq(asignaciones.tecnicoId, c.tecnico), inArray(asignaciones.sistemaId, ids)))).map((x) => x.s))
    : new Set<string>()
  const todas: Api.FilaSistema[] = lista.length ? f.sistemas.map((x) => ({
    ...x, instalado: porId.get(x.id)!.instalado,
    ...(u.rol === 'cliente' ? { cliente: null, tecnico: null } : null),
  })) : []
  const { filtradas: _, ...p } = paginar(todas, c, {
    clave: (x) => x.id,
    porDefecto: 'nombre',
    orden: {
      nombre: (x) => x.nombre, cliente: (x) => x.cliente, provincia: (x) => x.provincia, tipo: (x) => x.tipo, estado: (x) => GRAVEDAD_ESTADO[x.estado],
      potenciaKwp: (x) => x.potenciaKwp, salud: (x) => x.salud, alertas: (x) => x.alertas, socPct: (x) => x.socPct.valor, produccionW: (x) => x.produccionW.valor,
      consumoW: (x) => x.consumoW.valor, hoyKwh: (x) => x.hoyKwh.valor, rendimiento: (x) => x.rendimiento.valor, ultimaLectura: (x) => x.ultimaLectura, instalado: (x) => x.instalado,
    },
    texto: (x) => [x.nombre, x.cliente, x.sector, x.provincia],
    filtros: [
      igual(c.estado, (x) => x.estado), igual(c.tipo, (x) => x.tipo), igual(c.provincia, (x) => x.provincia),
      c.tecnico !== undefined && ((x) => asignados.has(x.id)),
    ],
    opciones: {
      estado: (x) => [x.estado, ESTADO_SISTEMA[x.estado]], tipo: (x) => opcion(x.tipo), provincia: (x) => propia(x.provincia),
      ...(u.rol === 'cliente' ? null : { tecnico: (x: Api.FilaSistema): Opcion => (x.tecnico ? [x.tecnico.id, x.tecnico.nombre] : null) }),
    },
  })
  return p
}

// ── Clientes ───────────────────────────────────────────────────────────────
const ACCESO: Record<Api.AccesoCliente['estado'], string> = { entra: 'Entra', invitado: 'Invitado', sin: 'Sin acceso' }

/** Con `clienteId`, solo ese. */
export async function listaClientes(ctx: Ctx, u: Quien, c: Api.ConsultaClientes, clienteId?: string): Promise<Api.PaginaClientes> {
  if (c.debeDias !== undefined && u.rol !== 'administrador') throw new ErrorHttp(403, 'solo_oficina', 'Lo que se debe lo ve la oficina.')
  const { lista, ids } = await alcance(ctx, u, clienteId)
  const suyos = new Map<string, Sistema[]>()
  for (const s of lista) suyos.get(s.clienteId)?.push(s) ?? suyos.set(s.clienteId, [s])
  // La oficina ve también al que aún no tiene sistema o se quedó sin él; el técnico, solo a quien atiende.
  const todos = (await ctx.bd.select().from(clientes).where(clienteId ? eq(clientes.id, clienteId) : undefined)).filter((x) => u.rol === 'administrador' || suyos.has(x.id))
  const deTodos = todos.map((x) => x.id)
  const [filasEquipos, abiertas, agenda, acceso, demas, resumen] = await Promise.all([
    ctx.bd.select().from(equipos).where(and(inArray(equipos.sistemaId, ids), isNull(equipos.retirado))),
    ctx.bd.select({ s: alertas.sistemaId, asunto: alertas.asunto }).from(alertas).where(and(inArray(alertas.sistemaId, ids), isNull(alertas.hasta)))
      .then((L) => L.filter((a) => a.asunto !== 'contrato' || encendida('planes', ctx.funciones.apagadas))),
    ctx.bd.select().from(visitas).where(and(inArray(visitas.sistemaId, ids), inArray(visitas.estado, [...VISITA_ABIERTA]))).then((v) => conHora(ctx, v)),
    accesosDe(ctx, deTodos), contactosDe(ctx, deTodos), resumenDe(ctx, u, lista),
  ])
  const hoy = diaLocal(ctx.ahora(), ZONA)

  const filas: Api.FilaCliente[] = todos.map((x) => {
    const sus = suyos.get(x.id) ?? []
    const de = new Set(sus.map((s) => s.id))
    const kwp = sus.map((s) => armarPerfil({ equipos: filasEquipos.filter((e) => e.sistemaId === s.id), strings: [] }).potenciaKwp).filter((k) => k !== null)
    const proxima = agenda.filter((v) => de.has(v.sistemaId) && (v.estado !== 'programada' || v.dia !== null) && diaLocal(v.programada, ZONA) >= hoy).sort((a, b) => a.programada.getTime() - b.programada.getTime())[0]
    const entra = acceso(x.id)
    return {
      id: x.id, nombre: x.nombre, correo: x.correo, telefono: x.telefono,
      sistemas: sus.map((s) => ({ id: s.id, nombre: s.nombre })),
      provincias: [...new Set(sus.map((s) => s.provincia).filter((p) => p !== null))],
      potenciaKwp: kwp.length ? redondo(kwp.reduce((a, b) => a + b, 0)) : null,
      alertas: abiertas.filter((a) => de.has(a.s)).length,
      proximaVisita: proxima?.programada.toISOString() ?? null,
      cuenta: entra.estado === 'entra', acceso: entra,
      contacto: x.contacto ? { nombre: x.contacto, que: x.contactoQue } : null,
      ...resumen.deCliente(x, sus),
    }
  })
  // Filtrar u ordenar por algo apagado diría lo que no se enseña.
  if (!esta(ctx, 'cobros')) c = { ...c, debeDias: undefined, orden: /^-?debe$/.test(c.orden ?? '') ? undefined : c.orden }
  if (!esta(ctx, 'planes')) c = { ...c, sinPlan: undefined }
  const debeDesde = (x: Api.FilaCliente) => x.debe?.map((d) => d.desde).sort()[0] ?? null
  const limite = c.debeDias === undefined ? null : sumarDias(hoy, -c.debeDias)
  const { filtradas: _, ...p } = paginar(filas, c, {
    clave: (x) => x.id,
    porDefecto: 'nombre',
    orden: {
      nombre: (x) => x.nombre, sistemas: (x) => x.sistemas.length, potenciaKwp: (x) => x.potenciaKwp, alertas: (x) => x.alertas, proximaVisita: (x) => x.proximaVisita,
      ultimaVisita: (x) => x.ultimaVisita, esperaDesde: (x) => x.esperaDesde, desde: (x) => x.desde, acceso: (x) => ['sin', 'invitado', 'entra'].indexOf(x.acceso!.estado),
      // Dos monedas no se suman: se ordena por lo que más lleva sin pagarse.
      debe: debeDesde,
    },
    texto: (x) => [x.nombre, x.correo, x.telefono, x.contacto?.nombre, ...(demas.get(x.id) ?? []).flatMap((k) => [k.nombre, k.telefono, k.correo]), ...x.sistemas.map((s) => s.nombre), ...x.provincias],
    filtros: [
      c.provincia !== undefined && ((x) => x.provincias.includes(c.provincia!)),
      c.cuenta !== undefined && ((x) => x.cuenta === c.cuenta),
      igual(c.acceso, (x) => x.acceso!.estado),
      limite !== null && ((x) => { const d = debeDesde(x); return d !== null && d <= limite }),
      c.sinPlan !== undefined && ((x) => (x.planes!.vigentes < x.planes!.de) === c.sinPlan),
    ],
    // Un cliente con sistemas en dos provincias cuenta en la primera: el desplegable filtra por cualquiera.
    opciones: { provincia: (x) => propia(x.provincias[0] ?? null), cuenta: (x) => siNo(x.cuenta), acceso: (x) => [x.acceso!.estado, ACCESO[x.acceso!.estado]] },
  })
  return p
}

// ── Visitas ────────────────────────────────────────────────────────────────
export async function listaVisitas(ctx: Ctx, u: Quien, c: Api.ConsultaVisitas): Promise<Api.PaginaVisitas> {
  const { porId, ids } = await alcance(ctx, u, c.cliente)
  const [todas, nombres, deTecnicos] = await Promise.all([
    ctx.bd.select().from(visitas).where(and(inArray(visitas.sistemaId, ids), u.rol === 'cliente' ? ne(visitas.estado, 'cancelada') : SIN_DESHACER)).then((v) => conHora(ctx, v)),
    nombresCliente(ctx, u),
    ctx.bd.select({ id: usuarios.id, nombre: usuarios.nombre }).from(usuarios).where(ne(usuarios.rol, 'cliente')),
  ])
  const tecnico = new Map(deTecnicos.map((t) => [t.id, t.nombre]))
  const filas = todas.map((v) => {
    const s = porId.get(v.sistemaId)!
    // Lo que aún no se ha validado, para el cliente solo existe: sin salud ni resumen, tampoco para ordenar o buscar.
    const velada = u.rol === 'cliente' && v.estado !== 'cerrada'
    return {
      v, s, velada, cliente: nombres.get(s.clienteId) ?? null, tecnico: v.tecnicoId ? tecnico.get(v.tecnicoId) ?? null : null,
      salud: velada ? null : v.estado === 'cerrada' ? v.salud : (v.saludCalculada?.puntaje ?? null),
      resumen: velada ? null : v.resumen,
    }
  })
  type F = (typeof filas)[number]
  const p = paginar<F>(filas, c, {
    clave: (x) => x.v.id,
    porDefecto: '-programada',
    orden: {
      programada: (x) => x.v.programada.getTime(), cerrada: (x) => x.v.cerrada?.getTime(), sistema: (x) => x.s.nombre, cliente: (x) => x.cliente,
      provincia: (x) => x.s.provincia, tipo: (x) => x.v.tipo, estado: (x) => x.v.estado, tecnico: (x) => x.tecnico, salud: (x) => x.salud,
    },
    texto: (x) => [x.s.nombre, x.s.sector, x.s.provincia, x.cliente, x.tecnico, x.v.motivo, x.resumen, x.v.tipo, x.v.estado.replaceAll('_', ' ')],
    filtros: [
      igual(c.estado, (x) => x.v.estado), igual(c.tipo, (x) => x.v.tipo), igual(c.sistema, (x) => x.s.id), igual(c.tecnico, (x) => x.v.tecnicoId),
      igual(c.provincia, (x) => x.s.provincia), entre<F>(c.desde, c.hasta, (x) => diaLocal(x.v.programada, x.s.zonaHoraria)),
    ],
    opciones: {
      estado: (x) => opcion(x.v.estado), tipo: (x) => opcion(x.v.tipo), sistema: (x) => [x.s.id, x.s.nombre], provincia: (x) => propia(x.s.provincia),
      ...(u.rol === 'cliente' ? null : { tecnico: (x: F): Opcion => (x.v.tecnicoId ? [x.v.tecnicoId, x.tecnico!] : null) }),
    },
  })

  // Lo caro (portada, avance, contacto) solo se arma para las filas que se devuelven.
  const deLaPagina = p.filas.map((x) => x.v.id), sistemasDeLaPagina = [...new Set(p.filas.map((x) => x.s.id))]
  const [filasFotos, filasEquipos, filasStrings, contactos] = p.filas.length ? await Promise.all([
    ctx.bd.select().from(fotos).where(inArray(fotos.visitaId, deLaPagina)).orderBy(asc(fotos.tomada)),
    ctx.bd.select().from(equipos).where(and(inArray(equipos.sistemaId, sistemasDeLaPagina), isNull(equipos.retirado))).orderBy(asc(equipos.orden)),
    ctx.bd.select().from(strings).where(inArray(strings.sistemaId, sistemasDeLaPagina)).orderBy(asc(strings.mppt), asc(strings.nombre)),
    u.rol === 'cliente' ? [] : ctx.bd.select().from(clientes).where(inArray(clientes.id, p.filas.map((x) => x.s.clienteId))),
  ]) : [[], [], [], []]
  const contactoDe = new Map(contactos.map((x) => [x.id, x]))
  const { filtradas: _, filas: pagina, ...resto } = p
  return {
    ...resto,
    filas: pagina.map(({ v, s, velada, cliente, tecnico }): Api.FilaVisita => {
      const k = contactoDe.get(s.clienteId)
      const r = armarResumen(ctx, v, u.rol, {
        s, tecnico, fotos: filasFotos.filter((f) => f.visitaId === v.id),
        contacto: k ? { nombre: k.nombre, telefono: k.telefono, direccion: s.direccion, latitud: s.latitud, longitud: s.longitud } : null,
        perfil: armarPerfil(v.sistemaInicial ?? { equipos: filasEquipos.filter((e) => e.sistemaId === s.id), strings: filasStrings.filter((x) => x.sistemaId === s.id) }),
      })
      return { ...r, ...(velada ? { salud: null, resumen: null, avance: 0, portada: null } : null), provincia: s.provincia, cliente }
    }),
  }
}

// ── Alertas ────────────────────────────────────────────────────────────────
const PESO = { critica: 0, aviso: 1, info: 2 } as const

export async function listaAlertas(ctx: Ctx, u: Quien, c: Api.ConsultaAlertas): Promise<Api.PaginaAlertas> {
  const { porId, ids } = await alcance(ctx, u)
  const todas = (await ctx.bd.select().from(alertas).where(inArray(alertas.sistemaId, ids))).filter((a) => leToca(a, u.rol, ctx.funciones.apagadas))
  const asignados = c.tecnico && u.rol !== 'cliente'
    ? new Set((await ctx.bd.select({ s: asignaciones.sistemaId }).from(asignaciones).where(and(eq(asignaciones.tecnicoId, c.tecnico), inArray(asignaciones.sistemaId, ids)))).map((x) => x.s))
    : new Set<string>()
  const ahora = ctx.ahora()
  // La situación solo cambia el texto de las abiertas. Se calcula de una vez para todos, y solo si hay alguna.
  const situaciones = todas.some((a) => !a.hasta) ? new Map((await flota(ctx, u)).sistemas.map((s) => [s.id, s.situacion])) : new Map<string, Api.Situacion>()
  const hechas = new Map<string, Api.Alerta>()
  const texto = (a: (typeof todas)[number]) => {
    let x = hechas.get(a.id)
    if (!x) {
      const s = porId.get(a.sistemaId)!
      hechas.set(a.id, (x = alertaApi(a, u.rol, { s: situaciones.get(s.id)!, zona: s.zonaHoraria, momento: ahora, escena: s.escena })))
    }
    return x
  }
  type F = (typeof todas)[number]
  const de = (a: F) => porId.get(a.sistemaId)!
  const p = paginar<F>(todas, c, {
    clave: (a) => a.id,
    porDefecto: '-desde',
    orden: {
      desde: (a) => a.desde.getTime(), hasta: (a) => a.hasta?.getTime(), gravedad: (a) => PESO[a.gravedad], sistema: (a) => de(a).nombre,
      provincia: (a) => de(a).provincia, asunto: (a) => a.asunto, titulo: (a) => texto(a).titulo,
    },
    texto: (a) => [de(a).nombre, de(a).provincia, texto(a).titulo, texto(a).detalle, texto(a).tecnico],
    filtros: [
      igual(c.gravedad, (a) => a.gravedad), igual(c.asunto, (a) => a.asunto), igual(c.sistema, (a) => a.sistemaId),
      c.abierta !== undefined && ((a) => !a.hasta === c.abierta), igual(c.provincia, (a) => de(a).provincia),
      c.tecnico !== undefined && ((a) => asignados.has(a.sistemaId)),
      c.antes !== undefined && ((a) => a.desde.getTime() < Date.parse(c.antes!)),
      c.vencimientos !== undefined && ((a) => (a.asunto === 'garantia' || a.asunto === 'contrato') === c.vencimientos),
      entre<F>(c.desde, c.hasta, (a) => diaLocal(a.desde, de(a).zonaHoraria)),
    ],
    opciones: {
      gravedad: (a) => [a.gravedad, GRAVEDAD[a.gravedad]], abierta: (a) => siNo(!a.hasta), asunto: (a) => opcion(a.asunto), sistema: (a) => [a.sistemaId, de(a).nombre], provincia: (a) => propia(de(a).provincia),
    },
  })
  const { filtradas: _, filas, ...resto } = p
  return { ...resto, filas: filas.map((a) => ({ sistemaId: a.sistemaId, sistema: de(a).nombre, provincia: de(a).provincia, alerta: texto(a) })) }
}

// ── Equipos ────────────────────────────────────────────────────────────────
/** La que antes vence de las vigentes; si no queda ninguna, la última que venció. */
function garantiaDe(garantias: { vence: string }[], hoy: string) {
  const vigentes = garantias.map((g) => g.vence).filter((v) => v >= hoy).sort()
  const vence = vigentes[0] ?? garantias.map((g) => g.vence).sort().at(-1) ?? null
  return { garantiaVence: vence, garantiaEstado: vence === null ? null : estadoGarantia(vence, hoy) }
}

async function equiposDe(ctx: Ctx, u: Quien) {
  const { porId, ids } = await alcance(ctx, u)
  const filas = await ctx.bd.select().from(equipos).where(and(inArray(equipos.sistemaId, ids), isNull(equipos.retirado))).orderBy(asc(equipos.orden))
  return armarPerfil({ equipos: filas, strings: [] }).equipos.map((e): Api.FilaEquipo => {
    const s = porId.get(e.sistemaId)!
    return {
      id: e.id, sistemaId: s.id, sistema: s.nombre, tipo: e.tipo, catalogoId: e.catalogoId, marca: e.marca, modelo: e.modelo, cantidad: e.cantidad,
      serie: u.rol === 'cliente' ? enmascarar(e.serie) : e.serie,
      instalado: e.instalado, ...garantiaDe(e.garantias, diaLocal(ctx.ahora(), s.zonaHoraria)), imagen: imagenDe(e),
    }
  })
}

export async function listaEquipos(ctx: Ctx, u: Quien, c: Api.ConsultaEquipos): Promise<Api.PaginaEquipos> {
  const todos = await equiposDe(ctx, u), modelos = new Map<string, { en: Set<string>; unidades: number }>()
  for (const e of todos) {
    if (!e.catalogoId) continue
    const m = modelos.get(e.catalogoId) ?? { en: new Set<string>(), unidades: 0 }
    m.en.add(e.sistemaId); m.unidades += e.cantidad; modelos.set(e.catalogoId, m)
  }
  const { filtradas: _, ...p } = paginar(todos, c, {
    clave: (e) => e.id,
    porDefecto: 'sistema',
    orden: {
      sistema: (e) => e.sistema, tipo: (e) => e.tipo, marca: (e) => e.marca, modelo: (e) => e.modelo, cantidad: (e) => e.cantidad,
      serie: (e) => e.serie, instalado: (e) => e.instalado, garantiaVence: (e) => e.garantiaVence,
    },
    texto: (e) => [e.sistema, e.tipo, e.marca, e.modelo, e.serie],
    filtros: [
      igual(c.tipo, (e) => e.tipo), igual(c.marca, (e) => e.marca), igual(c.sistema, (e) => e.sistemaId),
      igual(c.garantia, (e) => e.garantiaEstado ?? 'sin_garantia'), igual(c.catalogo, (e) => e.catalogoId),
    ],
    opciones: {
      tipo: (e) => opcion(e.tipo), marca: (e) => propia(e.marca || null), sistema: (e) => [e.sistemaId, e.sistema],
      garantia: (e) => opcion(e.garantiaEstado ?? 'sin_garantia'),
    },
  })
  return { ...p, modelos: [...modelos].map(([catalogoId, m]) => ({ catalogoId, sistemas: m.en.size, unidades: m.unidades })) }
}

// ── Cotizaciones y facturas ────────────────────────────────────────────────
const sumas = (filas: { moneda: 'DOP' | 'USD'; total: number }[]) => (['DOP', 'USD'] as const).flatMap((moneda) => {
  const de = filas.filter((f) => f.moneda === moneda)
  return de.length ? [{ moneda, total: redondo(de.reduce((a, f) => a + f.total, 0)), n: de.length }] : []
})

/** Las de sus sistemas y, si se piden, las de un cliente que aún no tiene ninguno. */
async function cotizacionesDe(ctx: Ctx, u: Quien, c: Api.ConsultaCotizaciones, sinSistema: boolean): Promise<Api.PaginaCotizacionesTodas> {
  const alcanza = await alcance(ctx, u, c.cliente), { porId } = alcanza, ids = u.sinDinero ? [] : alcanza.ids
  // Mirando como otro, solo lo de ese sistema: lo cotizado sin sistema tampoco.
  if (u.solo) sinSistema = false
  // Lo ajeno no entra ni pidiéndolo por su nombre.
  const suCliente = u.rol === 'cliente' ? eq(cotizaciones.clienteId, u.clienteId ?? NINGUNO) : isNotNull(cotizaciones.clienteId)
  const [todas, nombres] = await Promise.all([
    ctx.bd.select().from(cotizaciones).where(and(
      or(inArray(cotizaciones.sistemaId, ids), sinSistema ? and(suCliente, c.cliente ? eq(cotizaciones.clienteId, c.cliente) : undefined) : undefined),
      u.rol === 'cliente' ? ne(cotizaciones.estado, 'borrador') : undefined)),
    nombresCliente(ctx, u),
  ])
  await anotarEntregas(ctx, u, todas)
  const visitaDe = await visitasDeCotizaciones(ctx, todas)
  const filas = todas.map((x): Api.FilaCotizacionTodas => {
    const s = x.sistemaId ? porId.get(x.sistemaId)! : null, clienteId = s?.clienteId ?? x.clienteId!
    return {
      id: x.id, numero: x.numero, sistemaId: s?.id ?? null, sistema: s?.nombre ?? null, clienteId, cliente: nombres.get(clienteId) ?? null, motivo: x.motivo,
      estado: x.estado === 'enviada' && x.vence < diaLocal(ctx.ahora(), s?.zonaHoraria ?? ZONA) ? 'vencida' : x.estado,
      vence: x.vence, moneda: x.moneda, total: x.total, cubierto: x.cubierto,
      enviada: x.enviada?.toISOString() ?? null, lineas: x.lineas, subtotal: x.subtotal, impuesto: x.impuesto, hallazgoId: x.hallazgoId,
      visita: visitaDe.has(x.id) ? visitaDeCotizacion(visitaDe.get(x.id)!) : null, duracionMin: x.duracionMin, ...(x.nota && { nota: x.nota }),
    }
  })
  const { filtradas, ...p } = paginar(filas, c, {
    clave: (x) => x.id,
    porDefecto: '-numero',
    orden: { numero: (x) => x.numero, sistema: (x) => x.sistema, cliente: (x) => x.cliente, motivo: (x) => x.motivo, estado: (x) => x.estado, vence: (x) => x.vence, total: (x) => x.total },
    texto: (x) => [x.numero, x.sistema, x.cliente, x.motivo, x.estado],
    filtros: [igual(c.estado, (x) => x.estado), igual(c.sistema, (x) => x.sistemaId), entre(c.desde, c.hasta, (x: Api.FilaCotizacionTodas) => x.vence)],
    opciones: { estado: (x) => opcion(x.estado), sistema: (x) => (x.sistemaId ? [x.sistemaId, x.sistema!] : null) },
  })
  // Solo de las que se enseñan.
  if (u.rol === 'administrador') {
    const porFila = new Map(todas.map((x) => [x.id, x])), suyas = p.filas.map((f) => porFila.get(f.id)!)
    const oficina = await paraOficina(ctx, suyas, (x) => diaLocal(ctx.ahora(), (x.sistemaId && porId.get(x.sistemaId)?.zonaHoraria) || ZONA))
    p.filas = p.filas.map((f) => ({ ...f, ...oficina.get(f.id) }))
  }
  return { ...p, sumas: sumas(filtradas) }
}

export const listaCotizacionesTodas = (ctx: Ctx, u: Quien, c: Api.ConsultaCotizaciones) => cotizacionesDe(ctx, u, c, true)

export async function listaCotizaciones(ctx: Ctx, u: Quien, c: Api.ConsultaCotizaciones): Promise<Api.PaginaCotizaciones> {
  const p = await cotizacionesDe(ctx, u, c, false)
  return { ...p, filas: conSistema(p.filas).map(({ clienteId: _, sistema, ...x }) => ({ ...x, sistema: sistema! })) }
}

export async function listaFacturas(ctx: Ctx, u: Quien, c: Api.ConsultaFacturas): Promise<Api.PaginaFacturas> {
  if (c.anuladas && u.rol !== 'administrador') throw new ErrorHttp(403, 'solo_oficina', 'Lo anulado lo ve la oficina.')
  const alcanza = await alcance(ctx, u, c.cliente), { porId } = alcanza, ids = u.sinDinero ? [] : alcanza.ids
  const [todas, nombres] = await Promise.all([
    ctx.bd.select().from(facturas).where(and(inArray(facturas.sistemaId, ids), c.anuladas ? isNotNull(facturas.anulada) : isNull(facturas.anulada))),
    nombresCliente(ctx, u),
  ])
  const apuntadas = await apuntadasDe(ctx, todas)
  const filas = todas.map((x): Api.FilaFactura => {
    const s = porId.get(x.sistemaId)!
    return {
      id: x.id, numero: x.numero, sistemaId: s.id, sistema: s.nombre, cliente: nombres.get(s.clienteId) ?? null, estado: x.estado,
      emitida: x.emitida, moneda: x.moneda, total: x.total, pagada: x.pagada, formaPago: x.formaPago,
      concepto: conceptoDe(x), cotizacionId: x.cotizacionId, periodo: periodoDe(x), comprobante: x.comprobante,
      anulada: x.anulada && { ts: x.anulada.ts, motivo: x.anulada.motivo },
      ...(apuntadas.has(x.id) && { apuntada: apuntadas.get(x.id)! }),
    }
  })
  const { filtradas, ...p } = paginar(filas, c, {
    clave: (x) => x.id,
    porDefecto: '-emitida',
    orden: { numero: (x) => x.numero, sistema: (x) => x.sistema, cliente: (x) => x.cliente, estado: (x) => x.estado, emitida: (x) => x.emitida, total: (x) => x.total, pagada: (x) => x.pagada },
    texto: (x) => [x.numero, x.sistema, x.cliente, x.estado, x.concepto, x.comprobante],
    filtros: [igual(c.estado, (x) => x.estado), igual(c.sistema, (x) => x.sistemaId), entre(c.desde, c.hasta, (x: Api.FilaFactura) => x.emitida)],
    opciones: { estado: (x) => opcion(x.estado), sistema: (x) => [x.sistemaId, x.sistema] },
  })
  // Deshacer un cobro es de la oficina, y solo un rato: se dice hasta cuándo de los que se enseñan.
  if (u.rol === 'administrador') {
    const plazo = await plazosDe(ctx, 'cobro', p.filas.filter((f) => f.estado === 'pagada').map((f) => f.id))
    p.filas = p.filas.map((f) => (plazo.has(f.id) ? { ...f, deshacerHasta: plazo.get(f.id)! } : f))
  }
  return { ...p, sumas: sumas(filtradas) }
}

// ── Solicitudes ────────────────────────────────────────────────────────────
export async function listaSolicitudes(ctx: Ctx, u: Quien, c: Api.ConsultaSolicitudes): Promise<Api.PaginaSolicitudes> {
  const { porId, ids } = await alcance(ctx, u, c.cliente)
  const [todas, nombres] = await Promise.all([ctx.bd.select().from(solicitudes).where(inArray(solicitudes.sistemaId, ids)), nombresCliente(ctx, u)])
  const conVisita = todas.flatMap((x) => (x.visitaId ? [x.visitaId] : []))
  const suyas = !conVisita.length ? [] : await ctx.bd
    .select({ v: visitas, tecnico: usuarios.nombre }).from(visitas).leftJoin(usuarios, eq(visitas.tecnicoId, usuarios.id)).where(inArray(visitas.id, conVisita))
  const quien = new Map(suyas.map((x) => [x.v.id, x.tecnico]))
  const visitaPorId = new Map((await conHora(ctx, suyas.map((x) => x.v))).map((v) => [v.id, { ...v, tecnico: quien.get(v.id) ?? null }]))
  const diaDe = new Map<string, string>()
  const filas = todas.map((x): Api.FilaSolicitud => {
    const s = porId.get(x.sistemaId)!
    const v = x.visitaId ? visitaPorId.get(x.visitaId) : undefined
    diaDe.set(x.id, diaLocal(x.creada, s.zonaHoraria))
    return {
      id: x.id, sistemaId: s.id, sistema: s.nombre, sector: s.sector, cliente: nombres.get(s.clienteId) ?? null, tipo: x.tipo, detalle: x.detalle,
      creada: x.creada.toISOString(), estado: x.estado, alertaId: x.alertaId, equipoId: x.equipoId, nota: x.nota,
      visita: v ? { id: v.id, programada: v.programada.toISOString(), tecnico: v.tecnico } : null,
      // La que se resolvió con una visita se cerró cuando ella, y la atendió quien fue.
      cerrada: x.estado !== 'cerrada' ? null : x.cerrada ?? (v?.estado === 'cerrada' && v.cerrada ? { ts: v.cerrada.toISOString(), por: v.tecnico } : null),
    }
  })
  const { filtradas: _, ...p } = paginar(filas, c, {
    clave: (x) => x.id,
    porDefecto: '-creada',
    orden: { creada: (x) => x.creada, sistema: (x) => x.sistema, cliente: (x) => x.cliente, tipo: (x) => etiqueta(x.tipo), estado: (x) => x.estado },
    texto: (x) => [x.sistema, x.sector, x.cliente, x.detalle, etiqueta(x.tipo), etiqueta(x.estado)],
    filtros: [igual(c.estado, (x) => x.estado), igual(c.tipo, (x) => x.tipo), igual(c.sistema, (x) => x.sistemaId), entre(c.desde, c.hasta, (x: Api.FilaSolicitud) => diaDe.get(x.id)!)],
    opciones: { estado: (x) => opcion(x.estado), tipo: (x) => opcion(x.tipo), sistema: (x) => [x.sistemaId, x.sistema] },
  })
  // La que se acaba de cerrar sin visita se puede volver a abrir un rato: se dice hasta cuándo.
  const guardadas = new Map(todas.map((x) => [x.id, x]))
  const plazo = await plazosDe(ctx, 'atendida', p.filas.filter((f) => f.estado === 'cerrada').map((f) => f.id), (id, antes) => antes.visitaId === guardadas.get(id)!.visitaId)
  p.filas = p.filas.map((f) => (plazo.has(f.id) ? { ...f, deshacerHasta: plazo.get(f.id)! } : f))
  return p
}

// ── Buscador global ────────────────────────────────────────────────────────
export async function buscar(ctx: Ctx, u: Quien, c: Api.ConsultaBusqueda): Promise<Api.Busqueda> {
  const vacia: Api.Busqueda = { q: c.q, sistemas: [], clientes: [], equipos: [], visitas: [], totales: { sistemas: 0, clientes: 0, equipos: 0, visitas: 0 } }
  if (normal(c.q).length < 2) return vacia
  const { lista, porId, ids } = await alcance(ctx, u)
  const atiende = u.rol !== 'cliente'
  const [filasClientes, todosEquipos, filasVisitas] = await Promise.all([
    atiende ? ctx.bd.select().from(clientes) : [],
    equiposDe(ctx, u),
    ctx.bd.select().from(visitas).where(and(inArray(visitas.sistemaId, ids), atiende ? SIN_DESHACER : ne(visitas.estado, 'cancelada'))).then((v) => conHora(ctx, v)),
  ])
  const clienteDe = new Map(filasClientes.map((x) => [x.id, x]))

  /** Primero lo que empieza como se escribió; después, por nombre. */
  const ordenados = <T>(hallados: T[], nombre: (x: T) => string) => {
    const q = normal(c.q)
    return hallados.sort((a, b) => Number(!normal(nombre(a)).startsWith(q)) - Number(!normal(nombre(b)).startsWith(q)) || comparar.compare(nombre(a), nombre(b)))
  }
  const deSistemas = ordenados(lista.filter((s) => coincide(c.q, [s.nombre, s.sector, s.provincia, s.direccion, clienteDe.get(s.clienteId)?.nombre])), (s) => s.nombre)
  const atendidos = new Set(lista.map((s) => s.clienteId))
  const deClientes = ordenados(filasClientes.filter((x) => (u.rol === 'administrador' || atendidos.has(x.id)) && coincide(c.q, [x.nombre, x.correo, x.telefono])), (x) => x.nombre)
  const deEquipos = ordenados(todosEquipos.filter((e) => coincide(c.q, [e.marca, e.modelo, e.serie, e.tipo])), nombreDe)
  const deVisitas = filasVisitas
    .filter((v) => {
      const s = porId.get(v.sistemaId)!
      return coincide(c.q, [s.nombre, clienteDe.get(s.clienteId)?.nombre, v.motivo, v.tipo, atiende || v.estado === 'cerrada' ? v.resumen : null])
    })
    .sort((a, b) => b.programada.getTime() - a.programada.getTime())

  return {
    q: c.q,
    sistemas: deSistemas.slice(0, c.limite).map((s) => ({ id: s.id, nombre: s.nombre, sector: s.sector, provincia: s.provincia, cliente: clienteDe.get(s.clienteId)?.nombre ?? null })),
    clientes: deClientes.slice(0, c.limite).map((x) => ({ id: x.id, nombre: x.nombre, sistemas: lista.filter((s) => s.clienteId === x.id).map((s) => ({ id: s.id, nombre: s.nombre })) })),
    equipos: deEquipos.slice(0, c.limite).map((e) => ({ id: e.id, sistemaId: e.sistemaId, sistema: e.sistema, tipo: e.tipo, nombre: nombreDe(e), serie: e.serie })),
    visitas: deVisitas.slice(0, c.limite).map((v) => ({ id: v.id, sistemaId: v.sistemaId, sistema: porId.get(v.sistemaId)!.nombre, tipo: v.tipo, estado: v.estado, programada: v.programada.toISOString() })),
    totales: { sistemas: deSistemas.length, clientes: deClientes.length, equipos: deEquipos.length, visitas: deVisitas.length },
  }
}
