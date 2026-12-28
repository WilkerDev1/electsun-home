/**
 * Diccionario de métricas: la única lista de claves que viajan del equipo a la app.
 * Las claves con `*` admiten un número (string, MPPT o fase).
 *
 * Signos: batería positiva al DESCARGAR, red positiva al IMPORTAR.
 */
export type Unidad = 'W' | 'V' | 'A' | 'Hz' | '%' | '°C' | 'kWh' | 'VA' | 'Ah' | 's' | 'h' | 'ciclos' | null
export type Grupo = 'pv' | 'bateria' | 'red' | 'carga' | 'respaldo' | 'generador' | 'inversor' | 'energia'

export interface Metrica {
  clave: string
  grupo: Grupo
  etiqueta: string
  unidad: Unidad
  decimales: number
  /**
   * Si el cliente la ve: todo lo de su sistema, menos la tensión del bus, que solo le dice algo a quien repara.
   * Los registros crudos, la configuración y los códigos sin traducir no son métricas: no le llegan. El técnico las ve todas.
   * Los `crudo.` de esta lista son la excepción: los publica más de un perfil, sirve mirarlos en el tiempo y siguen siendo
   * solo del técnico mientras su sentido esté sin confirmar con otra medida.
   */
  cliente: boolean
  /** Rango físico creíble en una vivienda. Fuera de él, la lectura se descarta como error. */
  min?: number
  max?: number
}

/** Si ese papel puede mirar esa medida: lo que la API le contesta en las series, y lo que puede poner en una gráfica suya. */
export const veMetrica = (clave: string, rol: 'cliente' | 'tecnico' | 'administrador'): boolean => { const x = metricaDe(clave); return !!x && (rol !== 'cliente' || x.cliente) }

const m = (
  clave: string, grupo: Grupo, etiqueta: string, unidad: Unidad, decimales: number, cliente: boolean, min?: number, max?: number,
): Metrica => ({ clave, grupo, etiqueta, unidad, decimales, cliente, min, max })

export const METRICAS: readonly Metrica[] = [
  m('pv.potencia', 'pv', 'Producción solar', 'W', 0, true, 0, 100_000),
  m('pv.*.tension', 'pv', 'Tensión del string', 'V', 1, true, 0, 1_100),
  m('pv.*.corriente', 'pv', 'Corriente del string', 'A', 2, true, 0, 100),
  m('pv.*.potencia', 'pv', 'Potencia del string', 'W', 0, true, 0, 60_000),

  m('bateria.potencia', 'bateria', 'Potencia de batería', 'W', 0, true, -60_000, 60_000),
  m('bateria.soc', 'bateria', 'Carga de la batería', '%', 0, true, 0, 100),
  m('bateria.soh', 'bateria', 'Salud de la batería', '%', 0, true, 0, 100),
  m('bateria.tension', 'bateria', 'Tensión de batería', 'V', 2, true, 0, 1_000),
  m('bateria.corriente', 'bateria', 'Corriente de batería', 'A', 1, true, -1_000, 1_000),
  m('bateria.temperatura', 'bateria', 'Temperatura de batería', '°C', 1, true, -30, 100),
  m('bateria.ciclos', 'bateria', 'Ciclos de batería', 'ciclos', 0, true, 0, 20_000),
  m('bateria.celda.max', 'bateria', 'Celda más alta', 'V', 3, true, 0, 5),
  m('bateria.celda.min', 'bateria', 'Celda más baja', 'V', 3, true, 0, 5),
  m('crudo.bateria.celda.temperaturaMax', 'bateria', 'Celda más caliente', '°C', 1, false, -30, 100),
  m('crudo.bateria.celda.temperaturaMin', 'bateria', 'Celda más fría', '°C', 1, false, -30, 100),

  m('red.potencia', 'red', 'Potencia de red', 'W', 0, true, -100_000, 100_000),
  m('red.tension', 'red', 'Tensión de red', 'V', 1, true, 0, 600),
  m('red.*.tension', 'red', 'Tensión de red por fase', 'V', 1, true, 0, 600),
  m('red.frecuencia', 'red', 'Frecuencia de red', 'Hz', 2, true, 0, 70),

  m('carga.potencia', 'carga', 'Consumo de la casa', 'W', 0, true, 0, 100_000),

  m('respaldo.potencia', 'respaldo', 'Salida de respaldo', 'W', 0, true, 0, 100_000),
  m('respaldo.tension', 'respaldo', 'Tensión de respaldo', 'V', 1, true, 0, 600),
  m('respaldo.frecuencia', 'respaldo', 'Frecuencia de respaldo', 'Hz', 2, true, 0, 70),

  m('generador.potencia', 'generador', 'Generador', 'W', 0, true, 0, 100_000),
  m('generador.tension', 'generador', 'Tensión del generador', 'V', 1, true, 0, 600),

  m('inversor.potencia', 'inversor', 'Potencia del inversor', 'W', 0, true, -100_000, 100_000),
  m('inversor.temperatura', 'inversor', 'Temperatura del inversor', '°C', 1, true, -30, 120),
  m('inversor.disipador.temperatura', 'inversor', 'Temperatura del disipador', '°C', 1, true, -30, 130),
  m('inversor.bus.tension', 'inversor', 'Tensión del bus', 'V', 1, false, 0, 1_100),
  m('inversor.horas', 'inversor', 'Horas en marcha', 'h', 0, true, 0, 1_000_000),

  m('energia.hoy.pv', 'energia', 'Producido hoy', 'kWh', 1, true, 0, 2_000),
  m('energia.hoy.carga', 'energia', 'Consumido hoy', 'kWh', 1, true, 0, 2_000),
  m('energia.hoy.importada', 'energia', 'Importado hoy', 'kWh', 1, true, 0, 2_000),
  m('energia.hoy.exportada', 'energia', 'Exportado hoy', 'kWh', 1, true, 0, 2_000),
  m('energia.hoy.cargaBateria', 'energia', 'Cargado en batería hoy', 'kWh', 1, true, 0, 2_000),
  m('energia.hoy.descargaBateria', 'energia', 'Usado de batería hoy', 'kWh', 1, true, 0, 2_000),
  m('energia.total.pv', 'energia', 'Producido en total', 'kWh', 0, true, 0),
  m('energia.total.carga', 'energia', 'Consumido en total', 'kWh', 0, true, 0),
  m('energia.total.importada', 'energia', 'Importado en total', 'kWh', 0, true, 0),
  m('energia.total.exportada', 'energia', 'Exportado en total', 'kWh', 0, true, 0),
  m('energia.total.cargaBateria', 'energia', 'Cargado en batería en total', 'kWh', 0, true, 0),
  m('energia.total.descargaBateria', 'energia', 'Usado de batería en total', 'kWh', 0, true, 0),
]

/** Hasta este tamaño valen tal cual los topes de potencia y energía de la lista. */
export const TOPE_KW = 100
/** Los paneles y los picos pasan de lo nominal. */
const HOLGURA = 1.5
/**
 * Por cuánto se multiplican esos topes en un inversor de `kw`, o en la suma de varios: crecen con él y nunca bajan de los de la
 * lista. En una casa, o sin saber el tamaño, 1.
 */
export const vecesTope = (kw: number | null | undefined): number => Math.max(1, ((kw ?? 0) * HOLGURA) / TOPE_KW)
/** El tamaño que da justo el tope de la lista: lo que cuenta uno sin tamaño conocido al sumarlo con otros. */
export const SIN_TAMANO_KW = TOPE_KW / HOLGURA
/** Lo que crece con el tamaño del inversor. Una tensión o una temperatura no. */
export const creceConTamano = (clave: string): boolean => /^\w+\.potencia$|^energia\./.test(clave)
/** Lo que pasa por la entrada del sitio, que con varios inversores es lo de todos juntos. */
export const pasaPorLaEntrada = (clave: string): boolean => /^(red|carga|generador)\.potencia$|^energia\..*\.(carga|importada|exportada)$/.test(clave)

/** Estado normalizado del inversor. Cada perfil traduce sus códigos a uno de estos. */
export const ESTADOS_INVERSOR = [
  'espera', 'comprobando', 'en_red', 'autoconsumo', 'cargando', 'descargando', 'respaldo', 'aislado', 'falla', 'actualizando',
] as const
export type EstadoInversor = (typeof ESTADOS_INVERSOR)[number]

/** Claves que no son métricas pero sí viajan: estado, identidad, configuración leída y bits de alarma o falla. */
export const PREFIJOS_LIBRES = ['inversor.estado', 'identidad.', 'config.', 'alarma.', 'falla.', 'crudo.'] as const

const porPatron = new Map(METRICAS.map((x) => [x.clave, x]))

/** Busca la definición de una clave concreta; `pv.2.tension` encuentra `pv.*.tension`. */
export function metricaDe(clave: string): Metrica | undefined {
  return porPatron.get(clave) ?? porPatron.get(clave.replace(/\.\d+(?=\.|$)/, '.*'))
}

export function claveValida(clave: string): boolean {
  return metricaDe(clave) !== undefined || PREFIJOS_LIBRES.some((p) => clave === p || (p.endsWith('.') && clave.startsWith(p)))
}
