/** Clima, pronóstico, rendimiento, ahorro, batería, la calle, series, fichas de equipo y la flota. Solo leen. */
import { ahorro, bateria, calle, rendimiento } from '../consultas/analisis.ts'
import { fichaEquipo } from '../consultas/ficha.ts'
import { flota } from '../consultas/flota.ts'
import { clima, pronostico } from '../consultas/pronostico.ts'
import { calor, series } from '../consultas/series.ts'
import type { Manejadores } from './tipos.ts'

export const analisisRutas: Manejadores<
  'clima' | 'pronostico' | 'rendimiento' | 'ahorro' | 'bateria' | 'calle' | 'calor' | 'series' | 'equipo' | 'flota'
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
  async equipo({ ctx, u, s, id }) {
    return fichaEquipo(ctx, s, id, u.rol)
  },
  async flota({ ctx, u }) {
    return flota(ctx, u)
  },
}
