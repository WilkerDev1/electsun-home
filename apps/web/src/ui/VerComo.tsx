/** «Ver como»: abrir esta planta como la ve su cliente o un técnico. La opción solo la tiene quien puede. */
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { usar } from '../contexto'
import { usePlantillas } from '../datos/vistas.ts'
import { verComo } from '../fuentes/motor.ts'
import { Icono } from '../iconos'
import { mirando, NOMBRE_COMO, puedeVerComo, type Como } from './mirar.ts'
import { Capa } from './Navegacion'

const useIr = (sistema: string) => { const { avisar } = usar(); return (como: Como, ajusta = false) => { const no = verComo(como, sistema, ajusta); if (no) avisar(no) } }

/** En el móvil, filas de «Más». `antes` cierra la hoja donde estén. */
export function FilasVerComo({ sistema, antes }: { sistema: string; antes: () => void }) {
  const { papel } = usar(), va = useIr(sistema)
  return <>{puedeVerComo(papel).map((como) => <button type="button" key={como} onClick={() => { antes(); va(como) }}><Icono n="ojo" /><span className="crece">Ver como {NOMBRE_COMO[como]}</span></button>)}{papel === 'admin' && !mirando && <button type="button" onClick={() => { antes(); va('cliente', true) }}><Icono n="personalizar" /><span className="crece">Personalizar para este cliente</span></button>}</>
}

/** En la ficha, con el cliente: qué ve en la app, y el camino para cambiarlo. */
export function LoQueVe({ sistema }: { sistema: string }) {
  const { papel } = usar(); return papel === 'admin' && !mirando ? <SuPantalla sistema={sistema} /> : null
}
function SuPantalla({ sistema }: { sistema: string }) {
  const va = useIr(sistema), P = usePlantillas(), de = P?.plantillas.find((p) => p.sistemas.includes(sistema)), propio = P?.ajustados.some((q) => q.sistemaId === sistema && q.vistas.length)
  return <button type="button" className="ac-f" onClick={() => va('cliente', true)}><Icono n="personalizar" t={20} /><span className="crece"><b>Personalizar para este cliente</b><small className="tinta2">{!P ? '—' : [de ? `Plantilla «${de.nombre}»` : propio ? null : 'Lo de fábrica', propio && (de ? 'con ajustes suyos' : 'Con ajustes suyos')].filter(Boolean).join(', ')}</small></span><Icono n="derecha" t={18} /></button>
}

/** En el escritorio, al pie de la barra. Con una sola forma entra directo; con dos, pregunta cuál. */
export function VerComo({ sistema, recogida }: { sistema: string; recogida: boolean }) {
  const { papel } = usar(), va = useIr(sistema), [abre, abrir] = useState(false), de = puedeVerComo(papel)
  if (!de.length) return null
  const nombre = de.length === 1 ? `Ver como ${NOMBRE_COMO[de[0]!]}` : 'Ver como'
  return <><button type="button" className="menu-i ver-como" title={recogida ? nombre : undefined} aria-label={nombre} onClick={() => (de.length === 1 ? va(de[0]!) : abrir(true))}><Icono n="ojo" t={22} /><span className="crece corta">{nombre}</span></button>
    {/* La barra es pegajosa: dentro de ella, la hoja quedaría debajo del tablero. */}{createPortal(<Capa abierta={abre} cerrar={() => abrir(false)} lado="der" nombre="Ver como" clase="ver-capa"><div className="hoja-m"><h2 className="titular">Ver como</h2><div className="mas-m">{de.map((como) => <button type="button" key={como} onClick={() => { abrir(false); va(como) }}><Icono n="ojo" /><span className="crece">{NOMBRE_COMO[como][0]!.toUpperCase() + NOMBRE_COMO[como].slice(1)}</span></button>)}{papel === 'admin' && <button type="button" onClick={() => { abrir(false); va('cliente', true) }}><Icono n="personalizar" /><span className="crece">Personalizar para este cliente</span></button>}</div></div></Capa>, document.body)}</>
}
