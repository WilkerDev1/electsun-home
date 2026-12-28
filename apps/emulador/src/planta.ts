import { equipo, type EquipoCatalogo } from '@electsun/catalogo'
import type { EstadoInversor } from '@electsun/contratos'
import type { Efecto } from './averias.ts'
import { acotar, azar } from './azar.ts'
import { bateriaNueva, CALIENTE_C, energiaGuardada, fichaBateria, limites, mover, SOC_CORTE, type EstadoBateria, type FichaBateria, type Pila } from './bateria.ts'
import { clima, diaDeLluvia, type Clima } from './clima.ts'
import type { ConfigPlanta, Modo } from './config.ts'
import { consumo, type Consumos, type Mano } from './consumo.ts'
import { curva, mejorPunto, panelDe, puntoRecortado, type LimitesMppt, type Panel, type PuntoPv } from './panel.ts'
import { apagonEn, red, type Red } from './red.ts'
import { posicionSol, type Sol } from '@electsun/sol'
import { cieloClaro, enPlano, turbidez, type Irradiancia } from './sol.ts'
import { deFecha, diaLocal, fechaLocal, horaLocal, mesDecimal } from './tiempo.ts'
import { enMarca, SALTO_S } from './xts.ts'

const FALLAS = ['string_caido', 'aislamiento', 'sobretemperatura', 'bms_sin_comunicacion', 'panel_sucio'] as const
export type Falla = (typeof FALLAS)[number]
/** Lo que el inversor puede avisar por sus registros. */
export type Alarma = Falla | 'red_ausente' | 'bateria_baja' | 'bateria_caliente' | 'celda_floja' | 'sobrecarga'
/** Lo que se le puede provocar a la batería: una celda que se separa, que se caliente, y que llegue al corte de descarga. */
export const ACHAQUES = ['celda_floja', 'caliente', 'corte'] as const
export type Achaque = (typeof ACHAQUES)[number]

/** Los seis primeros son métricas del contrato; los otros tres los llevan algunos inversores por dentro. */
export const CONTADORES = ['pv', 'carga', 'importada', 'exportada', 'cargaBateria', 'descargaBateria', 'inversor', 'cargaRed', 'respaldo'] as const
export type Contadores = Record<(typeof CONTADORES)[number], number> & { /** Producción de cada string. */ strings: number[] }
const enCero = (n: number): Contadores => ({
  pv: 0, carga: 0, importada: 0, exportada: 0, cargaBateria: 0, descargaBateria: 0, inversor: 0, cargaRed: 0, respaldo: 0, strings: Array(n).fill(0),
})

/** Todo lo que la planta recuerda. Es JSON puro: se guarda y se retoma tal cual. */
export interface Estado {
  t: number
  conectado: boolean
  /** Segundos de red buena acumulados antes de conectar. */
  comprobado: number
  /** Sin red y sin con qué alimentar la casa. */
  agotado: boolean
  /** El código que lo soltó de la calle y que sigue puesto hasta que vuelva. */
  sigue?: string
  /** Con la batería primero: se llenó, y no vuelve a cargar hasta que baje un poco. */
  llena?: boolean
  /** Solo en el equipo que pone sus contadores al día a saltos: lo que enseña mientras tanto. */
  publicado?: { hoy: Contadores; total: Contadores } | undefined
  bateria: EstadoBateria | null
  disipador: number
  interior: number
  celdas: number[]
  suciedad: number
  dia: number
  hoy: Contadores
  total: Contadores
  /** Producción de periodos anteriores (kWh) y pico de hoy (W): algunos inversores los llevan. `mes` y `anio` no incluyen hoy. */
  pvPasada: { ayer: number; mes: number; mesAnterior: number; anio: number; anioAnterior: number }
  picoHoy: number
  /** Lo que llevaban los contadores de siempre al empezar el mes y el año. Falta si aún no ha visto empezar uno. */
  alEmpezar?: { mes?: Contadores; anio?: Contadores }
  /** kWh perdidos hoy y guardados en la batería a medianoche, para comprobar el balance. */
  perdidas: number
  guardado: number
  /** Últimos cortes de luz; `fin` nulo si sigue. */
  cortes: { ini: number; fin: number | null }[]
}

interface FotoString extends PuntoPv {
  directa: number
  difusa: number
  celda: number
  /** Parte de la luz que quitan la sombra y la suciedad, 0 a 1. */
  sombra: number
  suciedad: number
  /** W que daría en su mejor punto, antes de recortar. */
  disponible: number
}
export interface Perdidas { seguidor: number; conversion: number; propio: number; bateria: number }

/** Instantánea del último paso. Potencias en W; batería positiva al descargar, red positiva al importar. */
export interface Foto {
  sol: Sol
  irradiancia: Irradiancia
  clima: Clima
  estado: EstadoInversor
  /** Falso: el inversor de inyección no tiene ni sol ni red y no contesta. */
  encendido: boolean
  pv: FotoString[]
  pvW: number
  /** Lo que ha subido desde el paso anterior (W). */
  pvSube: number
  pila: Pila | null
  red: Red
  redW: number
  /** Consumo servido y el que la casa pedía. */
  cargaW: number
  demandaW: number
  aparatos: Consumos
  respaldoW: number
  respaldoV: number
  /** Salida AC del inversor; negativa al cargar desde la red. */
  inversorW: number
  perdidas: Perdidas
  /** Lo que el BMS admite ahora mismo (W). */
  limites: { carga: number; descarga: number }
  topeW: number
  /** El que está puesto. */
  modo: Modo
  /** La batería no se comunica o no está. */
  bateriaMuda: boolean
  /** La casa vive del inversor, suelta de la calle. */
  respaldoAislado: boolean
  alarmas: Set<Alarma>
}

export interface Control { nubes: number | null; diaNubes: number; redCortada: boolean; /** Ignora el apagón natural hasta este instante. */ redForzadaHasta: number; fallas: Set<Falla>; bateria: Set<Achaque>; /** Códigos del fabricante provocados a mano, con lo que le hacen a la planta. */ codigos: Map<string, Efecto>; /** Nulo: el que trae puesto. */ modo: Modo | null; /** Aparatos encendidos o apagados a mano, hasta medianoche como las nubes. */ aparatos: Mano; diaAparatos: number }
export const controlNatural = (): Control => ({ nubes: null, diaNubes: 0, redCortada: false, redForzadaHasta: 0, fallas: new Set(), bateria: new Set(), codigos: new Map(), modo: null, aparatos: {}, diaAparatos: 0 })

/** Qué hace la batería mientras hay calle. `auto` es lo de siempre; fuera de sus horas, ni carga ni descarga. */
function papelDe(modo: Modo, h: { carga: [number, number]; descarga: [number, number] } | undefined, hora: number): 'auto' | 'carga' | 'descarga' | 'quieta' {
  if (modo !== 'horario') return modo === 'bateria' ? 'carga' : 'auto'
  const entre = ([a, b]: [number, number]) => (a <= b ? hora >= a && hora < b : hora >= a || hora < b)
  return entre(h?.carga ?? HORARIO.carga) ? 'carga' : entre(h?.descarga ?? HORARIO.descarga) ? 'descarga' : 'quieta'
}
/** De madrugada carga y en la hora pico de la noche se usa. Supuesto: cada quien pone las suyas. */
const HORARIO = { carga: [0, 6] as [number, number], descarga: [18, 22] as [number, number] }

const buscar = (id: string): EquipoCatalogo => { const e = equipo(id); if (!e) throw new Error(`No está en el catálogo: ${id}`); return e }
const MPPT = 0.993
const CONVERSOR_BATERIA = 0.985
const CABLES = 0.95 // cables, dispersión entre paneles y degradación inicial

export class Planta {
  readonly nominal: number
  /** La potencia que da nombre al modelo (la que el equipo declara como nominal); `nominal` es su máximo en alterna. */
  readonly asignada: number
  readonly kwp: number
  readonly ficha: FichaBateria | null
  readonly control = controlNatural()
  estado: Estado
  foto!: Foto
  readonly config: ConfigPlanta
  private readonly paneles: Panel[]
  private readonly ventanas: LimitesMppt[]
  private readonly k: { p0: number; k1: number; k2: number }
  private readonly instalada: number

  constructor(config: ConfigPlanta, estado?: Estado) {
    this.config = config
    const inv = buscar(config.inversor.catalogoId)
    this.nominal = (inv.maxAcPowerKW ?? inv.powerKW ?? 0) * 1000
    this.asignada = (inv.powerKW ?? inv.maxAcPowerKW ?? 0) * 1000
    const [vMin = 120, vMax = 500] = (inv.voltageMPPT ?? '').match(/\d+/g)?.map(Number) ?? []
    this.ventanas = config.mppts.map((_, i) => ({ vMin, vMax, iMax: config.inversor.corrienteMpptA[i] ?? config.inversor.corrienteMpptA[0]! }))
    this.paneles = config.mppts.map((m) => panelDe(buscar(m.panel)))
    this.kwp = config.mppts.reduce((s, m) => s + m.enSerie * m.paralelo * (buscar(m.panel).powerW ?? 0), 0) / 1000
    this.ficha = config.bateria && fichaBateria(buscar(config.bateria.catalogoId), config.bateria.cantidad, config.inversor.corrienteBateriaA)
    // Pérdidas = nominal·(p0 + k1·x + k2·x²), ajustadas para que el máximo sea el de la ficha.
    const p0 = 0.0025, k2 = 0.01
    this.k = { p0, k2, k1: 100 / (inv.maxEfficiencyPct ?? 97) - 1 - 2 * Math.sqrt(p0 * k2) }
    this.instalada = deFecha(config.instalada)
    this.estado = estado ?? {
      t: this.instalada, conectado: false, comprobado: 0, agotado: false, bateria: this.ficha && bateriaNueva(0.55, 28),
      disipador: 28, interior: 28, celdas: config.mppts.map(() => 25), suciedad: 0.01, dia: diaLocal(this.instalada), hoy: enCero(config.mppts.length), total: enCero(config.mppts.length),
      pvPasada: { ayer: 0, mes: 0, mesAnterior: 0, anio: 0, anioAnterior: 0 }, picoHoy: 0, perdidas: 0, guardado: 0, cortes: [],
    }
    if (!estado) this.estado.guardado = this.energiaBateria()
  }

  private perdida(ac: number): number {
    if (ac === 0) return 0
    const x = Math.abs(ac) / this.nominal
    return this.nominal * (this.k.p0 + this.k.k1 * x + this.k.k2 * x * x)
  }

  /** AC que sale de una potencia DC. */
  private acDesde(dc: number): number {
    const { p0, k1, k2 } = this.k
    const d = dc / this.nominal - p0
    return d <= 0 ? 0 : this.nominal * 2 * d / (1 + k1 + Math.sqrt((1 + k1) ** 2 + 4 * k2 * d))
  }

  /** Fin del apagón natural en curso. */
  apagonNatural = (t: number) => apagonEn(this.config.semilla, this.config.apagonesPorDia, t)

  energiaBateria = () => this.ficha && this.estado.bateria ? energiaGuardada(this.ficha, this.estado.bateria) : 0

  /** kWh de hoy que no cuadran: lo que entró menos lo que salió, se perdió o quedó en la batería. */
  errorBalance(): number {
    const { hoy, perdidas, guardado } = this.estado
    return hoy.pv + hoy.importada - hoy.exportada - hoy.carga - perdidas - (this.energiaBateria() - guardado)
  }

  /** Avanza `dt` segundos y deja la instantánea en `foto`. */
  paso(dt: number): Foto {
    const { estado: e, config: c, control, ficha } = this
    const t = e.t + dt
    const dia = diaLocal(t)
    if (dia !== e.dia) {
      const lluvia = diaDeLluvia(c.semilla, e.dia)
      e.suciedad = lluvia ? 0.008 : Math.min(0.09, e.suciedad + 0.0016)
      const [antes, ahora] = [fechaLocal(e.t), fechaLocal(t)]
      const h = e.pvPasada
      h.ayer = e.hoy.pv
      h.mes += h.ayer
      h.anio += h.ayer
      if (antes.slice(0, 7) !== ahora.slice(0, 7)) { h.mesAnterior = h.mes; h.mes = 0; e.alEmpezar = { ...e.alEmpezar, mes: structuredClone(e.total) } }
      if (antes.slice(0, 4) !== ahora.slice(0, 4)) { h.anioAnterior = h.anio; h.anio = 0; e.alEmpezar = { ...e.alEmpezar, anio: structuredClone(e.total) } }
      e.picoHoy = 0
      e.dia = dia
      e.hoy = enCero(c.mppts.length)
      e.perdidas = 0
      e.guardado = this.energiaBateria()
      if (control.diaNubes !== dia) control.nubes = null
      if (control.diaAparatos !== dia) control.aparatos = {}
    }
    const falla = control.fallas
    const averias = [...control.codigos.values()]
    const malaRed = averias.find((x) => x.malaRed)?.malaRed

    // ── Ambiente
    const mes = mesDecimal(t)
    const cl = clima(c.semilla, t, control.nubes, c.inversor.gemelo !== undefined)
    const sol = posicionSol(t * 1000, c.latitud, c.longitud)
    const claro = cieloClaro(sol, turbidez(mes))
    const irr = { dni: claro.dni * cl.directa, dhi: claro.dhi * cl.difusa, ghi: 0 }
    irr.ghi = irr.dhi + irr.dni * Math.max(0, sol.cosZ)
    const hayRed = !control.redCortada && (t < control.redForzadaHasta || this.apagonNatural(t) === null)
    const lineas = red(c.semilla, t, hayRed, c.tensionCalleV)
    if (hayRed && malaRed?.tension) Object.assign(lineas, { tension: malaRed.tension, l1: malaRed.tension / 2, l2: malaRed.tension / 2 })
    if (hayRed && malaRed?.frecuencia) lineas.frecuencia = malaRed.frecuencia
    const { total: demanda, aparatos } = consumo(c.semilla, c.casa, t, cl.temperatura, control.aparatos)
    const corte = e.cortes.at(-1)
    if (!hayRed && corte?.fin !== null) e.cortes = [...e.cortes.slice(-19), { ini: t, fin: null }]
    else if (hayRed && corte?.fin === null) corte.fin = t

    // ── Paneles
    const edad = Math.max(0, (t - this.instalada) / 31_557_600)
    const sinPv = falla.has('aislamiento')
    const caido = falla.has('string_caido') ? c.mppts.length - 1 : -1
    const luz: Pick<FotoString, 'directa' | 'difusa' | 'celda' | 'sombra' | 'suciedad'>[] = []
    const curvas = c.mppts.map((m, k) => {
      const plano = enPlano(sol, irr, m)
      const sombra = m.sombras.reduce((s, o) => sol.azimut >= o.desde && sol.azimut <= o.hasta && sol.elevacion < o.elevacion ? Math.max(s, o.perdida * Math.min(1, (o.elevacion - sol.elevacion) / 4)) : s, 0)
      const sucio = falla.has('panel_sucio') && k === 0 ? 0.28 : 0
      const panel = this.paneles[k]!
      const g = plano.directa * (1 - sombra) + plano.difusa
      const calor = g / (20 + 6 * cl.viento)
      e.celdas[k]! += (cl.temperatura + calor - e.celdas[k]!) * (1 - Math.exp(-dt / 420))
      const polvo = 1 - (1 - e.suciedad) * (1 - sucio)
      luz.push({ directa: plano.directa, difusa: plano.difusa, celda: e.celdas[k]!, sombra, suciedad: polvo })
      return k === caido ? curva(panel, 0, 25, m.enSerie, m.paralelo)
        : curva(panel, g * (1 - polvo) * CABLES * (1 - panel.degradacion * edad), e.celdas[k]!, m.enSerie, m.paralelo)
    })
    const abiertos = (): PuntoPv[] => curvas.map((k) => ({ v: k.voc, i: 0, p: 0 }))
    let pv = curvas.map((k, i) => mejorPunto(k, this.ventanas[i]!))
    if (sinPv) pv = abiertos()
    const arranca = curvas.some((k) => k.voc >= c.inversor.tensionArranqueV)
    const posible = pv.map((x) => x.p)
    let disponible = pv.reduce((s, x) => s + x.p, 0)

    // Vacía de golpe: lo que tenía sale de la cuenta de hoy.
    const cortada = control.bateria.has('corte') && ficha !== null
    if (cortada && e.bateria!.soc !== SOC_CORTE) { const antes = this.energiaBateria(); e.bateria!.soc = SOC_CORTE; e.guardado -= antes - this.energiaBateria() }

    // ── Conexión a la red
    const hibrido = c.bateria !== null
    const apagado = averias.some((x) => x.apagado)
    const averiado = sinPv || apagado || averias.some((x) => x.para)
    const util = hibrido || (arranca && disponible > (e.conectado ? 15 : 60))
    const redBuena = hayRed && !malaRed && lineas.tension > 211 && lineas.tension < 264
    if (!redBuena || !util || averiado) { e.conectado = false; e.comprobado = 0 }
    else if (!e.conectado) {
      e.comprobado += dt
      const espera = c.inversor.comprobacionS * (0.9 + 0.1 * azar(c.semilla, 700, dia))
      if (e.comprobado >= espera) e.conectado = true
    }

    const deja = [...control.codigos].find(([, x]) => x.hastaVolver)?.[0]
    if (deja) e.sigue = deja
    else if (e.conectado) delete e.sigue

    // ── Reparto. Bus DC: solar + batería = salida AC + conversión + consumo propio
    const tope = this.nominal * (1 - 0.6 * acotar((e.disipador - 78) / 22, 0, 1)) * Math.min(1, ...averias.map((x) => x.tope ?? 1))
    const propio = averiado ? 15 : hibrido || arranca ? c.inversor.consumoPropioW : c.duermeDeNoche ? 1 : 4
    const bat = c.bateria
    const enBus = disponible * MPPT
    const bateriaMuda = falla.has('bms_sin_comunicacion') || averias.some((x) => x.sinBateria)
    const lim = !hibrido || averiado || bateriaMuda ? { carga: 0, descarga: 0 }
      : limites(ficha!, e.bateria!, e.conectado ? Math.max(bat!.reserva, bat!.minimo) : bat!.minimo, dt)
    if (cortada || averias.some((x) => x.sinCarga)) lim.carga = 0
    if (cortada || averias.some((x) => x.sinDescarga)) lim.descarga = 0
    const modo = control.modo ?? bat?.modo ?? 'auto'
    const papel = bat && e.conectado ? papelDe(modo, bat.horario, horaLocal(t)) : 'auto'
    // Con la batería primero, al llenarse descansa hasta que baje al 95 % (manual).
    if (papel === 'carga' && e.bateria!.soc >= 0.998) e.llena = true
    else if (e.llena && ((e.conectado && papel !== 'carga') || e.bateria!.soc < 0.95)) delete e.llena
    if (papel === 'quieta' || papel === 'carga') lim.descarga = 0
    if (papel === 'quieta' || papel === 'descarga' || (e.llena && papel === 'carga')) lim.carga = 0
    const respaldada = demanda * (bat?.respaldada ?? 0)
    const isla = hibrido && !e.conectado && !averiado
    let pedido = averiado ? 0 : hibrido ? (isla ? respaldada : papel === 'descarga' ? tope : demanda) : e.conectado ? tope : 0
    const sobrecarga = isla && pedido > tope
    if (isla) {
      const dc = Math.min(pedido, tope) + this.perdida(Math.min(pedido, tope)) + propio
      if (enBus + lim.descarga * CONVERSOR_BATERIA < dc) e.agotado = true
      else if (e.agotado && (e.bateria!.soc > bat!.minimo + 0.08 || enBus > dc * 1.35)) e.agotado = false
      if (e.agotado) pedido = 0
    } else e.agotado = false

    let ac = Math.min(pedido, tope)
    let busPv = enBus
    let bateriaW = 0 // en bornes, positivo descarga
    let gasto = propio
    let propioRed = 0
    const sobra = enBus - (ac + this.perdida(ac) + propio)
    if (papel === 'carga') {
      // Primero la batería, a lo que admita; de lo que sobre sale la casa, y lo demás a la calle. Lo que falte lo pone la calle.
      const quiere = lim.carga / CONVERSOR_BATERIA, libre = enBus - propio
      bateriaW = -lim.carga || 0
      if (libre >= quiere) {
        ac = Math.min(this.acDesde(enBus - quiere - propio), tope)
        busPv = Math.min(enBus, ac + this.perdida(ac) + propio + quiere)
      } else if (quiere > 0) {
        let w = quiere - libre
        for (let i = 0; i < 4; i++) w = quiere - libre + this.perdida(w)
        w = Math.min(w, tope)
        ac = -w
        bateriaW = -(libre + w - this.perdida(w)) * CONVERSOR_BATERIA
      } else {
        ac = 0
        propioRed = -libre
      }
    } else if (sobra >= 0) {
      const carga = Math.min(sobra * CONVERSOR_BATERIA, lim.carga)
      bateriaW = -carga
      let resto = sobra - carga / CONVERSOR_BATERIA
      if (e.conectado && resto > 1) {
        const mas = Math.min(this.acDesde(ac + this.perdida(ac) + resto), tope)
        if (mas > ac) { resto -= mas + this.perdida(mas) - ac - this.perdida(ac); ac = mas }
      }
      busPv = enBus - Math.max(0, resto) // lo que nadie toma se recorta en los paneles
    } else {
      let deBateria = Math.min(-sobra, lim.descarga * CONVERSOR_BATERIA)
      if (deBateria < -sobra) ac = this.acDesde(enBus + deBateria - propio)
      const usa = ac + this.perdida(ac) + propio
      deBateria = acotar(usa - enBus, 0, deBateria)
      busPv = Math.min(enBus, usa - deBateria)
      bateriaW = deBateria / CONVERSOR_BATERIA
      const falta = usa - busPv - deBateria
      if (hayRed) propioRed = falta
      else gasto -= falta
    }
    if (bat && e.conectado && papel === 'auto' && bat.cargaRedW > 0 && ac === 0 && bateriaW <= 0 && e.bateria!.soc < bat.reserva - 0.01 && lim.carga > 100) {
      const w = Math.min(bat.cargaRedW, lim.carga + bateriaW, tope)
      ac = -w
      bateriaW -= (w - this.perdida(w)) * CONVERSOR_BATERIA
    }

    const directa = hayRed && isla ? demanda - respaldada : 0 // lo que no tiene respaldo cuelga de la red
    const servida = isla ? ac + directa : hayRed ? demanda : 0
    const importa = (isla ? directa : Math.max(0, servida - ac)) + propioRed
    const exporta = isla ? 0 : Math.max(0, ac - servida)
    const estado: EstadoInversor = apagado ? 'espera' : averiado ? 'falla'
      : !hibrido ? (e.conectado ? 'en_red' : hayRed && util ? 'comprobando' : 'espera')
      : isla ? (hayRed && !malaRed && !c.inversor.gemelo ? 'comprobando' : e.agotado ? 'espera' : 'respaldo')
      : bateriaW < -120 ? 'cargando' : bateriaW > 120 ? 'descargando' : ac > 0 ? 'autoconsumo' : 'en_red'

    // ── Los paneles entregan lo que el bus pudo tomar
    const pvW = busPv / MPPT
    if (pvW < disponible - 0.5) {
      const f = disponible > 0 ? pvW / disponible : 0
      pv = pv.map((x, i) => puntoRecortado(curvas[i]!, x, x.p * f))
    }
    disponible = pv.reduce((s, x) => s + x.p, 0)

    const garaje = 24 + (cl.temperatura - 24) * 0.9 + 1.5
    const pila = ficha && e.bateria ? mover(ficha, e.bateria, bateriaW, dt, garaje, { pareja: c.inversor.gemelo !== undefined, celdaFloja: control.bateria.has('celda_floja'), caliente: control.bateria.has('caliente') }) : null

    // ── Pérdidas y temperaturas
    const perdidas: Perdidas = {
      seguidor: busPv * (1 / MPPT - 1), conversion: this.perdida(ac), propio: gasto,
      bateria: (bateriaW >= 0 ? bateriaW * (1 - CONVERSOR_BATERIA) : -bateriaW * (1 / CONVERSOR_BATERIA - 1)) + (pila?.perdida ?? 0),
    }
    const calorInversor = perdidas.seguidor + perdidas.conversion + gasto + perdidas.bateria - (pila?.perdida ?? 0)
    const caliente = falla.has('sobretemperatura')
    const meta = garaje + calorInversor / this.nominal * 1150 + (caliente ? 58 : 0)
    e.disipador += (meta - e.disipador) * (1 - Math.exp(-dt / (caliente ? 100 : 700)))
    e.interior += (garaje + (e.disipador - garaje) * 0.6 + 3 - e.interior) * (1 - Math.exp(-dt / (caliente ? 200 : 1500)))

    // ── Contadores
    const kwh = dt / 3_600_000
    const respaldoW = isla ? ac : hibrido && hayRed ? respaldada : 0
    const suma = {
      pv: disponible * kwh, carga: servida * kwh, importada: importa * kwh, exportada: exporta * kwh,
      cargaBateria: Math.max(0, -bateriaW) * kwh, descargaBateria: Math.max(0, bateriaW) * kwh,
      inversor: Math.max(0, ac) * kwh, cargaRed: Math.max(0, -ac) * kwh, respaldo: isla ? ac * kwh : 0,
    }
    for (const x of CONTADORES) { e.hoy[x] += suma[x]; e.total[x] += suma[x] }
    for (const [k, x] of pv.entries()) { e.hoy.strings[k]! += x.p * kwh; e.total.strings[k]! += x.p * kwh }
    e.perdidas += (calorInversor + (pila?.perdida ?? 0)) * kwh
    e.picoHoy = Math.max(e.picoHoy, ac)
    if (c.inversor.gemelo && (!e.publicado || Math.floor(t / SALTO_S) !== Math.floor(e.t / SALTO_S))) e.publicado = enMarca(e.hoy, e.total)
    e.t = t

    const alarmas = new Set<Alarma>(falla)
    if (!hayRed) alarmas.add('red_ausente')
    if (hibrido && !bateriaMuda && e.bateria!.soc < bat!.minimo + 0.03) alarmas.add('bateria_baja')
    if (ficha && !bateriaMuda && e.bateria!.temperatura > CALIENTE_C) alarmas.add('bateria_caliente')
    if (ficha && control.bateria.has('celda_floja')) alarmas.add('celda_floja')
    if (sobrecarga) alarmas.add('sobrecarga')
    if (e.disipador > 85) alarmas.add('sobretemperatura')
    const pvSube = disponible - (this.foto?.pvW ?? disponible)
    return this.foto = {
      sol, irradiancia: irr, clima: cl, estado, encendido: hibrido ? hayRed || !e.agotado || disponible > 20 : arranca || (hayRed && !c.duermeDeNoche),
      pv: pv.map(({ v, i, p }, k) => { const { directa, difusa, celda, sombra, suciedad } = luz[k]!; return { v, i, p, directa, difusa, celda, sombra, suciedad, disponible: posible[k]! } }), pvW: disponible, pvSube, pila, red: lineas, redW: importa - exporta, cargaW: servida, demandaW: demanda, aparatos,
      respaldoW,
      respaldoV: isla ? (e.agotado ? 0 : 240 - ac / this.nominal * 2) : hibrido ? lineas.tension : 0,
      inversorW: ac, perdidas, limites: lim, topeW: tope, modo, bateriaMuda, respaldoAislado: isla, alarmas,
    }
  }

  /** Avanza hasta `hasta` con pasos fijos: de minuto para ponerse al día y de `fino` segundos al final. */
  avanzar(hasta: number, fino = 1, alPaso?: (f: Foto, dt: number) => void): void { for (const _ of this.avanzando(hasta, fino, alPaso)); }
  /** Lo mismo, parando tras cada paso: quien lo recorre decide cuándo deja sitio a lo demás. */
  *avanzando(hasta: number, fino = 1, alPaso?: (f: Foto, dt: number) => void): Generator<void> {
    for (let falta = hasta - this.estado.t; falta >= fino; falta = hasta - this.estado.t) {
      const dt = falta >= 300 || fino >= 60 ? 60 : fino
      const f = this.paso(dt)
      alPaso?.(f, dt)
      yield
    }
  }

  /** De lo que caería sobre cada string en condiciones ideales a lo que entrega, y por qué se pierde cada tramo (W). */
  explicar(k: number): { ideal: number; perdidas: { motivo: MotivoPerdida; w: number }[] } {
    const f = this.foto.pv[k]!
    const m = this.config.mppts[k]!
    const panel = this.paneles[k]!
    const p = (g: number, tc: number) => { const c = curva(panel, g, tc, m.enSerie, m.paralelo); return c.vmp * c.imp }
    const edad = 1 - panel.degradacion * Math.max(0, (this.estado.t - this.instalada) / 31_557_600)
    const visto = f.directa * (1 - f.sombra) + f.difusa
    const cable = visto * (1 - f.suciedad) * CABLES * edad
    const escalones: [MotivoPerdida, number][] = [
      ['sombra', p(visto, 25)], ['suciedad', p(visto * (1 - f.suciedad), 25)], ['cables', p(cable, 25)], ['temperatura', p(cable, f.celda)],
      [this.control.fallas.has('aislamiento') ? 'aislamiento' : this.control.fallas.has('string_caido') && k === this.config.mppts.length - 1 ? 'string_caido' : 'seguimiento', f.disponible],
      [this.foto.inversorW >= this.foto.topeW - 1 ? 'limite_inversor' : 'sin_destino', f.p],
    ]
    const ideal = p(f.directa + f.difusa, 25)
    let antes = ideal
    const perdidas = escalones.map(([motivo, w]) => { const x = { motivo, w: antes - w }; antes = w; return x })
    return { ideal, perdidas: perdidas.filter((x) => Math.abs(x.w) >= 0.5) }
  }
}
export type MotivoPerdida = 'sombra' | 'suciedad' | 'cables' | 'temperatura' | 'seguimiento' | 'string_caido' | 'aislamiento' | 'limite_inversor' | 'sin_destino'
