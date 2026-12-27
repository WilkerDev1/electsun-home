import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { muelles } from '../tokens'
import { demo, Proveedor, usar } from './contexto'
import { Demo } from './Demo'
import { ponerQuieto, useMedia } from './movimiento'
import { ClienteMovil } from './pantallas/ClienteMovil'
import { ClienteEscritorio } from './pantallas/ClienteEscritorio'
import { Calle } from './pantallas/cliente/Calle'
import { Clima } from './pantallas/cliente/Clima'
import { Energia } from './pantallas/cliente/Energia'
import { Dinero } from './pantallas/cliente/Dinero'
import { Equipos } from './pantallas/cliente/Paginas'
import { CotizacionesC, DocumentosC, FacturasC, GarantiasC, Visitas } from './pantallas/cliente/Papeles'
import { TecnicoMovil } from './pantallas/TecnicoMovil'
import { TecnicoEscritorio } from './pantallas/TecnicoEscritorio'
import { AdminEscritorio } from './pantallas/AdminEscritorio'
import { AdminMovil } from './pantallas/AdminMovil'
import { Cliente } from './pantallas/admin/Cliente'
import { Clientes } from './pantallas/admin/Clientes'
import { Agenda } from './pantallas/admin/Agenda'
import { Ajustes, HojasCuenta } from './pantallas/admin/Cuentas'
import { Cobros, Contratos, Cotizaciones, Rendimiento, Solicitudes, Tecnicos } from './pantallas/admin/Pantallas'
import { SistemasEscritorio } from './pantallas/TecnicoEscritorio'
import { SistemasMovil } from './pantallas/AdminMovil'
import { HojaCotizar } from './pantallas/admin/CotizarHoja'
import { VisitaSuelta } from './pantallas/admin/Suelta'
import { InformeCerrado } from './pantallas/cerrada/Cerrada'
import { SistemaEscritorio } from './pantallas/sistema/Sistema'
import { Alta } from './pantallas/alta/Alta'
import { Taller } from './pantallas/alta/Taller'
import { SistemaMovil } from './pantallas/sistema/SistemaMovil'
import { Vinculo } from './pantallas/vincular/Vincular'
import { Dias } from './pantallas/visita/Dias'
import { Visita } from './pantallas/visita/Visita'
import { Buscador } from './ui/Buscador'
import { MenuMovil, RUTAS } from './ui/Navegacion'

const OFICINA: Record<string, () => React.ReactNode> = { agenda: Agenda, clientes: Clientes, cliente: Cliente, alta: Alta, tecnicos: Tecnicos, solicitudes: Solicitudes, cotizaciones: Cotizaciones, cobros: Cobros, contratos: Contratos, rendimiento: Rendimiento, ajustes: Ajustes }

const CASA: Record<string, () => React.ReactNode> = { energia: Energia, calle: Calle, clima: Clima, equipos: Equipos, dinero: Dinero, visitas: Visitas, cotizaciones: CotizacionesC, facturas: FacturasC, garantias: GarantiasC, documentos: DocumentosC }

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
  const { papel, ancha, aviso, avisar, ver } = usar(), encima = useSobreElPie(!!aviso)
  const ficha = ver.id === 'sistema' && papel !== 'cliente', X = papel === 'cliente' ? CASA[ver.id] : RUTAS[papel].includes(ver.id) ? (ver.id === 'sistemas' ? (ancha ? SistemasEscritorio : SistemasMovil) : ver.id === 'taller' ? Taller : papel === 'tecnico' ? (ver.id === 'agenda' ? Dias : undefined) : OFICINA[ver.id]) : undefined
  const visita = ver.id === 'visita' && papel === 'tecnico'
  return <>
    {visita ? <Visita key={ver.de} /> : ancha ? <>{ficha ? <SistemaEscritorio /> : X ? <X key={ver.id} /> : papel === 'admin' ? <AdminEscritorio /> : papel === 'tecnico' ? <TecnicoEscritorio /> : <ClienteEscritorio />}<Buscador /></> : <>{ficha ? <SistemaMovil /> : X ? <X key={ver.id} /> : papel === 'admin' ? <AdminMovil /> : papel === 'tecnico' ? <TecnicoMovil /> : <ClienteMovil />}<MenuMovil /></>}
    {papel === 'admin' && <><VisitaSuelta /><HojaCotizar /><HojasCuenta /></>}
    <InformeCerrado />
    <Vinculo />
    <div className="avisos" ref={encima} role="status" aria-live="polite"><AnimatePresence>{aviso && <motion.div key={aviso.t} className={`aviso-f ${aviso.deshacer ? 'con' : ''}`} initial={{ y: 40, opacity: 0, scale: 0.9 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.12 } }} transition={{ type: 'spring', ...muelles.espacio.rapido }}>{aviso.t}{aviso.deshacer && <button type="button" onClick={() => { aviso.deshacer!(); avisar(null) }}>Deshacer</button>}</motion.div>}</AnimatePresence></div>
    {demo && <Demo />}
  </>
}
export function App() {
  const ancha = useMedia('(min-width: 1120px)')
  useEffect(() => ponerQuieto(new URLSearchParams(location.search).get('quieto') === '1'), [])
  return <Proveedor ancha={ancha}><Pantalla /></Proveedor>
}
