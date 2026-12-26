import { useLocalSearchParams } from 'expo-router'
import { Escaneo } from '@/pantallas/tecnico/Escaneo'

export default function Ruta() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <Escaneo key={id} sistemaId={id} />
}
