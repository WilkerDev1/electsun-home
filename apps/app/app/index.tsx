import { Redirect, type Href } from 'expo-router'
import { useSesion } from '@/datos/consultas'
import { DESTINOS } from '@/ui'

export default function Indice() {
  const { usuario } = useSesion()
  if (usuario === undefined) return null
  return <Redirect href={(usuario ? DESTINOS[usuario.rol][0]!.href : '/entrar') as Href} />
}
