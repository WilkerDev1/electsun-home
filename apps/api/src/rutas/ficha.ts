import { eq } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { sistemas, strings } from '../bd/esquema.ts'
import { ErrorHttp } from '../contexto.ts'
import { diaLocal } from '../dominio/tiempo.ts'
import { cadenas } from '../consultas/cadenas.ts'
import { fichaSistema } from '../consultas/ficha-sistema.ts'
import { fotosDelSistema, historial } from '../consultas/hechos.ts'
import type { Manejadores } from './tipos.ts'

const DATOS = ['calibre', 'tipo', 'conductores', 'proteccionA'] as const

export const fichaRutas: Manejadores<'fichaSistema' | 'historial' | 'fotosSistema' | 'stringsSistema' | 'editarCircuito'> = {
  async fichaSistema({ ctx, u, s }) {
    return fichaSistema(ctx, u, s)
  },
  async historial({ ctx, u, s, consulta }) {
    return historial(ctx, u, s, consulta)
  },
  async fotosSistema({ ctx, u, s, consulta }) {
    return fotosDelSistema(ctx, u, s, consulta)
  },
  async stringsSistema({ ctx, s, consulta }) {
    return cadenas(ctx, s, consulta.periodo, consulta.fecha)
  },
  async editarCircuito({ ctx, u, s, entrada }) {
    return ctx.bd.transaction(async (tx) => {
      // Con la fila tomada: dos anotando a la vez se suman en vez de pisarse.
      const [fila] = await tx.select({ circuito: sistemas.circuito }).from(sistemas).where(eq(sistemas.id, s.id)).for('update')
      const suyos = new Set((await tx.select({ id: strings.id }).from(strings).where(eq(strings.sistemaId, s.id))).map((x) => x.id))
      const clave = (t: { tramo: string; stringId?: string | null }) => `${t.tramo}|${t.stringId ?? ''}`
      const tramos = new Map((fila!.circuito ?? []).filter((t) => t.stringId === null || suyos.has(t.stringId)).map((t) => [clave(t), t]))
      const fecha = diaLocal(ctx.ahora(), s.zonaHoraria)
      for (const t of entrada.tramos) {
        if (t.stringId && !suyos.has(t.stringId)) throw new ErrorHttp(400, 'string_ajeno', 'Ese string no es de este sistema.')
        const antes = tramos.get(clave(t))
        const nuevo: Api.TramoAnotado = {
          tramo: t.tramo, stringId: t.stringId ?? null, calibre: null, tipo: null, conductores: null, proteccionA: null, ...antes,
          ...Object.fromEntries(DATOS.filter((k) => t[k] !== undefined).map((k) => [k, t[k]])),
          anotadoPor: u.nombre, fecha,
        }
        if (antes && DATOS.every((k) => antes[k] === nuevo[k])) continue
        if (DATOS.every((k) => nuevo[k] === null)) tramos.delete(clave(t))
        else tramos.set(clave(t), nuevo)
      }
      const lista = [...tramos.values()]
      await tx.update(sistemas).set({ circuito: lista.length ? lista : null }).where(eq(sistemas.id, s.id))
      return lista
    })
  },
}
