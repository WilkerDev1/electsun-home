import { Redirect, useLocalSearchParams, type Href } from 'expo-router'
import { useSesion } from '@/datos/consultas'
import { Cotizar } from '@/pantallas/tecnico/Cotizar'

/** Los precios son cosa de administración: a cualquier otro se le devuelve a la visita. */
export default function Ruta() {
  const { id, h } = useLocalSearchParams<{ id: string; h?: string }>(), { usuario } = useSesion()
  if (usuario?.rol !== 'administrador' || !h) return <Redirect href={`/visitas/${id}` as Href} />
  return <Cotizar key={h} visitaId={id} hallazgoId={h} />
}
