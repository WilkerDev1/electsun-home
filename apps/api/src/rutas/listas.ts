/** Las tablas del escritorio y el buscador. Solo leen, y cada una se recorta a lo que la cuenta puede ver. */
import { buscar, listaAlertas, listaClientes, listaCotizaciones, listaCotizacionesTodas, listaEquipos, listaFacturas, listaSistemas, listaSolicitudes, listaVisitas } from '../consultas/listas.ts'
import { cobros } from '../consultas/cobros.ts'
import type { Manejadores } from './tipos.ts'

export const listasRutas: Manejadores<
  'listaSistemas' | 'listaClientes' | 'listaVisitas' | 'listaAlertas' | 'listaEquipos' | 'listaCotizaciones' | 'listaCotizacionesTodas' | 'listaFacturas' | 'listaSolicitudes' | 'cobros' | 'buscar'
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
  async listaCotizacionesTodas({ ctx, u, consulta }) {
    return listaCotizacionesTodas(ctx, u, consulta)
  },
  async listaFacturas({ ctx, u, consulta }) {
    return listaFacturas(ctx, u, consulta)
  },
  async listaSolicitudes({ ctx, u, consulta }) {
    return listaSolicitudes(ctx, u, consulta)
  },
  async cobros({ ctx, u }) {
    return cobros(ctx, u)
  },
  async buscar({ ctx, u, consulta }) {
    return buscar(ctx, u, consulta)
  },
}
