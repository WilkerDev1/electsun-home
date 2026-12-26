/** `/clientes`: en el teléfono, la lista; en el escritorio, además, la ficha del que más urge. */
import { Ficha } from './Ficha'
import { ListaSistemas, useElMasUrgente } from './Sistemas'
import { Panel, useDosColumnas } from '@/ui/maestro'

export default function SistemasInicio() {
  const dos = useDosColumnas(), urge = useElMasUrgente()
  if (!dos) return <ListaSistemas />
  return urge ? <Ficha key={urge.id} id={urge.id} /> : <Panel titulo="Sistemas">{null}</Panel>
}
