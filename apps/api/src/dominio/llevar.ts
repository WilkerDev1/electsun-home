/**
 * Qué llevar a una visita: lo de su tipo, lo de aquello que la motivó y lo que pide el equipo instalado. Es una tabla que se
 * puede revisar, no texto redactado sobre la marcha. Los identificadores son fijos: una marca hecha sin señal vale al llegar.
 */
import type { Api } from '@electsun/contratos'

type Cosa = readonly [id: string, tipo: Api.ItemLlevar['tipo'], nombre: string, cantidad?: number]
const h = (id: string, nombre: string): Cosa => [id, 'herramienta', nombre]
const p = (id: string, nombre: string, cantidad = 1): Cosa => [id, 'pieza', nombre, cantidad]

/** Cómo se llama una pieza que no viene de la lista de la visita. Nunca su identificador. */
export const nombrePieza = (id: string): string => PIEZAS[id] ?? 'Otra pieza'

const MULTIMETRO = h('multimetro', 'Multímetro')
const DINAMOMETRICA = h('dinamometrica', 'Llave dinamométrica')
const CRIMPADORA = h('crimpadora', 'Crimpadora MC4')
const mc4 = (pares: number) => p('mc4', 'Conectores MC4 (par)', pares)
const LIMPIEZA = h('limpieza', 'Equipo de limpieza de paneles')
const BORNES = h('llave-bornes', 'Llave aislada para bornes')
const CABLE_BATERIA = p('cable-bateria', 'Cable de comunicación de batería')
const TERMOMETRO = h('termometro', 'Termómetro infrarrojo')
const RS485 = p('rs485', 'Adaptador USB a RS485')
const MONITOREO = [p('link-repuesto', 'Electsun Link de repuesto'), RS485, p('cable-rs485', 'Cable RS485')]

/** Las que se pueden anotar como gastadas: las de la app y las de esta tabla. */
const PIEZAS: Record<string, string> = {
  mc4: 'Conector MC4', fusibles: 'Fusible gPV 15 A', protector: 'Protector de sobretensión', terminales: 'Terminales',
  'fusible-bateria': 'Fusible de batería', ventilador: 'Ventilador', malla: 'Malla contra aves', 'cable-solar': 'Cable solar',
  'cable-bateria': 'Cable de comunicación de batería', 'link-repuesto': 'Electsun Link de repuesto', rs485: 'Adaptador USB a RS485',
  'cable-rs485': 'Cable RS485', etiquetas: 'Etiquetas de seguridad', link: 'Electsun Link',
}

/** Lo de cortar y comprobar antes de tocar va siempre, sea cual sea la visita. */
const SIEMPRE: Cosa[] = [
  MULTIMETRO, h('pinza', 'Pinza amperimétrica DC'), h('destornilladores', 'Destornilladores aislados'), h('candado', 'Candado de bloqueo'),
  h('guantes', 'Guantes aislantes'), h('escalera', 'Escalera'), h('arnes', 'Arnés y línea de vida'),
]

const POR_ASUNTO: Partial<Record<Api.Asunto, Cosa[]>> = {
  sin_conexion: MONITOREO,
  bateria_baja: [CABLE_BATERIA, p('fusible-bateria', 'Fusible de batería')],
  bateria_sin_lectura: [CABLE_BATERIA, p('fusible-bateria', 'Fusible de batería')],
  bateria_caliente: [TERMOMETRO, p('ventilador', 'Ventilador')],
  inversor_caliente: [TERMOMETRO, p('ventilador', 'Ventilador')],
  falla_equipo: [h('aislamiento', 'Medidor de aislamiento'), mc4(2)],
  voltaje_calle: [h('registrador', 'Registrador de voltaje')],
  suelto_de_calle: [h('registrador', 'Registrador de voltaje')],
  garantia: [h('garantia', 'Papeles de la garantía')],
}

const POR_HALLAZGO: Record<string, Cosa[]> = {
  aves: [p('malla', 'Malla contra aves')], suciedad: [LIMPIEZA], monitoreo: MONITOREO, inversor: [TERMOMETRO],
  bateria: [CABLE_BATERIA, BORNES], danio_fisico: [mc4(2), p('cable-solar', 'Cable solar')],
}

export interface Visitando { tipo: Api.VisitaResumen['tipo']; asunto?: Api.Asunto | undefined; hallazgo?: string | undefined; baterias: number; strings: number; conLink: boolean }

export function proponerLlevar(v: Visitando): Api.ItemLlevar[] {
  const lista = new Map<string, Api.ItemLlevar>()
  const sumar = (por: Api.ItemLlevar['por'], cosas: readonly Cosa[]) => {
    for (const [id, tipo, nombre, cantidad = 1] of cosas) {
      const ya = lista.get(id)
      if (ya) ya.cantidad = Math.max(ya.cantidad, cantidad)
      else lista.set(id, { id, tipo, nombre, cantidad, listo: false, por })
    }
  }
  sumar('visita', SIEMPRE)
  sumar('visita', v.tipo === 'preventiva' ? [LIMPIEZA, DINAMOMETRICA]
    : v.tipo === 'correctiva' ? [CRIMPADORA, mc4(2), p('fusibles', 'Fusibles DC', 2)]
    : [CRIMPADORA, DINAMOMETRICA, mc4(Math.max(2, v.strings)), p('etiquetas', 'Etiquetas de seguridad')])
  if (v.asunto) sumar('aviso', POR_ASUNTO[v.asunto] ?? [])
  if (v.hallazgo) sumar('aviso', POR_HALLAZGO[v.hallazgo] ?? [])
  if (v.baterias) sumar('equipo', [BORNES])
  if (v.tipo === 'puesta_en_marcha' && !v.conLink) sumar('equipo', [p('link', 'Electsun Link'), RS485])
  return [...lista.values()]
}
