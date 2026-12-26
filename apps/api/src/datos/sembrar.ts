/**
 * Datos de demostración, todos ficticios. Repetible: vuelve a crear las tres casas y la flota, y no toca nada que no
 * haya creado. `pnpm sembrar [--historico carpeta] [--sin-flota]`
 */
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { connect } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { eq, inArray } from 'drizzle-orm'
import sharp from 'sharp'
import { z } from 'zod'
import { importesDe, type Api, type MsgEvento } from '@electsun/contratos'
import { abrirBd } from '../bd/conexion.ts'
import * as t from '../bd/esquema.ts'
import { deEvento, evaluarReglas } from '../alertas.ts'
import { cifrar } from '../claves.ts'
import { leerConfig } from '../config.ts'
import type { Ctx } from '../contexto.ts'
import { campos, PLANTILLA } from '@electsun/contratos/visita'
import { RED_DEMO } from '../dominio/acometida.ts'
import { diaLocal, inicioDia, sumarDias } from '../dominio/tiempo.ts'
import { filaEquipo, perfilDe, revisarVencimientos } from '../consultas/equipos.ts'
import { calcularSalud } from '../consultas/salud.ts'
import { calculoDe, contextoDe } from '../consultas/visitas.ts'
import { guardarFoto } from '../fotos.ts'
import { CORREOS_DEMO } from '../rutas/cuenta.ts'
import { programarVisita } from '../rutas/visitas.ts'
import { crearVivo } from '../vivo.ts'
import { generar } from './generador.ts'
import { sembrarClientes } from './clientes-demo.ts'
import { sembrarInstalacion } from './instalacion-demo.ts'
import { sembrarDinero } from './dinero-demo.ts'
import { borrarFlota, rellenarCasa, sembrarFlota, type OpcionesFlota } from './flota-demo.ts'
import { fijarUltimo, importarHistoria, leerJsonl, type Linea } from './historico.ts'
import { archivosDe, sembrarDocumentos } from './documentos-demo.ts'
import { idDemo } from './id-demo.ts'

export { idDemo }

/** Lo que se toma de `apps/emulador/plantas.json`, para que emulador y demo describan la misma casa. */
const Planta = z.object({
  nombre: z.string(), modelo: z.string(), serie: z.string(), instalada: z.iso.date(), latitud: z.number(), longitud: z.number(),
  inversor: z.object({ catalogoId: z.string() }),
  mppts: z.array(z.object({ panel: z.string(), enSerie: z.int(), paralelo: z.int(), azimut: z.number(), inclinacion: z.number() })),
  bateria: z.object({ catalogoId: z.string(), cantidad: z.int() }).nullable(),
  casa: z.object({ base: z.number() }),
})

const CASAS = [
  {
    planta: 'casa-hibrida', nombre: 'Villa Naco', tipo: 'hibrido', escena: 'villa', sector: 'Naco', rendimiento: 0.98, costo: 1_180_000,
    // Donde corta su batería en el emulador. La de la finca queda sin anotar: su autonomía sale como supuesta.
    reserva: 12,
    cliente: { nombre: 'Ana Demo Pérez', correo: CORREOS_DEMO.cliente, telefono: '809-555-0101' },
    direccion: 'Calle de Ejemplo 1, Naco (dirección ficticia)',
    contrato: { nombre: 'Plan Cuidado (demo)', vence: '2027-02-28', cubreMantenimiento: true, visitasIncluidas: 2 },
    garantias: { inversor: ['Garantía de producto', 60], bateria: ['Garantía de producto', 120], panel: ['Garantía de producto', 144] },
  },
  {
    planta: 'casa-inyeccion', nombre: 'Casa Gazcue', tipo: 'inyeccion', escena: 'casa', sector: 'Gazcue', rendimiento: 0.83, costo: 385_000,
    cliente: { nombre: 'Luis Demo Gómez', correo: 'cliente2@demo.electsun.test', telefono: '809-555-0102' },
    direccion: 'Calle de Ejemplo 2, Gazcue (dirección ficticia)',
    contrato: null,
    garantias: { inversor: ['Garantía de instalación', 12], panel: ['Garantía de producto', 144] },
  },
  {
    planta: 'casa-deye', nombre: 'Finca Arroyo Hondo', tipo: 'hibrido', escena: 'finca', sector: 'Arroyo Hondo', rendimiento: 0.95, costo: null,
    cliente: { nombre: 'Carmen Demo Díaz', correo: 'cliente3@demo.electsun.test', telefono: '809-555-0103' },
    direccion: 'Camino de Ejemplo 3, Arroyo Hondo (dirección ficticia)',
    contrato: { nombre: 'Plan Cuidado (demo)', vence: '2027-09-30', cubreMantenimiento: true, visitasIncluidas: 2 },
    garantias: { inversor: ['Garantía de producto', 60], bateria: ['Garantía de producto', 60], panel: ['Mano de obra', 6] },
  },
] as const

/** Las fotos ficticias de la demostración de la app, por campo. Si no están, un cartel que lo dice. */
const FOTOS_DEMO = fileURLToPath(new URL('../../../app/assets/demo/', import.meta.url))
const FOTO_DE: Record<string, string> = {
  antes_paneles: 'paneles-antes', antes_inversor: 'inversor-antes', antes_tablero: 'tablero-antes', despues_paneles: 'paneles-despues',
  despues_equipos: 'equipos-despues', foto_pantalla: 'pantalla', foto_bateria: 'bateria',
}

async function fotoEjemplo(datos: string, campo: string, rotulo: string, fondo: string) {
  const archivo = join(FOTOS_DEMO, `${FOTO_DE[campo.split('#')[0]!] ?? 'equipos-despues'}.webp`)
  if (existsSync(archivo)) return guardarFoto(datos, readFileSync(archivo))
  const seguro = rotulo.replace(/[<>&]/g, '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="720">
    <rect width="960" height="720" fill="${fondo}"/>
    <text x="480" y="340" font-family="sans-serif" font-size="56" fill="#fff" text-anchor="middle">Foto de ejemplo</text>
    <text x="480" y="410" font-family="sans-serif" font-size="34" fill="#cfe6f7" text-anchor="middle">${seguro}</text>
  </svg>`
  return guardarFoto(datos, await sharp(Buffer.from(svg)).png().toBuffer())
}

const MEDIDAS: Record<string, number> = {
  'energia.hoy.pv': 24.6, 'energia.total.pv': 8450, 'inversor.temperatura': 46, 'red.frecuencia': 60.01,
  'bateria.soc': 82, 'bateria.soh': 99, 'bateria.ciclos': 184, 'bateria.temperatura': 31,
}

/** Respuestas de una visita en la que todo está bien, salvo lo que se indique. */
async function contestar(ctx: Ctx, sistemaId: string, tipo: Api.TipoSistema, cambios: Record<string, Api.Respuesta>) {
  const p = await perfilDe(ctx, sistemaId)
  const r: Record<string, Api.Respuesta> = {}
  const fotos: { clave: string; rotulo: string }[] = []
  for (const h of campos(PLANTILLA, contextoDe(tipo, p))) {
    const { campo, clave } = h
    const cadena = p.strings.find((s) => clave.endsWith(`#${s.id}`))
    if (campo.tipo === 'foto') fotos.push({ clave, rotulo: `${h.paso.titulo}: ${h.etiqueta}` })
    else if (campo.tipo === 'si_no') r[clave] = true
    else if (campo.tipo === 'opcion') r[clave] = campo.opciones![0]!.valor
    else if (campo.id === 'string_corriente') r[clave] = Math.round((cadena?.imp ?? 13) * 0.82 * 10) / 10
    else if (campo.id === 'string_voltaje' && cadena?.vmp) r[clave] = Math.round(cadena.vmp * cadena.enSerie * 0.93 * 10) / 10
    else if (campo.id === 'pico_potencia') r[clave] = Math.round(Math.min((p.potenciaKwp ?? 0) * 0.77, p.inversorKw ?? 99) * 100) / 100
    else if (campo.id === 'potencia_fv') r[clave] = Math.round((p.potenciaKwp ?? 0) * 0.71 * 100) / 100
    else if (campo.id === 'irradiancia') r[clave] = 850
    else if (campo.metrica && campo.metrica in MEDIDAS) r[clave] = MEDIDAS[campo.metrica]!
    else if (campo.id === 'v_l1_l2') r[clave] = 238
    else if (campo.id === 'v_l1_n' || campo.id === 'v_l2_n') r[clave] = 119
  }
  return { respuestas: { ...r, ...cambios }, fotos, perfil: p }
}

/** El técnico de la demostración: instaló las tres casas. */
const INSTALADOR = 'Rafael Demo'

interface VisitaDemo {
  clave: string
  sistemaId: string
  tipo: 'hibrido' | 'inyeccion'
  clase: Api.VisitaResumen['tipo']
  cerrada: Date
  proxima: string
  resumen: string
  respuestas?: Record<string, Api.Respuesta>
  hallazgos?: (Pick<Api.Hallazgo, 'tipo' | 'severidad' | 'titulo' | 'descripcion' | 'estado' | 'queda'> & { clave: string })[]
  tecnicoId: string
}

async function visitaCerrada(ctx: Ctx, v: VisitaDemo) {
  const { respuestas, fotos, perfil } = await contestar(ctx, v.sistemaId, v.tipo, { resumen_cliente: v.resumen, ...v.respuestas })
  const calculo = calculoDe(perfil, respuestas)
  const id = idDemo(v.clave)
  const minutos = v.clase === 'puesta_en_marcha' ? 250 : 95
  await ctx.bd.insert(t.visitas).values({
    empezada: new Date(v.cerrada.getTime() - minutos * 60_000), enviada: v.cerrada,
    id, sistemaId: v.sistemaId, tipo: v.clase, estado: 'cerrada', programada: v.cerrada, cerrada: v.cerrada, tecnicoId: v.tecnicoId,
    plantilla: PLANTILLA, respuestas, resumen: v.resumen, saludCalculada: calculo, salud: calculo.puntaje, proxima: v.proxima,
    motivo: v.clase === 'puesta_en_marcha' ? 'Puesta en marcha' : 'Mantenimiento periódico',
  })
  for (const [i, f] of fotos.entries()) {
    const despues = f.clave.startsWith('despues')
    await ctx.bd.insert(t.fotos).values({
      visitaId: id, campo: f.clave, tipo: despues ? 'despues' : f.clave.startsWith('antes') ? 'antes' : 'otro', rotulo: f.rotulo,
      tomada: new Date(v.cerrada.getTime() - (fotos.length - i) * 60_000),
      ...(await fotoEjemplo(ctx.config.datos, f.clave, f.rotulo, despues ? '#0F2C64' : '#3b4a63')),
    })
  }
  for (const { clave, ...h } of v.hallazgos ?? []) await ctx.bd.insert(t.hallazgos).values({ ...h, id: idDemo(clave), visitaId: id })
  return id
}

/**
 * `historico` devuelve el JSONL de una planta, o nada para usar el generador. Solo se borra y se rehace lo que creó la
 * siembra; los sistemas, clientes y cuentas que se hayan cargado a mano se quedan. Con `flota` crea además los sistemas
 * de otras provincias y completa el año de historia de las tres casas.
 */
export async function sembrar(ctx: Ctx, o: { claveDemo: string; historico?: (planta: string) => string | undefined; dias?: number; flota?: boolean | OpcionesFlota }) {
  const flota = o.flota === true ? {} : o.flota || null
  if (flota) await borrarFlota(ctx)
  const demo = CASAS.map((c) => idDemo(c.planta))
  const vinculos = await ctx.bd.select({ linkId: t.links.linkId, sistemaId: t.links.sistemaId, metodo: t.links.metodo }).from(t.links).where(inArray(t.links.sistemaId, demo))
  const viejas = await ctx.bd.select({ archivo: t.fotos.archivo }).from(t.fotos).innerJoin(t.visitas, eq(t.fotos.visitaId, t.visitas.id)).where(inArray(t.visitas.sistemaId, demo))
  const limpiar = await archivosDe(ctx, demo)
  // Lo que cuelga de cada sistema se va con él.
  await ctx.bd.delete(t.sistemas).where(inArray(t.sistemas.id, demo))
  await limpiar()
  for (const f of viejas) await rm(join(ctx.config.datos, 'fotos', f.archivo), { force: true })

  const claveHash = await cifrar(o.claveDemo)
  const tecnicoId = idDemo('tecnico')
  const cuenta = async (datos: typeof t.usuarios.$inferInsert) => {
    // Las de demostración tienen la clave que se anuncia.
    const u = { ...datos, clavePuesta: ctx.ahora() }
    const { id: _id, ...cambios } = u
    await ctx.bd.insert(t.usuarios).values(u).onConflictDoUpdate({ target: t.usuarios.correo, set: cambios })
    return (await ctx.bd.select({ id: t.usuarios.id }).from(t.usuarios).where(eq(t.usuarios.correo, u.correo)))[0]!.id
  }
  const tecnico = await cuenta({ id: tecnicoId, nombre: INSTALADOR, correo: CORREOS_DEMO.tecnico, rol: 'tecnico', claveHash, telefono: '809-555-0190', provincias: ['Distrito Nacional', 'Santo Domingo', 'San Cristóbal'] })
  const oficina = await cuenta({ id: idDemo('admin'), nombre: 'Marta Demo', correo: CORREOS_DEMO.administrador, rol: 'administrador', claveHash })
  const segundo = flota ? await cuenta({ id: idDemo('tecnico2'), nombre: 'Daniela Demo', correo: 'tecnico2@demo.electsun.test', rol: 'tecnico', claveHash, telefono: '809-555-0191', provincias: ['Santiago', 'La Vega', 'Puerto Plata'] }) : null

  const plantas = z.array(Planta).parse(JSON.parse(readFileSync(new URL('../../../emulador/plantas.json', import.meta.url), 'utf8')))
  const ahora = ctx.ahora()
  const origenes: string[] = []
  const ids: Record<string, string> = {}

  for (const casa of CASAS) {
    const planta = plantas.find((p) => p.nombre === casa.planta)
    if (!planta) throw new Error(`Falta la planta ${casa.planta} en apps/emulador/plantas.json`)
    const clienteId = idDemo(`cliente:${casa.planta}`)
    const sistemaId = (ids[casa.planta] = idDemo(casa.planta))
    await ctx.bd.insert(t.clientes).values({ id: clienteId, ...casa.cliente }).onConflictDoUpdate({ target: t.clientes.id, set: casa.cliente })
    await cuenta({ id: idDemo(casa.cliente.correo), nombre: casa.cliente.nombre, correo: casa.cliente.correo, rol: 'cliente', clienteId, claveHash })
    await ctx.bd.insert(t.sistemas).values({
      id: sistemaId, clienteId, nombre: casa.nombre, tipo: casa.tipo, escena: casa.escena, sector: casa.sector,
      latitud: planta.latitud, longitud: planta.longitud, instalado: planta.instalada, tarifaKwh: 11.5, tarifaFuente: { quien: 'cliente', nota: 'Factura de ejemplo (demo)', anotada: planta.instalada }, provincia: 'Distrito Nacional',
      costoInstalacion: casa.costo, contrato: casa.contrato, plantaEmulada: planta.nombre, direccion: casa.direccion, red: RED_DEMO.casa, reservaPct: 'reserva' in casa ? casa.reserva : null,
    })
    await ctx.bd.insert(t.asignaciones).values({ sistemaId, tecnicoId: tecnico })

    const paneles = new Map<string, number>()
    for (const m of planta.mppts) paneles.set(m.panel, (paneles.get(m.panel) ?? 0) + m.enSerie * m.paralelo)
    const comprados = [
      { catalogoId: planta.inversor.catalogoId, cantidad: 1, serie: planta.serie },
      ...[...paneles].map(([catalogoId, cantidad]) => ({ catalogoId, cantidad, serie: null })),
      ...(planta.bateria ? [{ catalogoId: planta.bateria.catalogoId, cantidad: planta.bateria.cantidad, serie: null }] : []),
    ]
    const filas = comprados.map((c, i) => {
      const fila = filaEquipo(sistemaId, { ...c, instalado: planta.instalada, instaladoPor: INSTALADOR }, i)
      const g = (casa.garantias as Record<string, readonly [string, number]>)[fila.tipo]
      if (g) {
        const vence = new Date(`${planta.instalada}T00:00:00Z`)
        vence.setUTCMonth(vence.getUTCMonth() + g[1])
        fila.garantias = [{ concepto: g[0], vence: vence.toISOString().slice(0, 10), condiciones: fila.tipo === 'inversor' ? 'Mantener el equipo conectado a internet.' : null }]
      }
      return fila
    })
    await ctx.bd.insert(t.equipos).values([...filas, {
      sistemaId, tipo: 'monitoreo' as const, marca: 'Electsun', modelo: 'Link', cantidad: 1, instalado: planta.instalada, instaladoPor: INSTALADOR, orden: filas.length,
    }])
    let n = 0
    for (const [i, m] of planta.mppts.entries()) {
      for (let k = 0; k < m.paralelo; k++) {
        await ctx.bd.insert(t.strings).values({
          id: idDemo(`${casa.planta}:string${n}`), sistemaId, mppt: i + 1, nombre: `String ${++n}`,
          panelId: filas.find((f) => f.catalogoId === m.panel)!.id, enSerie: m.enSerie, azimut: m.azimut, inclinacion: m.inclinacion,
        })
      }
    }

    // Historia: la del emulador; el generador simple solo si no se puede (pruebas).
    const perfil = await perfilDe(ctx, sistemaId)
    let ultimo: Required<Pick<Linea, 'ts' | 'valores'>> | undefined
    const anotando = async function* (lineas: AsyncIterable<unknown> | Iterable<unknown>) {
      for await (const cruda of lineas) {
        const l = cruda as Linea
        if (l.ts && l.valores && (!ultimo || l.ts > ultimo.ts)) ultimo = { ts: l.ts, valores: l.valores }
        yield l
      }
    }
    const archivo = o.historico?.(casa.planta)
    if (archivo) {
      await importarHistoria(ctx, sistemaId, anotando(leerJsonl(archivo)))
      origenes.push(`${casa.planta}: ${archivo}`)
    } else {
      const desde = inicioDia(sumarDias(diaLocal(ahora, 'America/Santo_Domingo'), -(o.dias ?? 60)), 'America/Santo_Domingo')
      await importarHistoria(ctx, sistemaId, anotando(generar({
        zona: 'America/Santo_Domingo', latitud: 18.47, longitud: -69.93,
        strings: perfil.strings.map((s) => ({ kwp: s.wp / 1000, azimut: s.azimut, inclinacion: s.inclinacion })),
        bateriaKwh: perfil.almacenamientoKwh ?? 0, base: planta.casa.base * 2.2, rendimiento: casa.rendimiento, semilla: 1000 + planta.nombre.length,
      }, desde, ahora)))
      origenes.push(`${casa.planta}: generador simple`)
    }
    if (ultimo) await fijarUltimo(ctx, sistemaId, new Date(ultimo.ts), ultimo.valores)
    if (flota) await rellenarCasa(ctx, sistemaId, flota)
  }
  if (flota) await sembrarFlota(ctx, { ...flota, claveHash, tecnicos: [tecnico, segundo!], plantilla: PLANTILLA })

  const dia = (d: string, hora = 10) => new Date(inicioDia(d, 'America/Santo_Domingo').getTime() + hora * 3_600_000)
  const hoy = diaLocal(ahora, 'America/Santo_Domingo')
  const hace = (dias: number, hora: number) => dia(sumarDias(hoy, -dias), hora)
  const a = ids['casa-hibrida']!, b = ids['casa-inyeccion']!, c = ids['casa-deye']!
  await sembrarDocumentos(ctx, a, tecnico, oficina)

  await visitaCerrada(ctx, { clave: 'a:alta', sistemaId: a, tipo: 'hibrido', clase: 'puesta_en_marcha', cerrada: dia('2026-02-12'), proxima: '2026-08-12', tecnicoId: tecnico, resumen: 'Instalación terminada y probada. Todo funciona, incluido el respaldo.' })
  const revisionA = await visitaCerrada(ctx, {
    clave: 'a:preventiva', sistemaId: a, tipo: 'hibrido', clase: 'preventiva', cerrada: dia('2026-08-14'), proxima: '2027-02-12', tecnicoId: tecnico,
    resumen: 'Sistema en buen estado. Limpiamos los paneles y reapretamos conexiones. Recomendamos un protector de sobretensión adicional.',
    hallazgos: [{ clave: 'a:mejora', tipo: 'mejora', severidad: 'baja', titulo: 'Protector de sobretensión en el tablero', descripcion: 'Añadir protección en la salida de respaldo.', estado: 'en_cotizacion' }],
  })
  const firmada = dia('2026-08-14', 9)
  await ctx.bd.insert(t.campoVisita).values(Object.entries({
    firma: { trazos: ['M20 55Q30 10 44 40Q52 62 60 38Q70 20 82 44Q96 66 112 36L150 40'], nombre: 'Ana Demo Pérez', cuando: firmada.toISOString() },
    'notas.tablero': 'Queda sitio en el tablero para un protector más.', 'piezas.mc4': 2,
  }).map(([clave, valor]) => ({ visitaId: revisionA, clave, valor, cuando: firmada, usuarioId: tecnico, ocupa: Buffer.byteLength(JSON.stringify(valor)) })))
  await visitaCerrada(ctx, { clave: 'b:alta', sistemaId: b, tipo: 'inyeccion', clase: 'puesta_en_marcha', cerrada: dia('2026-01-17'), proxima: '2026-07-17', tecnicoId: tecnico, resumen: 'Instalación terminada. El sistema quedó produciendo.',
    // Queda pendiente para la visita que tiene puesta.
    respuestas: { terminales_ok: { noMedido: 'La casa no podía quedarse sin luz' } } })
  await visitaCerrada(ctx, { clave: 'c:alta', sistemaId: c, tipo: 'hibrido', clase: 'puesta_en_marcha', cerrada: dia('2026-04-03'), proxima: '2026-10-03', tecnicoId: tecnico, resumen: 'Instalación terminada y respaldo probado.' })
  const revisionC = await visitaCerrada(ctx, {
    clave: 'c:preventiva', sistemaId: c, tipo: 'hibrido', clase: 'preventiva', cerrada: dia('2026-10-08'), proxima: '2027-04-08', tecnicoId: tecnico,
    resumen: 'Limpiamos excremento de aves y cambiamos un terminal de batería flojo. Quedó funcionando.',
    respuestas: { suciedad: 'excremento_de_aves' },
    hallazgos: [{ clave: 'c:aves', tipo: 'aves', severidad: 'media', titulo: 'Aves anidando bajo los paneles', descripcion: 'Colocar malla perimetral.', estado: 'resuelto' },
      { clave: 'c:terminal', tipo: 'bateria', severidad: 'media', titulo: 'Terminal de batería flojo', descripcion: 'Se cambió y se apretó a su par.', estado: 'resuelto', queda: 'aqui' }],
  })

  // Solo la que alguien puso. El próximo mantenimiento de las otras dos se calcula de la última cerrada.
  const [casaB] = await ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, b))
  await programarVisita(ctx, casaB!, { id: idDemo('b:pendiente'), tipo: 'preventiva', programada: dia(sumarDias(hoy, 2), 9), motivo: 'Mantenimiento periódico atrasado', tecnicoId: tecnico })

  const lineas = [{ concepto: 'Protector de sobretensión AC', cantidad: 1, precio: 6500 }, { concepto: 'Mano de obra', cantidad: 1, precio: 2500 }]
  const malla = [{ concepto: 'Malla contra aves', cantidad: 1, precio: 8200 }]
  // Lo que se anotó al instalar la casa híbrida: calibres y protecciones inventados, solo para la demostración.
  const anotado = (tramo: Api.TramoCircuito, calibre: string, tipo: string, conductores: number, proteccionA: number, stringId: string | null = null): Api.TramoAnotado =>
    ({ tramo, stringId, calibre, tipo, conductores, proteccionA, anotadoPor: INSTALADOR, fecha: '2026-02-12' })
  await ctx.bd.update(t.sistemas).set({
    circuito: [
      ...(await ctx.bd.select({ id: t.strings.id }).from(t.strings).where(eq(t.strings.sistemaId, a)).orderBy(t.strings.nombre)).map((x) => anotado('string', '10 AWG', 'Fotovoltaico 1000 V', 2, 20, x.id)),
      anotado('bateria', '2/0 AWG', 'Batería, cobre', 2, 200),
      anotado('calle', '6 AWG', 'THHN, cobre', 3, 50),
      anotado('salida', '6 AWG', 'THHN, cobre', 3, 50),
      anotado('casa', '8 AWG', 'THHN, cobre', 3, 40),
    ],
  }).where(eq(t.sistemas.id, a))
  await sembrarInstalacion(ctx, { sistemaId: a, tecnicoId: tecnico, quien: INSTALADOR, anotada: dia('2026-08-14', 10) })

  await ctx.bd.insert(t.cotizaciones).values({
    id: idDemo('cot:a'), numero: 'COT-DEMO-0001', sistemaId: a, visitaId: revisionA, hallazgoId: idDemo('a:mejora'), moneda: 'DOP', lineas, ...importesDe(lineas),
    motivo: 'Protector de sobretensión en el tablero',
    estado: 'enviada', enviada: hace(10, 10), vence: sumarDias(hoy, 20),
  })
  await ctx.bd.insert(t.cotizaciones).values({
    id: idDemo('cot:c'), numero: 'COT-DEMO-0002', sistemaId: c, visitaId: revisionC, hallazgoId: idDemo('c:aves'), moneda: 'DOP',
    lineas: malla, ...importesDe(malla),
    motivo: 'Aves anidando bajo los paneles', estado: 'aceptada', enviada: dia('2026-10-08', 16), vence: '2026-11-07',
  })
  await ctx.bd.insert(t.facturas).values([
    { numero: 'FAC-DEMO-0001', sistemaId: a, visitaId: revisionA, moneda: 'DOP', lineas: [{ concepto: 'Mantenimiento preventivo (cubierto por contrato)', cantidad: 1, precio: 4500 }], subtotal: 4500, impuesto: 0, total: 0, estado: 'cubierta', emitida: '2026-08-14' },
    { numero: 'FAC-DEMO-0002', sistemaId: c, visitaId: revisionC, cotizacionId: idDemo('cot:c'), moneda: 'DOP', lineas: malla, ...importesDe(malla), estado: 'pagada', emitida: '2026-10-12', pagada: '2026-10-16', formaPago: 'transferencia' },
  ])

  // Alertas pasadas, por el mismo camino que las de verdad.
  const evento = async (sistemaId: string, desde: Date, minutos: number, x: Pick<MsgEvento, 'tipo' | 'codigo' | 'texto' | 'gravedad' | 'clase' | 'asunto'>) => {
    await deEvento(ctx, sistemaId, { v: 1, ts: desde.toISOString(), activo: true, ...x })
    await deEvento(ctx, sistemaId, { v: 1, ts: new Date(desde.getTime() + minutos * 60_000).toISOString(), activo: false, ...x })
  }
  const apagon = { tipo: 'red', codigo: 'sin_red', texto: 'Sin red eléctrica', gravedad: 'info', clase: 'red', asunto: 'apagon' } as const
  await evento(a, hace(6, 19), 95, apagon)
  await evento(c, hace(2, 8), 40, apagon)
  await evento(c, hace(2, 14), 55, apagon)
  await evento(c, hace(2, 20), 30, apagon)
  await evento(b, hace(16, 11), 25, { tipo: 'comunicacion', codigo: 'inversor_sin_respuesta', texto: 'El inversor no respondió', gravedad: 'aviso', clase: 'comunicacion', asunto: 'otro' })
  // Una madrugada sin luz en la que la batería de la finca bajó de más.
  await evaluarReglas(ctx, c, { 'bateria.soc': 12, 'red.tension': 0 }, hace(3, 5))
  await evaluarReglas(ctx, c, { 'bateria.soc': 40, 'red.tension': 121 }, hace(3, 9))

  const [alerta] = await ctx.bd.select().from(t.alertas).where(eq(t.alertas.sistemaId, b))
  const [inversorB] = (await perfilDe(ctx, b)).equipos
  await ctx.bd.insert(t.solicitudes).values({
    sistemaId: b, tipo: 'revision', detalle: 'Quiero que revisen el inversor.', creada: hace(15, 9), estado: 'cerrada', alertaId: alerta?.id ?? null, equipoId: inversorB?.id ?? null,
    nota: 'Se reinició el equipo de monitoreo.', cerrada: { ts: hace(14, 11).toISOString(), por: INSTALADOR },
  })
  // Los contratos con su cuota, un año de cobros y lo que falta para ver todos los estados.
  await sembrarDinero(ctx, { idDe: idDemo, flota: !!flota, oficina: 'Marta Demo' })
  if (flota) await sembrarClientes(ctx, { idDe: idDemo })

  for (const v of vinculos) await ctx.bd.update(t.links).set({ sistemaId: v.sistemaId, metodo: v.metodo }).where(eq(t.links.linkId, v.linkId))
  for (const id of demo) await revisarVencimientos(ctx, id)
  // La gráfica de salud: una foto por semana de las últimas ocho.
  for (const id of Object.values(ids)) {
    const [s] = await ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, id))
    for (let semanas = 8; semanas >= 0; semanas--) await calcularSalud(ctx, s!, new Date(ahora.getTime() - semanas * 7 * 86_400_000))
  }
  return { sistemas: ids, historia: origenes }
}

const escuchando = (puerto: number) => new Promise<boolean>((ok) => {
  const c = connect(puerto, '127.0.0.1', () => { c.destroy(); ok(true) })
  c.on('error', () => ok(false))
})

/** Usa los JSONL de la carpeta; si faltan, se los pide al emulador. */
function historiaDelEmulador(carpeta: string, generarla: boolean) {
  const programa = fileURLToPath(new URL('../../../emulador/src/historico.ts', import.meta.url))
  return (planta: string) => {
    const archivo = join(carpeta, `${planta}.jsonl`)
    if (generarla && existsSync(programa)) {
      try {
        execFileSync(process.execPath, [programa, '--planta', planta, '--meses', '3', '--salida', carpeta], { stdio: 'ignore' })
      } catch { console.warn(`El emulador no pudo generar ${planta}; se usa lo que haya.`) }
    }
    return existsSync(archivo) ? archivo : undefined
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const config = leerConfig()
  const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined }
  // PGlite no admite dos procesos sobre la misma carpeta.
  if (!config.databaseUrl && (await escuchando(config.mqttPuerto))) {
    console.error(`Hay un servidor escuchando en ${config.mqttPuerto}. Apaga la API antes de sembrar.`)
    process.exit(1)
  }
  const base = await abrirBd(config.databaseUrl ? { url: config.databaseUrl } : { carpeta: join(config.datos, 'bd') })
  const ctx: Ctx = { bd: base.bd, config, vivo: crearVivo(), ahora: () => new Date(), publicar: async () => {}, esperas: new Map() }
  const clave = process.env.CLAVE_DEMO || randomBytes(9).toString('base64url')
  try {
    const carpeta = arg('--historico')
    const r = await sembrar(ctx, {
      claveDemo: clave,
      // Con `--historico` se usa tal cual; sin él, el emulador la genera fresca hasta ahora.
      historico: historiaDelEmulador(carpeta ?? join(config.datos, 'historico'), !carpeta),
      flota: !process.argv.includes('--sin-flota'),
    })
    console.log(`Sembrado. Historia: ${r.historia.join(' · ')}`)
    console.log(`Cuentas: ${[...Object.values(CORREOS_DEMO), ...(process.argv.includes('--sin-flota') ? [] : ['tecnico2@demo.electsun.test'])].join(', ')}`)
    console.log(process.env.CLAVE_DEMO ? 'Clave: la de CLAVE_DEMO.' : `Clave de esta siembra: ${clave}`)
  } finally {
    await base.cerrar()
  }
}
