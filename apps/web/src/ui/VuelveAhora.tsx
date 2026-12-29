import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { usar } from '../contexto'
import { reloj } from '../datos/modelo.ts'
import { muelles } from '../../tokens'

/** En el móvil la raya se queda donde se suelta y toda la página dice lo de esa hora: aquí se ve cuál es, y se vuelve. Mientras se lleva la raya, no sale. */
export function VuelveAhora() {
  const { mirada, mirar } = usar(), [quieta, poner] = useState<number | null>(null)
  useEffect(() => { if (mirada === null) { poner(null); return } const t = setTimeout(() => poner(mirada), 350); return () => clearTimeout(t) }, [mirada])
  return <AnimatePresence>{quieta !== null && quieta === mirada && <motion.button type="button" className="vuelve-a" onClick={() => mirar(null)} aria-label={`${reloj(quieta)}. Volver a ahora`} initial={{ y: 24, opacity: 0, scale: 0.92 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.12 } }} transition={{ type: 'spring', ...muelles.espacio.rapido }}><b>{reloj(quieta)}</b>Volver a ahora</motion.button>}</AnimatePresence>
}
