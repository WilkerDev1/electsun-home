import { useState } from 'react'
import color from '../../marca/app-color.svg'
import noche from '../../marca/app-noche.svg'
import { usarQuieto } from '../contexto'

/** «Tres celdas»: sol, casa y batería forman una «e». Trazos de `marca/app-color.svg`; medidas en `docs/diseno.md`. */
const SOL = 'M78.76 36.15A3 3 0 0 1 76.96 40.85L28.72 51.1A3 3 0 0 1 25.16 47.54A30 30 0 0 1 78.76 36.15Z'
const CASA = 'M24.5 59.54A3 3 0 0 1 26.88 56.6L43.88 52.99A3 3 0 0 1 47.5 55.93V80.42A3 3 0 0 1 43.93 83.36A24 24 0 0 1 24.5 59.8Z'
const BATERIA = 'M52.5 65.8A3 3 0 0 1 55.5 62.8H80.62A3 3 0 0 1 83.5 66.66A24 24 0 0 1 60.5 83.8H55.5A3 3 0 0 1 52.5 80.8Z'

export const LogoDe = ({ tema, alto = 28 }: { tema: 'dia' | 'noche'; alto?: number }) => <img src={tema === 'noche' ? noche : color} alt="Electsun Home" height={alto} style={{ display: 'block' }} />
/** Con el nombre al lado. */
export const Logo = ({ alto }: { alto?: number }) => <LogoDe tema={usarQuieto().tema} alto={alto} />
/** Solo el dibujo. No pide contexto: también sale en las pantallas de fallo. */
export const Emblema = ({ alto = 34 }: { alto?: number }) => <svg className="marca-e" width={alto} height={alto} viewBox="23 23 62 62" role="img" aria-label="Electsun Home"><path fill="#F7A230" d={SOL} /><path className="marca-c" d={CASA} /><path fill="#31B6EF" d={BATERIA} /></svg>

/** Cuándo empezó a moverse la de `index.html`: la de aquí sigue por donde iba en vez de nacer otra vez. */
const inicio = typeof document === 'undefined' ? null : document.querySelector('.marca-v .nivel')?.getAnimations?.()[0]?.startTime ?? null
/** La de `index.html`, mientras se abre la app: nace una vez y después la batería se vacía y se llena. */
export function MarcaViva({ alto = 72 }: { alto?: number }) {
  const [va] = useState(() => typeof inicio === 'number' ? inicio - performance.now() : 0)
  return <svg className="marca-v" width={alto} height={alto} viewBox="23 23 62 62" role="progressbar" aria-label="Cargando" style={{ ['--va' as string]: `${Math.round(va)}ms`, ['--casa-v' as string]: 'var(--marcaCasa)' }}><clipPath id="marca-b"><path d={BATERIA} /></clipPath><path className="sol" fill="#F7A230" d={SOL} /><path className="casa" d={CASA} /><path fill="#31B6EF" opacity=".28" d={BATERIA} /><g clipPath="url(#marca-b)"><path className="nivel" fill="#31B6EF" d="M50 62.8H88V86H50Z" /></g></svg>
}
