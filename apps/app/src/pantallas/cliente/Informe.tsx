import { useLocalSearchParams } from 'expo-router'
import { InformeVisita } from '@/pantallas/comun/InformeVisita'
import { Pagina } from '@/ui'
import { useVolver } from './piezas'

export function Informe() {
  const { id } = useLocalSearchParams<{ id: string }>(), volver = useVolver('/sistema/salud')
  return <Pagina titulo="Informe" volver={volver}><InformeVisita id={id} /></Pagina>
}
