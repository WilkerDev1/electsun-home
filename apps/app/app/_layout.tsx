import { useFonts } from 'expo-font'
import { Slot } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { Datos } from '@/datos/consultas'
import { prepararSinRed } from '@/datos/sinRed'
import { RelojSolar } from '@/reloj/Reloj'
import { useOscuro } from '@/tema/Tema'
import { Avisos } from '@/ui'

export default function Raiz() {
  const [listas, fallo] = useFonts({
    'Figtree-Normal': require('../assets/fuentes/Figtree-Normal.ttf'), 'Figtree-Media': require('../assets/fuentes/Figtree-Media.ttf'), 'Figtree-Fuerte': require('../assets/fuentes/Figtree-Fuerte.ttf'),
  })
  useEffect(() => { prepararSinRed() }, [])
  if (!listas && !fallo) return null
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <RelojSolar><Datos><Avisos><Barra /><Slot /></Avisos></Datos></RelojSolar>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
const Barra = () => <StatusBar style={useOscuro() ? 'light' : 'dark'} />
