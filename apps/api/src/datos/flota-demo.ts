/**
 * La flota de la demostración: diez sistemas ficticios en otras provincias, con edificios y estados distintos y un año
 * de historia. Sus lecturas salen de una simulación sencilla con el mismo clima que el emulador, y mientras la
 * demostración está en marcha se siguen alimentando para que no queden «sin datos».
 *
 * Todo es inventado: nombres, direcciones, teléfonos (555) y series (DEMO…).
 */
import { randomBytes } from 'node:crypto'
import { and, asc, eq, gte, inArray, isNull, lt, ne, or } from 'drizzle-orm'
import type { Api, MsgEvento } from '@electsun/contratos'
import { azar } from '../../../emulador/src/azar.ts'
import { clima } from '../../../emulador/src/clima.ts'
import * as t from '../bd/esquema.ts'
import { abrirAlerta, deEvento, evaluarReglas, SUELTO } from '../alertas.ts'
import type { Ctx } from '../contexto.ts'
import { lugarDe } from '../clima/index.ts'
import { RED_DEMO } from '../dominio/acometida.ts'
import { CUBO_MS, REGLA, repartir } from '../dominio/energia.ts'
import { kwEn, type Paneles } from '../dominio/modelo.ts'
import { diaLocal, horaDelDia, inicioDia, rangoDias, sumarDias, sumarMeses } from '../dominio/tiempo.ts'
import { anotarConexion } from '../consultas/conexion.ts'
import { fijarInversorDelLink, armarPerfil, filaEquipo, perfilDe } from '../consultas/equipos.ts'
import { perfilDeRegistros } from '../consultas/vivo.ts'
import { guardarLectura } from '../ingesta.ts'
import { programarVisita } from '../rutas/visitas.ts'
import { archivosDe } from './documentos-demo.ts'
import { fijarUltimo, importarHistoria, importarVarios } from './historico.ts'
import { idDemo } from './id-demo.ts'

const ZONA = 'America/Santo_Domingo'
const HORA = 3_600_000

type Estado = 'bien' | 'suelto' | 'caliente' | 'voltaje' | 'falla' | 'sin_conexion' | 'sin_link'

export interface Sitio {
  clave: string
  nombre: string
  cliente: string
  tipo: Api.TipoSistema
  escena: Api.Escena
  sector: string
  provincia: string
  latitud: number
  longitud: number
  inversor: string
  /** Lo que dirá el equipo por su Link. */
  identidad: { perfil: string; marca: string; modelo: string }
  panel: string
  /** [MPPT, paneles en serie, azimut, inclinación]. */
  strings: [number, number, number, number][]
  /** Más de uno: los strings van repartidos por igual entre ellos, en orden, y la pinza de la entrada es del primero. `calla`: el que a ratos no contesta. `flojo`: un string que da de menos. */
  inversores?: { cuantos: number; calla: number; flojo: { string: number; da: number } }
  bateria?: [string, number]
  /** Hasta qué carga baja en un apagón, si alguien lo anotó. */
  reserva?: number
  /** kWh que gasta en un día corriente. */
  consumo: number
  /** Cuánto rinde frente al modelo. */
  factor: number
  tarifa: number
  costo: number | null
  /** Meses que lleva instalado. */
  meses: number
  contrato?: { nombre: string; venceEnDias: number }
  estado: Estado
  tecnico: 1 | 2
}

const PANEL = 'eq-mod-cs-590'
const LUXPOWER_6 = { perfil: 'luxpower-sna', marca: 'LuxpowerTek', modelo: 'SNA-US 6K' }

export const SITIOS: Sitio[] = [
  { clave: 'santiago', nombre: 'Residencial Los Jardines', cliente: 'Pedro Demo Martínez', tipo: 'inyeccion', escena: 'edificio', sector: 'Los Jardines', provincia: 'Santiago', latitud: 19.462, longitud: -70.684,
    inversor: 'eq-inv-huawei-sun2000-20ktl-m3', identidad: { perfil: 'huawei-sun2000', marca: 'Huawei', modelo: 'SUN2000-20KTL-M3' }, panel: PANEL,
    strings: [[1, 12, 180, 10], [2, 12, 180, 10], [3, 9, 90, 10]], consumo: 96, factor: 0.97, tarifa: 12.2, costo: 1_450_000, meses: 20, estado: 'bien', tecnico: 1 },
  { clave: 'lavega', nombre: 'Colmado La Esquina', cliente: 'Rosa Demo Núñez', tipo: 'hibrido', escena: 'comercio', sector: 'Centro de La Vega', provincia: 'La Vega', latitud: 19.224, longitud: -70.529,
    inversor: 'eq-inv-luxpower-10k', identidad: { perfil: 'luxpower-sna', marca: 'LuxpowerTek', modelo: '10K' }, panel: PANEL,
    strings: [[1, 8, 180, 12], [2, 7, 190, 12]], bateria: ['eq-bat-hinaess-16k', 1], reserva: 20, consumo: 42, factor: 0.94, tarifa: 13.1, costo: 690_000, meses: 14,
    contrato: { nombre: 'Plan Cuidado (demo)', venceEnDias: 41 }, estado: 'caliente', tecnico: 2 },
  { clave: 'haina', nombre: 'Nave Industrial Haina', cliente: 'Empaques Ficticios SRL', tipo: 'inyeccion', escena: 'fabrica', sector: 'Haina', provincia: 'San Cristóbal', latitud: 18.417, longitud: -70.033,
    inversor: 'eq-inv-huawei-sun2000-80k-mgl0', identidad: { perfil: 'huawei-sun2000', marca: 'Huawei', modelo: 'SUN2000-80K-MGL0' }, panel: PANEL,
    strings: Array.from({ length: 7 }, (_, i) => [i + 1, 13, 180, 8] as [number, number, number, number]), consumo: 520, factor: 0.93, tarifa: 9.8, costo: 3_900_000, meses: 11,
    contrato: { nombre: 'Mantenimiento industrial (demo)', venceEnDias: 210 }, estado: 'falla', tecnico: 1 },
  { clave: 'samana', nombre: 'Finca El Limón', cliente: 'Julio Demo Reyes', tipo: 'aislado', escena: 'finca', sector: 'El Limón', provincia: 'Samaná', latitud: 19.214, longitud: -69.342,
    inversor: 'eq-inv-weco-xts-8k', identidad: { perfil: 'weco-xts', marca: 'WeCo', modelo: 'XTS 8K' }, panel: PANEL,
    strings: [[1, 8, 175, 18], [2, 8, 185, 18]], bateria: ['eq-bat-weco-16k0-lv', 2], reserva: 15, consumo: 24, factor: 0.92, tarifa: 11.5, costo: 1_050_000, meses: 17, estado: 'bien', tecnico: 2 },
  { clave: 'bavaro', nombre: 'Villa Coral Bávaro', cliente: 'Marie Demo Laurent', tipo: 'hibrido', escena: 'villa', sector: 'Bávaro', provincia: 'La Altagracia', latitud: 18.689, longitud: -68.449,
    inversor: 'eq-inv-deye-sun-12k-sg05lp2-us-sm3', identidad: { perfil: 'deye', marca: 'Deye', modelo: 'SUN-12K-SG05LP2-US-SM3' }, panel: PANEL,
    strings: [[1, 8, 180, 12], [2, 8, 250, 12], [3, 6, 110, 12]], bateria: ['eq-bat-deye-se-f16', 2], consumo: 55, factor: 0.96, tarifa: 12.8, costo: 1_380_000, meses: 9,
    contrato: { nombre: 'Plan Cuidado (demo)', venceEnDias: 95 }, estado: 'sin_conexion', tecnico: 1 },
  { clave: 'puertoplata', nombre: 'Casa Costambar', cliente: 'Héctor Demo Santos', tipo: 'hibrido', escena: 'casa', sector: 'Costambar', provincia: 'Puerto Plata', latitud: 19.803, longitud: -70.712,
    inversor: 'eq-inv-luxpower-8k', identidad: { perfil: 'luxpower-lxp', marca: 'LuxpowerTek', modelo: 'LXP-LB-US 8K' }, panel: PANEL,
    strings: [[1, 6, 180, 15], [2, 4, 180, 15]], bateria: ['eq-bat-luxpower-li-11-8', 2], consumo: 19, factor: 0.99, tarifa: 11.5, costo: 690_000, meses: 30, estado: 'suelto', tecnico: 2 },
  { clave: 'sanjuan', nombre: 'Oficinas del Valle', cliente: 'Contadores Ficticios SRL', tipo: 'inyeccion', escena: 'comercio', sector: 'Centro de San Juan', provincia: 'San Juan', latitud: 18.806, longitud: -71.229,
    inversor: 'eq-inv-solis-s6-gr1p6k', identidad: { perfil: 'solis-s6-gr1p', marca: 'Solis', modelo: 'S6-GR1P6K' }, panel: PANEL,
    strings: [[1, 6, 180, 16], [2, 5, 180, 16]], consumo: 30, factor: 0.84, tarifa: 13.4, costo: null, meses: 26, estado: 'voltaje', tecnico: 2 },
  { clave: 'romana', nombre: 'Edificio Río Dulce', cliente: 'Condominio Ficticio Río Dulce', tipo: 'inyeccion', escena: 'edificio', sector: 'Río Dulce', provincia: 'La Romana', latitud: 18.427, longitud: -68.973,
    inversor: 'eq-inv-fronius-primo-8-2-1', identidad: { perfil: 'fronius', marca: 'Fronius', modelo: 'Primo 8.2-1' }, panel: PANEL,
    strings: [[1, 8, 180, 10], [2, 7, 180, 10]], consumo: 61, factor: 0.95, tarifa: 12.2, costo: 610_000, meses: 40, estado: 'bien', tecnico: 1 },
  { clave: 'barahona', nombre: 'Casa Los Maestros', cliente: 'Yolanda Demo Féliz', tipo: 'hibrido', escena: 'casa', sector: 'Los Maestros', provincia: 'Barahona', latitud: 18.208, longitud: -71.101,
    inversor: 'eq-inv-luxpower-sna-us-6k', identidad: LUXPOWER_6, panel: PANEL,
    strings: [[1, 5, 180, 15], [2, 5, 180, 15]], bateria: ['eq-bat-luxpower-li-11-8', 1], consumo: 16, factor: 0.97, tarifa: 11.5, costo: 480_000, meses: 0, estado: 'sin_link', tecnico: 1 },
  { clave: 'norte', nombre: 'Parque Industrial Norte', cliente: 'Parque Industrial Norte SRL (demo)', tipo: 'inyeccion', escena: 'fabrica', sector: 'Villa González', provincia: 'Santiago', latitud: 19.54, longitud: -70.79,
    inversor: 'eq-inv-huawei-sun2000-80k-mgl0', identidad: { perfil: 'huawei-sun2000', marca: 'Huawei', modelo: 'SUN2000-80K-MGL0' }, panel: 'eq-mod-ja-solar-jam66d45-610-lb',
    // Nueve por inversor: siete entradas, y dos llevan dos. Con 14 en serie, 700 V en frío, y el inversor admite 750.
    strings: Array.from({ length: 45 }, (_, i) => [((i % 9) % 7) + 1, 14, 180, 8] as [number, number, number, number]), inversores: { cuantos: 5, calla: 3, flojo: { string: 13, da: 0.62 } },
    consumo: 1900, factor: 0.95, tarifa: 9.8, costo: 16_800_000, meses: 13, contrato: { nombre: 'Mantenimiento industrial (demo)', venceEnDias: 160 }, estado: 'bien', tecnico: 2 },
]

export const idSitio = (s: Sitio) => idDemo(`flota:${s.clave}`)
const semillaDe = (s: Sitio) => lugarDe({ latitud: s.latitud, longitud: s.longitud, plantaEmulada: null }).planta.semilla

/** Cuánto se gasta a cada hora, de una casa y de un negocio. Suman 1. */
const CASA = [2.6, 2.4, 2.3, 2.3, 2.5, 3.4, 4.4, 4, 3.6, 3.6, 3.8, 4.4, 4.6, 4.3, 4.2, 4.2, 4.5, 5.3, 6.6, 7, 6.6, 5.8, 4.4, 3.2]
const NEGOCIO = [1.5, 1.5, 1.5, 1.5, 1.5, 2, 3, 4.5, 6.5, 7, 7, 7, 6.5, 7, 7, 7, 6.5, 5.5, 4.5, 3, 2.5, 2, 1.5, 1.5]
const fraccion = (tabla: number[], h: number) => tabla[h]! / tabla.reduce((a, b) => a + b, 0)

/** El corte de luz de ese día en ese sitio, si lo hay: [desde, hasta]. */
export function corteDe(s: Sitio, dia: string): [number, number] | null {
  if (s.tipo === 'aislado') return null
  const n = Math.round(Date.parse(dia) / 86_400_000), semilla = semillaDe(s)
  if (azar(semilla, 130, n) > 0.2) return null
  const desde = inicioDia(dia, ZONA).getTime() + Math.round((7 + azar(semilla, 131, n) * 14) * 12) * CUBO_MS
  return [desde, desde + (6 + Math.round(azar(semilla, 132, n) ** 2 * 30)) * CUBO_MS]
}

interface Planta { sitio: Sitio; paneles: Paneles; grupos: { mppt: number; enSerie: number; /** Tensión de trabajo de un panel. */ vmp: number; panel: { kwp: number; azimut: number; inclinacion: number }; /** Qué parte da de lo que debería. */ da?: number }[]; capacidad: number; inversorKw: number }

export function plantaDe(s: Sitio): Planta {
  const filas = equiposDe(s)
  const p = armarPerfil({
    equipos: filas.map((f) => ({ ...f, retirado: null }) as typeof t.equipos.$inferSelect),
    strings: s.strings.map(([mppt, enSerie, azimut, inclinacion], i) => ({ id: idDemo(`flota:${s.clave}:string${i}`), sistemaId: idSitio(s), mppt, nombre: `String ${i + 1}`, panelId: filas.find((f) => f.catalogoId === s.panel)!.id!, inversorId: filas[inversorDe(s, i)]!.id!, enSerie, azimut, inclinacion })),
  })
  const grupos = p.strings.map((x) => ({ mppt: x.mppt, enSerie: x.enSerie, vmp: x.vmp!, panel: { kwp: x.wp / 1000, azimut: x.azimut!, inclinacion: x.inclinacion! } }))
  return {
    sitio: s, grupos, capacidad: p.almacenamientoKwh ?? 0, inversorKw: p.inversorKw ?? 10,
    paneles: { grupos: grupos.map((g) => g.panel), kwp: p.potenciaKwp ?? 0, inversorKw: p.inversorKw, zona: { latitud: s.latitud, longitud: s.longitud } },
  }
}

const cuantos = (s: Sitio) => s.inversores?.cuantos ?? 1
/** De cuál de sus inversores es el string `i`. */
const inversorDe = (s: Sitio, i: number) => Math.floor(i / (s.strings.length / cuantos(s)))

/** Lo que tiene cada uno de sus inversores. La luz que gasta el sitio va con el primero, que es quien tiene la pinza. */
function porInversor(s: Sitio): Planta[] {
  const p = plantaDe(s), { flojo } = s.inversores!, conDa = p.grupos.map((g, i) => ({ ...g, ...(i === flojo.string && { da: flojo.da }) }))
  return Array.from({ length: cuantos(s) }, (_, k) => {
    const grupos = conDa.filter((_g, i) => inversorDe(s, i) === k), inversorKw = p.inversorKw / cuantos(s)
    return { sitio: { ...s, consumo: k ? 0 : s.consumo }, grupos, capacidad: 0, inversorKw, paneles: { ...p.paneles, grupos: grupos.map((g) => g.panel), kwp: p.paneles.kwp / cuantos(s), inversorKw } }
  })
}
/** El sitio entero como si fuera un inversor: para lo de antes de leer cada uno por separado. Los paneles, que miran todos igual, juntos. */
function comoUnoSolo(s: Sitio): Planta {
  const p = plantaDe(s), n = p.grupos.length, { flojo } = s.inversores!, primero = p.grupos[0]!, panel = { ...primero.panel, kwp: p.grupos.reduce((a, g) => a + g.panel.kwp, 0) }
  return { ...p, grupos: [{ ...primero, panel, da: (n - 1 + flojo.da) / n }], paneles: { ...p.paneles, grupos: [panel] } }
}

function equiposDe(s: Sitio) {
  const id = idSitio(s)
  const paneles = s.strings.reduce((a, x) => a + x[1], 0)
  return [
    ...Array.from({ length: cuantos(s) }, (_, k) => ({ catalogoId: s.inversor, cantidad: 1, serie: `DEMO-${s.clave.toUpperCase()}-0${k + 1}`, conPinza: k === 0 })),
    { catalogoId: s.panel, cantidad: paneles, serie: null, conPinza: false },
    ...(s.bateria ? [{ catalogoId: s.bateria[0], cantidad: s.bateria[1], serie: null, conPinza: false }] : []),
  ].map(({ conPinza, ...c }, i) => ({ ...filaEquipo(id, { ...c, instalado: null }, i), ...(cuantos(s) > 1 && { conPinza }), id: idDemo(`flota:${s.clave}:equipo${i}`) }))
}

export interface Acumulado { dia: string; soc: number; pv: number; carga: number; importada: number; exportada: number; cargaBateria: number; descargaBateria: number }
export const acumuladoNuevo = (soc = 55): Acumulado => ({ dia: '', soc, pv: 0, carga: 0, importada: 0, exportada: 0, cargaBateria: 0, descargaBateria: 0 })

/**
 * Lo que mide el sitio en el tramo de `minutos` que empieza en `ts`, y lo que lleva de día. `parado`: el inversor no
 * entrega nada aunque haya sol; las entradas siguen con tensión. `suelto`: hay luz en la calle y el inversor no la toma.
 */
export function muestra(p: Planta, ts: number, minutos: number, a: Acumulado, { parado = false, suelto = false } = {}): Record<string, number | string> {
  const s = p.sitio, medio = ts + (minutos * 60_000) / 2
  const dia = diaLocal(new Date(ts), ZONA), hora = horaDelDia(new Date(medio), ZONA)
  if (a.dia !== dia) Object.assign(a, { ...acumuladoNuevo(a.soc), dia })
  const semilla = semillaDe(s), tramo = Math.floor(ts / CUBO_MS)
  const cielo = clima(semilla, medio / 1000)
  const corte = corteDe(s, dia)
  const sinLuz = !!corte && medio >= corte[0] && medio < corte[1]
  const sucio = 0.96 + 0.08 * azar(semilla, 140, tramo)
  let pv = parado ? 0 : kwEn(p.paneles, medio, cielo.nubes) * s.factor * sucio * 1000
  const rinde = p.grupos.some((g) => g.da) ? p.grupos.reduce((x, g) => x + g.panel.kwp * (g.da ?? 1), 0) / p.grupos.reduce((x, g) => x + g.panel.kwp, 0) : 1
  pv *= rinde
  const tabla = s.escena === 'casa' || s.escena === 'villa' || s.escena === 'finca' || s.escena === 'edificio' ? CASA : NEGOCIO
  // Con más calor, más aire; los fines de semana el negocio gasta menos.
  const calor = 1 + (cielo.temperatura - 27) * 0.025
  const findeSemana = tabla === NEGOCIO && [0, 6].includes(new Date(`${dia}T12:00:00Z`).getUTCDay()) ? 0.45 : 1
  let carga = s.consumo * fraccion(tabla, Math.floor(hora) % 24) * calor * findeSemana * (0.8 + 0.4 * azar(semilla, 141, tramo)) * 1000
  const horas = minutos / 60
  let bateria = 0
  const minimo = 20
  if (p.capacidad) {
    // Sin calle que lo releve, el aislado y el apagón paran donde la batería no da más.
    const tope = p.capacidad * 500
    const sobra = pv - carga
    if (sobra > 0) bateria = -Math.min(sobra, tope, (((100 - a.soc) / 100) * p.capacidad * 1000) / horas)
    else bateria = Math.min(-sobra, tope, (Math.max(0, a.soc - minimo) / 100) * p.capacidad * 1000 / horas)
    a.soc = Math.min(100, Math.max(0, a.soc - ((bateria * horas) / (p.capacidad * 1000)) * (bateria < 0 ? 95 : 105)))
  }
  if (sinLuz && !p.capacidad) { pv = 0; carga = 0 }
  let red = carga - pv - bateria
  if (s.tipo === 'aislado' || sinLuz || suelto) {
    // Lo que no se puede dar no se consume, y lo que sobra no se produce.
    if (red > 0) carga -= red
    else pv += red
    red = 0
  }
  pv = Math.round(Math.max(0, pv)); carga = Math.round(Math.max(0, carga)); bateria = Math.round(bateria); red = Math.round(red)
  a.pv += (pv * horas) / 1000
  a.carga += (carga * horas) / 1000
  a.importada += (Math.max(red, 0) * horas) / 1000
  a.exportada += (Math.max(-red, 0) * horas) / 1000
  a.cargaBateria += (Math.max(-bateria, 0) * horas) / 1000
  a.descargaBateria += (Math.max(bateria, 0) * horas) / 1000

  const r3 = (x: number) => Math.round(x * 1000) / 1000
  const rizo = (n: number) => azar(semilla, n, tramo) - 0.5
  const valores: Record<string, number | string> = {
    'pv.potencia': pv, 'carga.potencia': carga,
    'inversor.temperatura': Math.round((cielo.temperatura + 9 + 26 * Math.min(1, pv / (p.inversorKw * 1000)) + 2 * rizo(142)) * 10) / 10,
    'energia.hoy.pv': r3(a.pv), 'energia.hoy.carga': r3(a.carga),
    // El contador de vida: lo de hoy sobre una base que crece con los días.
    'energia.total.pv': Math.round(p.paneles.kwp * 4.4 * Math.max(0, Math.round((ts - Date.parse('2025-01-01')) / 86_400_000)) + a.pv),
  }
  if (s.tipo !== 'aislado') {
    Object.assign(valores, {
      'red.potencia': red, 'red.tension': sinLuz ? 0 : Math.round((121 + 3 * rizo(143)) * 10) / 10, 'energia.hoy.importada': r3(a.importada), 'energia.hoy.exportada': r3(a.exportada),
    })
    if (!sinLuz) valores['red.frecuencia'] = Math.round((60 + 0.08 * rizo(144)) * 100) / 100
  }
  if (p.capacidad) {
    const tension = 51.2 + (a.soc - 50) * 0.04 - bateria / 8000
    const celda = tension / 16
    Object.assign(valores, {
      'bateria.potencia': bateria, 'bateria.soc': Math.round(a.soc), 'bateria.soh': 99, 'bateria.tension': Math.round(tension * 100) / 100,
      'bateria.corriente': Math.round((bateria / tension) * 10) / 10, 'bateria.temperatura': Math.round((cielo.temperatura + 3 + Math.abs(bateria) / 2500) * 10) / 10,
      'bateria.ciclos': Math.round(s.meses * 24), 'bateria.celda.max': r3(celda + 0.004 + 0.006 * Math.abs(rizo(145))), 'bateria.celda.min': r3(celda - 0.004 - 0.006 * Math.abs(rizo(146))),
      'energia.hoy.cargaBateria': r3(a.cargaBateria), 'energia.hoy.descargaBateria': r3(a.descargaBateria),
    })
  }
  if (suelto) valores['inversor.estado'] = 'respaldo'
  const entradas = new Map<number, { kw: number; vmp: number }>()
  for (const g of p.grupos) {
    const x = entradas.get(g.mppt) ?? { kw: 0, vmp: g.enSerie * g.vmp }
    entradas.set(g.mppt, { kw: x.kw + kwEn({ ...p.paneles, grupos: [g.panel], inversorKw: null }, medio, cielo.nubes) * (g.da ?? 1), vmp: x.vmp })
  }
  const total = [...entradas.values()].reduce((x, y) => x + y.kw, 0)
  for (const [mppt, x] of entradas) {
    const w = total > 0 ? Math.round((pv * x.kw) / total) : 0
    const v = w > 0 || (parado && x.kw > 0) ? Math.round(x.vmp * (0.93 + 0.05 * rizo(150 + mppt)) * 10) / 10 : 0
    Object.assign(valores, { [`pv.${mppt}.potencia`]: w, [`pv.${mppt}.tension`]: v, [`pv.${mppt}.corriente`]: v > 0 ? Math.round((w / v) * 100) / 100 : 0 })
  }
  return valores
}

type Valores = Record<string, number | string>

interface DeVarios { suyos: Acumulado[]; importada: number; exportada: number }
const deVariosNuevo = (n: number): DeVarios => ({ suyos: Array.from({ length: n }, () => acumuladoNuevo()), importada: 0, exportada: 0 })
/** Lo que sale del inversor por cada vatio que entra de los paneles. */
const CONVIERTE = 0.985
/**
 * Lo que mide cada inversor. De la calle solo sabe el primero, que tiene la pinza: lo que gasta el sitio menos lo que sacan todos.
 * Nulo, el que a esa hora no contesta: lo que da en ese rato lo lleva igual su contador.
 */
export function muestraDeVarios(P: Planta[], ts: number, minutos: number, a: DeVarios): (Valores | null)[] {
  const { calla } = P[0]!.sitio.inversores!, hoy = diaLocal(new Date(ts), ZONA), rato = Math.floor(ts / (HORA / 2))
  if (a.suyos[0]!.dia !== hoy) a.importada = a.exportada = 0
  const L = P.map((p, k) => muestra(p, ts, minutos, a.suyos[k]!)), salen = L.map((v) => Math.round((v['pv.potencia'] as number) * CONVIERTE))
  const red = L[0]!['red.tension'] === 0 ? 0 : (L[0]!['carga.potencia'] as number) - salen.reduce((x, y) => x + y, 0), kwh = (red * minutos) / 60_000
  if (red > 0) a.importada += kwh
  else a.exportada -= kwh
  return L.map((v, k) => {
    if (k === calla && azar(semillaDe(P[k]!.sitio), 170, rato) < 0.14) return null
    const suyo = Object.fromEntries(Object.entries(v).filter(([c]) => !/^(carga|red)\.potencia$|\.(carga|importada|exportada)$/.test(c)))
    const calor = Math.round(((v['inversor.temperatura'] as number) + [0, 1.4, 2.6, 0.7, 1.9][k % 5]!) * 10) / 10
    return { ...suyo, 'inversor.potencia': salen[k]!, 'inversor.temperatura': calor, ...(k === 0 && { 'red.potencia': red, 'energia.hoy.importada': Math.round(a.importada * 1000) / 1000, 'energia.hoy.exportada': Math.round(a.exportada * 1000) / 1000 }) }
  })
}
/** Cuánto lleva suelto al sembrar. Desde entonces sigue así. */
const SUELTO_MS = 3 * HORA

/** Lo que cambia a la muestra según cómo está ese sitio. */
function segunEstado(s: Sitio, valores: Valores, ahora: boolean): Valores {
  if (s.estado === 'falla' && ahora) return Object.fromEntries(Object.entries(valores).map(([k, v]) => [k, /^pv\.(\d+\.)?(potencia|corriente)$/.test(k) ? 0 : k === 'red.potencia' ? valores['carga.potencia']! : v]))
  if (s.estado === 'caliente' && ahora) return { ...valores, 'inversor.temperatura': 78.5 }
  if (s.estado === 'voltaje' && ahora) return { ...valores, 'red.tension': 101.5 }
  return valores
}

/** Cuánto hace que no contesta el que está sin conexión. */
const CALLADO_MS = 50 * HORA

/** El XTS de verdad no lleva contador de consumo: el de la demostración tampoco, y su consumo sale calculado. Con varios inversores tampoco lo cuenta nadie. */
const sinContador = (s: Sitio) => s.identidad.perfil === 'weco-xts' || cuantos(s) > 1

export interface OpcionesFlota { /** Días con detalle de cinco minutos (solo la flota). */ detalle?: number; /** Días de historia. */ historia?: number }

/** Lo antiguo, solo en totales por día, calculado de media en media hora. */
async function totalesDiarios(ctx: Ctx, p: Planta, sistemaId: string, fechas: string[], acumulado: Acumulado) {
  const s = p.sitio
  const dias: (typeof t.diarios.$inferInsert)[] = []
  const r3 = (x: number) => Math.round(x * 1000) / 1000
  for (const dia of fechas) {
    const inicio = inicioDia(dia, ZONA).getTime()
    const origen = { solar: 0, bateria: 0, red: 0 }
    const rangos = new Map<string, number[]>()
    for (let ts = inicio; ts < inicio + 86_400_000; ts += 30 * 60_000) {
      // Ni averiado ni suelto, todo son números.
      const v = muestra(p, ts, 30, acumulado) as Record<string, number>
      const x = repartir({ pv: v['pv.potencia']!, carga: v['carga.potencia']!, red: v['red.potencia'] ?? 0, bateria: v['bateria.potencia'] ?? 0 })!
      origen.solar += x.solar / 2000
      origen.bateria += x.bateria / 2000
      origen.red += x.red / 2000
      for (const k of ['pv.potencia', 'carga.potencia', 'red.tension', 'red.frecuencia', 'bateria.soc', 'bateria.temperatura', 'inversor.temperatura']) {
        const y = v[k]
        if (y === undefined || (k === 'red.tension' && y < 50)) continue
        rangos.get(k)?.push(y) ?? rangos.set(k, [y])
      }
    }
    const red = r3(Math.min(origen.red, acumulado.carga)), bateria = r3(Math.min(origen.bateria, acumulado.carga - red))
    const conCalle = s.tipo !== 'aislado'
    dias.push({
      sistemaId, dia, origen: 'emulado', cobertura: 1, pv: r3(acumulado.pv), carga: r3(acumulado.carga), cargaCalculada: sinContador(s),
      importada: conCalle ? r3(acumulado.importada) : null, exportada: conCalle ? r3(acumulado.exportada) : null,
      cargaBateria: p.capacidad ? r3(acumulado.cargaBateria) : null, descargaBateria: p.capacidad ? r3(acumulado.descargaBateria) : null,
      origenSolar: r3(Math.min(acumulado.carga - red - bateria, acumulado.pv)), origenBateria: bateria, origenRed: red, regla: REGLA,
      medidas: Object.fromEntries([...rangos].map(([k, v]) => [k, [Math.min(...v), r3(v.reduce((x, y) => x + y, 0) / v.length), Math.max(...v)] as [number, number, number]])),
    })
  }
  for (let i = 0; i < dias.length; i += 200) await ctx.bd.insert(t.diarios).values(dias.slice(i, i + 200)).onConflictDoNothing()
}

/** Lo que se habría pronosticado los días anteriores, errando hasta un quince por ciento: de ahí sale el margen. */
async function pronosticosPasados(ctx: Ctx, sistemaId: string) {
  const hoy = diaLocal(ctx.ahora(), ZONA)
  const dias = await ctx.bd.select({ dia: t.diarios.dia, pv: t.diarios.pv, cobertura: t.diarios.cobertura }).from(t.diarios)
    .where(and(eq(t.diarios.sistemaId, sistemaId), gte(t.diarios.dia, sumarDias(hoy, -20)), lt(t.diarios.dia, hoy)))
  const filas = dias.filter((d) => d.cobertura >= 0.8 && (d.pv ?? 0) > 0.5).map((d, i) => ({
    sistemaId, dia: d.dia, kwh: Math.round((d.pv! / (0.85 + 0.3 * azar(sistemaId.charCodeAt(0), 160, i))) * 1000) / 1000, creado: inicioDia(d.dia, ZONA),
  }))
  if (filas.length) await ctx.bd.insert(t.pronosticos).values(filas).onConflictDoNothing()
}

/**
 * Las tres casas traen unas semanas del emulador; esto les pone el resto del año, hasta su instalación, con el mismo
 * clima y en totales por día.
 */
export async function rellenarCasa(ctx: Ctx, sistemaId: string, o: OpcionesFlota) {
  const [s] = await ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, sistemaId))
  const hay = await ctx.bd.select({ dia: t.diarios.dia, pv: t.diarios.pv, carga: t.diarios.carga, cobertura: t.diarios.cobertura }).from(t.diarios)
    .where(eq(t.diarios.sistemaId, sistemaId)).orderBy(asc(t.diarios.dia))
  const primero = hay[0]
  if (!s?.instalado || s.latitud === null || s.longitud === null) return
  await pronosticosPasados(ctx, sistemaId)
  const hoy = diaLocal(ctx.ahora(), ZONA)
  const desde = [sumarDias(hoy, -(o.historia ?? 365)), s.instalado].sort()[1]!
  // El primer día de la historia suele estar incompleto: se rehace entero.
  const hasta = primero ? primero.dia : sumarDias(hoy, -1)
  if (hasta <= desde) return
  const perfil = await perfilDe(ctx, sistemaId)
  const grupos = perfil.strings.map((x) => ({ mppt: x.mppt, enSerie: x.enSerie, vmp: x.vmp!, panel: { kwp: x.wp / 1000, azimut: x.azimut!, inclinacion: x.inclinacion! } }))
  const enteros = hay.filter((d) => d.cobertura >= 0.9 && d.pv !== null && d.carga !== null)
  const media = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1)
  const sitio: Sitio = {
    ...SITIOS[0]!, clave: s.plantaEmulada ?? s.nombre, tipo: s.tipo, escena: s.escena, latitud: s.latitud, longitud: s.longitud, factor: 1,
    consumo: enteros.length ? media(enteros.map((d) => d.carga!)) : 25,
  }
  const p: Planta = {
    sitio, grupos, capacidad: perfil.almacenamientoKwh ?? 0, inversorKw: perfil.inversorKw ?? 10,
    paneles: { grupos: grupos.map((g) => g.panel), kwp: perfil.potenciaKwp ?? 0, inversorKw: perfil.inversorKw, zona: { latitud: s.latitud, longitud: s.longitud } },
  }
  // Rinde en el relleno lo que rindió en los días que sí hay.
  const modelo = enteros.map((d) => {
    const a = acumuladoNuevo(), inicio = inicioDia(d.dia, ZONA).getTime()
    for (let ts = inicio; ts < inicio + 86_400_000; ts += HORA / 2) muestra(p, ts, 30, a)
    return a.pv
  })
  if (media(modelo) > 0) sitio.factor = Math.min(1.2, Math.max(0.5, media(enteros.map((d) => d.pv!)) / media(modelo)))
  await ctx.bd.delete(t.diarios).where(and(eq(t.diarios.sistemaId, sistemaId), lt(t.diarios.dia, hasta)))
  await totalesDiarios(ctx, p, sistemaId, rangoDias(desde, sumarDias(hasta, -1)), acumuladoNuevo())
}

/** Crea los sitios con su historia. Antes hay que haber borrado los que hubiera (`borrarFlota`). */
export async function sembrarFlota(ctx: Ctx, o: OpcionesFlota & { claveHash: string; tecnicos: [string, string]; plantilla: Api.Plantilla }): Promise<string[]> {
  const ahora = ctx.ahora(), hoy = diaLocal(ahora, ZONA)
  // Un mes de detalle: el mapa de calor arranca con treinta días.
  const detalle = o.detalle ?? 31, historia = o.historia ?? 365
  const ids: string[] = []
  for (const s of SITIOS) {
    const id = idSitio(s)
    ids.push(id)
    const clienteId = idDemo(`flota:${s.clave}:cliente`), correo = `${s.clave}@demo.electsun.test`
    const cliente = { nombre: s.cliente, correo, telefono: `809-555-02${String(ids.length).padStart(2, '0')}` }
    await ctx.bd.insert(t.clientes).values({ id: clienteId, ...cliente }).onConflictDoUpdate({ target: t.clientes.id, set: cliente })
    const cuenta = { id: idDemo(correo), nombre: s.cliente, correo, rol: 'cliente' as const, clienteId, claveHash: o.claveHash, clavePuesta: ahora }
    await ctx.bd.insert(t.usuarios).values(cuenta).onConflictDoNothing()
    const instalado = s.meses ? sumarMeses(hoy, -s.meses) : sumarDias(hoy, -4)
    await ctx.bd.insert(t.sistemas).values({
      id, clienteId, nombre: s.nombre, tipo: s.tipo, escena: s.escena, sector: s.sector, provincia: s.provincia, latitud: s.latitud, longitud: s.longitud,
      // La de sin Link queda sin anotar: aún no la ha mirado nadie.
      red: s.estado === 'sin_link' ? null : s.escena === 'fabrica' || s.escena === 'edificio' ? RED_DEMO.industria : RED_DEMO.casa,
      instalado, tarifaKwh: s.tarifa, tarifaFuente: { quien: 'oficina', nota: 'Factura de ejemplo (demo)', anotada: instalado }, costoInstalacion: s.costo, direccion: `Calle de Ejemplo ${ids.length + 3}, ${s.sector} (dirección ficticia)`,
      contrato: s.contrato ? { nombre: s.contrato.nombre, vence: sumarDias(hoy, s.contrato.venceEnDias), cubreMantenimiento: true, visitasIncluidas: 2 } : null,
      reservaPct: s.reserva ?? null,
      averia: s.estado === 'falla' ? { motivo: 'El inversor marca falla de aislamiento', desde: new Date(ahora.getTime() - 26 * HORA).toISOString() } : null,
    })
    await ctx.bd.insert(t.asignaciones).values({ sistemaId: id, tecnicoId: o.tecnicos[s.tecnico - 1]! })
    const [{ nombre: instaladoPor }] = (await ctx.bd.select({ nombre: t.usuarios.nombre }).from(t.usuarios).where(eq(t.usuarios.id, o.tecnicos[s.tecnico - 1]!))) as [{ nombre: string }]

    const p = plantaDe(s)
    const filas = equiposDe(s).map((f) => {
      const vence = (meses: number) => sumarMeses(instalado, meses)
      const garantias = f.tipo === 'inversor' ? [{ concepto: 'Garantía de producto', vence: s.clave === 'romana' ? sumarDias(hoy, 33) : vence(60), condiciones: null }]
        : f.tipo === 'panel' ? [{ concepto: 'Garantía de producto', vence: vence(144), condiciones: null }]
        : [{ concepto: 'Garantía de producto', vence: vence(120), condiciones: null }]
      return { ...f, instalado, garantias }
    })
    const suyos = [...filas, ...(s.estado === 'sin_link' ? [] : [{ sistemaId: id, tipo: 'monitoreo' as const, marca: 'Electsun', modelo: 'Link', cantidad: 1, instalado, orden: filas.length }])]
    await ctx.bd.insert(t.equipos).values(suyos.map((f) => ({ ...f, instaladoPor })))
    for (const [i, [mppt, enSerie, azimut, inclinacion]] of s.strings.entries()) {
      await ctx.bd.insert(t.strings).values({ id: idDemo(`flota:${s.clave}:string${i}`), sistemaId: id, mppt, nombre: `String ${i + 1}`, panelId: filas.find((f) => f.tipo === 'panel')!.id!, inversorId: filas[inversorDe(s, i)]!.id!, enSerie, azimut, inclinacion })
    }
    if (s.estado === 'sin_link') continue

    const callado = s.estado === 'sin_conexion'
    const fin = callado ? ahora.getTime() - CALLADO_MS : ahora.getTime()
    const desdeDetalle = inicioDia(sumarDias(hoy, -detalle), ZONA).getTime()
    const primero = [sumarDias(hoy, -historia), instalado].sort()[1]!

    const acumulado = acumuladoNuevo(), entero = s.inversores ? comoUnoSolo(s) : p
    // De cada inversor por su lado, los últimos siete días; de antes, lo del sitio entero.
    const separados = s.inversores ? inicioDia(sumarDias(hoy, -Math.min(detalle, 6)), ZONA).getTime() : Infinity
    await totalesDiarios(ctx, entero, id, rangoDias(primero, sumarDias(hoy, -detalle - 1)), acumulado)

    // Los últimos días, de cinco en cinco minutos.
    const lineas: { ts: string; valores: Valores }[] = []
    let ultima: Valores | undefined, cuando = 0
    for (let ts = Math.max(desdeDetalle, inicioDia(primero, ZONA).getTime()); ts + CUBO_MS <= fin && ts < separados; ts += CUBO_MS) {
      const averiado = s.estado === 'falla' && ts > fin - 26 * HORA
      const v = segunEstado(s, muestra(entero, ts, 5, acumulado, { parado: averiado, suelto: s.estado === 'suelto' && ts >= fin - SUELTO_MS }), averiado)
      if (sinContador(s)) delete v['energia.hoy.carga']
      // Del sitio entero no hay contador: nadie lo cuenta todo.
      if (s.inversores) for (const k of Object.keys(v)) if (/^(pv\.\d|energia\.)/.test(k)) delete v[k]
      lineas.push({ ts: new Date(ts).toISOString(), valores: v })
      ultima = v
      cuando = ts
    }
    await importarHistoria(ctx, id, lineas, p.inversorKw)
    const visto = new Date(callado ? cuando : ahora.getTime())
    if (s.inversores) {
      const P = porInversor(s), a = deVariosNuevo(P.length), suyos = P.map((_, k) => ({ inversorId: filas[k]!.id!, lineas: [] as { ts: number; valores: Valores }[], callado: false }))
      for (let ts = separados; ts + CUBO_MS <= fin; ts += CUBO_MS) muestraDeVarios(P, ts, 5, a).forEach((v, k) => { suyos[k]!.callado = !v; if (v) suyos[k]!.lineas.push({ ts, valores: v }) })
      const [sistema] = await ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, id))
      await importarVarios(ctx, sistema!, suyos, ahora)
    }
    await pronosticosPasados(ctx, id)
    if (ultima && !s.inversores) {
      const final = segunEstado(s, ultima, true)
      await fijarUltimo(ctx, id, new Date(callado ? cuando : ahora.getTime()), final)
    }
    // Uno por inversor.
    for (let k = 0; k < cuantos(s); k++) await linkDeDemo(ctx, s, ids.length + k, visto, o.tecnicos[s.tecnico - 1]!, k)

    // Los cortes de los últimos dos meses, por el mismo camino que los de verdad.
    const apagon = { tipo: 'red', codigo: 'sin_red', texto: 'Sin red eléctrica', gravedad: 'info', clase: 'red', asunto: 'apagon' } as const
    for (const dia of rangoDias(sumarDias(hoy, -60), sumarDias(hoy, -1))) {
      const corte = corteDe(s, dia)
      if (!corte || corte[1] > fin || dia < instalado) continue
      for (const [activo, ts] of [[true, corte[0]], [false, corte[1]]] as const) await deEvento(ctx, id, { v: 1, ts: new Date(ts).toISOString(), activo, ...apagon })
    }

    const evento = (hace: number, x: Pick<MsgEvento, 'tipo' | 'codigo' | 'texto' | 'gravedad' | 'clase' | 'asunto'>) =>
      deEvento(ctx, id, { v: 1, ts: new Date(ahora.getTime() - hace).toISOString(), activo: true, ...x })
    if (s.estado === 'falla') await evento(26 * HORA, { tipo: 'falla', codigo: 'aislamiento', texto: 'Resistencia de aislamiento baja', gravedad: 'critica', clase: 'equipo', asunto: 'otro' })
    if (s.estado === 'voltaje') await evento(3 * HORA, { tipo: 'red', codigo: 'tension_baja', texto: 'Tensión de red baja', gravedad: 'aviso', clase: 'red', asunto: 'voltaje_calle' })
    if (s.estado === 'suelto') await abrirAlerta(ctx, id, { codigo: SUELTO, clase: 'red', gravedad: 'aviso', asunto: 'suelto_de_calle', tecnico: `inversor.estado = respaldo, red.tension = ${ultima?.['red.tension']}` }, new Date(ahora.getTime() - SUELTO_MS), 'lectura')
    if (s.estado === 'caliente') await evaluarReglas(ctx, id, { 'inversor.temperatura': 78.5 }, new Date(ahora.getTime() - HORA))
    if (callado) await ctx.bd.insert(t.alertas).values({
      sistemaId: id, codigo: 'sin_comunicacion', clase: 'comunicacion', gravedad: 'aviso', asunto: 'sin_conexion', titulo: 'Sin conexión con tu sistema',
      detalle: 'No nos llegan datos.', accion: 'revisar_breaker', tecnico: `Sin telemetría desde ${visto.toISOString()}`, desde: visto,
    }).onConflictDoNothing()
  }
  await agendaDeFlota(ctx, o.tecnicos, o.plantilla)
  return ids
}

/** Por dónde sale a internet cada uno. La señal solo la da el Wi-Fi: con datos móviles este equipo no la sabe. */
const SALIDA: Record<string, { red: 'ethernet' | 'wifi' | 'movil'; senal?: number }> = {
  santiago: { red: 'ethernet' }, lavega: { red: 'wifi', senal: -58 }, haina: { red: 'ethernet' }, samana: { red: 'movil' },
  bavaro: { red: 'wifi', senal: -74 }, puertoplata: { red: 'wifi', senal: -51 }, sanjuan: { red: 'wifi', senal: -66 }, romana: { red: 'ethernet' }, norte: { red: 'ethernet' },
}
const DIAS_REGISTRADOS = 45

/** El Link ficticio de un sitio: lo que contaría de sí mismo, sus cortes y lo que se le ha pedido. */
async function linkDeDemo(ctx: Ctx, s: Sitio, n: number, visto: Date, tecnicoId: string, cual = 0) {
  const ahora = ctx.ahora(), id = idSitio(s), semilla = semillaDe(s), callado = s.estado === 'sin_conexion'
  const linkId = `EL-DEMO-${String(n).padStart(4, '0')}`
  const registradoDesde = new Date(ahora.getTime() - DIAS_REGISTRADOS * 24 * HORA)
  const arrancado = new Date(visto.getTime() - 6 * 24 * HORA)
  const perfil = perfilDeRegistros(s.identidad.perfil)
  const maximo = perfil?.identificacion.pruebas.reduce((a, p) => a + Math.max(p.puntos, 0), 0) ?? 0
  const candidatos = !perfil ? [] : [
    { perfil: perfil.id, puntos: maximo - (n % 3 === 0 ? 1 : 0) },
    ...(perfil.id === 'luxpower-sna' ? [{ perfil: 'luxpower-lxp', puntos: 3 }] : []),
  ]
  const vueltas = Math.floor((visto.getTime() - arrancado.getTime()) / 5000)
  const fallidas = Math.round(vueltas * ((cual === s.inversores?.calla ? 0.14 : 0) + 0.001 + azar(semilla, 160, n) * 0.004))
  await ctx.bd.insert(t.links).values({
    linkId, claveHash: randomBytes(32).toString('hex'), codigoHash: randomBytes(32).toString('hex'), sistemaId: id,
    metodo: 'qr', enLinea: !callado, ultimaLectura: visto, visto, registradoDesde,
    equipo: { v: 1, ts: visto.toISOString(), origen: 'emulado', ...s.identidad, perfilVersion: perfil?.version ?? null, serie: `DEMO-${s.clave.toUpperCase()}-0${cual + 1}`, firmware: null,
      puerto: { baudios: perfil?.comunicacion.baudios[0] ?? 9600, paridad: perfil?.comunicacion.paridad ?? 'N', idModbus: perfil?.comunicacion.ids[0] ?? 1 }, candidatos },
    estado: { v: 1, ts: visto.toISOString(), enLinea: !callado, firmware: '0.1.0', plataforma: 'linux', ip: `192.168.1.${20 + n}`, enCola: 0, inversorDormido: false, ...SALIDA[s.clave]!,
      fase: 'leyendo', ritmoS: 5, ...(s.identidad.perfil === 'weco-xts' ? { via: 'bluetooth' as const, adaptador: { puerto: 'bluetooth', chip: null } } : { via: 'rs485' as const, adaptador: { puerto: '/dev/ttyUSB0', chip: 'CH340 · USB Serial' } }), arrancado: arrancado.toISOString(),
      lecturas: { buenas: vueltas - fallidas, fallidas, ilegibles: Math.round(fallidas * 0.2) }, respuestaMs: 140 + Math.round(azar(semilla, 161, n) * 700), otroEquipo: false },
  }).onConflictDoNothing()
  if (s.inversores) await ctx.bd.insert(t.linkInversores).values({ linkId, inversorId: equiposDe(s)[cual]!.id! }).onConflictDoNothing()
  else await fijarInversorDelLink(ctx, id)

  // Sin luz se apaga el router de quien no tiene respaldo; y de vez en cuando se cae internet.
  const cortes: { desde: number; hasta: number }[] = []
  for (const dia of rangoDias(sumarDias(diaLocal(ahora, ZONA), -DIAS_REGISTRADOS + 1), sumarDias(diaLocal(ahora, ZONA), -1))) {
    const k = Math.round(Date.parse(dia) / 86_400_000)
    const luz = s.tipo === 'inyeccion' ? corteDe(s, dia) : null
    if (luz) cortes.push({ desde: luz[0], hasta: luz[1] })
    else if (azar(semilla, 162, k) < 0.08) {
      const desde = inicioDia(dia, ZONA).getTime() + Math.round(azar(semilla, 163, k) * 23 * 60) * 60_000
      cortes.push({ desde, hasta: desde + (3 + Math.round(azar(semilla, 164, k) * 40)) * 60_000 })
    }
  }
  const filas = cortes.filter((c) => c.hasta < visto.getTime()).map((c) => ({ linkId, sistemaId: id, desde: new Date(c.desde), hasta: new Date(c.hasta) as Date | null }))
  if (callado) filas.push({ linkId, sistemaId: id, desde: visto, hasta: null })
  if (filas.length) await ctx.bd.insert(t.linkCortes).values(filas)
  // Lo medido mientras no había conexión llegó después, de la cola del Link.
  const cerrados = filas.flatMap((c) => (c.hasta ? [and(gte(t.cubos.ts, c.desde), lt(t.cubos.ts, c.hasta))] : []))
  if (cerrados.length) await ctx.bd.update(t.cubos).set({ tarde: true }).where(and(eq(t.cubos.sistemaId, id), or(...cerrados)))

  const pedido = s.clave === 'santiago' ? { accion: 'ritmo' as const, segundos: 5, hace: 9 * 24 } : s.clave === 'lavega' ? { accion: 'identificar' as const, segundos: null, hace: 40 * 24 } : null
  if (!pedido) return
  const [tecnico] = await ctx.bd.select({ nombre: t.usuarios.nombre }).from(t.usuarios).where(eq(t.usuarios.id, tecnicoId))
  const cuando = new Date(ahora.getTime() - pedido.hace * HORA)
  await ctx.bd.insert(t.ordenesLink).values({ id: idDemo(`flota:${s.clave}:orden`), linkId, sistemaId: id, usuarioId: tecnicoId, quien: tecnico!.nombre,
    accion: pedido.accion, segundos: pedido.segundos, pedido: cuando, respondido: new Date(cuando.getTime() + 1200), ok: true })
}

/** Visitas, cotizaciones, facturas y solicitudes de la flota. */
async function agendaDeFlota(ctx: Ctx, tecnicos: [string, string], plantilla: Api.Plantilla) {
  const ahora = ctx.ahora(), hoy = diaLocal(ahora, ZONA)
  const a = (dias: number, hora: number) => new Date(inicioDia(sumarDias(hoy, dias), ZONA).getTime() + hora * HORA)
  for (const s of SITIOS) {
    const sistemaId = idSitio(s), tecnicoId = tecnicos[s.tecnico - 1]!
    const cerrada = (clave: string, tipo: Api.VisitaResumen['tipo'], hace: number, resumen: string, salud: number, proxima: string) =>
      ctx.bd.insert(t.visitas).values({
        id: idDemo(`flota:${s.clave}:${clave}`), sistemaId, tipo, estado: 'cerrada', programada: a(-hace, 9), cerrada: a(-hace, 12), tecnicoId, plantilla,
        empezada: a(-hace, 9), enviada: a(-hace, 10.5),
        respuestas: { resumen_cliente: resumen }, resumen, salud, saludCalculada: { puntaje: salud, parcial: false, concluyente: true }, proxima,
        motivo: tipo === 'puesta_en_marcha' ? 'Puesta en marcha' : 'Mantenimiento periódico',
      })
    const [sistema] = await ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, sistemaId))
    const [aviso] = await ctx.bd.select({ id: t.alertas.id }).from(t.alertas).where(and(eq(t.alertas.sistemaId, sistemaId), isNull(t.alertas.hasta), ne(t.alertas.clase, 'garantia')))
    const programada = (clave: string, tipo: Api.VisitaResumen['tipo'], dias: number, hora: number, motivo: string) =>
      programarVisita(ctx, sistema!, { id: idDemo(`flota:${s.clave}:${clave}`), tipo, programada: a(dias, hora), tecnicoId, motivo, alertaId: tipo === 'correctiva' ? aviso?.id : undefined })
    // [hace cuánto, salud, cuándo toca la siguiente]. A la de Samaná le toca hoy.
    const [hace, salud, toca] = ({ sanjuan: [230, 78, -48], samana: [183, 96, 0] } as Record<string, [number, number, number]>)[s.clave] ?? [70 + s.meses, 96, null]
    const proximas: Record<string, [number, number]> = { santiago: [5, 9], puertoplata: [9, 10], romana: [12, 9] }, proxima = proximas[s.clave]
    if (s.meses >= 6) await cerrada('revision', 'preventiva', hace, 'Paneles limpios y conexiones revisadas.', salud, sumarDias(hoy, toca ?? proxima?.[0] ?? 90))
    else if (s.meses === 0) await programada('alta', 'puesta_en_marcha', 1, 9, 'Puesta en marcha')
    if (s.estado === 'falla') await programada('correctiva', 'correctiva', 0, 15, 'Falla de aislamiento en el inversor')
    if (s.estado === 'sin_conexion') await programada('correctiva', 'correctiva', 2, 10, 'El equipo dejó de reportar')
    // La llevaba él ayer, el día se alargó y la soltó: espera en la oficina, con su porqué.
    if (s.estado === 'caliente') {
      const v = await programada('soltada', 'correctiva', 0, 16, 'El inversor se calienta demasiado'), [quien] = await ctx.bd.select({ nombre: t.usuarios.nombre }).from(t.usuarios).where(eq(t.usuarios.id, tecnicoId))
      await ctx.bd.update(t.visitas).set({
        dia: null, tecnicoId: null, orden: 0, tuvieron: [tecnicoId], dejaron: { [tecnicoId]: a(-1, 15.5).toISOString() }, soltada: { id: idDemo('flota:soltar'), quien: quien!.nombre, motivo: 'La visita anterior se alargó y no llego antes de que cierren.', dia: sumarDias(hoy, -1), fecha: a(-1, 15.5).toISOString() },
      }).where(eq(t.visitas.id, v.id))
    }
    if (proxima) await programada('proxima', 'preventiva', ...proxima, 'Mantenimiento periódico')
  }
  const cotizar = (clave: string, numero: string, concepto: string, precio: number, estado: Api.Cotizacion['estado'], hallazgoId: string | null = null) => {
    const subtotal = precio, impuesto = Math.round(precio * 18) / 100
    return ctx.bd.insert(t.cotizaciones).values({
      id: idDemo(`flota:${clave}:cot`), numero, sistemaId: idDemo(`flota:${clave}`), moneda: 'DOP', lineas: [{ concepto, cantidad: 1, precio }],
      subtotal, impuesto, total: subtotal + impuesto, motivo: concepto, estado, hallazgoId, vence: sumarDias(hoy, 18), enviada: a(-12, 11),
    })
  }
  await cotizar('lavega', 'COT-DEMO-0101', 'Ventilación para el cuarto del inversor', 14_500, 'enviada')
  // Aceptada y sin hacer: es de las que esperan en la agenda.
  const flojo = idDemo('flota:sanjuan:estructura')
  await ctx.bd.insert(t.hallazgos).values({ id: flojo, visitaId: idDemo('flota:sanjuan:revision'), tipo: 'suciedad', severidad: 'media', titulo: 'Limpieza y ajuste de estructura', descripcion: 'Tierra pegada y dos abrazaderas flojas.', estado: 'en_cotizacion' })
  await cotizar('sanjuan', 'COT-DEMO-0102', 'Limpieza y ajuste de estructura', 9800, 'aceptada', flojo)
  await ctx.bd.insert(t.facturas).values({
    numero: 'FAC-DEMO-0101', sistemaId: idDemo('flota:santiago'), moneda: 'DOP', lineas: [{ concepto: 'Informe del sistema para el seguro', cantidad: 1, precio: 8500 }],
    subtotal: 8500, impuesto: 1530, total: 10_030, estado: 'pendiente', emitida: sumarDias(hoy, -12),
  }).onConflictDoNothing()
  const solicitar = (clave: string, tipo: Api.Solicitud['tipo'], detalle: string, hace: number, x: Partial<typeof t.solicitudes.$inferInsert> = {}) =>
    ctx.bd.insert(t.solicitudes).values({ sistemaId: idDemo(`flota:${clave}`), tipo, detalle, creada: new Date(ahora.getTime() - hace * HORA), ...x })
  await solicitar('puertoplata', 'expansion', 'Quiero agregar otra batería.', 30)
  // La pidió con la falla ya abierta, y por ella va la visita de hoy: es el mismo trabajo.
  const correctiva = idDemo('flota:haina:correctiva'), [falla] = await ctx.bd.select({ alertaId: t.visitas.alertaId }).from(t.visitas).where(eq(t.visitas.id, correctiva))
  await solicitar('haina', 'problema', 'La nave no está produciendo.', 20, { alertaId: falla!.alertaId, visitaId: correctiva, estado: 'en_proceso' })
}

/** Lo que `sembrarFlota` creó, y nada más. */
export async function borrarFlota(ctx: Ctx) {
  const ids = SITIOS.map(idSitio), limpiar = await archivosDe(ctx, ids)
  await ctx.bd.delete(t.links).where(inArray(t.links.sistemaId, ids))
  await ctx.bd.delete(t.sistemas).where(inArray(t.sistemas.id, ids))
  await limpiar()
}

const vivos = new WeakMap<Ctx, Map<string, Acumulado>>(), vivosDeVarios = new WeakMap<Ctx, DeVarios>()

/** La lectura de ahora de cada sitio de la flota, como la mandaría su Link. Solo en la demostración. */
export async function alimentarFlota(ctx: Ctx): Promise<void> {
  if (!ctx.config.modoDemo) return
  const filas = await ctx.bd.select({ linkId: t.links.linkId, sistemaId: t.links.sistemaId, enLinea: t.links.enLinea }).from(t.links).where(inArray(t.links.sistemaId, SITIOS.map(idSitio)))
  const ahora = ctx.ahora()
  const estados = vivos.get(ctx) ?? new Map<string, Acumulado>()
  vivos.set(ctx, estados)
  for (const s of SITIOS) {
    const id = idSitio(s)
    if (s.inversores) { await alimentarVarios(ctx, s, filas.filter((f) => f.sistemaId === id)); continue }
    const link = filas.find((f) => f.sistemaId === id)
    // El callado sigue callado. Los demás, solo mientras conserven su Link ficticio.
    if (s.estado === 'sin_conexion' || !link?.linkId.startsWith('EL-DEMO-')) continue
    const p = plantaDe(s), modo = { parado: s.estado === 'falla', suelto: s.estado === 'suelto' }
    let a = estados.get(id)
    if (!a || a.dia !== diaLocal(ahora, ZONA)) {
      // Se rehace lo que lleva de día, para que los contadores sigan donde iban.
      a = acumuladoNuevo(a?.soc)
      for (let ts = inicioDia(diaLocal(ahora, ZONA), ZONA).getTime(); ts + CUBO_MS <= ahora.getTime(); ts += CUBO_MS) muestra(p, ts, 5, a, modo)
      estados.set(id, a)
    }
    // La lectura de ahora no avanza el día: mediría el mismo tramo muchas veces.
    const v = segunEstado(s, muestra(p, ahora.getTime() - 30_000, 0.5, a, modo), true)
    await guardarLectura(ctx, id, ahora, 'emulado', v, [])
    // Si se había dado por fuera (un servidor apagado un rato), su corte se cierra.
    if (!link.enLinea) await anotarConexion(ctx, link, true, ahora)
    await ctx.bd.update(t.links).set({ enLinea: true, ultimaLectura: ahora, visto: ahora }).where(eq(t.links.linkId, link.linkId))
  }
}

async function alimentarVarios(ctx: Ctx, s: Sitio, enlaces: { linkId: string; enLinea: boolean }[]) {
  const ahora = ctx.ahora(), hoy = diaLocal(ahora, ZONA), P = porInversor(s)
  const suyos = await ctx.bd.select({ linkId: t.linkInversores.linkId, inversorId: t.linkInversores.inversorId }).from(t.linkInversores).where(inArray(t.linkInversores.linkId, ['', ...enlaces.map((l) => l.linkId)]))
  let a = vivosDeVarios.get(ctx)
  if (!a || a.suyos[0]!.dia !== hoy) {
    a = deVariosNuevo(P.length)
    for (let ts = inicioDia(hoy, ZONA).getTime(); ts + CUBO_MS <= ahora.getTime(); ts += CUBO_MS) muestraDeVarios(P, ts, 5, a)
    vivosDeVarios.set(ctx, a)
  }
  const L = muestraDeVarios(P, ahora.getTime() - 30_000, 0.5, a), filas = equiposDe(s)
  for (const [k, v] of L.entries()) {
    const link = enlaces.find((l) => l.linkId.startsWith('EL-DEMO-') && suyos.some((x) => x.linkId === l.linkId && x.inversorId === filas[k]!.id))
    if (!link) continue
    if (v) await guardarLectura(ctx, idSitio(s), ahora, 'emulado', v, [], { linkId: link.linkId })
    if (!link.enLinea) await anotarConexion(ctx, { linkId: link.linkId, sistemaId: idSitio(s) }, true, ahora)
    // El que no contesta es el inversor: su Link sigue conectado.
    await ctx.bd.update(t.links).set({ enLinea: true, visto: ahora, ...(v && { ultimaLectura: ahora }) }).where(eq(t.links.linkId, link.linkId))
  }
}
