import { randomBytes } from 'node:crypto'
import { and, count, eq, gt, inArray, isNull, lt, ne, sql } from 'drizzle-orm'
import { Api } from '@electsun/contratos'
import { accesos, accesosUsados, alertas, avisosLeidos, preferencias, sesiones, usuarios } from '../bd/esquema.ts'
import { leToca, type Alerta } from '../alertas.ts'
import { marcarVistos } from '../avisos/enviar.ts'
import { sinSesion } from '../consultas/aparatos.ts'
import { comoEsta } from '../consultas/alerta.ts'
import { sistemasDe, type Quien } from '../consultas/sistemas.ts'
import { cifrar, comprobar, huella, limitador } from '../claves.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import type { Manejadores, Peticion } from './tipos.ts'

export const DIAS_SESION = 30
/** De cada cuenta: hasta aquí, y no más claves que estas. */
const PREFERENCIA_BYTES = 8 * 1024, PREFERENCIAS = 50
export const CORREOS_DEMO = { cliente: 'cliente@demo.electsun.test', tecnico: 'tecnico@demo.electsun.test', administrador: 'admin@demo.electsun.test' }

/** Se dice solo a quien sabe la clave o tiene la sesión de demostración: a los demás, como si no existiera. */
const SIN_ACCESO = () => new ErrorHttp(403, 'sin_acceso', 'Tu cuenta ya no tiene acceso. Habla con la oficina.')
export const usuarioApi = (u: { id: string; nombre: string; correo: string; rol: Api.Rol }): Api.Usuario => ({ id: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol })

async function abrirSesion(p: Pick<Peticion<'entrar'>, 'ctx' | 'ponerCookie'>, u: typeof usuarios.$inferSelect): Promise<Api.Sesion> {
  const token = randomBytes(32).toString('base64url')
  const vence = new Date(p.ctx.ahora().getTime() + DIAS_SESION * 86_400_000)
  await p.ctx.bd.delete(sesiones).where(lt(sesiones.vence, p.ctx.ahora()))
  await sinSesion(p.ctx)
  await p.ctx.bd.insert(sesiones).values({ tokenHash: huella(token), usuarioId: u.id, vence })
  await p.ctx.bd.update(usuarios).set({ ultimaEntrada: p.ctx.ahora() }).where(eq(usuarios.id, u.id))
  p.ponerCookie(token)
  return { token, vence: vence.toISOString(), usuario: usuarioApi(u) }
}

/** Cuánto falta va aparte del texto, para que la app lo vaya contando. */
export const DEMASIADOS = (espera: number) => new ErrorHttp(429, 'demasiados_intentos', 'Demasiados intentos. Prueba en unos minutos.', undefined, { espera })
const GASTADO = () => new ErrorHttp(410, 'enlace_vencido', 'Ese enlace ya no sirve. Pide uno nuevo.')

/** Esos avisos, si son todos suyos: con uno ajeno o que no existe no se marca ninguno. */
async function suyasDe(ctx: Ctx, u: Quien, pedidos: string[]): Promise<Alerta[]> {
  const ids = [...new Set(pedidos)], suyos = new Set((await sistemasDe(ctx, u)).map((s) => s.id))
  const filas = await ctx.bd.select().from(alertas).where(inArray(alertas.id, ids))
  if (filas.length !== ids.length || filas.some((a) => !suyos.has(a.sistemaId) || !leToca(a, u.rol, ctx.funciones.apagadas))) throw noExiste()
  return filas
}

export function cuenta(ctx: Ctx): Manejadores<'entrar' | 'entrarDemo' | 'mirarAcceso' | 'usarAcceso' | 'salir' | 'yo' | 'avisosLeidos' | 'ocultarAvisos' | 'preferencias' | 'guardarPreferencia'> {
  const intentos = limitador(5, 15 * 60_000, ctx.ahora)
  const porIp = limitador(30, 15 * 60_000, ctx.ahora)
  // Se compara contra algo aunque el correo no exista, para que tarde lo mismo.
  const senuelo = cifrar(randomBytes(16).toString('hex'))
  return {
    async entrar(p) {
      const correo = p.entrada.correo.toLowerCase()
      const clave = `${p.req.ip}|${correo}`
      if (intentos.agotado(clave) || porIp.agotado(p.req.ip)) throw DEMASIADOS(Math.max(intentos.faltan(clave), porIp.faltan(p.req.ip)))
      // Se anota antes de comprobar: cien a la vez no pueden pasar todos por delante del contador.
      intentos.anotar(clave)
      porIp.anotar(p.req.ip)
      // Si es la base la que no contesta, ese intento no se le cuenta a nadie: la app prueba sola hasta que vuelve.
      const [u] = await p.ctx.bd.select().from(usuarios).where(eq(usuarios.correo, correo)).catch((e: unknown) => { intentos.descontar(clave); porIp.descontar(p.req.ip); throw e })
      if (!(await comprobar(p.entrada.clave, u?.claveHash ?? (await senuelo))) || !u) throw new ErrorHttp(401, 'credenciales', 'Correo o clave incorrectos.')
      intentos.limpiar(clave)
      porIp.descontar(p.req.ip)
      if (u.sinAcceso) throw SIN_ACCESO()
      return abrirSesion(p, u)
    },
    async entrarDemo(p) {
      if (!p.ctx.config.demoAbierta) throw new ErrorHttp(403, 'sin_demo', 'La entrada de demostración está apagada.')
      const [u] = await p.ctx.bd.select().from(usuarios).where(eq(usuarios.correo, CORREOS_DEMO[p.entrada.rol]))
      if (!u) throw new ErrorHttp(404, 'sin_datos', 'Faltan los datos de demostración: ejecuta «sembrar».')
      if (u.sinAcceso) throw SIN_ACCESO()
      return abrirSesion(p, u)
    },
    async mirarAcceso(p) {
      if (porIp.agotado(p.req.ip)) throw DEMASIADOS(porIp.faltan(p.req.ip))
      porIp.anotar(p.req.ip)
      const [a] = await p.ctx.bd.select({ nombre: usuarios.nombre }).from(accesos).innerJoin(usuarios, eq(accesos.usuarioId, usuarios.id))
        .where(and(eq(accesos.huella, huella(p.entrada.codigo)), gt(accesos.vence, p.ctx.ahora()), isNull(usuarios.sinAcceso)))
        .catch((e: unknown) => { porIp.descontar(p.req.ip); throw e })
      if (!a) throw GASTADO()
      porIp.descontar(p.req.ip)
      return a
    },
    async usarAcceso(p) {
      if (porIp.agotado(p.req.ip)) throw DEMASIADOS(porIp.faltan(p.req.ip))
      porIp.anotar(p.req.ip)
      const vale = and(eq(accesos.huella, huella(p.entrada.codigo)), gt(accesos.vence, p.ctx.ahora()))
      if (!(await p.ctx.bd.select().from(accesos).where(vale)).length) throw GASTADO()
      const claveHash = await cifrar(p.entrada.clave)
      const u = await p.ctx.bd.transaction(async (tx) => {
        // Quien lo borra es quien lo usa: de dos a la vez con el mismo enlace, pasa uno.
        const [a] = await tx.delete(accesos).where(vale).returning()
        if (!a) throw GASTADO()
        // Con clave nueva, lo que estuviera abierto se cierra.
        await tx.delete(sesiones).where(eq(sesiones.usuarioId, a.usuarioId))
        await sinSesion({ ...p.ctx, bd: tx })
        const usado = p.ctx.ahora()
        await tx.insert(accesosUsados).values({ usuarioId: a.usuarioId, creadoPor: a.creadoPor, creado: a.creado, usado })
        const [puesta] = await tx.update(usuarios).set({ claveHash, clavePuesta: usado }).where(and(eq(usuarios.id, a.usuarioId), isNull(usuarios.sinAcceso))).returning()
        // Se le quitó el acceso mientras tanto: el enlace ya no sirve y nada de esto queda.
        if (!puesta) throw GASTADO()
        return puesta
      })
      porIp.descontar(p.req.ip)
      intentos.limpiar(`${p.req.ip}|${u.correo}`)
      await p.ctx.vivo.revisar()
      return abrirSesion(p, u)
    },
    async salir(p) {
      await p.ctx.bd.delete(sesiones).where(eq(sesiones.tokenHash, huella(p.token)))
      await sinSesion(p.ctx)
      p.ponerCookie(null)
      await p.ctx.vivo.revisar()
      return null
    },
    async preferencias({ ctx, u }) {
      return Object.fromEntries((await ctx.bd.select().from(preferencias).where(eq(preferencias.usuarioId, u.id))).map((x) => [x.clave, x.valor]))
    },
    async guardarPreferencia({ ctx, u, req, entrada }) {
      const clave = Api.ClavePreferencia.safeParse((req.params as { clave: string }).clave)
      if (!clave.success) throw new ErrorHttp(400, 'datos_invalidos', 'Esa clave no vale: letras, números, punto y guiones, hasta 60.')
      if (Buffer.byteLength(JSON.stringify(entrada)) > PREFERENCIA_BYTES) throw new ErrorHttp(413, 'muy_grande', 'Eso pasa de 8 KB.')
      const [otras] = await ctx.bd.select({ n: count() }).from(preferencias).where(and(eq(preferencias.usuarioId, u.id), ne(preferencias.clave, clave.data)))
      if (Number(otras!.n) >= PREFERENCIAS) throw new ErrorHttp(409, 'demasiadas', 'Ya hay demasiadas preferencias guardadas.')
      const fila = { valor: entrada, puesta: ctx.ahora() }
      await ctx.bd.insert(preferencias).values({ usuarioId: u.id, clave: clave.data, ...fila }).onConflictDoUpdate({ target: [preferencias.usuarioId, preferencias.clave], set: fila })
      return entrada
    },
    async yo(p) {
      return usuarioApi(p.u)
    },
    async avisosLeidos({ ctx, u, token, entrada }) {
      const filas = await suyasDe(ctx, u, entrada.ids), leido = ctx.ahora()
      await ctx.bd.insert(avisosLeidos).values(filas.map((a) => ({ usuarioId: u.id, alertaId: a.id, veces: a.veces, leido })))
        .onConflictDoUpdate({ target: [avisosLeidos.usuarioId, avisosLeidos.alertaId], set: { veces: sql`excluded.veces`, leido } })
      // Visto en la campana es visto: se quita también de los teléfonos.
      await marcarVistos(ctx, u.id, huella(token), { refs: filas.map((a) => a.id) })
      return { marcados: filas.length }
    },
    async ocultarAvisos({ ctx, u, token, entrada }) {
      const filas = await suyasDe(ctx, u, entrada.ids), ids = filas.map((a) => a.id), leido = ctx.ahora()
      // Devolverla no la deja otra vez sin leer.
      if (!entrada.ocultas) await ctx.bd.update(avisosLeidos).set({ oculta: null }).where(and(eq(avisosLeidos.usuarioId, u.id), inArray(avisosLeidos.alertaId, ids)))
      else {
        await ctx.bd.insert(avisosLeidos).values(filas.map((a) => ({ usuarioId: u.id, alertaId: a.id, veces: a.veces, leido, oculta: comoEsta(a) })))
          .onConflictDoUpdate({ target: [avisosLeidos.usuarioId, avisosLeidos.alertaId], set: { veces: sql`excluded.veces`, oculta: sql`excluded.oculta`, leido } })
        await marcarVistos(ctx, u.id, huella(token), { refs: ids })
      }
      return { marcados: filas.length }
    },
  }
}
