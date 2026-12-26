import type { Api, EstadoInversor } from '@electsun/contratos'
import { equipo } from '@electsun/catalogo'
import { CELDA_CORTE, CELDA_TOPE, energiaGuardada } from './bateria.ts'
import { encendido, TODOS, type Aparato } from './consumo.ts'
import type { Modo } from './config.ts'
import type { DiaReal, LinkResumen, PuntoReal, RealVisto } from './enlace.ts'
import type { PuntoDia } from './operacion.ts'
import type { Achaque, Alarma, Contadores, Falla, MotivoPerdida, Perdidas } from './planta.ts'
import type { Cuentas, Trafico } from './puerto.ts'
import { SENAL } from './radio.ts'
import type { Combinacion, EquiposPuestos, EquipoVisto, Puesto } from './puesto.ts'
import type { Lugares } from './servidor.ts'
import { deFecha } from './tiempo.ts'

/** Lo que el modelo sabe y el inversor no cuenta. Tipos para la interfaz del emulador; potencias en W, energía en kWh, horas en ISO 8601. */
export interface Detalle {
  nombre: string
  marca: string
  modelo: string
  perfil: string
  /** Los equipos puestos, y los que se están poniendo. Sus fichas, en GET /lugares. */
  combinacion: string
  cambiandoA: string | null
  equipos: EquiposPuestos
  /** Siempre emulado: nada de esto sale de un equipo real. */
  origen: 'emulado'
  escena: Api.Escena
  lugar: { latitud: number; longitud: number; zonaHoraria: string }
  hora: string
  horaReal: boolean
  velocidad: number
  pausado: boolean
  sol: {
    elevacion: number
    azimut: number
    /** W/m² sobre el suelo, ya con nubes. */
    global: number
    directaNormal: number
    difusa: number
  }
  clima: { /** 0 a 1 */ nubes: number; temperatura: number; /** m/s */ viento: number }
  strings: DetalleString[]
  bateria: DetalleBateria | null
  casa: {
    /** Lo que pide y lo que recibe; difieren en un apagón. */
    pide: number
    recibe: number
    /** Todos, también los apagados. `mano`: encendido o apagado a mano; nulo si sigue su costumbre. `nominal`: lo que gasta encendido. */
    aparatos: { clave: Aparato; etiqueta: string; w: number; mano: boolean | null; nominal: number }[]
  }
  red: {
    presente: boolean
    tension: number
    l1: number
    l2: number
    frecuencia: number
    /** Positiva al importar. */
    potencia: number
    /** Del más reciente al más antiguo. `hasta` nulo: sigue sin luz. */
    apagones: { desde: string; hasta: string | null }[]
  }
  inversor: {
    /** El que publica en su registro, no el del modelo: así todos dicen lo mismo. Nulo si está apagado. */
    estado: EstadoInversor | null
    encendido: boolean
    conectado: boolean
    /** Segundos de comprobación de red que lleva antes de conectar. */
    comprobando: number | null
    /** Positiva hacia la casa; negativa al cargar desde la red. */
    potencia: number
    nominal: number
    /** Baja de la nominal cuando se calienta. */
    limite: number
    /** Lo que sale entre lo que entra, 0 a 1. Nulo si no trabaja. */
    rendimiento: number | null
    perdidas: Perdidas
    temperatura: number
    disipador: number
    /** Horas en marcha desde que se instaló. */
    horas: number
    respaldo: { potencia: number; tension: number }
  }
  /** Lo que alguien cambió a mano. `nubes` nulo: las del día. */
  mandos: { nubes: number | null; redCortada: boolean }
  fallas: Falla[]
  alarmas: Alarma[]
  /** Los avisos que se leen ahora mismo en sus registros, bit a bit y con el código del fabricante. */
  codigos: { codigo: string; texto: string; gravedad: string; clase: string }[]
  /** De esos, los que se provocaron por su código. Nulo: a este inversor no se le provocan así. */
  provocados: string[] | null
  /** Cómo reparte la energía. Nulo: no se le cambia. */
  modo: { puesto: Modo; deFabrica: Modo } | null
  /** Alarmas activas que este modelo de inversor no sabe informar. */
  alarmasMudas: Alarma[]
  contadores: { hoy: Contadores; total: Contadores }
  /** kWh de hoy que no cuadran entre lo que entra, sale, se pierde y se guarda. */
  errorBalance: number
  /** La propia consola está preguntando por el bus. */
  lector: boolean
  puerto: {
    ruta: string; baudios: number; paridad: string; idModbus: number; ritmoMs: number; cuentas: Cuentas
    /** Las velocidades a las que se puede poner este inversor. */
    velocidades: number[]
    ruido: number; perdidas: number; suelto: boolean
  } | null
  /** El Bluetooth simulado. Nulo: a este inversor no se le habla así. `senal`, a la que está puesto, en dBm. */
  radio: { activa: boolean; conectada: boolean; senal: number; mejor: number; peor: number } | null
  /** Lo que dice de sí mismo el Electsun Link que lee esta planta, o el simulado si va por Bluetooth. Nulo si no se le puede ver. */
  link: LinkResumen | null
  /** Su salida a internet, si pasa por el emulador. */
  internet: { cortado: boolean; desde: string | null; conectado: boolean; ultimo: string | null } | null
}

export interface DetalleString {
  nombre: string
  panel: string
  paneles: number
  potenciaPico: number
  azimut: number
  inclinacion: number
  /** W/m² en el plano del panel. */
  directa: number
  difusa: number
  celda: number
  tension: number
  corriente: number
  potencia: number
  /** Lo que daría ahora mismo si el inversor lo tomara todo. */
  posible: number
  /** Con esa luz, a 25 °C, limpio y sin sombra. De aquí a `potencia` se baja restando `perdidas`. */
  ideal: number
  perdidas: { motivo: MotivoPerdida; w: number }[]
}

export interface DetalleBateria {
  nombre: string
  soc: number
  soh: number
  ciclos: number
  tension: number
  corriente: number
  /** Positiva al descargar. */
  potencia: number
  temperatura: number
  /** W que se quedan dentro de las celdas. Van contados en `inversor.perdidas.bateria`, pero no pasan por el inversor. */
  calor: number
  celdas: number
  celdaMax: number
  celdaMin: number
  capacidad: number
  guardado: number
  /** Entre qué tensiones la deja trabajar el BMS. */
  tensionCorte: number
  tensionTope: number
  /** La celda más caliente y la más fría. */
  temperaturaMax: number
  temperaturaMin: number
  /** Lo que se le ha provocado. */
  achaques: Achaque[]
  /** SOC al que deja de descargar con red y sin red. */
  reserva: number
  minimo: number
  limiteCarga: number
  limiteDescarga: number
  comunica: boolean
}

/** Eventos de GET /plantas/:nombre/vivo: `event: detalle` con un Detalle y `event: trafico` con una lista de Trafico, en cuanto pasan por el puerto. */
export interface EventosVivo { detalle: Detalle; trafico: Trafico[] }
/** GET /plantas/:nombre/dia */
export interface Dia { fecha: string; tramoSegundos: number; puntos: PuntoDia[] }
export type { Achaque, Alarma, Aparato, Modo, Combinacion, Contadores, Cuentas, DiaReal, EquiposPuestos, EquipoVisto, Falla, LinkResumen, Lugares, MotivoPerdida, Perdidas, PuntoDia, PuntoReal, RealVisto, Trafico }

export const APARATOS: Record<Aparato, string> = {
  siempre: 'Siempre encendido', nevera: 'Nevera', aires: 'Aires', bomba: 'Bomba de agua', cocina: 'Cocina', calentador: 'Calentador',
  plancha: 'Plancha', lavadora: 'Lavadora', television: 'Televisión', luces: 'Luces', abanicos: 'Abanicos',
}
const iso = (t: number) => new Date(t * 1000).toISOString()
const r = (x: number, d = 1) => { const n = Number(x.toFixed(d)); return n === 0 ? 0 : n }
const redondos = (c: Contadores): Contadores => Object.fromEntries(Object.entries(c).map(([k, x]) => [k, typeof x === 'number' ? r(x, 3) : x.map((y) => r(y, 3))])) as unknown as Contadores

export function detalle({ operacion: o, imagen, puerto, perfil, lector, link, radio, salida, cambiandoA, equipos }: Puesto): Detalle {
  const { planta } = o
  const { config: c, foto: f, estado: e, ficha } = planta
  const entra = f.pvW + Math.max(0, f.pila?.p ?? 0) + Math.max(0, -f.inversorW)
  const sale = Math.max(0, f.inversorW) + Math.max(0, -(f.pila?.p ?? 0))
  return {
    nombre: c.nombre, marca: imagen.perfil.marca, modelo: c.modelo, perfil: perfil.id, combinacion: c.combinacion, cambiandoA, equipos, origen: 'emulado', escena: c.escena,
    lugar: { latitud: c.latitud, longitud: c.longitud, zonaHoraria: 'America/Santo_Domingo' },
    hora: iso(e.t), horaReal: o.enHoraReal, velocidad: o.velocidad, pausado: o.pausado,
    sol: { elevacion: r(f.sol.elevacion, 2), azimut: r(f.sol.azimut, 2), global: r(f.irradiancia.ghi), directaNormal: r(f.irradiancia.dni), difusa: r(f.irradiancia.dhi) },
    clima: { nubes: r(f.clima.nubes, 3), temperatura: r(f.clima.temperatura), viento: r(f.clima.viento) },
    strings: c.mppts.map((m, k) => {
      const s = f.pv[k]!
      const x = planta.explicar(k)
      const panel = equipo(m.panel)!
      return {
        nombre: `String ${k + 1}`, panel: panel.displayName, paneles: m.enSerie * m.paralelo, potenciaPico: m.enSerie * m.paralelo * (panel.powerW ?? 0),
        azimut: m.azimut, inclinacion: m.inclinacion, directa: r(s.directa), difusa: r(s.difusa), celda: r(s.celda),
        tension: r(s.v), corriente: r(s.i, 2), potencia: r(s.p), posible: r(s.disponible), ideal: r(x.ideal), perdidas: x.perdidas.map((p) => ({ ...p, w: r(p.w) })),
      }
    }),
    bateria: ficha && e.bateria && f.pila && c.bateria ? {
      nombre: equipo(c.bateria.catalogoId)!.displayName, soc: r(e.bateria.soc * 100), soh: r(e.bateria.soh * 100), ciclos: r(e.bateria.ciclos),
      tension: r(f.pila.v, 2), corriente: r(f.pila.i), potencia: r(f.pila.p), temperatura: r(e.bateria.temperatura), calor: r(f.pila.perdida), celdas: ficha.celdas,
      celdaMax: r(f.pila.celdaMax, 3), celdaMin: r(f.pila.celdaMin, 3), capacidad: r(ficha.kwh * e.bateria.soh, 2), guardado: r(ficha.kwh * e.bateria.soh * (planta.energiaBateria() / energiaGuardada(ficha, { ...e.bateria, soc: 1 })), 2),
      tensionCorte: r(CELDA_CORTE * ficha.celdas), tensionTope: r(CELDA_TOPE * ficha.celdas), achaques: [...planta.control.bateria],
      temperaturaMax: r(e.bateria.temperatura + 5 * Math.abs(f.pila.i) / ficha.ah), temperaturaMin: r(e.bateria.temperatura - 2 * Math.abs(f.pila.i) / ficha.ah),
      reserva: c.bateria.reserva * 100, minimo: c.bateria.minimo * 100, limiteCarga: r(f.limites.carga, 0), limiteDescarga: r(f.limites.descarga, 0),
      comunica: !f.bateriaMuda,
    } : null,
    casa: {
      pide: r(f.demandaW), recibe: r(f.cargaW),
      aparatos: TODOS.map((k) => ({ clave: k, etiqueta: APARATOS[k], w: r(f.aparatos[k] ?? 0), mano: planta.control.aparatos[k] ?? null, nominal: r(encendido(k, c.casa), 0) })),
    },
    red: {
      presente: f.red.presente, tension: r(f.red.tension), l1: r(f.red.l1), l2: r(f.red.l2), frecuencia: r(f.red.frecuencia, 2), potencia: r(f.redW),
      apagones: e.cortes.map((x) => ({ desde: iso(x.ini), hasta: x.fin === null ? null : iso(x.fin) })).reverse(),
    },
    inversor: {
      estado: imagen.publicado(), encendido: f.encendido, conectado: e.conectado, comprobando: f.estado === 'comprobando' ? Math.round(e.comprobado) : null,
      potencia: r(f.inversorW), nominal: planta.nominal, limite: r(f.topeW, 0), rendimiento: entra > 100 && sale > 0 ? r(sale / entra, 4) : null,
      perdidas: { seguidor: r(f.perdidas.seguidor), conversion: r(f.perdidas.conversion), propio: r(f.perdidas.propio), bateria: r(f.perdidas.bateria) },
      temperatura: r(e.interior), disipador: r(e.disipador), horas: Math.floor((e.t - deFecha(c.instalada)) / 3600), respaldo: { potencia: r(f.respaldoW), tension: r(f.respaldoV) },
    },
    mandos: { nubes: planta.control.nubes, redCortada: planta.control.redCortada },
    codigos: imagen.encendidos(), provocados: c.inversor.gemelo ? [...planta.control.codigos.keys()] : null, modo: c.inversor.gemelo ? { puesto: f.modo, deFabrica: c.bateria?.modo ?? 'auto' } : null,
    fallas: [...planta.control.fallas], alarmas: [...f.alarmas], alarmasMudas: imagen.mudas(),
    contadores: { hoy: redondos(e.hoy), total: redondos(e.total) }, errorBalance: r(planta.errorBalance(), 5),
    puerto: puerto && { ruta: puerto.opciones.ruta, baudios: puerto.opciones.baudios, paridad: puerto.opciones.paridad, idModbus: puerto.opciones.esclavo.id, ritmoMs: puerto.opciones.ritmoMs, cuentas: puerto.cuentas,
      velocidades: perfil.comunicacion.baudios, ruido: puerto.opciones.imperfecciones.ruido, perdidas: puerto.opciones.imperfecciones.perdidas, suelto: puerto.opciones.suelto ?? false },
    lector: lector.activo, radio: radio && { activa: radio.activa, conectada: radio.conectada, senal: radio.senal, mejor: SENAL.mejor, peor: SENAL.peor }, link: radio?.activa ? radio.vista() : link?.vista ?? null,
    internet: salida && { cortado: salida.cortada, desde: salida.desde, conectado: salida.conectados > 0, ultimo: salida.ultimo },
  }
}
