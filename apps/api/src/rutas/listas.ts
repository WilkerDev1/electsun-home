/** Las tablas del escritorio y el buscador. Solo leen, y cada una se recorta a lo que la cuenta puede ver. */
import { buscar, listaAlertas, listaClientes, listaCotizaciones, listaEquipos, listaFacturas, listaSistemas, listaVisitas } from '../consultas/listas.ts'
import type { Manejadores } from './tipos.ts'

export const listasRutas: Manejadores<
  'listaSistemas' | 'listaClientes' | 'listaVisitas' | 'listaAlertas' | 'listaEquipos' | 'listaCotizaciones' | 'listaFacturas' | 'buscar'
> = {
  async listaSistemas({ ctx, u, consulta }) {
    return listaSistemas(ctx, u, consulta)
  },
  async listaClientes({ ctx, u, consulta }) {
    return listaClientes(ctx, u, consulta)
  },
  async listaVisitas({ ctx, u, consulta }) {
    return listaVisitas(ctx, u, consulta)
  },
  async listaAlertas({ ctx, u, consulta }) {
    return listaAlertas(ctx, u, consulta)
  },
  async listaEquipos({ ctx, u, consulta }) {
    return listaEquipos(ctx, u, consulta)
  },
  async listaCotizaciones({ ctx, u, consulta }) {
    return listaCotizaciones(ctx, u, consulta)
  },
  async listaFacturas({ ctx, u, consulta }) {
    return listaFacturas(ctx, u, consulta)
  },
  async buscar({ ctx, u, consulta }) {
    return buscar(ctx, u, consulta)
  },
}
