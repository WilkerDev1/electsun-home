import { usar } from '../../contexto'
import { AGENDA } from '../../datos/app.ts'
import { Icono } from '../../iconos'
import { navega } from '../../ui/Navegacion'

const DE = [['inicio', 'inicio', 'Inicio'], ['calendario', 'agenda', 'Agenda'], ['casa', 'sistemas', 'Sistemas'], ['billete', 'cobros', 'Cobros']] as const
const DE_TEC = DE.filter(([, k]) => k !== 'cobros'), DE_OFI = DE.filter(([, k]) => AGENDA || k !== 'agenda')
export const enBarra = (id: string) => DE.some(([, k]) => k === id)
/** Los cuatro sitios a los que más se va, siempre a mano en el teléfono. El resto está en el menú. */
export function BarraAdmin() {
  const c = usar(), aqui = c.ver.id
  return <nav className="flota" aria-label="Principal"><div className="flota-b">{(c.papel === 'tecnico' ? DE_TEC : DE_OFI).map(([n, id, t]) => <button type="button" key={id} aria-current={id === aqui ? 'page' : undefined} aria-label={t} onClick={() => (id === aqui ? scrollTo({ top: 0, behavior: 'smooth' }) : navega(c, id, t))}><Icono n={n} /><span>{t}</span></button>)}</div></nav>
}
