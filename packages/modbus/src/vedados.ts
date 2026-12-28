import type { Perfil } from '@electsun/contratos'
import type { Rango } from './volcado.ts'

export interface Vedado { funcion: number; desde: number; hasta: number; que: string; familia?: string }
/** De qué familia es: basta con esto de su perfil. Nulo: aún no se sabe. */
export type Pariente = Pick<Perfil, 'id' | 'hereda'> | null

/**
 * Lo que no se pregunta nunca, ni a mano: en los Senergy (WeCo XTS) aquí están la clave del Wi-Fi en texto claro y la red del módulo.
 * Desde 0x3100 solo cuenta para esa familia: ahí mismo tiene un Megarevo sus datos de siempre.
 */
export const VEDADOS: readonly Vedado[] = [
  { funcion: 3, desde: 0x3060, hasta: 0x307f, que: 'el nombre y la clave del Wi-Fi' },
  { funcion: 3, desde: 0x30c0, hasta: 0x30ff, que: 'la red del módulo Wi-Fi' },
  { funcion: 3, desde: 0x3100, hasta: 0x310f, que: 'la red del módulo Wi-Fi', familia: 'senergy' },
]
const deEste = (perfil: Pariente, mas: readonly Vedado[]) => [...VEDADOS, ...mas].filter((x) => !x.familia || x.familia === (perfil?.hereda ?? perfil?.id))

export class LecturaVedada extends Error {
  override name = 'LecturaVedada'
}

/** Basta con rozarla: una pregunta que empieza fuera y acaba dentro también la trae. */
export const vedado = (funcion: number, direccion: number, cantidad: number, perfil: Pariente, mas: readonly Vedado[] = []): Vedado | undefined =>
  deEste(perfil, mas).find((x) => x.funcion === funcion && direccion <= x.hasta && direccion + cantidad > x.desde)

export function exigirPermitido(c: { funcion: number; direccion: number; cantidad: number }, perfil: Pariente, mas: readonly Vedado[] = []): void {
  const v = vedado(c.funcion, c.direccion, c.cantidad, perfil, mas)
  if (v) throw new LecturaVedada(`${c.funcion}:${c.direccion} no se lee: ahí guarda ${v.que}.`)
}

/** Quita de unos rangos lo que no se pregunta, partiéndolos si hace falta. */
export function sinVedados(rangos: readonly Rango[], perfil: Pariente, mas: readonly Vedado[] = []): Rango[] {
  return deEste(perfil, mas).reduce<Rango[]>((rs, x) => rs.flatMap((r) => {
    if (r.funcion !== x.funcion || r.hasta < x.desde || r.desde > x.hasta) return [r]
    return [{ ...r, hasta: x.desde - 1 }, { ...r, desde: x.hasta + 1 }].filter((y) => y.hasta >= y.desde)
  }), [...rangos])
}
