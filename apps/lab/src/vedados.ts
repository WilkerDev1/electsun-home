import type { Perfil } from '@electsun/contratos'
import { type Consulta, exigirPermitido, LecturaVedada, Maestro, type OpcionesMaestro, type Transporte, type Vedado } from '@electsun/modbus'
import { Aviso } from './consola.ts'

/** El Maestro de siempre, que ya se niega a preguntar por lo vedado: aquí además lo de cada orden, y lo cuenta como un aviso. */
export class MaestroLab extends Maestro {
  readonly #perfil: Perfil | null
  readonly #mas: readonly Vedado[]
  /** `mas`: lo que esa orden tampoco pregunta, además de lo de siempre. */
  constructor(t: Transporte, perfil: Perfil | null, o: OpcionesMaestro = {}, mas: readonly Vedado[] = []) { super(t, o); this.#perfil = perfil; this.#mas = mas }
  override async leer(c: Consulta): Promise<number[]> {
    try {
      exigirPermitido(c, this.#perfil, this.#mas)
      return await super.leer(c)
    } catch (e) { throw e instanceof LecturaVedada ? new Aviso(e.message) : e }
  }
}
