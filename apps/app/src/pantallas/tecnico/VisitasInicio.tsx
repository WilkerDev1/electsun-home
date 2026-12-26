/** `/visitas`: en el teléfono, la lista; en el escritorio, además, de qué va la que toca. */
import { useRouter, type Href } from 'expo-router'
import { useSesion } from '@/datos/consultas'
import { Superficie, Vacio } from '@/ui'
import { Panel, useDosColumnas } from '@/ui/maestro'
import { Visita } from './Visita'
import { laQueToca, ListaVisitas, useAgenda } from './Visitas'

export default function VisitasInicio() {
  const dos = useDosColumnas(), { usuario } = useSesion(), { agenda, q } = useAgenda(), router = useRouter()
  if (!dos) return <ListaVisitas />
  const toca = laQueToca(agenda, usuario?.rol === 'administrador')
  if (toca) return <Visita key={toca.id} id={toca.id} previa />
  return (
    <Panel titulo={q.data ? 'Sin visitas' : 'Visitas'}>
      {q.data ? <Superficie><Vacio icono="calendario" titulo="Todo al día" accion="Ver sistemas" alPulsar={() => router.push('/clientes' as Href)} /></Superficie> : null}
    </Panel>
  )
}
