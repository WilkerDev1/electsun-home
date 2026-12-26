import * as ImagePicker from 'expo-image-picker'
/** Abre la cámara y devuelve la foto, o nulo si se cancela. Sin ubicación: no se pide ni se manda. */
export async function tomarFoto(): Promise<string | null> {
  const p = await ImagePicker.requestCameraPermissionsAsync()
  if (!p.granted) throw new Error('La cámara está apagada para esta app. Actívala en los ajustes del teléfono.')
  const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7, exif: false })
  return r.canceled ? null : r.assets[0]?.uri ?? null
}
