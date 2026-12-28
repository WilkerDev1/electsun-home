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
  /** Es un local y no una casa: lo que miran es la factura del mes, no el tiempo que hará. */ negocio?: boolean
  /** Algo espera su respuesta o le viene encima. Sin decirlo, sí. */ espera?: boolean
}
/** Con menos de una semana, una gráfica de 30 días o de horas por día es un marco vacío. */
export const SEMANA_LEIDA = 7

export interface DeFabrica { id: string; t: number; recogida?: boolean }
const P = (...L: [id: string, t: number][]): DeFabrica[] => L.map(([id, t]) => ({ id, t }))
const seguidas = (...ids: string[]): DeFabrica[] => ids.map((id) => ({ id, t: 0 }))
const recogidas = (...ids: string[]): DeFabrica[] => ids.map((id) => ({ id, t: 0, recogida: true }))

/**
 * El inicio del cliente en la computadora: qué pasa ahora, cómo va el día, cuánto llevo este mes, qué viene y qué espera respuesta.
 * Entre cinco y ocho piezas, y como mucho pantalla y media a 1440 × 900. Cada tramo cierra sus 24 columnas.
 */
export function fabricaDe(h: Hay): { id: string; t: number }[] {
  // Ni una lectura: la casa, el cielo y sus equipos.
  if (!h.dias) return h.clima ? P(['casa', 1], ['clima', 2], ['horas', 0], ['equipos', 0], ['pendiente', 2]) : P(['casa', 1], ['pendiente', 2], ['equipos', 2])
  const arriba = P(['ahora', 0], ['casa', 0], h.bateria ? ['bateria', 2] : h.dias >= SEMANA_LEIDA ? ['mes', 1] : ['semana', 0])
  /** En un local, cómo va el mes contra el otro; en una casa, lo que viene. */
  const viene = (casa: number, local: number): [string, number] => (h.negocio ? ['comparar', local] : ['semana', casa])
  // Con pocos días, un mes de barras es un marco vacío: su sitio lo toma el balance de hoy.
  if (h.dias < SEMANA_LEIDA) return [...arriba, ...P(['dia', 3], ['balance', 0]), ...(h.bateria ? P(['semana', 4], ['pendiente', 2]) : P(['equipos', 0], ['pendiente', 2]))]
  return h.bateria ? [...arriba, ...P(['dia', 3], ['mes', 0], viene(3, 0), ['balance', 2], ['pendiente', 1])] : [...arriba, ...P(['dia', 3], ['balance', 0], viene(4, 1), ['pendiente', 2])]
}

/** El inicio del cliente en el teléfono: cómo va hoy, lo que espera algo de él, para cuánto hay batería, cuánto lleva el mes y qué viene. */
function inicioMovil(h: Hay): DeFabrica[] {
  const lee = h.dias > 0, mes = lee && h.dias >= SEMANA_LEIDA, espera = h.espera !== false
  if (!lee) return seguidas('pendiente', 'equipos', ...(h.clima ? ['clima'] : []))
  return seguidas('dia', ...(espera ? ['pendiente'] : []), ...(h.bateria ? ['bateria'] : []), ...(mes ? ['mes'] : []), ...(mes && h.negocio ? ['comparar'] : h.clima ? ['semana'] : []), ...(h.bateria ? [] : ['balance']),
    // Sin nada que contestar, pedir servicio no va delante de su energía.
    ...(espera ? [] : ['pendiente']))
}
/** Energía: lo de este periodo, lo de siempre y a qué hora se gasta. Lo cuarto depende de lo que cada uno puede cambiar. */
function energiaCliente(h: Hay): DeFabrica[] {
  const mes = h.dias >= SEMANA_LEIDA
  return seguidas('energia', 'balance', ...(mes ? ['historico'] : []), 'picos', ...(!mes ? [] : h.negocio ? ['comparar'] : h.calle ? ['propia'] : h.bateria ? ['autonomia'] : ['records']))
}

/** Las tarjetas de la ficha, todas: el diagrama y «Qué pasa», arriba. */
export const FICHA = ['diagrama', 'diagnostico', 'analisis', 'strings', 'vatios', 'historico', 'equipos', 'historial', 'contrato', 'cliente', 'cotizaciones', 'hallazgos', 'documentos', 'link', 'llegada', 'senal', 'registros'] as const
/**
 * La ficha según quién la abre. Lo de todos los días, abierto; lo demás, recogido en una fila con su dato. La oficina atiende a una
 * persona: qué pasa, quién es, qué quedó pendiente y cómo rinde. El técnico atiende un equipo: qué pasa, qué mide y qué quedó abierto.
 * Sin una sola lectura, lo que falta es que llegue: el Link va abierto y lo que se lee no sale.
 */
function ficha(vista: Vista, h: Hay): DeFabrica[] {
  const arriba = seguidas('diagrama', 'diagnostico'), oficina = vista === 'sistema-admin'
  if (!h.dias) return [...arriba, ...seguidas('link', 'cliente', 'hallazgos'), ...recogidas('equipos', 'historial', 'contrato', 'cotizaciones', 'documentos', ...(h.link ? ['registros'] : []))]
  return oficina
    ? [...arriba, ...seguidas('cliente', 'hallazgos', 'cotizaciones', 'historico'), ...recogidas('historial', 'equipos', 'documentos', 'contrato', 'analisis', 'strings', 'vatios', 'link', 'llegada', 'senal', 'registros')]
    : [...arriba, ...seguidas('analisis', 'strings', 'vatios', 'hallazgos'), ...recogidas('historial', 'equipos', 'cliente', 'documentos', 'historico', 'link', 'llegada', 'senal', 'registros', 'contrato', 'cotizaciones')]
}

const ANCHO_TECNICO = P(['agenda', 0], ['mapa', 1], ['ficha', 1], ['tabla', 0], ['necesitan', 1], ['flota', 1], ['links', 1], ['piezas', 1], ['vence', 0], ['actividad', 0], ['atajos', 1])
const ANCHO_ADMIN = P(['equipo', 1], ['dinero', 0], ['mapa', 0], ['solicitudes', 0], ['cotizado', 0], ['necesitan', 1], ['rinde', 1], ['contratos', 0], ['hitos', 0], ['tabla', 1], ['cobros', 0], ['links', 0], ['cargaeq', 1], ['flota', 1], ['actividad', 1], ['vence', 1])

export function fabricaVista(vista: Vista, forma: Forma, h: Hay): DeFabrica[] {
  const lee = h.dias > 0
  if (vista === 'inicio-cliente') return forma === 'ancho' ? fabricaDe(h) : inicioMovil(h)
  if (vista === 'energia-cliente') return energiaCliente(h)
  if (vista === 'equipos-cliente') return seguidas('equipos', ...(lee && h.bateria ? ['bateria'] : []), ...(lee ? ['salud'] : []))
  if (vista === 'inicio-tecnico') return forma === 'ancho' ? ANCHO_TECNICO : seguidas('agenda', 'ruta', 'necesitan', 'atajos', 'flota', 'tabla', 'links', 'vence', 'actividad')
  if (vista === 'inicio-admin') return forma === 'ancho' ? ANCHO_ADMIN : seguidas('dinero', 'equipo', 'solicitudes', 'necesitan', 'flota', 'hitos', 'cotizado', 'cobros', 'contratos', 'tabla', 'vence', 'actividad')
  return ficha(vista, h)
}
/** Lo que no le falta al sistema para que la tarjeta tenga algo que contar. En la ficha de Electsun, sin lecturas o sin Link las secciones se ven igual, con su vacío. */
export function aplica(necesita: readonly string[] | undefined, h: Hay, vista: Vista): boolean {
  const cliente = esDeCliente(vista)
  return (necesita ?? []).every((n) => (n === 'lecturas' ? !cliente || h.dias > 0 : n === 'link' ? !cliente || h.link : n === 'bateria' ? h.bateria : h.calle))
}
