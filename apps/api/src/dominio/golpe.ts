/**
 * Inestabilidad en la red: la tensión salta de una lectura a la siguiente sin que la casa haya cambiado lo que gasta o produce.
 * Si la potencia se movió a la vez, el salto puede ser de la propia casa (un aire que arranca) y no se cuenta. «A la vez» es
 * también la lectura de antes y la de después: el inversor refresca la tensión y la potencia cada una a su ritmo. Puro.
 */
import { calleSegun, vaPorSuCuenta } from './situacion.ts'

/** Todos los umbrales, aquí. Son de partida: solo se ha visto un caso, con lecturas cada 5 s. */
export const GOLPE = {
  /** Lo normal entre dos lecturas es 0,1 V: a partir de esto es un salto. */
  saltoV: 0.8,
  /** Un rato se cuenta si son al menos estos saltos… */
  saltos: 2,
  /** … y el mayor llega a esto. Si después el inversor se suelta de la calle, basta una de las dos cosas. */
  mayorV: 2,
  /** Dos lecturas más separadas que esto no dicen si el cambio fue de golpe. */
  huecoMs: 15_000,
  /** Saltos más juntos que esto son el mismo: la ida y la vuelta. */
  juntosMs: 12_000,
  /** La potencia «cambió a la vez» si se movió más que estos vatios o que esta parte de lo que había, lo que sea más. */
  potenciaW: 300, potenciaParte: 0.1,
  /** Sin saltos este rato, se acabó: el siguiente empieza otro. */
  ratoMs: 10 * 60_000,
  /** Soltarse de la calle hasta este rato después del último salto va unido. */
  soltadoMs: 10 * 60_000,
} as const

type Valores = Readonly<Record<string, number | string>>
/** `hasta`: el último salto. `yaSuelto`: el inversor ya iba por su cuenta, así que no se puede soltar por esto. */
/** Un salto visto que espera a la lectura siguiente, que es la que dice si la potencia se movió con él. */
export interface PorVer { ts: string; v: number; yaSuelto?: boolean }
export interface Rato { desde: string; hasta: string; saltos: number; mayorV: number; yaSuelto?: boolean; soltado?: { ts: string; sinLuz: boolean }; alertaId?: string }

const TENSION = /^red(\.\d+)?\.tension$/
const POTENCIAS = ['carga.potencia', 'red.potencia', 'pv.potencia', 'bateria.potencia']

/** ¿Cambió lo que gasta o produce la casa? Nulo si no se sabe: falta lo que gasta y también lo que pasa por la entrada. */
export function seMovio(antes: Valores, ahora: Valores): boolean | null {
  const par = (k: string) => (typeof antes[k] === 'number' && typeof ahora[k] === 'number' ? [antes[k] as number, ahora[k] as number] as const : null)
  if (!par('carga.potencia') && !par('red.potencia')) return null
  return POTENCIAS.some((k) => { const p = par(k); return !!p && Math.abs(p[1] - p[0]) > Math.max(GOLPE.potenciaW, GOLPE.potenciaParte * Math.max(Math.abs(p[0]), Math.abs(p[1]))) })
}

/**
 * Los voltios que saltó la calle entre dos lecturas seguidas, o nulo si no hubo golpe o no se puede saber. `antes`: solo lo
 * que se leyó hace un momento.
 */
export function saltoEntre(antes: Valores, ahora: Valores): number | null {
  // Que se vaya o vuelva la luz no es un golpe: es un apagón.
  if (calleSegun(antes as Record<string, number | string>) !== true || calleSegun(ahora as Record<string, number | string>) !== true) return null
  // Sin saber si la casa cambió, no se sabe de quién es el salto.
  if (seMovio(antes, ahora) !== false) return null
  const saltos = Object.keys(ahora).filter((k) => TENSION.test(k)).flatMap((k) => {
    const a = antes[k], b = ahora[k]
    return typeof a === 'number' && typeof b === 'number' && a > 0 && b > 0 ? [Math.round(Math.abs(b - a) * 10) / 10] : []
  })
  const mayor = Math.max(0, ...saltos)
  return mayor >= GOLPE.saltoV ? mayor : null
}

/**
 * Lo que la lectura siguiente dice del salto que esperaba: `true`, la casa no se movió y cuenta; `false`, era suyo o ya no se
 * puede saber; nulo, esta lectura no lo dice y sigue esperando. Si se fue la luz o el inversor se soltó, la potencia cambió por eso.
 */
export function seConfirma(p: PorVer, antes: Valores, ahora: Valores, ts: Date): boolean | null {
  const pasado = ts.getTime() - Date.parse(p.ts), v = ahora as Record<string, number | string>
  if (pasado <= GOLPE.soltadoMs && (calleSegun(v) === false || (!p.yaSuelto && vaPorSuCuenta(v) === true))) return true
  if (pasado > GOLPE.huecoMs) return false
  const movio = seMovio(antes, ahora)
  return movio === null ? null : !movio
}

/** El rato con un salto más. Uno de la cola, anterior a lo ya contado, no suma. */
export function conSalto(previo: Rato | null, ts: Date, v: number, yaSuelto: boolean): Rato {
  const desde = previo ? ts.getTime() - Date.parse(previo.hasta) : null
  if (previo && desde !== null && desde < 0) return previo
  if (previo && desde !== null && desde <= GOLPE.ratoMs) {
    return { ...previo, hasta: ts.toISOString(), saltos: previo.saltos + (desde > GOLPE.juntosMs ? 1 : 0), mayorV: Math.max(previo.mayorV, v) }
  }
  return { desde: ts.toISOString(), hasta: ts.toISOString(), saltos: 1, mayorV: v, ...(yaSuelto && { yaSuelto }) }
}

/**
 * Si en esta lectura el inversor se soltó de la calle: `sinLuz`, porque se fue; si no, se soltó habiéndola. Que no haya luz
 * se cree a la segunda lectura seguida. Nulo: sigue puesto o no se sabe.
 */
export function seSolto(antes: Valores, ahora: Valores, rato: Rato): { sinLuz: boolean } | null {
  const a = antes as Record<string, number | string>, b = ahora as Record<string, number | string>
  if (calleSegun(b) === false) return calleSegun(a) === false ? { sinLuz: true } : null
  return !rato.yaSuelto && vaPorSuCuenta(b) === true ? { sinLuz: false } : null
}

/** Un salto solo no se cuenta. */
export function seCuenta(r: Rato): boolean {
  const varios = r.saltos >= GOLPE.saltos, grande = r.mayorV >= GOLPE.mayorV
  return r.soltado ? varios || grande : varios && grande
}
