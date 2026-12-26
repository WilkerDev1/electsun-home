import { Slot, usePathname } from 'expo-router'
import { SoloEquipo } from '@/pantallas/tecnico/comunes'
import { ListaVisitas } from '@/pantallas/tecnico/Visitas'
import { Maestro } from '@/ui/maestro'

export default function Visitas() {
  const elegida = usePathname().split('/')[2]
  return <SoloEquipo><Maestro lista={<ListaVisitas elegida={elegida} />}><Slot /></Maestro></SoloEquipo>
}
