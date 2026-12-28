/** El inicio en el teléfono, igual para el cliente y el técnico: la barra de arriba, tirar para refrescar, el cuerpo y los botones de abajo. */
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { usarQuieto } from '../contexto'
import { refrescar } from '../fuentes/motor.ts'
import { Icono, type NombreIcono } from '../iconos'
import { quieto } from '../movimiento'
import { tacto } from '../nativo/tacto.ts'
import { BotonIcono, Carga, Insignia } from './base'
import { navega } from './Navegacion'
import { Velo } from './Velo'

/** Tirar hacia abajo: la forma se va transformando con el dedo y, al soltar, da vueltas hasta que llega la lectura. */
function useTirar(al: () => void) {
  // En la app, la forma que baja es la que responde al tirón: la página no se estira además.
  useEffect(() => { const r = document.documentElement; r.dataset.tira = 'si'; return () => { delete r.dataset.tira } }, [])
  const [y, poner] = useState(0), [cargando, cargar] = useState(false), ini = useRef<number | null>(null)
  // Con dos dedos no se tira de la página: se está acercando un mapa.
  const baja = (e: PointerEvent) => { if (!e.isPrimary) { ini.current = null; poner(0); return } if (e.pointerType !== 'mouse' && scrollY <= 0 && !cargando && !(e.target as Element).closest('svg[role=slider]')) ini.current = e.clientY }
  const mueve = (e: PointerEvent) => { if (ini.current !== null) { const d = e.clientY - ini.current; if (d > 0 && scrollY <= 0) { const z = Math.min(110, d * 0.45); if (z > 62 && y <= 62) tacto('umbral'); poner(z) } else { ini.current = null; poner(0) } } }
  const suelta = () => { if (ini.current === null) return; ini.current = null; if (y > 62) { poner(70); cargar(true); setTimeout(() => { cargar(false); poner(0); al() }, quieto() ? 200 : 1700) } else poner(0) }
  return { y, cargando, eventos: { onPointerDown: baja, onPointerMove: mueve, onPointerUp: suelta, onPointerCancel: suelta } }
}
interface Destino { n: NombreIcono; id: string; t: string }
export function InicioMovil({ titulo, centro, avisos, heroe, destinos, accion, capas, children }: {
  titulo: string; /** Entre el menú y la campana. */ centro: ReactNode
  avisos: { cuantos: number; nombre: string; abrir: () => void }; heroe: ReactNode
  /** Además del inicio. */ destinos: Destino[]; accion: { n: NombreIcono; nombre: string; t: number; hacer: () => void }; capas?: ReactNode; children: ReactNode
}) {
  const c = usarQuieto(), { ponerMenu, avisar } = c, tirar = useTirar(() => { refrescar(); avisar('Al día') }), [baja, bajar] = useState(false), antes = useRef(0)
  useEffect(() => { const f = () => { const y = scrollY; if (Math.abs(y - antes.current) > 8) { bajar(y > antes.current && y > 240); antes.current = y } }; addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f) }, [])
  return (
    <div className="movil" {...tirar.eventos}>
      <Velo />
      <header className="m-barra"><BotonIcono n="menu" nombre="Abrir el menú" onClick={() => ponerMenu(true)} />{centro}<BotonIcono n="campana" nombre={avisos.nombre} aviso={avisos.cuantos} onClick={avisos.abrir} /></header>
      {(tirar.y > 2 || tirar.cargando) && <div className="m-tirar" style={{ translate: `-50% ${tirar.y}px`, opacity: Math.min(1, tirar.y / 40) }}><Carga gira avance={tirar.cargando ? undefined : tirar.y / 110} /></div>}
      <main style={{ translate: `0 ${tirar.y * 0.5}px`, transition: tirar.y && !tirar.cargando ? 'none' : 'translate var(--espacio)' }}>
        <h1 className="oculto">{titulo}</h1>
        {heroe}
        <div className="m-cuerpo">{children}</div>
      </main>
      <nav className={`flota ${baja ? 'corta-b' : ''}`} aria-label="Principal">
        <div className="flota-b"><button type="button" aria-current="page" aria-label="Inicio" onClick={() => scrollTo({ top: 0, behavior: quieto() ? 'auto' : 'smooth' })}><Icono n="inicio" /><span>Inicio</span></button>
          {destinos.map(({ n, id, t }) => <button type="button" key={id} aria-label={t} onClick={() => navega(c, id, t)}><Icono n={n} /><span>{t}</span></button>)}</div>
        <button type="button" className="flota-f" onClick={accion.hacer} aria-label={accion.nombre}><Insignia n={accion.n} de="cuadrado" a="galleta4" t={64} fondo="var(--sol)" tinta="#2B1700" icono={accion.t} /></button></nav>
      {capas}
    </div>
  )
}
