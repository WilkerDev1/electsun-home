/** «Ver como»: abrir esta planta como la ve su cliente o un técnico. La opción solo la tiene quien puede. */
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { usar } from '../contexto'
import { verComo } from '../fuentes/motor.ts'
import { Icono } from '../iconos'
import { NOMBRE_COMO, puedeVerComo, type Como } from './mirar.ts'
import { Capa } from './Navegacion'

const useIr = (sistema: string) => { const { avisar } = usar(); return (como: Como) => { const no = verComo(como, sistema); if (no) avisar(no) } }

/** En el móvil, filas de «Más». `antes` cierra la hoja donde estén. */
export function FilasVerComo({ sistema, antes }: { sistema: string; antes: () => void }) {
  const { papel } = usar(), va = useIr(sistema)
  return <>{puedeVerComo(papel).map((como) => <button type="button" key={como} onClick={() => { antes(); va(como) }}><Icono n="ojo" /><span className="crece">Ver como {NOMBRE_COMO[como]}</span></button>)}</>
}

/** En el escritorio, al pie de la barra. Con una sola forma entra directo; con dos, pregunta cuál. */
export function VerComo({ sistema, recogida }: { sistema: string; recogida: boolean }) {
  const { papel } = usar(), va = useIr(sistema), [abre, abrir] = useState(false), de = puedeVerComo(papel)
  if (!de.length) return null
  const nombre = de.length === 1 ? `Ver como ${NOMBRE_COMO[de[0]!]}` : 'Ver como'
  return <><button type="button" className="menu-i ver-como" title={recogida ? nombre : undefined} aria-label={nombre} onClick={() => (de.length === 1 ? va(de[0]!) : abrir(true))}><Icono n="ojo" t={22} /><span className="crece corta">{nombre}</span></button>
    {/* La barra es pegajosa: dentro de ella, la hoja quedaría debajo del tablero. */}{createPortal(<Capa abierta={abre} cerrar={() => abrir(false)} lado="der" nombre="Ver como" clase="ver-capa"><div className="hoja-m"><h2 className="titular">Ver como</h2><div className="mas-m">{de.map((como) => <button type="button" key={como} onClick={() => { abrir(false); va(como) }}><Icono n="ojo" /><span className="crece">{NOMBRE_COMO[como][0]!.toUpperCase() + NOMBRE_COMO[como].slice(1)}</span></button>)}</div></div></Capa>, document.body)}</>
}
