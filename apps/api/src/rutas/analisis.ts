/** Clima, pronóstico, rendimiento, ahorro, batería, la calle, series, fichas de equipo y la flota; y la tarifa y el costo. */
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { sistemas } from '../bd/esquema.ts'
import { ahorro, bateria, calle, dineroActual, rendimiento } from '../consultas/analisis.ts'
import { apuntar, tomarSistema } from '../consultas/instalacion.ts'
import { fichaEquipo } from '../consultas/ficha.ts'
import { rolDelDinero } from '../consultas/sistemas.ts'
import { flota } from '../consultas/flota.ts'
import { rendimientoFlota } from '../consultas/rendimiento-flota.ts'
import { energiaTotal, hitosEmpresa } from '../consultas/total.ts'
import { clima, pronostico } from '../consultas/pronostico.ts'
import { calor, detalle, relojCasa, series } from '../consultas/series.ts'
import { ErrorHttp } from '../contexto.ts'
import { anotarTarifa } from '../dominio/tarifa.ts'
import { elegibles, TARIFAS } from '../dominio/tarifas.ts'
import { diaLocal } from '../dominio/tiempo.ts'
import type { Manejadores } from './tipos.ts'

export const analisisRutas: Manejadores<
  'clima' | 'pronostico' | 'rendimiento' | 'ahorro' | 'bateria' | 'calle' | 'calor' | 'relojCasa' | 'series' | 'detalleSeries' | 'equipo' | 'flota' | 'rendimientoFlota' | 'energiaTotal' | 'hitosEmpresa' | 'editarDinero'
> = {
  async clima({ ctx, s }) {
    return clima(ctx, s)
  },
  async pronostico({ ctx, s }) {
    return pronostico(ctx, s)
  },
  async rendimiento({ ctx, s, consulta }) {
    return rendimiento(ctx, s, consulta.periodo, consulta.fecha, consulta.corridos)
  },
  async ahorro({ ctx, u, s, consulta }) {
    return ahorro(ctx, s, rolDelDinero(u), consulta.periodo, consulta.fecha, consulta.corridos)
  },
  async bateria({ ctx, s, consulta }) {
    return bateria(ctx, s, consulta.periodo, consulta.fecha, consulta.corridos)
  },
  async calle({ ctx, s, consulta }) {
    return calle(ctx, s, consulta.periodo, consulta.fecha, consulta.corridos)
  },
  async calor({ ctx, s, consulta }) {
    return calor(ctx, s, consulta)
  },
  async relojCasa({ ctx, s, consulta }) {
    return relojCasa(ctx, s, consulta.dias)
  },
  async series({ ctx, u, s, consulta }) {
    return series(ctx, s, u.rol, consulta)
  },
  async detalleSeries({ ctx, u, s, consulta }) {
    return detalle(ctx, s, u.rol, consulta)
  },
  async equipo({ ctx, u, s, id }) {
    return fichaEquipo(ctx, s, id, u.rol)
  },
  async flota({ ctx, u }) {
    return flota(ctx, u)
  },
  async energiaTotal({ ctx, s }) {
    return energiaTotal(ctx, s)
  },
  async hitosEmpresa({ ctx, u }) {
    return hitosEmpresa(ctx, u)
  },
  async rendimientoFlota({ ctx, u, consulta }) {
    return rendimientoFlota(ctx, u, consulta.dias)
  },
  async editarDinero({ ctx, u, s, entrada: { tarifaKwh, notaTarifa, costoInstalacion, factura, medicionNeta } }) {
    const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
    if ((factura || medicionNeta !== undefined) && s.tipo === 'aislado') throw new ErrorHttp(422, 'sin_calle', 'Este sistema no está conectado a la red eléctrica.')
    if (factura && !elegibles(TARIFAS).some((c) => c.distribuidora === factura.distribuidora && c.codigo === factura.codigo)) throw new ErrorHttp(422, 'tarifa_desconocida', 'No tenemos los precios de esa tarifa.')
    const tarifa = tarifaKwh === undefined ? {} : anotarTarifa(s, u.rol, hoy, tarifaKwh, notaTarifa)
    // Quien escribe un precio, también desde una app anterior, quiere que mande ese.
    const facturaLuz = factura ? { ...factura, quien: u.rol === 'cliente' ? 'cliente' as const : 'oficina' as const, anotada: hoy } : factura === null || typeof tarifaKwh === 'number' ? null : undefined
    const nuevo = await ctx.bd.transaction(async (bd) => {
      const tx = { ...ctx, bd }, suyo = await tomarSistema(tx, s.id)
      if (medicionNeta !== undefined) {
        const { rechazados: [mal] } = await apuntar(tx, suyo, u, [{ id: randomUUID(), cuando: ctx.ahora().toISOString(), que: 'servicio', datos: { medicionNeta } }])
        if (mal) throw new ErrorHttp(409, mal.codigo, mal.mensaje)
      }
      const cambia = { ...tarifa, ...(costoInstalacion !== undefined && { costoInstalacion }), ...(facturaLuz !== undefined && { facturaLuz }) }
      return Object.keys(cambia).length ? (await bd.update(sistemas).set(cambia).where(eq(sistemas.id, s.id)).returning())[0]! : suyo
    })
    return dineroActual(ctx, nuevo)
  },
}
