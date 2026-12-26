import { Image } from 'expo-image'
import { useOscuro } from '@/tema/Tema'
const LOGO = { claro: require('../../assets/marca/logo-color.svg') as number, oscuro: require('../../assets/marca/logo-blanco.svg') as number }
const EMBLEMA = { claro: require('../../assets/marca/emblema-color.svg') as number, oscuro: require('../../assets/marca/emblema-blanco.svg') as number }
export function Logo({ alto = 44 }: { alto?: number }) {
  const o = useOscuro()
  return <Image source={o ? LOGO.oscuro : LOGO.claro} transition={300} contentFit="contain" alt="Electsun" style={{ height: alto, width: (alto * 936) / 368 }} />
}
export function Emblema({ alto = 36 }: { alto?: number }) {
  const o = useOscuro()
  return <Image source={o ? EMBLEMA.oscuro : EMBLEMA.claro} transition={300} contentFit="contain" alt="Electsun" style={{ height: alto, width: (alto * 347) / 359 }} />
}
