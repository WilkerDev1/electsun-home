/**
 * Lo que se ve sin tocar nada: la capa de abajo. Según lo que el sistema tiene que contar, y con lo que cambia entre el
 * teléfono y la computadora. Sale de lo que la app ya enseñaba; una tarjeta sin nada que contar no se pone vacía.
 */
import { esDeCliente, type Forma, type Vista } from './catalogo.ts'

export interface Hay {
  /** Días con lecturas. Cero: todavía no ha llegado ninguna. */ dias: number
  /** Hay pronóstico de su zona. */ clima: boolean; bateria: boolean; calle: boolean; link: boolean
  /** Hay tarifa anotada, y se sabe quién la dijo. */ tarifa: boolean
  plan: boolean; visita: boolean; /** Cuántos renglones trae «Servicio y papeles». */ papeles: number
}
/** Con menos de una semana, una gráfica de 30 días o de horas por día es un marco vacío. */
export const SEMANA_LEIDA = 7

export interface DeFabrica { id: string; t: number; recogida?: boolean }
const P = (...L: [id: string, t: number][]): DeFabrica[] => L.map(([id, t]) => ({ id, t }))
const seguidas = (...ids: string[]): DeFabrica[] => ids.map((id) => ({ id, t: 0 }))

/**
 * El inicio del cliente en la computadora: qué pasa ahora, cómo va el día, cuánto llevo este mes, qué viene y qué espera respuesta.
 * Entre cinco y ocho piezas, y como mucho pantalla y media a 1440 × 900. Cada tramo cierra sus 24 columnas.
 */
export function fabricaDe(h: Hay): { id: string; t: number }[] {
  // Ni una lectura: la casa, el cielo y sus equipos.
  if (!h.dias) return h.clima ? P(['casa', 1], ['clima', 2], ['horas', 0], ['equipos', 0], ['pendiente', 2]) : P(['casa', 1], ['pendiente', 2], ['equipos', 2])
  const arriba = P(['ahora', 0], ['casa', 0], h.bateria ? ['bateria', 2] : h.dias >= SEMANA_LEIDA ? ['mes', 1] : ['semana', 0])
  // Con pocos días, un mes de barras es un marco vacío: su sitio lo toma el balance de hoy.
  if (h.dias < SEMANA_LEIDA) return [...arriba, ...P(['dia', 3], ['balance', 0]), ...(h.bateria ? P(['semana', 4], ['pendiente', 2]) : P(['equipos', 0], ['pendiente', 2]))]
  return h.bateria ? [...arriba, ...P(['dia', 3], ['mes', 0], ['semana', 3], ['balance', 2], ['pendiente', 1])] : [...arriba, ...P(['dia', 3], ['balance', 0], ['semana', 4], ['pendiente', 2])]
}

/** El inicio del cliente en el teléfono. */
function inicioMovil(h: Hay): DeFabrica[] {
  const lee = h.dias > 0
  return seguidas(...(lee ? ['dia'] : []), 'pendiente', ...(lee && h.bateria ? ['bateria'] : []), ...(lee ? ['mes'] : []), ...(h.clima ? ['semana'] : []),
    ...(lee && !h.bateria ? ['balance'] : []), ...(lee ? [] : h.clima ? ['equipos', 'clima'] : ['equipos']))
}

/** La ficha de un sistema, igual para el técnico y para la oficina. El diagrama y «Qué pasa», arriba. */
export const FICHA = ['diagrama', 'diagnostico', 'analisis', 'strings', 'vatios', 'historico', 'equipos', 'historial', 'contrato', 'cliente', 'cotizaciones', 'hallazgos', 'documentos', 'link', 'llegada', 'senal', 'registros'] as const

const ANCHO_TECNICO = P(['agenda', 0], ['mapa', 1], ['ficha', 1], ['tabla', 0], ['necesitan', 1], ['flota', 1], ['links', 1], ['piezas', 1], ['vence', 0], ['actividad', 0], ['atajos', 1])
const ANCHO_ADMIN = P(['equipo', 1], ['dinero', 0], ['mapa', 0], ['solicitudes', 0], ['cotizado', 0], ['necesitan', 1], ['rinde', 1], ['contratos', 0], ['hitos', 0], ['tabla', 1], ['cobros', 0], ['links', 0], ['cargaeq', 1], ['flota', 1], ['actividad', 1], ['vence', 1])

export function fabricaVista(vista: Vista, forma: Forma, h: Hay): DeFabrica[] {
  const lee = h.dias > 0
  if (vista === 'inicio-cliente') return forma === 'ancho' ? fabricaDe(h) : inicioMovil(h)
  if (vista === 'energia-cliente') return seguidas('energia', 'balance', 'picos', 'calor', 'propia', 'historico')
  if (vista === 'equipos-cliente') return seguidas('equipos', ...(lee && h.bateria ? ['bateria'] : []), ...(lee ? ['salud'] : []))
  if (vista === 'inicio-tecnico') return forma === 'ancho' ? ANCHO_TECNICO : seguidas('agenda', 'ruta', 'necesitan', 'atajos', 'flota', 'tabla', 'links', 'vence', 'actividad')
  if (vista === 'inicio-admin') return forma === 'ancho' ? ANCHO_ADMIN : seguidas('dinero', 'equipo', 'solicitudes', 'necesitan', 'flota', 'hitos', 'cotizado', 'cobros', 'contratos', 'tabla', 'vence', 'actividad')
  return seguidas(...FICHA)
}
/** Lo que no le falta al sistema para que la tarjeta tenga algo que contar. En la ficha de Electsun, sin lecturas o sin Link las secciones se ven igual, con su vacío. */
export function aplica(necesita: readonly string[] | undefined, h: Hay, vista: Vista): boolean {
  const cliente = esDeCliente(vista)
  return (necesita ?? []).every((n) => (n === 'lecturas' ? !cliente || h.dias > 0 : n === 'link' ? !cliente || h.link : n === 'bateria' ? h.bateria : h.calle))
}
