/** Las cuentas del equipo. Todas son solo de la oficina: lo dice `RUTAS` y lo comprueba el servidor antes de llegar aquí. */
import { z } from 'zod'
import { activarCuenta, crearCuenta, cuentasEquipo, editarCuenta, enlaceDeCuenta, pendienteDeCuenta } from '../consultas/personal.ts'
import { noExiste } from '../contexto.ts'
import type { Manejadores, Peticion } from './tipos.ts'

function cual(p: Pick<Peticion<'accesoCuenta'>, 'req'>): string {
  const x = z.uuid().safeParse((p.req.params as { cuenta?: string }).cuenta)
  if (!x.success) throw noExiste()
  return x.data
}

export const personalRutas: Manejadores<'cuentas' | 'crearCuenta' | 'editarCuenta' | 'accesoCuenta' | 'pendienteDeCuenta' | 'activarCuenta'> = {
  async cuentas({ ctx }) {
    return cuentasEquipo(ctx)
  },
  async crearCuenta({ ctx, u, entrada }) {
    return crearCuenta(ctx, u, entrada)
  },
  async editarCuenta(p) {
    return editarCuenta(p.ctx, p.u, cual(p), p.entrada)
  },
  async accesoCuenta(p) {
    return enlaceDeCuenta(p.ctx, p.u, cual(p))
  },
  async pendienteDeCuenta(p) {
    return pendienteDeCuenta(p.ctx, cual(p))
  },
  async activarCuenta(p) {
    return activarCuenta(p.ctx, p.u, cual(p), p.entrada.activo)
  },
}
