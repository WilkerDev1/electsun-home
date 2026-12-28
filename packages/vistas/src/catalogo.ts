/**
 * Todas las tarjetas que hay, y dónde cabe cada una. Los nombres y los grupos son los que ya usaba la app. Teléfono y computadora
 * comparten el mismo id (`antes.ts` dice cómo se llamaba cada una en el teléfono). El nivel es lo que puede el cliente; lo que
 * ve cada quien de cada dato lo sigue decidiendo la API.
 */
import type { Api } from '@electsun/contratos'

export type Vista = Api.NombreVista
export type Forma = 'movil' | 'ancho'
export type Papel = 'cliente' | 'tecnico' | 'admin'
/** `libre`: el cliente la añade solo. `oficina`: la ve si se la ofrecen. `interna`: nunca le llega. */
export type Nivel = 'libre' | 'oficina' | 'interna'
/** Lo que el sistema tiene que tener para que la tarjeta tenga algo que contar. */
export type Necesita = 'lecturas' | 'bateria' | 'red' | 'link'
/** De qué función es, si es de una que se puede apagar. */
export type Funcion = 'cotizaciones' | 'cobros' | 'planes' | 'hoja'
export const FUNCIONES: readonly Funcion[] = ['cotizaciones', 'cobros', 'planes', 'hoja']
export type Grupo = 'Energía' | 'Dinero' | 'Equipos' | 'Clima' | 'Servicio' | 'Operación' | 'Flota' | 'Link' | 'Negocio' | 'Equipo'

export interface Tarjeta {
  id: string
  nombre: string
  /** Cómo se le dice al cliente, si no es igual. */
  suyo?: string
  grupo: Grupo
  vistas: readonly Vista[]
  nivel: Nivel
  /** Siempre se ve: ni se quita, ni se recoge, ni se oculta. */
  imprescindible?: true
  necesita?: readonly Necesita[]
  repetible?: true
  config?: 'grafica'
  funcion?: Funcion
}

export const VISTAS_CLIENTE = ['inicio-cliente', 'energia-cliente', 'equipos-cliente'] as const satisfies readonly Vista[]
export const VISTAS_SISTEMA = ['sistema-tecnico', 'sistema-admin'] as const satisfies readonly Vista[]
export const esDeCliente = (v: Vista) => (VISTAS_CLIENTE as readonly Vista[]).includes(v)
/** Las que van por sistema. El inicio del técnico y el de la oficina son de toda la flota. */
export const esDeSistema = (v: Vista) => v !== 'inicio-tecnico' && v !== 'inicio-admin'
/** De qué papel es cada vista. */
export const papelDe = (v: Vista): Papel => (v.endsWith('-cliente') ? 'cliente' : v.endsWith('-tecnico') ? 'tecnico' : 'admin')

const [IC, EC, QC] = VISTAS_CLIENTE, SIS = VISTAS_SISTEMA, IT = 'inicio-tecnico' as const, IA = 'inicio-admin' as const

type Mas = Partial<Pick<Tarjeta, 'suyo' | 'imprescindible' | 'necesita' | 'repetible' | 'config' | 'funcion'>>
const t = (id: string, nombre: string, grupo: Grupo, nivel: Nivel, vistas: readonly Vista[], mas: Mas = {}): Tarjeta => ({ id, nombre, grupo, nivel, vistas, ...mas })
const L = ['lecturas'] as const, B = ['lecturas', 'bateria'] as const, R = ['lecturas', 'red'] as const

/** Energía: en el inicio y en su página; y lo que además es de la ficha de un sistema. */
const EN = [IC, EC] as const, ENS = [IC, EC, ...SIS] as const, TODO = [IC, EC, QC, ...SIS] as const

export const CATALOGO: readonly Tarjeta[] = [
  // ── El sistema, tal como lo ve el cliente
  t('casa', 'Tu casa', 'Energía', 'libre', [IC]),
  t('ahora', 'Ahora mismo', 'Energía', 'libre', EN, { necesita: L }),
  t('bateria', 'Batería', 'Energía', 'libre', [IC, EC, QC], { necesita: B }),
  t('batdatos', 'La batería en números', 'Energía', 'libre', [IC, EC, QC], { necesita: B }),
  t('balance', 'De dónde y adónde', 'Energía', 'libre', EN, { necesita: L }),
  t('energia', 'Producido y consumido', 'Energía', 'libre', [EC], { necesita: L }),
  t('dia', 'El día', 'Energía', 'libre', EN, { necesita: L }),
  t('mes', 'Este mes', 'Energía', 'libre', EN, { necesita: L }),
  t('generacion', 'Producción', 'Energía', 'libre', EN, { necesita: L }),
  t('calor', 'Producción por hora', 'Energía', 'libre', EN, { necesita: L }),
  t('independencia', 'Sin la red', 'Energía', 'libre', EN, { necesita: L }),
  t('propia', 'Energía propia', 'Energía', 'libre', EN, { necesita: L }),
  t('calle', 'Red eléctrica', 'Energía', 'libre', EN, { necesita: R }),
  t('hoy', 'Hoy en números', 'Energía', 'libre', EN, { necesita: L }),
  t('mejor', 'Tus mejores días', 'Energía', 'libre', EN, { necesita: L }),
  // ── Las nuevas, para todos
  t('historico', 'Histórico', 'Energía', 'libre', ENS, { necesita: L }),
  t('records', 'Récords', 'Energía', 'libre', ENS, { necesita: L }),
  t('comparar', 'Comparar', 'Energía', 'libre', ENS, { necesita: L }),
  t('huella', 'Tu huella', 'Dinero', 'libre', ENS, { necesita: L }),
  t('cortes', 'Cortes de la red', 'Energía', 'libre', ENS, { necesita: R }),
  t('picos', 'Consumo por hora', 'Energía', 'libre', ENS, { necesita: L }),
  t('autonomia', 'Autonomía', 'Energía', 'libre', [IC, EC, QC, ...SIS], { necesita: B }),
  t('grafica', 'Gráfica propia', 'Energía', 'libre', TODO, { necesita: L, repetible: true, config: 'grafica' }),
  // ── Dinero, equipos, clima y servicio
  t('ahorro', 'Ahorro', 'Dinero', 'libre', EN, { necesita: L }),
  t('retorno', 'Tu inversión', 'Dinero', 'libre', [IC], { necesita: L }),
  t('co2', 'CO₂ que evitas', 'Dinero', 'libre', [IC], { necesita: L }),
  t('equipos', 'Equipos', 'Equipos', 'libre', [IC, QC, ...SIS], { suyo: 'Tus equipos' }),
  t('salud', 'Salud del sistema', 'Equipos', 'libre', [IC, QC], { necesita: L }),
  t('link', 'Electsun Link', 'Equipos', 'libre', [IC, QC, ...SIS], { necesita: ['lecturas', 'link'] }),
  t('pendiente', 'Pendiente', 'Servicio', 'libre', [IC]),
  t('visita', 'Próxima visita', 'Servicio', 'libre', [IC]),
  t('contrato', 'Contrato', 'Servicio', 'libre', [IC, ...SIS], { suyo: 'Tu plan', funcion: 'planes' }),
  t('papeles', 'Servicio y papeles', 'Servicio', 'libre', [IC]),
  t('clima', 'Clima', 'Clima', 'libre', [IC]),
  t('semana', 'Pronóstico de producción', 'Clima', 'libre', EN),
  t('horas', 'El clima por horas', 'Clima', 'libre', [IC]),
  // ── Más técnicas: el cliente las ve si la oficina se las ofrece. La API ya le contesta lo que enseñan.
  t('analisis', 'Análisis', 'Energía', 'oficina', TODO, { necesita: L }),
  t('strings', 'Strings, hora a hora', 'Equipos', 'oficina', TODO, { necesita: L }),
  t('vatios', 'Vatios por panel', 'Equipos', 'oficina', TODO, { necesita: L }),
  t('llegada', 'Lecturas de 14 días', 'Link', 'oficina', TODO, { necesita: L }),
  // ── La ficha de un sistema, solo de Electsun
  t('diagrama', 'Diagrama', 'Equipos', 'interna', SIS, { imprescindible: true }),
  t('diagnostico', 'Qué pasa', 'Equipos', 'interna', SIS, { imprescindible: true }),
  t('historial', 'Historial', 'Servicio', 'interna', SIS),
  t('cliente', 'Cliente', 'Servicio', 'interna', SIS),
  t('cotizaciones', 'Cotizaciones', 'Servicio', 'interna', SIS, { funcion: 'cotizaciones' }),
  t('hallazgos', 'Hallazgos abiertos', 'Servicio', 'interna', SIS),
  t('documentos', 'Documentos', 'Servicio', 'interna', SIS),
  t('senal', 'Señal del Link', 'Link', 'interna', SIS),
  t('registros', 'Registros', 'Link', 'interna', SIS),
  // ── El inicio del técnico y de la oficina
  t('agenda', 'Tu agenda', 'Operación', 'interna', [IT]),
  t('ruta', 'Tu ruta', 'Operación', 'interna', [IT]),
  t('carga', 'Para llevar hoy', 'Operación', 'interna', [IT]),
  t('atajos', 'Atajos', 'Operación', 'interna', [IT]),
  t('mapa', 'Mapa', 'Flota', 'interna', [IT, IA]),
  t('tabla', 'Sistemas', 'Flota', 'interna', [IT, IA]),
  t('ficha', 'Sistema elegido', 'Flota', 'interna', [IT, IA]),
  t('necesitan', 'Te necesitan', 'Operación', 'interna', [IT, IA]),
  t('flota', 'El día de la flota', 'Flota', 'interna', [IT, IA]),
  t('piezas', 'Cada sistema, una pieza', 'Flota', 'interna', [IT, IA]),
  t('links', 'Electsun Link', 'Link', 'interna', [IT, IA]),
  t('vence', 'Por venir', 'Operación', 'interna', [IT, IA]),
  t('actividad', 'Actividad', 'Flota', 'interna', [IT, IA]),
  t('saludflota', 'Salud de la flota', 'Flota', 'interna', [IT, IA]),
  t('equipo', 'El equipo', 'Equipo', 'interna', [IA]),
  t('dinero', 'Dinero', 'Negocio', 'interna', [IA]),
  t('solicitudes', 'Solicitudes', 'Negocio', 'interna', [IA]),
  t('cotizado', 'Cotizaciones', 'Negocio', 'interna', [IA], { funcion: 'cotizaciones' }),
  t('cobros', 'Por cobrar', 'Negocio', 'interna', [IA], { funcion: 'cobros' }),
  t('contratos', 'Contratos', 'Negocio', 'interna', [IA], { funcion: 'planes' }),
  t('rinde', 'Rendimiento', 'Flota', 'interna', [IA]),
  t('hitos', 'Hitos', 'Flota', 'interna', [IA]),
  t('cargaeq', 'Carga del equipo', 'Equipo', 'interna', [IA]),
]

const POR_ID = new Map(CATALOGO.map((x) => [x.id, x]))
/** `grafica:x1` es de tipo `grafica`. */
export const tipoDe = (id: string) => id.split(':')[0]!
/** La tarjeta de ese id, si existe y está bien formado: las que se repiten llevan cuál, las demás no. */
export function tarjetaDe(id: string): Tarjeta | null {
  const x = POR_ID.get(tipoDe(id))
  return x && !!x.repetible === id.includes(':') ? x : null
}
export const tarjetasDeVista = (v: Vista) => CATALOGO.filter((x) => x.vistas.includes(v))
export const nombreEn = (x: Tarjeta, v: Vista) => (esDeCliente(v) ? x.suyo ?? x.nombre : x.nombre)
