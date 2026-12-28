import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { sistemas } from '../bd/esquema.ts'
import { ErrorHttp } from '../contexto.ts'
import { diaLocal } from '../dominio/tiempo.ts'
import { diasEventos, eventosDe, fichaAlerta } from '../consultas/alerta.ts'
import { cadenas } from '../consultas/cadenas.ts'
import { detalleInversor, historiaInversores } from '../consultas/inversores.ts'
import { fichaSistema } from '../consultas/ficha-sistema.ts'
import { fotosDelSistema, historial } from '../consultas/hechos.ts'
import { apuntar, circuitoDe, leerInstalacion, tomarSistema } from '../consultas/instalacion.ts'
import { sitioDe } from '../dominio/instalacion.ts'
import type { Manejadores } from './tipos.ts'

const DATOS = ['calibre', 'tipo', 'conductores', 'proteccionA'] as const

export const fichaRutas: Manejadores<'fichaSistema' | 'historial' | 'fotosSistema' | 'stringsSistema' | 'inversorSistema' | 'historiaInversores' | 'editarCircuito' | 'fichaAlerta' | 'eventos' | 'diasEventos'> = {
  async fichaSistema({ ctx, u, s }) {
    return fichaSistema(ctx, u, s)
  },
  async historial({ ctx, u, s, consulta }) {
    return historial(ctx, u, s, consulta)
  },
  async fichaAlerta({ ctx, u, s, req }) {
    return fichaAlerta(ctx, u, s, (req.params as { alerta: string }).alerta)
  },
  async eventos({ ctx, u, s, consulta }) {
    const largo = Date.parse(consulta.hasta) - Date.parse(consulta.desde)
    if (largo <= 0) throw new ErrorHttp(400, 'rango_invalido', 'El rango termina antes de empezar.')
    if (largo > 400 * 86_400_000) throw new ErrorHttp(400, 'rango_largo', 'Como mucho 400 días.')
    return eventosDe(ctx, u, s, consulta)
  },
  async diasEventos({ ctx, u, s, consulta }) {
    return diasEventos(ctx, u, s, consulta)
  },
  async fotosSistema({ ctx, u, s, consulta }) {
    return fotosDelSistema(ctx, u, s, consulta)
  },
  async stringsSistema({ ctx, s, consulta }) {
    return cadenas(ctx, s, consulta.periodo, consulta.fecha, consulta.inversor)
  },
  async historiaInversores({ ctx, u, s, consulta }) {
    return historiaInversores(ctx, s, u.rol, consulta)
  },
  async inversorSistema({ ctx, u, s, consulta, req }) {
    return detalleInversor(ctx, s, (req.params as { inversor: string }).inversor, u.rol, consulta.fecha)
  },
  async editarCircuito({ ctx, u, s, entrada }) {
    return ctx.bd.transaction(async (bd) => {
      // Con la fila tomada: dos anotando a la vez se suman en vez de pisarse.
      const tx = { ...ctx, bd }, como = await tomarSistema(tx, s.id), r = await leerInstalacion(tx, como), suyos = new Set(r.inst.strings.map((x) => x.id))
      const clave = (t: { tramo: string; stringId?: string | null }) => `${t.tramo}|${t.stringId ?? ''}`, ahora = ctx.ahora()
      const tramos = new Map(circuitoDe(como, r).map((t) => [clave(t), t])), cambios: Api.CambioInstalacion[] = []
      const fecha = diaLocal(ahora, s.zonaHoraria), apunta = (c: Pick<Api.CambioInstalacion, 'que'> & object) => cambios.push({ ...c, id: randomUUID(), cuando: ahora.toISOString() } as Api.CambioInstalacion)
      for (const t of entrada.tramos) {
        if (t.stringId && !suyos.has(t.stringId)) throw new ErrorHttp(400, 'string_ajeno', 'Ese string no es de este sistema.')
        const antes = tramos.get(clave(t))
        const nuevo: Api.TramoAnotado = {
          tramo: t.tramo, stringId: t.stringId ?? null, calibre: null, tipo: null, conductores: null, proteccionA: null, ...antes,
          ...Object.fromEntries(DATOS.filter((k) => t[k] !== undefined).map((k) => [k, t[k]])),
          anotadoPor: u.nombre, fecha,
        }
        const cambia = DATOS.filter((k) => (antes?.[k] ?? null) !== nuevo[k]), sitio = sitioDe(r.base, nuevo)
        if (!cambia.length) continue
        if (DATOS.every((k) => nuevo[k] === null)) tramos.delete(clave(t))
        else tramos.set(clave(t), nuevo)
        // Es el mismo cable y el mismo breaker del dibujo.
        const delCable = Object.fromEntries((['calibre', 'tipo'] as const).filter((k) => cambia.includes(k)).map((k) => [k, nuevo[k]]))
        if (sitio && Object.keys(delCable).length) apunta({ que: 'cable', cable: sitio.cable, datos: delCable } as never)
        if (sitio?.protege && cambia.includes('proteccionA')) apunta({ que: 'pieza', pieza: sitio.protege, datos: { amperios: nuevo.proteccionA } } as never)
      }
      const lista = [...tramos.values()]
      await bd.update(sistemas).set({ circuito: lista.length ? lista : null }).where(eq(sistemas.id, s.id))
      if (cambios.length) await apuntar(tx, como, u, cambios)
      return lista
    })
  },
}
