import { Platform } from 'react-native'

/** Lo que se puede forzar en la demostración desde la dirección: `?hora=22:00&estado=apagon&sistema=hibrido&escena=fabrica`. */
export const ESTADOS = ['normal', 'apagon', 'falla', 'sin_conexion', 'sin_monitoreo', 'cargando', 'error'] as const
export type EstadoDemo = (typeof ESTADOS)[number]

const leer = (): URLSearchParams => new URLSearchParams(Platform.OS === 'web' && typeof location !== 'undefined' ? location.search : '')
const inicial = leer()

export const ES_DEMO = !process.env.EXPO_PUBLIC_API_URL
/** Minutos desde la medianoche, o nulo si manda la hora real. */
export function horaFijada(): number | null {
  const m = ES_DEMO ? /^(\d{1,2}):(\d{2})$/.exec(inicial.get('hora') ?? '') : null
  return m ? Math.min(1439, +m[1]! * 60 + +m[2]!) : null
}
export const estadoDemo = (): EstadoDemo => { const x = inicial.get('estado') as EstadoDemo; return ESTADOS.includes(x) ? x : 'normal' }
export const sistemaDemo = () => inicial.get('sistema')
export const escenaDemo = () => (ES_DEMO ? inicial.get('escena') : null)
