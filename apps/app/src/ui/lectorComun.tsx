import type { PropsWithChildren } from 'react'
import { View, type ViewStyle } from 'react-native'
import { e, radio, useTema } from '@/tema/Tema'
import { BotonIcono, Icono, Texto } from './base'

export interface LectorProps { /** Devuelve verdadero si el código sirve; si no, se sigue leyendo. */ alLeer: (texto: string) => boolean }
const ESQUINAS: ViewStyle[] = [
  { left: 0, top: 0, borderLeftWidth: 3, borderTopWidth: 3, borderTopLeftRadius: 16 }, { right: 0, top: 0, borderRightWidth: 3, borderTopWidth: 3, borderTopRightRadius: 16 },
  { left: 0, bottom: 0, borderLeftWidth: 3, borderBottomWidth: 3, borderBottomLeftRadius: 16 }, { right: 0, bottom: 0, borderRightWidth: 3, borderBottomWidth: 3, borderBottomRightRadius: 16 },
]
/** El hueco de la cámara: con ella encendida, o diciendo qué hacer cuando no la hay. */
export function MarcoQR({ mensaje, children, luz, alLuz }: PropsWithChildren<{ mensaje?: string; luz?: boolean; alLuz?: () => void }>) {
  const t = useTema()
  return (
    <View style={{ width: '100%', maxWidth: 420, alignSelf: 'center', aspectRatio: 1, borderRadius: radio.superficie, backgroundColor: mensaje ? t.hundido : '#0A1329', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: e[4], padding: e[6] }}>
      {mensaje ? <><Icono n="qr" tamano={48} color="tinta2" /><Texto color="tinta2" centro style={{ maxWidth: 280 }}>{mensaje}</Texto></> : null}
      {children}
      {mensaje ? null : <View pointerEvents="none" style={{ position: 'absolute', width: '62%', aspectRatio: 1 }}>{ESQUINAS.map((s, i) => <View key={i} style={[{ position: 'absolute', width: 34, height: 34, borderColor: '#FFFFFF' }, s]} />)}</View>}
      {!mensaje && alLuz ? <BotonIcono n="linterna" etiqueta={luz ? 'Apagar la linterna' : 'Encender la linterna'} aria-pressed={luz} onPress={alLuz} style={{ position: 'absolute', right: 12, bottom: 12, backgroundColor: t.superficieAlta }} /> : null}
    </View>
  )
}
