import type { Perfil } from '@electsun/contratos'
import { type Consulta, Maestro, type OpcionesMaestro, type Rango, type Transporte } from '@electsun/modbus'
import { Aviso } from './consola.ts'

export interface Vedado { funcion: number; desde: number; hasta: number; que: string; familia?: string }
/**
 * Lo que no se pregunta nunca, ni a mano: en los Senergy (WeCo XTS) aquí están la clave del Wi-Fi en texto claro y la red del módulo.
 * Desde 0x3100 solo cuenta para esa familia: ahí mismo tiene un Megarevo sus datos de siempre.
 */
export const VEDADOS: readonly Vedado[] = [
  { funcion: 3, desde: 0x3060, hasta: 0x307f, que: 'el nombre y la clave del Wi-Fi' },
  { funcion: 3, desde: 0x30c0, hasta: 0x30ff, que: 'la red del módulo Wi-Fi' },
  { funcion: 3, desde: 0x3100, hasta: 0x310f, que: 'la red del módulo Wi-Fi', familia: 'senergy' },
]
const deEste = (perfil: Perfil | null, mas: readonly Vedado[]) => [...VEDADOS, ...mas].filter((x) => !x.familia || x.familia === (perfil?.hereda ?? perfil?.id))

export const vedado = (funcion: number, direccion: number, cantidad: number, perfil: Perfil | null, mas: readonly Vedado[] = []): Vedado | undefined =>
  deEste(perfil, mas).find((x) => x.funcion === funcion && direccion <= x.hasta && direccion + cantidad > x.desde)

/** Quita de unos rangos lo que no se pregunta, partiéndolos si hace falta. */
export function sinVedados(rangos: readonly Rango[], perfil: Perfil | null, mas: readonly Vedado[] = []): Rango[] {
  return deEste(perfil, mas).reduce<Rango[]>((rs, x) => rs.flatMap((r) => {
    if (r.funcion !== x.funcion || r.hasta < x.desde || r.desde > x.hasta) return [r]
    return [{ ...r, hasta: x.desde - 1 }, { ...r, desde: x.hasta + 1 }].filter((y) => y.hasta >= y.desde)
  }), [...rangos])
}

/** El Maestro de siempre, que además se niega a preguntar por lo vedado, venga de donde venga la petición. */
export class MaestroLab extends Maestro {
  readonly #perfil: Perfil | null
  readonly #mas: readonly Vedado[]
  /** `mas`: lo que esa orden tampoco pregunta, además de lo de siempre. */
  constructor(t: Transporte, perfil: Perfil | null, o: OpcionesMaestro = {}, mas: readonly Vedado[] = []) { super(t, o); this.#perfil = perfil; this.#mas = mas }
  override leer(c: Consulta): Promise<number[]> {
    const v = vedado(c.funcion, c.direccion, c.cantidad, this.#perfil, this.#mas)
    return v ? Promise.reject(new Aviso(`${c.funcion}:${c.direccion} no se lee: ahí guarda ${v.que}.`)) : super.leer(c)
  }
}
