import { resolve } from 'node:path'
import { cargarPerfiles } from '@electsun/perfiles'
import type { Perfil } from '@electsun/contratos'
import type { ConfigPlanta } from './config.ts'
import { Esclavo } from './esclavo.ts'
import { Imagen } from './imagen.ts'
import { Operacion } from './operacion.ts'
import { Puerto, type Trafico } from './puerto.ts'
import { sembrar } from './sembrar.ts'
import { crearServidor, type Puesto } from './servidor.ts'

export interface Opciones { plantas: ConfigPlanta[]; perfiles?: Perfil[]; datos: string; puerto: number }
export interface Emulador { puestos: Map<string, Puesto>; puerto: number; parar: () => Promise<void> }

export function elegirPerfil(c: ConfigPlanta, perfiles: Perfil[]): Perfil {
  const p = c.perfil.map((id) => perfiles.find((x) => x.id === id)).find(Boolean)
  if (!p) throw new Error(`${c.nombre}: no existe ninguno de estos perfiles: ${c.perfil.join(', ')}. Hay: ${perfiles.map((x) => x.id).join(', ') || 'ninguno'}`)
  return p
}

export async function arrancar({ plantas, perfiles = cargarPerfiles(), datos, puerto }: Opciones): Promise<Emulador> {
  const puestos = new Map<string, Puesto>()
  let reloj: NodeJS.Timeout | undefined
  const parar = async () => {
    clearInterval(reloj)
    for (const p of puestos.values()) { p.operacion.guardar(); await p.puerto?.cerrar() }
    servidor.closeAllConnections()
    if (servidor.listening) await new Promise((ok) => servidor.close(ok))
  }
  const servidor = crearServidor(puestos)
  const archivo = (c: ConfigPlanta) => resolve(datos, 'emulador', `${c.nombre}.json`)
  try {
    await Promise.all(plantas.map((c) => sembrar(c, archivo(c))))
    for (const c of plantas) {
      const perfil = elegirPerfil(c, perfiles)
      const operacion = new Operacion(c, archivo(c))
      const imagen = new Imagen(perfil, operacion.planta)
      const trafico = new Set<(t: Trafico) => void>()
      const { comunicacion } = perfil
      const cable = new Puerto({
        ruta: resolve(datos, 'puertos', c.nombre), baudios: c.modbus.baudios ?? comunicacion.baudios[0]!, paridad: comunicacion.paridad,
        exigirVelocidad: c.modbus.exigirVelocidad, ritmoMs: comunicacion.pausaMs, imperfecciones: c.modbus.imperfecciones,
        esclavo: new Esclavo(c.modbus.id ?? comunicacion.ids[0]!, imagen, c.serie),
        encendido: () => operacion.planta.foto.encendido, alTrafico: (t) => { for (const f of trafico) f(t) }, hayQuienMire: () => trafico.size > 0,
      })
      puestos.set(c.nombre, { operacion, perfil, imagen, puerto: cable, trafico })
      await cable.abrir()
    }
    const tic = () => { for (const p of puestos.values()) p.operacion.tic() }
    tic() // la primera planta esperó a que las demás se pusieran al día
    reloj = setInterval(tic, 500)
    await new Promise<void>((ok, no) => { servidor.once('error', no); servidor.listen(puerto, '127.0.0.1', ok) })
  } catch (e) { await parar(); throw e }
  const dir = servidor.address()
  return { puestos, puerto: typeof dir === 'object' && dir ? dir.port : puerto, parar }
}
