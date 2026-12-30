/** Vincular un reloj, verlo y quitarlo. Cómo entra y qué es su sesión, en `consultas/relojes.ts`. */
import { z } from 'zod'
import { mirarReloj, pedirReloj, quitarReloj, recogerReloj, relojesDe, vincularReloj } from '../consultas/relojes.ts'
import { limitador } from '../claves.ts'
import { noExiste, type Ctx } from '../contexto.ts'
import { DEMASIADOS, usuarioApi } from './cuenta.ts'
import type { Manejadores, Peticion } from './tipos.ts'

export function relojesRutas(ctx: Ctx): Manejadores<'pedirReloj' | 'recogerReloj' | 'misRelojes' | 'mirarReloj' | 'vincularReloj' | 'quitarReloj'> {
  // Un reloj en su pantalla de código pide uno cada 10 minutos.
  const piden = limitador(20, 10 * 60_000, ctx.ahora)
  // Y pregunta cada 3 segundos: caben varios detrás de la misma dirección.
  const preguntan = limitador(150, 60_000, ctx.ahora)
  const fallos = limitador(10, 15 * 60_000, ctx.ahora)
  const fallosIp = limitador(30, 15 * 60_000, ctx.ahora)

  const contar = (l: ReturnType<typeof limitador>, clave: string) => {
    if (l.agotado(clave)) throw DEMASIADOS(l.faltan(clave))
    l.anotar(clave)
  }
  /** Probar códigos gasta cupo de la cuenta y de la dirección; acertar, no. */
  async function probando<T>(p: Peticion<'mirarReloj' | 'vincularReloj'>, hacer: () => Promise<T>): Promise<T> {
    const cuenta = p.u.id, ip = p.req.ip
    if (fallos.agotado(cuenta) || fallosIp.agotado(ip)) throw DEMASIADOS(Math.max(fallos.faltan(cuenta), fallosIp.faltan(ip)))
    // Se anota antes de mirar: cien a la vez no pasan todos por delante del contador.
    fallos.anotar(cuenta)
    fallosIp.anotar(ip)
    const r = await hacer()
    fallos.descontar(cuenta)
    fallosIp.descontar(ip)
    return r
  }

  return {
    async pedirReloj(p) {
      contar(piden, p.req.ip)
      return pedirReloj(p.ctx, p.entrada.nombre)
    },
    async recogerReloj(p) {
      contar(preguntan, p.req.ip)
      const s = await recogerReloj(p.ctx, p.entrada.secreto)
      return s ? { estado: 'listo', sesion: { token: s.token, vence: s.vence.toISOString(), usuario: usuarioApi(s.usuario) } } : { estado: 'espera' }
    },
    misRelojes: ({ ctx, u }) => relojesDe(ctx, u.id),
    mirarReloj: (p) => probando(p, () => mirarReloj(p.ctx, p.entrada.codigo)),
    vincularReloj: (p) => probando(p, () => vincularReloj(p.ctx, p.u.id, p.token, p.entrada.codigo)),
    async quitarReloj({ ctx, u, req }) {
      const id = z.uuid().safeParse((req.params as { reloj: string }).reloj)
      if (!id.success || !(await quitarReloj(ctx, u.id, id.data))) throw noExiste()
      await ctx.vivo.revisar()
      return null
    },
  }
}
