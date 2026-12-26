/** Lo que hay que llevar, con el nombre corto que cabe debajo de su dibujo. El catálogo está en `apps/api/src/dominio/llevar.ts`; lo que no salga aquí lleva su nombre entero. */
import type { Api } from '@electsun/contratos'

const CORTO: Record<string, string> = {
  pinza: 'Pinza', destornilladores: 'Destorni\u00adlladores', candado: 'Candado', guantes: 'Guantes', arnes: 'Arnés', crimpadora: 'Crimpa\u00addora', fusibles: 'Fusibles', dinamometrica: 'Dinamo\u00admétrica', limpieza: 'Limpieza', 'llave-bornes': 'Llave de bornes',
  'cable-bateria': 'Cable de batería', termometro: 'Termó\u00admetro', rs485: 'USB a RS485', 'link-repuesto': 'Link', link: 'Link', 'fusible-bateria': 'Fusible de batería', ventilador: 'Ventilador', aislamiento: 'Medidor de aislamiento', registrador: 'Registrador', garantia: 'Garantía', malla: 'Malla', etiquetas: 'Etiquetas', multimetro: 'Multímetro',
}
export interface Llevar { id: string; nombre: string; n: number; pieza: boolean }
export const llevarDe = (l: Api.ItemLlevar): Llevar => ({ id: l.id, nombre: l.id === 'mc4' ? (l.cantidad > 1 ? 'pares MC4' : 'Par MC4') : CORTO[l.id] ?? l.nombre, n: l.cantidad, pieza: l.tipo === 'pieza' })
