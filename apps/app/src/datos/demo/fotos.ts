/**
 * Fotos ficticias de los informes de la demostración: primeros planos del modelo de la casa, una por cada campo de
 * foto de la plantilla, hechos con `herramientas/fotos-demo.py`.
 */
import { Image } from 'react-native'
import bateria from '../../../assets/demo/bateria.webp'
import equiposDespues from '../../../assets/demo/equipos-despues.webp'
import inversorAntes from '../../../assets/demo/inversor-antes.webp'
import panelesAntes from '../../../assets/demo/paneles-antes.webp'
import panelesDespues from '../../../assets/demo/paneles-despues.webp'
import pantalla from '../../../assets/demo/pantalla.webp'
import suciedad from '../../../assets/demo/suciedad.webp'
import tableroAntes from '../../../assets/demo/tablero-antes.webp'

const DE_CAMPO: Record<string, unknown> = {
  antes_paneles: panelesAntes, antes_inversor: inversorAntes, antes_tablero: tableroAntes, despues_paneles: panelesDespues,
  despues_equipos: equiposDespues, foto_pantalla: pantalla, foto_bateria: bateria, suciedad,
}

/** La foto de un campo. Los campos que se repiten por equipo llegan como «campo#equipo». */
export function fotoDemo(campo: string): string {
  const r = DE_CAMPO[campo.split('#')[0]!] ?? equiposDespues
  return typeof r === 'number' ? (Image.resolveAssetSource(r)?.uri ?? '') : typeof r === 'string' ? r : (r as { uri: string }).uri
}
