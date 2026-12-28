/** La misma puerta que `src/datos/propias.ts`. */
import type * as Real from '../../../datos/propias.ts'
import { parametrosDe } from './parametros.ts'
import { vistaEnergia } from './secciones.ts'
import { hoyDe } from './sistemas.ts'

export type { MedidaP } from '../../../datos/propias.ts'
const CLAVE: Record<string, string> = { pv: 'pv.potencia', casa: 'carga.potencia', bat: 'bateria.potencia', calle: 'red.potencia', soc: 'bateria.soc', vbat: 'bateria.tension', abat: 'bateria.corriente', tbat: 'bateria.temperatura', vca: 'red.tension', hz: 'red.frecuencia', tinv: 'inversor.temperatura', tdis: 'inversor.disipador.temperatura' }
const EN_KWH = { pv: 'sol', casa: 'casa', bat: 'bateria', calle: 'red' } as const
export const medidasDe = ((s: never, estado: never) => parametrosDe(s, estado).flatMap((p) => { const q = /^([av])(\d+)$/.exec(p.id), clave = q ? `pv.${+q[2]! + 1}.${q[1] === 'a' ? 'corriente' : 'tension'}` : CLAVE[p.id]; return clave ? [{ ...p, clave, energiaDe: EN_KWH[p.id as 'pv'] ?? null }] : [] })) as unknown as typeof Real.medidasDe
export const mejorDia = ((s: never) => vistaEnergia(s, hoyDe(s, 'normal', 11.6), 11.6, 'normal', 'dia', 0).record) as typeof Real.mejorDia
