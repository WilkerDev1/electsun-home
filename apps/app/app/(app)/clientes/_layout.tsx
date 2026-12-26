import { Slot, usePathname } from 'expo-router'
import { SoloEquipo } from '@/pantallas/tecnico/comunes'
import { ListaSistemas } from '@/pantallas/tecnico/Sistemas'
import { Maestro, useDosColumnas } from '@/ui/maestro'

export default function Clientes() {
  const parte = usePathname().split('/')[2], dos = useDosColumnas()
  // El alta ocupa toda la pantalla: la lista no pinta nada ahí.
  if (parte === 'nuevo') return <SoloEquipo><Maestro lista={dos ? <ListaSistemas /> : null}><Slot /></Maestro></SoloEquipo>
  return <SoloEquipo><Maestro lista={<ListaSistemas elegido={parte} />}><Slot /></Maestro></SoloEquipo>
}
