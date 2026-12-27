/** Contar que algo va mal (técnico, oficina y administradores) y leerlo (oficina y administradores). */
import { z, ZodError } from 'zod'
import { Api } from '@electsun/contratos'
import { contarProblema, listaProblemas, marcarProblema } from '../consultas/problemas.ts'
import { ErrorHttp, noExiste } from '../contexto.ts'
import { leerPartes } from '../fotos.ts'
import type { Manejadores } from './tipos.ts'

/** Lo más que ocupa el JSON de uno con todos sus topes llenos, con holgura. */
const CABE = 30_000

function leido(texto: string | undefined): Api.NuevoProblema {
  const mal = (que: string) => new ErrorHttp(400, 'datos_invalidos', que)
  if (!texto || texto.length > CABE) throw mal('datos: falta o no cabe.')
  try { return Api.NuevoProblema.parse(JSON.parse(texto)) } catch (e) {
    throw mal(e instanceof ZodError ? e.issues.map((i) => `${i.path.join('.') || 'datos'}: ${i.message}`).join('; ').slice(0, 500) : 'datos: no es JSON.')
  }
}

export const problemasRutas: Manejadores<'contarProblema' | 'problemas' | 'marcarProblema'> = {
  async contarProblema({ ctx, u, req }) {
    const { datos, textos } = await leerPartes(req)
    return contarProblema(ctx, u, leido(textos.datos), datos)
  },
  async problemas({ ctx, consulta }) {
    return listaProblemas(ctx, consulta)
  },
  async marcarProblema({ ctx, u, entrada, req }) {
    const x = z.uuid().safeParse((req.params as { problema?: string }).problema)
    if (!x.success) throw noExiste()
    return marcarProblema(ctx, u, x.data, entrada.arreglado)
  },
}
