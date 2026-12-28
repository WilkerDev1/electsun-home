import { cargarPerfiles } from '@electsun/perfiles'
import type { Api, Perfil } from '@electsun/contratos'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { tomarTurno } from '../../link/src/identidad.ts'
import type { ConfigPlanta } from './config.ts'
import { LinkVisto, Real, Salida } from './enlace.ts'
import { Puesto, recuerdo } from './puesto.ts'
import { crearServidor, type Rutas } from './servidor.ts'

export { elegirPerfil } from './puesto.ts'
export interface Opciones {
  /** Cada planta, sola o con todas sus combinaciones de equipos; la primera es la de fábrica. */
  plantas: (ConfigPlanta | ConfigPlanta[])[]
  perfiles?: Perfil[]
  datos: string
  puerto: number
  /** Ventana del Link que lee cada planta, por orden. */
  ventanas?: string[]
  /** Puerto por el que cada Link sale a internet, por orden, y a dónde va. */
  salidas?: { puertos: number[]; destino: { host: string; port: number } }
  /** Ventana del Link del inversor real. */
  real?: string | null
  realNombre?: string | null
  realEscena?: Api.Escena
  realBateriaKwh?: number | null
  realBateriaReserva?: number | null
  /** Rutas de quien lo lleva dentro (`apps/banco`), con las mismas comprobaciones que las demás. */
  rutas?: Rutas
}
export interface Emulador { puestos: Map<string, Puesto>; puerto: number; parar: () => Promise<void> }

export async function arrancar({ plantas, perfiles = cargarPerfiles(), datos, puerto, ventanas = [], salidas, real = null, realNombre, realEscena, realBateriaKwh, realBateriaReserva, rutas }: Opciones): Promise<Emulador> {
  // Dos con la misma carpeta se quitarían los puertos virtuales uno a otro.
  const turno = join(datos, 'emulador', 'turno')
  if (!tomarTurno(turno)) throw new Error(`Ya hay otro emulador en marcha con la carpeta ${datos}. Ciérralo, o usa otra con DATOS_DIR.`)
  const puestos = new Map<string, Puesto>()
  let reloj: NodeJS.Timeout | undefined, listo = false
  const parar = async () => {
    clearInterval(reloj)
    elReal?.parar()
    await Promise.all([...puestos.values()].map((p) => p.parar()))
    servidor.closeAllConnections()
    if (servidor.listening) await new Promise((ok) => servidor.close(ok))
    rmSync(turno, { force: true })
  }
  const elReal = real ? new Real(real, { nombre: realNombre, escena: realEscena, bateriaKwh: realBateriaKwh, bateriaReserva: realBateriaReserva, archivo: join(datos, 'inversor-real.json') }) : null
  const servidor = crearServidor(puestos, elReal, () => listo, rutas)
  const memoria = recuerdo(datos)
  const lista = plantas.map((x, i) => {
    const combinaciones = [x].flat(), { nombre } = combinaciones[0]!
    return new Puesto({
      combinaciones, perfiles, datos, elegida: memoria.de(nombre), alElegir: (id) => memoria.apuntar(nombre, id),
      link: ventanas[i] ? new LinkVisto(ventanas[i]) : null, salida: salidas?.puertos[i] === undefined ? null : new Salida(salidas.destino),
    })
  })
  try {
    // Antes que nada: si el puerto es de otro, aún no se ha tocado nada suyo. Mientras se monta lo demás contesta que está arrancando.
    await new Promise<void>((ok, no) => { servidor.once('error', no); servidor.listen(puerto, '127.0.0.1', ok) })
    await Promise.all(lista.map((p) => p.sembrar()))
    for (const [i, p] of lista.entries()) {
      puestos.set(p.nombre, p)
      await p.montar()
      await p.salida?.abrir(salidas!.puertos[i]!)
    }
    const tic = () => { for (const p of puestos.values()) p.operacion.tic() }
    tic() // la primera planta esperó a que las demás se pusieran al día
    reloj = setInterval(tic, 500)
    elReal?.seguir()
    listo = true
  } catch (e) { await parar(); throw e }
  // Las demás combinaciones viven su historia de a una y sin prisa: así, al elegirlas, ya están.
  void (async () => { for (const p of lista) for (const c of p.combinaciones) await p.sembrar(c) })().catch(() => {})
  const dir = servidor.address()
  return { puestos, puerto: typeof dir === 'object' && dir ? dir.port : puerto, parar }
}
