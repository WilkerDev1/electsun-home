import { randomBytes } from 'node:crypto'
import { eq, lt } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { sesiones, usuarios } from '../bd/esquema.ts'
import { cifrar, comprobar, huella, limitador } from '../claves.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import type { Manejadores, Peticion } from './tipos.ts'

export const DIAS_SESION = 30
export const CORREOS_DEMO = { cliente: 'cliente@demo.electsun.test', tecnico: 'tecnico@demo.electsun.test', administrador: 'admin@demo.electsun.test' }

const usuarioApi = (u: { id: string; nombre: string; correo: string; rol: Api.Rol }): Api.Usuario => ({ id: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol })

async function abrirSesion(p: Pick<Peticion<'entrar'>, 'ctx' | 'ponerCookie'>, u: typeof usuarios.$inferSelect): Promise<Api.Sesion> {
  const token = randomBytes(32).toString('base64url')
  const vence = new Date(p.ctx.ahora().getTime() + DIAS_SESION * 86_400_000)
  await p.ctx.bd.delete(sesiones).where(lt(sesiones.vence, p.ctx.ahora()))
  await p.ctx.bd.insert(sesiones).values({ tokenHash: huella(token), usuarioId: u.id, vence })
  p.ponerCookie(token)
  return { token, vence: vence.toISOString(), usuario: usuarioApi(u) }
}

export function cuenta(ctx: Ctx): Manejadores<'entrar' | 'entrarDemo' | 'salir' | 'yo'> {
  const intentos = limitador(5, 15 * 60_000, ctx.ahora)
  const porIp = limitador(30, 15 * 60_000, ctx.ahora)
  // Se compara contra algo aunque el correo no exista, para que tarde lo mismo.
  const senuelo = cifrar(randomBytes(16).toString('hex'))
  return {
    async entrar(p) {
      const correo = p.entrada.correo.toLowerCase()
      const clave = `${p.req.ip}|${correo}`
      if (intentos.agotado(clave) || porIp.agotado(p.req.ip)) throw new ErrorHttp(429, 'demasiados_intentos', 'Demasiados intentos. Prueba en unos minutos.')
      const [u] = await p.ctx.bd.select().from(usuarios).where(eq(usuarios.correo, correo))
      if (!(await comprobar(p.entrada.clave, u?.claveHash ?? (await senuelo))) || !u) {
        intentos.anotar(clave)
        porIp.anotar(p.req.ip)
        throw new ErrorHttp(401, 'credenciales', 'Correo o clave incorrectos.')
      }
      intentos.limpiar(clave)
      return abrirSesion(p, u)
    },
    async entrarDemo(p) {
      if (!p.ctx.config.modoDemo) throw new ErrorHttp(403, 'sin_demo', 'La entrada de demostración está apagada.')
      const [u] = await p.ctx.bd.select().from(usuarios).where(eq(usuarios.correo, CORREOS_DEMO[p.entrada.rol]))
      if (!u) throw new ErrorHttp(404, 'sin_datos', 'Faltan los datos de demostración: ejecuta «sembrar».')
      return abrirSesion(p, u)
    },
    async salir(p) {
      await p.ctx.bd.delete(sesiones).where(eq(sesiones.tokenHash, huella(p.token)))
      p.ponerCookie(null)
      await p.ctx.vivo.revisar()
      return null
    },
    async yo(p) {
      return usuarioApi(p.u)
    },
  }
}
