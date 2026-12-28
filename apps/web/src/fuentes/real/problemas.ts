/** La cola de «Algo va mal»: la misma de las visitas (guarda antes de mandar, cada cosa con su dueño, se puede repetir), aparte de ellas. */
import { almacen } from './almacen.ts'
import { crearCola } from './cola.ts'
import type { Fuente } from './fuente.ts'
import { cajon } from './subidas.ts'
import { caduca } from './tienda.ts'

const COLA = 'electsun.problemas', RECHAZOS = 'electsun.problemas.malos'

export function crearAvisos(fuente: Fuente) {
  const cola = crearCola({
    async enviar(p, senal) {
      if (p.tipo !== 'problema') return
      const f = p.foto
      await fuente.contarProblema(p.datos, f ? async () => fetch(await almacen.leer(f.clienteId, f.uri)).then((r) => r.blob()) : null, senal)
      if (f) await almacen.borrar(f.clienteId)
      caduca('problemas')
    },
    ...cajon(COLA, RECHAZOS),
  })
  return { cola }
}
