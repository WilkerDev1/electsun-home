/** Clima, pronóstico, rendimiento, ahorro, batería, la calle, series, fichas de equipo y la flota; y la tarifa y el costo. */
import { eq } from 'drizzle-orm'
import { sistemas } from '../bd/esquema.ts'
import { ahorro, bateria, calle, dineroActual, rendimiento } from '../consultas/analisis.ts'
import { fichaEquipo } from '../consultas/ficha.ts'
import { rolDelDinero } from '../consultas/sistemas.ts'
import { flota } from '../consultas/flota.ts'
import { rendimientoFlota } from '../consultas/rendimiento-flota.ts'
import { energiaTotal, hitosEmpresa } from '../consultas/total.ts'
import { clima, pronostico } from '../consultas/pronostico.ts'
import { calor, detalle, relojCasa, series } from '../consultas/series.ts'
import { anotarTarifa } from '../dominio/tarifa.ts'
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
  async editarDinero({ ctx, u, s, entrada: { tarifaKwh, notaTarifa, costoInstalacion } }) {
    const tarifa = tarifaKwh === undefined ? {} : anotarTarifa(s, u.rol, diaLocal(ctx.ahora(), s.zonaHoraria), tarifaKwh, notaTarifa)
    const [nuevo] = await ctx.bd.update(sistemas).set({ ...tarifa, costoInstalacion }).where(eq(sistemas.id, s.id)).returning()
    return dineroActual(ctx, nuevo!)
  },
}
