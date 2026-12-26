import { useLocalSearchParams } from 'expo-router'
import { Visita } from '@/pantallas/tecnico/Visita'

export default function Ruta() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <Visita key={id} id={id} />
}
