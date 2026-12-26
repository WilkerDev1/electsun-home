/** Una visita de la oficina sin pasar por la agenda: su hoja, al lado en escritorio y desde abajo en el teléfono. */
import { useEffect, useRef } from 'react'
import { usar } from '../../contexto'
import { Capa } from '../../ui/Navegacion'
import { ponHoja, useHoja } from './comun'
import { HojaVisita } from './Hoja'

export function VisitaSuelta() {
  const { ancha, ver } = usar(), id = useHoja(), cerrar = () => ponHoja(null), ultima = useRef(id)
  // Mientras se va, sigue enseñando la que era.
  if (id) ultima.current = id
  // Al cambiar de pantalla no se queda abierta encima de la nueva.
  useEffect(() => cerrar, [ver.id]) // eslint-disable-line
  return <Capa abierta={!!id} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} nombre="Visita" clase="ad-capa">{ultima.current && <HojaVisita key={ultima.current} id={ultima.current} cerrar={cerrar} alAgendar={cerrar} />}</Capa>
}
