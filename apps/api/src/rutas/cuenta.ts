import { randomBytes } from 'node:crypto'
import { and, eq, gt, inArray, lt, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { accesos, accesosUsados, alertas, avisosLeidos, sesiones, usuarios } from '../bd/esquema.ts'
import { leToca } from '../alertas.ts'
import { sistemasDe } from '../consultas/sistemas.ts'
import { cifrar, comprobar, huella, limitador } from '../claves.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import type { Manejadores, Peticion } from './tipos.ts'

export const DIAS_SESION = 30
export const CORREOS_DEMO = { cliente: 'cliente@demo.electsun.test', tecnico: 'tecnico@demo.electsun.test', administrador: 'admin@demo.electsun.test' }

const usuarioApi = (u: { id: string; nombre: string; correo: string; rol: Api.Rol }): Api.Usuario => ({ id: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol })

async function abrirSesion(p: Pick<Peticion<'entrar'>, 'ctx' | 'ponerCookie'>, u: typeof usuarios.$inferSelect): Promise<Api.Sesion> {
  const token = randomBytes(32).toString('base64url')
  const vence = new Date(p.ctx.ahora().getTime() + DIAS_SESION * 86_400_000)
  await p.ctx.bd.delete(sesiones).where(lt(sesiones.vence, p.ctx.ahora()))
  await p.ctx.bd.insert(sesiones).values({ tokenHash: huella(token), usuarioId: u.id, vence })
  await p.ctx.bd.update(usuarios).set({ ultimaEntrada: p.ctx.ahora() }).where(eq(usuarios.id, u.id))
  p.ponerCookie(token)
  return { token, vence: vence.toISOString(), usuario: usuarioApi(u) }
}

export function cuenta(ctx: Ctx): Manejadores<'entrar' | 'entrarDemo' | 'usarAcceso' | 'salir' | 'yo' | 'avisosLeidos'> {
  const intentos = limitador(5, 15 * 60_000, ctx.ahora)
  const porIp = limitador(30, 15 * 60_000, ctx.ahora)
  // Se compara contra algo aunque el correo no exista, para que tarde lo mismo.
  const senuelo = cifrar(randomBytes(16).toString('hex'))
  return {
    async entrar(p) {
      const correo = p.entrada.correo.toLowerCase()
      const clave = `${p.req.ip}|${correo}`
      if (intentos.agotado(clave) || porIp.agotado(p.req.ip)) throw new ErrorHttp(429, 'demasiados_intentos', 'Demasiados intentos. Prueba en unos minutos.')
      // Se anota antes de comprobar: cien a la vez no pueden pasar todos por delante del contador.
      intentos.anotar(clave)
      porIp.anotar(p.req.ip)
      const [u] = await p.ctx.bd.select().from(usuarios).where(eq(usuarios.correo, correo))
      if (!(await comprobar(p.entrada.clave, u?.claveHash ?? (await senuelo))) || !u) throw new ErrorHttp(401, 'credenciales', 'Correo o clave incorrectos.')
      intentos.limpiar(clave)
      porIp.descontar(p.req.ip)
      return abrirSesion(p, u)
    },
    async entrarDemo(p) {
      if (!p.ctx.config.modoDemo) throw new ErrorHttp(403, 'sin_demo', 'La entrada de demostración está apagada.')
      const [u] = await p.ctx.bd.select().from(usuarios).where(eq(usuarios.correo, CORREOS_DEMO[p.entrada.rol]))
      if (!u) throw new ErrorHttp(404, 'sin_datos', 'Faltan los datos de demostración: ejecuta «sembrar».')
      return abrirSesion(p, u)
    },
    async usarAcceso(p) {
      if (porIp.agotado(p.req.ip)) throw new ErrorHttp(429, 'demasiados_intentos', 'Demasiados intentos. Prueba en unos minutos.')
      porIp.anotar(p.req.ip)
      const vale = and(eq(accesos.huella, huella(p.entrada.codigo)), gt(accesos.vence, p.ctx.ahora()))
      const gastado = () => new ErrorHttp(410, 'enlace_vencido', 'Ese enlace ya no sirve. Pide uno nuevo.')
      if (!(await p.ctx.bd.select().from(accesos).where(vale)).length) throw gastado()
      const claveHash = await cifrar(p.entrada.clave)
      const u = await p.ctx.bd.transaction(async (tx) => {
        // Quien lo borra es quien lo usa: de dos a la vez con el mismo enlace, pasa uno.
        const [a] = await tx.delete(accesos).where(vale).returning()
        if (!a) throw gastado()
        // Con clave nueva, lo que estuviera abierto se cierra.
        await tx.delete(sesiones).where(eq(sesiones.usuarioId, a.usuarioId))
        const usado = p.ctx.ahora()
        await tx.insert(accesosUsados).values({ usuarioId: a.usuarioId, creadoPor: a.creadoPor, creado: a.creado, usado })
        return (await tx.update(usuarios).set({ claveHash, clavePuesta: usado }).where(eq(usuarios.id, a.usuarioId)).returning())[0]!
      })
      porIp.descontar(p.req.ip)
      intentos.limpiar(`${p.req.ip}|${u.correo}`)
      await p.ctx.vivo.revisar()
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
    async avisosLeidos({ ctx, u, entrada }) {
      const ids = [...new Set(entrada.ids)]
      const suyos = new Set((await sistemasDe(ctx, u)).map((s) => s.id))
      const filas = await ctx.bd.select({ id: alertas.id, sistemaId: alertas.sistemaId, codigo: alertas.codigo, veces: alertas.veces }).from(alertas).where(inArray(alertas.id, ids))
      // Uno ajeno o que no existe y no se marca ninguno.
      if (filas.length !== ids.length || filas.some((a) => !suyos.has(a.sistemaId) || !leToca(a, u.rol))) throw noExiste()
      const leido = ctx.ahora()
      await ctx.bd.insert(avisosLeidos).values(filas.map((a) => ({ usuarioId: u.id, alertaId: a.id, veces: a.veces, leido })))
        .onConflictDoUpdate({ target: [avisosLeidos.usuarioId, avisosLeidos.alertaId], set: { veces: sql`excluded.veces`, leido } })
      return { marcados: filas.length }
    },
  }
}
