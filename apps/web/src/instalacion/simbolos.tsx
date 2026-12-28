import type { ReactNode } from 'react'
import type { Clase, Pieza } from './motor.ts'

/** Símbolos de esquema eléctrico (IEC 60617), en una caja de 100 × 100 centrada en 0. */
const SIM: Record<string, ReactNode> = {
  inversor: <><rect x="-46" y="-46" width="92" height="92" rx="6" className="sf" /><path d="M-46 46 46-46" /><path d="M-32-24h26M-32-14h26" /><path d="M6 24c5-11 10-11 14 0s9 11 14 0" /></>,
  bateria: <><path d="M0-50v26M0 24v26" /><path d="M-32-24h64M-32 8h64" strokeWidth="3" /><path d="M-16-8h32M-16 24h32" strokeWidth="7" /><path d="M24-40h12m-6-6v12" /></>,
  tablero: <><rect x="-46" y="-46" width="92" height="92" rx="6" strokeDasharray="8 6" className="sf" /><path d="M-20-46v24l16 26M-20 8v38" /><path d="m-26-28 12 12m0-12-12 12" /><path d="M22-46v18" /><rect x="13" y="-28" width="18" height="34" className="sf" /><path d="M22 6v14M10 20h24M14 26h16M18 32h8" /></>,
  medidor: <><circle r="42" className="sf" /><path d="M-42-12h84" /><text y="18" textAnchor="middle" fontSize="30" fontWeight="600" stroke="none">kWh</text><path d="m-9-34-9 6 9 6m18-12 9 6-9 6M-18-28h36" strokeWidth="2.200" /></>,
  poste: <><circle cy="-20" r="25" className="sf" /><circle cy="16" r="25" fill="none" /><path d="M0-45v-12M0 41v12" /></>,
  casa: <><path d="M-34 38V-8L0-38l34 30v46Z" className="sf" /><path d="M0-12v32m-10-11L0 20 10 9" /></>,
  generador: <><circle r="42" className="sf" /><text y="6" textAnchor="middle" fontSize="38" fontWeight="600" stroke="none">G</text><path d="M-16 20c5-9 10-9 16 0s11 9 16 0" /></>,
  link: <><rect x="-44" y="-20" width="88" height="52" rx="6" className="sf" /><path d="M-22-20v-14m-10-6a14 14 0 0 1 20 0m-26-8a23 23 0 0 1 32 0" /><path d="M-28 16h12l6-14 12 24 6-10h20" /></>,
}
/** Los de lo que va en un cable, en 24 × 24. Los demás son los del plano, en 100 × 100 centrados en 0. */
const CHICOS: Partial<Record<Clase, ReactNode>> = {
  breaker: <><path d="M12 2v5.500M12 22v-6L6.800 8.200" /><path d="m10.200 4.200 3.600 3.600m0-3.600-3.600 3.600" /></>,
  fusible: <><rect x="8" y="6.500" width="8" height="11" rx="1.500" /><path d="M12 2v20" /></>,
  seccionador: <><path d="M12 2v5M8.800 7h6.400M12 22v-5.500L6.500 8.800" /></>,
  pinza: <><path d="M12 2v20" /><circle cx="12" cy="12" r="5.200" /><path d="M17.200 12H22" /></>,
  protector: <><path d="M12 2v3.500M12 16v2.500M8 18.500h8M10 21.300h4" /><rect x="8" y="5.500" width="8" height="10.500" rx="1.500" /><path d="M12 8v5m-2-2 2 2 2-2" /></>,
  tierra: <path d="M12 3v9M5 12h14M8 16h8M10.500 20h3" />,
  bypass: <><path d="M3 6.500h5M3 17.500h5M8 17.500 16 12M16 12h5" /><circle cx="8" cy="6.500" r="1.200" fill="currentColor" /><circle cx="8" cy="17.500" r="1.200" fill="currentColor" /></>,
  transferencia: <><path d="M3 6.500h5M3 17.500h5M8 6.500 16 12M16 12h5" /><circle cx="8" cy="6.500" r="1.200" fill="currentColor" /><circle cx="8" cy="17.500" r="1.200" fill="currentColor" /><path d="M11.500 16.500a5 5 0 0 0 2.500-2" /></>,
  transformador: <><circle cx="12" cy="8.500" r="5" /><circle cx="12" cy="15.500" r="5" /></>,
}
const GRANDES: Partial<Record<Clase, string>> = { calle: 'poste', medidor: 'medidor', tablero: 'tablero', bateria: 'bateria', inversor: 'inversor', monitoreo: 'link', carga: 'casa', generador: 'generador' }
/** Un circuito de la casa, como un aire: no es la casa. */
const CIRCUITO = <path d="M9 2.500v5M15 2.500v5M6 7.500h12v3.500a6 6 0 0 1-12 0zM12 17v4.500" />
export const Simbolo = ({ clase, de, t = 20 }: { clase: Clase; de?: Pieza; t?: number }) => GRANDES[clase] && !(clase === 'carga' && de && !de.resto)
  ? <svg viewBox="-54 -54 108 108" width={t} height={t} fill="none" stroke="currentColor" strokeWidth={Math.max(2.4, 170 / t)} strokeLinecap="round" strokeLinejoin="round" className="simb" aria-hidden>{SIM[GRANDES[clase]!]}</svg>
  : <svg viewBox="0 0 24 24" width={t} height={t} fill="none" stroke="currentColor" strokeWidth={clase === 'carga' ? Math.min(1.9, 40 / t) : 1.9} strokeLinecap="round" strokeLinejoin="round" className="simb" aria-hidden>{clase === 'carga' ? CIRCUITO : CHICOS[clase] ?? <circle cx="12" cy="12" r="6" />}</svg>
/** Un panel en el plano. */
export const SimboloPanel = ({ w, h }: { w: number; h: number }) => <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} fill="none" stroke="currentColor" strokeWidth="1.600" strokeLinejoin="round" aria-hidden><rect x="1" y="1" width={w - 2} height={h - 2} rx="1.500" /><path d={`M1 1l${w / 2 - 1} ${h * 0.4} ${w / 2 - 1} ${-h * 0.4}`} /></svg>
export const NOMBRE_CLASE: Record<Clase, string> = { calle: 'Red eléctrica', medidor: 'Medidor', pinza: 'Pinza', transferencia: 'Transferencia', bypass: 'Bypass', generador: 'Generador', transformador: 'Transformador', tablero: 'Tablero', breaker: 'Breaker', fusible: 'Fusible', seccionador: 'Seccionador', protector: 'Protector de sobretensión', tierra: 'Tierra', panel: 'Paneles', bateria: 'Batería', inversor: 'Inversor', monitoreo: 'Monitoreo', carga: 'Consumo' }
