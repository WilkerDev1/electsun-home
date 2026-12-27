export type Id = string
/** Milisegundos desde 1970. */
export type Instante = number

// ── Lo que se anota: es lo único que se guarda ──

export type Clase =
  | 'calle' | 'medidor' | 'pinza' | 'transferencia' | 'bypass' | 'generador' | 'transformador' | 'tablero' | 'breaker' | 'fusible' | 'seccionador'
  | 'protector' | 'tierra' | 'panel' | 'bateria' | 'inversor' | 'monitoreo' | 'carga'
/** Un borne del inversor. `red`: donde entra la calle, o por donde entrega el de solo inyección. `respaldo`: lo que alimenta él. */
export type Puerto = `pv.${number}` | 'bateria' | 'red' | 'respaldo' | 'generador' | 'datos'

export interface Pieza {
  id: Id
  clase: Clase
  nombre: string
  /** En inversor, batería y monitoreo, el equipo de la ficha. No se copia nada de él. */
  equipo?: Id
  /** En `panel`, el string de la ficha: hay una pieza por string. */
  string?: Id
  marca?: string | null
  modelo?: string | null
  /** De cuánto es: breaker, fusible, seccionador, barra del tablero, medidor. */
  amperios?: number | null
  /** Cuántos iguales van en paralelo, como los dos de batería de algunos inversores. */
  cuantos?: number | null
  polos?: 1 | 2 | 3 | null
  /** Breaker marcado para trabajar siempre al 100 %. */
  al100?: boolean
  /** Va dentro de ese inversor. */
  dentro?: Id
  /** Tablero con todos sus circuitos anotados. Sin esto, y sin una carga con `resto`, puede haber otros que nadie anotó. */
  completo?: boolean
  /** Carga que recoge todo lo que en su tablero no se anotó aparte: «la casa». */
  resto?: boolean
  /** Carga con motor o compresor: su breaker puede pasar de lo que aguanta el cable. Nulo: no se sabe. */
  motor?: boolean | null
  /** Transferencia: la pieza de la que toma (la del otro extremo de su cable). Nulo: no se sabe. Nadie lo lee. */
  posicion?: Id | null
  /** Bypass: si la casa está tomando de la calle sin pasar por el inversor. Nulo: no se sabe. Nadie lo lee. */
  puesto?: boolean | null
  /** Inversor: alguien miró y no lleva pinza. Si la lleva, es una pieza `pinza` en el cable que mide: en la entrada o junto al inversor. */
  sinPinza?: boolean
  /** Pinza de la entrada, si hay varios inversores: la pieza del que la lee. Sale de `pinzaDe` con `conPinzaDe`: no se anota aquí. Sin ella, lo de la calle falta. */
  inversor?: Id | null
  /** Medidor: alguien miró si entre él y el inversor o el primer tablero cuelga algo más. Verdadero: nada. Falso: algo, aunque no se sepa qué. */
  directo?: boolean | null
  /** Medidor: por cuánto se multiplica lo que marca, si va con transformadores de corriente. */
  multiplicador?: number | null
  /** Medidor: `dos`, uno para lo consumido y otro para lo entregado; `neto`, una sola cifra que sube y baja. */
  registros?: 'dos' | 'neto' | null
  /** Protector, tierra, seccionador: cómo estaba la última vez que alguien lo miró. */
  visto?: { estado: 'bien' | 'mal'; fecha: string } | null
  /** Nulo: la puso la plantilla y nadie la ha anotado. */
  anotado?: Anotado | null
}
export interface Anotado { quien: string; cuando: Instante }

/** De una pieza a otra, en el sentido natural de la energía: de la calle, los paneles, la batería o el generador hacia la casa. */
export interface Cable {
  id: Id
  de: Id
  a: Id
  /** A qué borne del inversor va, o a qué polo de un seccionador de varios. Al partir un cable lo heredan los dos trozos. */
  puerto?: Puerto
  /** Como se escribe: «3/0 AWG», «250 kcmil», «6 mm²». */
  calibre?: string | null
  material?: 'cobre' | 'aluminio' | null
  /** Cuántos conductores iguales por polo. */
  porPolo?: number | null
  /** De punta a punta, una vez. */
  largoM?: number | null
  va?: 'tubo' | 'aire' | null
  /** Si la ficha de ese cable lo dice, manda sobre la tabla. */
  aguantaA?: number | null
  tipo?: string | null
  anotado?: Anotado | null
}

export interface Servicio {
  voltaje: '120/240' | '120/208' | '277/480' | null
  fases: 1 | 3 | null
  amperios: number | null
  medicionNeta: boolean | null
  contrato?: string | null
}

/** Los datos del fabricante, con la misma forma que `Tecnica` en los contratos. */
export type Tecnica =
  | { tipo: 'panel'; potenciaW: number | null; vocV: number | null; iscA: number | null; vmpV: number | null; impA: number | null }
  | { tipo: 'inversor'; potenciaKw: number | null; mpptMinV: number | null; mpptMaxV: number | null; entradas: number | null; tensionMaxV: number | null; corrientePorEntradaA: number | null }
  | { tipo: 'bateria'; capacidadKwh: number | null; tensionV: number | null; corrienteMaxA: number | null }
/** Los que ya existen en la ficha del sistema. Aquí solo se leen. */
export interface Equipo { id: Id; catalogoId: string | null; tipo: 'panel' | 'inversor' | 'bateria' | 'monitoreo' | 'otro'; modelo: string; cantidad: number; tecnica: Tecnica | null }
/**
 * `inversorId`: el equipo del inversor al que llega; `mppt` se cuenta dentro de él. Nulo: hay varios y nadie ha dicho cuál. Con uno solo,
 * es ese.
 */
export interface StringPV { id: Id; mppt: number; nombre: string; panelId: Id; enSerie: number; inversorId?: Id | null }

export interface Instalacion {
  servicio: Servicio | null
  piezas: Pieza[]
  cables: Cable[]
  equipos: Equipo[]
  strings: StringPV[]
}

// ── Lo que se lee ──

export type Valores = Readonly<Record<string, number | string | null | undefined>>
/**
 * Lo leído en un momento, por pieza. En un inversor, las claves de los contratos. En cualquier otra que un día tenga su propio
 * aparato: `potencia`, `tension`, `corriente` y, por fase, `1.potencia`, `1.corriente`…; positivo en el sentido de su cable.
 */
export type Lecturas = Readonly<Record<Id, Valores>>

// ── Lo que se calcula ──

/** Compatible con `Dato`: `dato()` le quita lo que allí no existe. */
export type Valor =
  | { valor: number; tipo: 'medido' | 'calculado' | 'estimado'; supone?: Supuesto[] }
  | { valor: null; motivo: 'sin_datos' | 'sin_medida' | 'sin_capacidad' | 'sin_calle' | 'sin_historia' | 'incompleto'; porque: Porque; van?: Van }
/** Lo que suman los inversores que sí se leen, cuando falta alguno: «4 de 5». No es lo que pasa por ahí, y por eso no va en `valor`. */
export interface Van { valor: number; leidos: number; de: number }
export type Con = Extract<Valor, { valor: number }>

/** Lo que hubo que suponer. `SUPUESTOS` lo dice en palabras. */
export type Supuesto =
  | 'factor_potencia' | 'reparto_fases' | 'vatios_de_amperios' | 'baterias_iguales' | 'servicio_120_240' | 'fases_iguales' | 'salida_como_calle' | 'transferencia_en_calle'
  | 'bypass_sin_poner' | 'como_se_anoto' | 'nada_antes' | 'pinza_en_entrada' | 'pinza_en_inversor' | 'tabla_cable' | 'cable_caliente' | 'cuentan_igual' | 'historia_incompleta' | 'a_prorrata' | 'sigue_igual' | 'registro_consumo' | 'no_se_tapan'
  | 'entregado_no_cuenta' | 'segun_el_sol' | 'entrada_sola' | 'misma_bateria' | 'solo_sus_paneles' | 'sin_perdidas' | 'potencia_aparente' | 'aparente_de_antes'
/** Por qué falta, con más detalle que `motivo`. `PORQUES` lo dice en palabras. */
export type Porque =
  | 'sin_monitoreo' | 'sin_lectura' | 'no_lo_ve' | 'falta_pinza' | 'bypass_puesto' | 'quizas_bypass' | 'cuelga_antes' | 'comparten_entrada' | 'luz_o_breaker' | 'falta_polos' | 'falta_amperios' | 'falta_cable'
  | 'no_aplica' | 'falta_largo' | 'sin_calle' | 'falta_lectura' | 'falta_historia' | 'no_cuadra'
  | 'falta_pinza_de' | 'falta_inversor' | 'faltan_inversores' | 'bateria_compartida' | 'del_grupo' | 'salida_sin_signo'

export interface Pasa {
  /** W. Positivo en el sentido del cable; en una pieza, en el del cable por el que le llega. */
  potencia: Valor
  tension: Valor
  /** A, sin signo: la fase más cargada. */
  corriente: Valor
  /** Pasa eso o más, y así el uso y la caída: sale de los vatios, y un motor pide más corriente de la que aprovecha. Se dice «al menos». */
  alMenos?: true
  /** Cada fase, si algo las mide por separado. */
  fases: Valor[] | null
  sentido: 'ida' | 'vuelta' | 'quieto' | null
  /** Parte de lo que aguanta: 0.8 es el 80 %. Solo si se sabe cuánto aguanta. */
  uso: Valor
  /** Si le llega voltaje según lo que se lee. **No sirve para tocar**: para eso está `conTension`. */
  viva: boolean | null
}
export interface PasaCable extends Pasa { caidaV: Valor; caida: Valor }
export interface Ahora {
  piezas: Record<Id, Pasa>
  cables: Record<Id, PasaCable>
  /** Con dos inversores o más, lo que suman. La calle no está: no se suma, es la de la pinza de la entrada. */
  planta?: Planta
}
export interface Planta { paneles: Valor; bateria: Valor; inversores: { leidos: number; de: number } }

export interface Fuente { titulo: string; url?: string }
