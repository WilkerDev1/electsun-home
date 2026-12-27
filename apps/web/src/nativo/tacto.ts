import { esApp, vibra, type Vibra } from './puente.ts'

/**
 * La vibración, toda por aquí: poca, y siempre porque algo encajó. `paso` al pasar de una barra a otra; `umbral` cuando una hoja se queda en su punto o se
 * tiró bastante; `toque` al elegir en un grupo; `largo` al coger algo; `confirma` y `rechaza` con lo que salió bien o mal. Nunca al desplazar.
 * El teléfono decide si vibra: respeta lo que cada quien tenga puesto en sus ajustes.
 */
const ESPERA: Record<Vibra, number> = { paso: 32, toque: 60, umbral: 120, largo: 120, confirma: 300, rechaza: 300 }, FUERTE: Vibra[] = ['confirma', 'rechaza', 'largo']
let antes: { tipo: Vibra; t: number } | null = null
/** ¿Toca vibrar? Dos seguidas se funden en una, y justo detrás de una de peso no va otra menuda. */
export const cabe = (tipo: Vibra, t: number, a = antes) => !a || (FUERTE.includes(a.tipo) && !FUERTE.includes(tipo) ? t - a.t > 220 : t - a.t > (a.tipo === tipo || !FUERTE.includes(tipo) ? ESPERA[tipo] : 0))
export function tacto(tipo: Vibra) { if (!esApp) return; const t = performance.now(); if (!cabe(tipo, t)) return; antes = { tipo, t }; void vibra(tipo) }
/** Un paso cada vez que cambia lo que hay debajo del dedo. La primera vez no: aún no se ha pasado de nada. */
export function pasos() { let en: unknown = null; return { por: (v: unknown) => { if (en !== null && v !== null && v !== en) tacto('paso'); en = v }, fin: () => { en = null } } }
/** Lo que dice un aviso, para la mano: si algo no se pudo, se nota distinto. */
export const deAviso = (t: string): Vibra => (/^(no |sin |falta|hace falta|solo |ahí no|es[ae] )|no se pud|no existe/i.test(t) ? 'rechaza' : 'confirma')
/** Elegir en un grupo o mover un interruptor, estén donde estén. */
export function sigueTacto() {
  addEventListener('click', (e) => { const n = (e.target as Element | null)?.closest?.('button, [role=switch], [role=tab], [role=radio], input[type=checkbox], input[type=radio]'); if (!n || (n as HTMLButtonElement).disabled) return
    if (n.matches('[aria-pressed], [role=switch], [role=tab], [role=radio], input')) tacto('toque') }, true)
}
