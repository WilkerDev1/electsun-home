import { CameraView, useCameraPermissions } from 'expo-camera'
import { useRef, useState } from 'react'
import { View } from 'react-native'
import { radio } from '@/tema/Tema'
import { Boton } from './base'
import { MarcoQR, type LectorProps } from './lectorComun'

/** Cámara del teléfono. Pide permiso al tocar, no al entrar. */
export function LectorQR({ alLeer }: LectorProps) {
  const [permiso, pedir] = useCameraPermissions(), [luz, setLuz] = useState(false), ya = useRef(false)
  if (!permiso?.granted) return <MarcoQR mensaje={permiso && !permiso.canAskAgain ? 'La cámara está apagada para esta app. Actívala en los ajustes del teléfono o escribe el código.' : 'Apunta al código que trae la caja o el equipo.'}>{!permiso || permiso.canAskAgain ? <Boton icono="camara" onPress={() => void pedir()}>Abrir la cámara</Boton> : null}</MarcoQR>
  return (
    <MarcoQR luz={luz} alLuz={() => setLuz(!luz)}>
      <View style={{ position: 'absolute', inset: 0, borderRadius: radio.superficie, overflow: 'hidden' }}>
        <CameraView style={{ flex: 1 }} facing="back" enableTorch={luz} barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => { if (!ya.current && alLeer(data)) ya.current = true }} />
      </View>
    </MarcoQR>
  )
}
