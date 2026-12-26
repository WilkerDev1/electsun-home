/** Clima, pronóstico, rendimiento, ahorro, batería, la calle, series, fichas de equipo y la flota; y la tarifa y el costo. */
import { eq } from 'drizzle-orm'
import { sistemas } from '../bd/esquema.ts'
import { ahorro, bateria, calle, dineroActual, rendimiento } from '../consultas/analisis.ts'
import { fichaEquipo } from '../consultas/ficha.ts'
import { flota } from '../consultas/flota.ts'
import { rendimientoFlota } from '../consultas/rendimiento-flota.ts'
import { clima, pronostico } from '../consultas/pronostico.ts'
import { calor, detalle, series } from '../consultas/series.ts'
import type { Manejadores } from './tipos.ts'

export const analisisRutas: Manejadores<
  'clima' | 'pronostico' | 'rendimiento' | 'ahorro' | 'bateria' | 'calle' | 'calor' | 'series' | 'detalleSeries' | 'equipo' | 'flota' | 'rendimientoFlota' | 'editarDinero'
> = {
  async clima({ ctx, s }) {
    return clima(ctx, s)
  },
  async pronostico({ ctx, s }) {
    return pronostico(ctx, s)
  },
  async rendimiento({ ctx, s, consulta }) {
    return rendimiento(ctx, s, consulta.periodo, consulta.fecha)
  },
  async ahorro({ ctx, u, s, consulta }) {
    return ahorro(ctx, s, u.rol, consulta.periodo, consulta.fecha)
  },
  async bateria({ ctx, s, consulta }) {
    return bateria(ctx, s, consulta.periodo, consulta.fecha)
  },
  async calle({ ctx, s, consulta }) {
    return calle(ctx, s, consulta.periodo, consulta.fecha)
  },
  async calor({ ctx, s, consulta }) {
    return calor(ctx, s, consulta)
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
  async rendimientoFlota({ ctx, u, consulta }) {
    return rendimientoFlota(ctx, u, consulta.dias)
  },
  async editarDinero({ ctx, s, entrada }) {
    const [nuevo] = await ctx.bd.update(sistemas).set(entrada).where(eq(sistemas.id, s.id)).returning()
    return dineroActual(ctx, nuevo!)
  },
}
