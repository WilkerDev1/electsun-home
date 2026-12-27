/** La cola de «Algo va mal»: la misma de las visitas (guarda antes de mandar, cada cosa con su dueño, se puede repetir), aparte de ellas. */
import { almacen } from './almacen.ts'
import { crearCola, type Pendiente, type Rechazo } from './cola.ts'
import { escribir } from './copias.ts'
import type { Fuente } from './fuente.ts'
import { conArchivo, lista, unaALaVez } from './subidas.ts'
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
    async guardar({ pendientes, rechazos }) { await escribir(RECHAZOS, JSON.stringify(rechazos)); await escribir(COLA, JSON.stringify(pendientes)) },
    async leer() { const [p, r] = await Promise.all([lista<Pendiente>(COLA), lista<Rechazo>(RECHAZOS)]); return { pendientes: p ?? [], rechazos: r ?? [], nada: !p } },
    abrir: conArchivo, solo: unaALaVez(COLA),
    alCambiar(f) { if (typeof addEventListener === 'function') addEventListener('storage', (e) => { if (e.key === COLA || e.key === RECHAZOS) f() }) },
  })
  return { cola }
}
