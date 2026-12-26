import { AnimatePresence, motion } from 'motion/react'
import { useEffect } from 'react'
import { muelles } from '../../tokens'
import { demo, Proveedor, usar } from './contexto'
import { Demo } from './Demo'
import { ponerQuieto, useMedia } from './movimiento'
import { ClienteMovil } from './pantallas/ClienteMovil'
import { ClienteEscritorio } from './pantallas/ClienteEscritorio'
import { TecnicoMovil } from './pantallas/TecnicoMovil'
import { TecnicoEscritorio } from './pantallas/TecnicoEscritorio'
import { SistemaEscritorio } from './pantallas/sistema/Sistema'
import { SistemaMovil } from './pantallas/sistema/SistemaMovil'
import { Buscador } from './ui/Buscador'
import { MenuMovil } from './ui/Navegacion'

function Pantalla() {
  const { papel, ancha, aviso, ver } = usar()
  const ficha = ver.id === 'sistema' && papel !== 'cliente'
  return <>
    {ancha ? <>{ficha ? <SistemaEscritorio /> : papel !== 'cliente' ? <TecnicoEscritorio /> : <ClienteEscritorio />}<Buscador /></> : <>{ficha ? <SistemaMovil /> : papel !== 'cliente' ? <TecnicoMovil /> : <ClienteMovil />}<MenuMovil /></>}
    <div className="avisos" role="status" aria-live="polite"><AnimatePresence>{aviso && <motion.div key={aviso} className="aviso-f" initial={{ y: 40, opacity: 0, scale: 0.9 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.12 } }} transition={{ type: 'spring', ...muelles.espacio.rapido }}>{aviso}</motion.div>}</AnimatePresence></div>
    {demo && <Demo />}
  </>
}
export function App() {
  const ancha = useMedia('(min-width: 1120px)')
  useEffect(() => ponerQuieto(new URLSearchParams(location.search).get('quieto') === '1'), [])
  return <Proveedor ancha={ancha}><Pantalla /></Proveedor>
}
