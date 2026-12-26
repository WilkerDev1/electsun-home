import { useLocalSearchParams } from 'expo-router'
import { Ficha } from '@/pantallas/tecnico/Ficha'

export default function Ruta() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <Ficha key={id} id={id} />
}
