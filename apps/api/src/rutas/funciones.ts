/** Los interruptores de «Funciones en prueba». */
import { eq } from 'drizzle-orm'
import { usuarios } from '../bd/esquema.ts'
import { ErrorHttp } from '../contexto.ts'
import { ajustes, cambiarFunciones } from '../funciones.ts'
import type { Manejadores, Peticion } from './tipos.ts'

/** Los ve y los mueve quien da los accesos: el administrador, no la oficina. */
async function soloQuienManda({ ctx, u }: Pick<Peticion<'ajustesFunciones'>, 'ctx' | 'u'>) {
  const [yo] = await ctx.bd.select({ si: usuarios.daAccesos }).from(usuarios).where(eq(usuarios.id, u.id))
  if (!yo?.si) throw new ErrorHttp(403, 'solo_administrador', 'Las funciones las enciende y apaga un administrador.')
}

export const funcionesRutas: Manejadores<'funciones' | 'ajustesFunciones' | 'cambiarFunciones'> = {
  async funciones({ ctx }) {
    return { apagadas: [...ctx.funciones.apagadas] }
  },
  async ajustesFunciones(p) {
    await soloQuienManda(p)
    return ajustes(p.ctx)
  },
  async cambiarFunciones(p) {
    await soloQuienManda(p)
    await cambiarFunciones(p.ctx, p.u, p.entrada.funciones, p.entrada.encendida)
    return ajustes(p.ctx)
  },
}
