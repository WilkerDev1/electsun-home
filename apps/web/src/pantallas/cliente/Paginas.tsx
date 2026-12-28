/** Los equipos del cliente en su página, con las mismas piezas del inicio. */
import { usar } from '../../contexto'
import { Corrida } from '../../panel/Corrida'
import { useVistaCliente } from '../../panel/vivas'
import type { Piezas } from '../../panel/piezas'
import { Capa } from '../../ui/Navegacion'
import { CarruselEquipos, CeldaBateria, CeldasBateria } from '../bloques'
import { FichaAlLado, TablaEquipos } from '../ClienteEscritorio'
import { FichaEquipo } from '../equipos'
import { Seccion } from './comun'
import { piezasDe } from './piezas'

export function Equipos() {
  const { ancha, sistema: s, panel, abrir } = usar(), E = useVistaCliente('equipos-cliente', ancha)
  const P: Piezas = { ...piezasDe(s, ancha), equipos: { alto: ancha ? 420 : 300, ve: () => (ancha ? <div className="bloque"><TablaEquipos /></div> : <CarruselEquipos />) }, bateria: { w: 7, alto: 260, ve: () => <div className="bloque arriba"><CeldaBateria compacta={ancha} /><div className="tres apretada"><CeldasBateria /></div></div> } }
  return <Seccion titulo="Equipos" clase="sc-corre" panel={E}><div className="cp-de"><Corrida E={E} piezas={P} donde={s.nombre} />{ancha && !E.editando && <FichaAlLado />}</div>
    {!ancha && <Capa abierta={panel?.tipo === 'equipo'} cerrar={() => abrir(null)} lado="abajo" nombre="Ficha del equipo">{panel?.tipo === 'equipo' && <FichaEquipo id={panel.id as 'link'} />}</Capa>}</Seccion>
}
