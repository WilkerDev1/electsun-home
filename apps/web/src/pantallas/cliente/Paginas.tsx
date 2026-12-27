/** Los equipos del cliente en su página, con las mismas piezas del inicio. */
import { usar } from '../../contexto'
import { haLeido } from '../../datos/hogar.ts'
import { Capa } from '../../ui/Navegacion'
import { CarruselEquipos, CeldaBateria, CeldaSalud, CeldasBateria } from '../bloques'
import { FichaAlLado, TablaEquipos } from '../ClienteEscritorio'
import { FichaEquipo } from '../equipos'
import { Seccion } from './comun'

export function Equipos() {
  const { ancha, sistema: s, panel, abrir } = usar(), lee = haLeido(s), lado = <>{lee && s.planta.bateriaKwh > 0 && <div className="bloque"><CeldaBateria /><div className="tres apretada"><CeldasBateria /></div></div>}{lee && <div className="bloque"><CeldaSalud /></div>}</>
  return <Seccion titulo="Equipos" clase="sc-libre">{ancha ? <div className="cp cp-dos"><div className="bloque"><TablaEquipos /></div><div className="cp-lado">{lado}</div><FichaAlLado /></div>
    : <><CarruselEquipos />{lado}<Capa abierta={panel?.tipo === 'equipo'} cerrar={() => abrir(null)} lado="abajo" nombre="Ficha del equipo">{panel?.tipo === 'equipo' && <FichaEquipo id={panel.id as 'link'} />}</Capa></>}</Seccion>
}
