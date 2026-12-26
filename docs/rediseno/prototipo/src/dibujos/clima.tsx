import { useId } from 'react'
import type { Cielo } from '../datos/sistemas.ts'
import { trazo } from '../formas'
/** Clima dibujado con las formas del sistema: el sol es la galleta de doce puntas; la nube, la forma «nube». */
const SOL = trazo('galleta12', 'galleta12', 0, 26), NUBE = trazo('nube', 'nube', 0, 38)
export function Clima({ c, t = 64 }: { c: Cielo; t?: number }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const conSol = c === 'despejado' || c === 'parcial', gris = c === 'lluvia' || c === 'tormenta'
  return (
    <svg width={t} height={t} viewBox="0 0 100 100" aria-hidden style={{ flex: 'none', overflow: 'visible' }}>
      <defs>
        <linearGradient id={id + 's'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFC55C" /><stop offset="1" stopColor="#F28A1C" /></linearGradient>
        <linearGradient id={id + 'n'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={gris ? '#A9BBD3' : '#FFFFFF'} /><stop offset="1" stopColor={gris ? '#7089AC' : '#C6D9EE'} /></linearGradient>
      </defs>
      {conSol && <g transform={c === 'despejado' ? 'translate(50 50) scale(1.250)' : 'translate(64 36)'}><path d={SOL} fill={`url(#${id}s)`} className="gira" /></g>}
      {c === 'noche' && <><path d="M66 58A25 25 0 1 1 44 24a20 20 0 0 0 22 34Z" fill="#C9DCFA" /><g fill="#C9DCFA"><circle cx="72" cy="30" r="2.400" /><circle cx="82" cy="44" r="1.600" /><circle cx="64" cy="18" r="1.400" /></g></>}
      {c !== 'despejado' && c !== 'noche' && <g className="deriva"><g transform={c === 'parcial' ? 'translate(42 62)' : 'translate(50 44) scale(1.120)'}><path d={NUBE} fill={`url(#${id}n)`} /></g></g>}
      {c === 'lluvia' && <g stroke="#31B6EF" strokeWidth="5" strokeLinecap="round" className="llueve"><path d="M34 72l-4 11" /><path d="M51 74l-4 11" /><path d="M68 72l-4 11" /></g>}
      {c === 'tormenta' && <path d="M54 62 40 82h11l-4 14 17-21H52l6-13Z" fill="#F7A230" />}
    </svg>
  )
}
