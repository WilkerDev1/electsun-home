/** Ver una tarjeta entera, con los datos de ahora, antes de ponerla. */
import type { ReactNode } from 'react'
import { Icono, type NombreIcono } from '../iconos'
import { Capa } from '../ui/Navegacion'
import { Muestra } from './piezas'

export function Previa({ abierta, cerrar, nombre, icono, ancha, sin, W, pinta, poner }: { abierta: boolean; cerrar: () => void; nombre: string; icono: NombreIcono; ancha: boolean; /** Hoy no tiene nada que contar, y por qué. */ sin?: ReactNode; /** Lo que medirá puesta. */ W: number; pinta: () => ReactNode; poner: () => void }) {
  return <Capa abierta={abierta} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} nombre={`Cómo se ve ${nombre}`} clase="gh" entera><div className="gh-d gh-p">
    {sin ? <span className="gh-sin"><Icono n={icono} t={32} />{sin}</span> : <Muestra key={nombre} W={W}>{pinta}</Muestra>}
    <PiePrevia nombre={nombre} icono={icono} que="Añadir" hace={poner} /></div></Capa>
}
/** El pie de lo que se está mirando: qué es y el botón, siempre a la vista. */
export const PiePrevia = ({ nombre, icono, que, hace }: { nombre: string; icono: NombreIcono; que: string; hace: () => void }) => <div className="gh-b"><Icono n={icono} t={22} /><b>{nombre}</b><button type="button" className="bt en-sol" onClick={hace}>{que}</button></div>
