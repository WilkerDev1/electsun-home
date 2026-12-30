import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { muelles } from '../tokens'
import { demo, Proveedor, usarQuieto } from './contexto'
import { sinSistemas } from './datos/flota.ts'
import { esApp } from './nativo/puente.ts'
import { Enlaces } from './pantallas/Enlaces.tsx'
import { SinCasa } from './pantallas/PrimerPaso'
import { Demo } from './Demo'
import { ponerQuieto, useMedia } from './movimiento'
import { ClienteMovil } from './pantallas/ClienteMovil'
import { ClienteEscritorio } from './pantallas/ClienteEscritorio'
import { TecnicoMovil } from './pantallas/TecnicoMovil'
import { TecnicoEscritorio } from './pantallas/TecnicoEscritorio'
import { AdminEscritorio } from './pantallas/AdminEscritorio'
import { AdminMovil } from './pantallas/AdminMovil'
import { HojasCuenta } from './pantallas/admin/Cuentas'
import { pantallaDe } from './pantallas/mapa'
import { HojaCotizar } from './pantallas/admin/CotizarHoja'
import { VisitaSuelta } from './pantallas/admin/Suelta'
import { HojaAlerta } from './pantallas/alerta/Hoja'
import { InformeCerrado } from './pantallas/cerrada/Cerrada'
import { SistemaEscritorio } from './pantallas/sistema/Sistema'
import { SistemaMovil } from './pantallas/sistema/SistemaMovil'
import { EmparejaReloj } from './pantallas/relojes/Relojes'
import { Vinculo } from './pantallas/vincular/Vincular'
import { Visita } from './pantallas/visita/Visita'
import { VuelveAhora } from './ui/VuelveAhora'
import { Buscador } from './ui/Buscador'
import { MenuMovil } from './ui/Navegacion'

/** Con un lateral abierto, el aviso va encima de su fila de acción: nunca la tapa. Con una hoja de abajo va arriba: a media hoja también hay botones. */
function useSobreElPie(hay: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const n = ref.current; if (!hay || !n) return
    const mide = () => {
      const hoja = [...document.querySelectorAll('[role=dialog]:not(.fija)')].at(-1)?.classList.contains('capa-abajo')
      n.style.top = hoja ? 'max(8px, env(safe-area-inset-top))' : ''
      if (hoja) { n.style.bottom = 'auto'; return }
      const p = [...document.querySelectorAll('[role=dialog]:not(.fija) :is(.vi-hb, .ad-acc, .ad-h-b)')].at(-1)?.getBoundingClientRect(); n.style.bottom = p?.height ? `${Math.min(innerHeight - 90, Math.max(96, innerHeight - p.top + 12))}px` : '' }
    mide(); const t = setInterval(mide, 150); return () => clearInterval(t)
  }, [hay])
  return ref
}
function Pantalla() {
  const { papel, ancha, aviso, avisar, ver } = usarQuieto(), encima = useSobreElPie(!!aviso)
  const ficha = ver.id === 'sistema' && papel !== 'cliente', X = pantallaDe(papel, ver.id, ancha)
  // Sin casa anotada no hay nada que enseñar: todo, hasta los papeles, va por sistema.
  const sinCasa = papel === 'cliente' && sinSistemas() && ver.id !== 'ajustes'
  const visita = ver.id === 'visita' && papel === 'tecnico'
  return <>
    {visita ? <Visita key={ver.de} /> : sinCasa ? <><SinCasa />{ancha ? <Buscador /> : <MenuMovil />}</> : ancha ? <>{ficha ? <SistemaEscritorio /> : X ? <X key={ver.id} /> : papel === 'admin' ? <AdminEscritorio /> : papel === 'tecnico' ? <TecnicoEscritorio /> : <ClienteEscritorio />}<Buscador /></> : <>{ficha ? <SistemaMovil /> : X ? <X key={ver.id} /> : papel === 'admin' ? <AdminMovil /> : papel === 'tecnico' ? <TecnicoMovil /> : <ClienteMovil />}<MenuMovil /></>}
    {papel === 'admin' && <><VisitaSuelta /><HojaCotizar /><HojasCuenta /></>}
    <InformeCerrado />
    <HojaAlerta />
    <Vinculo />
    <EmparejaReloj />
    {esApp && <Enlaces />}
    <div className="avisos" ref={encima} role="status" aria-live="polite"><AnimatePresence>{aviso && <motion.div key={aviso.t} className={`aviso-f ${aviso.deshacer ? 'con' : ''}`} initial={{ y: 40, opacity: 0, scale: 0.9 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.12 } }} transition={{ type: 'spring', ...muelles.espacio.rapido }}>{aviso.t}{aviso.deshacer && <button type="button" onClick={() => { aviso.deshacer!(); avisar(null) }}>{aviso.boton ?? 'Deshacer'}</button>}</motion.div>}</AnimatePresence></div>
    {!ancha && !visita && <VuelveAhora />}
    {demo && <Demo />}
  </>
}
export function App() {
  const ancha = useMedia('(min-width: 1120px)')
  useEffect(() => ponerQuieto(new URLSearchParams(location.search).get('quieto') === '1'), [])
  return <Proveedor ancha={ancha}><Pantalla /></Proveedor>
}
