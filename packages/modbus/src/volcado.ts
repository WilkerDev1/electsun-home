import { ErrorModbus, type Fallo, type Maestro } from './maestro.ts'
import type { Funcion } from './trama.ts'

export interface Rango { funcion: Funcion; desde: number; hasta: number }
export interface Volcado {
  esquema: 1
  ts: string
  puerto: string
  baudios: number | null
  paridad: string | null
  id: number
  dialecto: string
  perfil: string | null
  /** función → dirección → valor crudo. Solo lo que se leyó. */
  registros: Record<string, Record<string, number>>
  /** Tramos que el equipo rechazó o no contestó. */
  huecos: { funcion: number; desde: number; hasta: number; motivo: string }[]
  completo: boolean
}

export interface OpcionesVolcado {
  maxRegistros: number
  /** Direcciones que un perfil documenta: ahí se afina registro a registro aunque todo alrededor falle. */
  conocidas?: ReadonlySet<string>
  /** Lecturas que se sabe que el equipo admite: van antes, para tener lo importante aunque se corte. */
  primero?: readonly { funcion: Funcion; direccion: number; cantidad: number }[]
  /** Equipo sin reconocer con alguien esperando: no se repite lo que calla y las zonas mudas se dejan antes. */
  prisa?: boolean
  senal?: AbortSignal
  alAvanzar?: (v: Volcado, hechos: number, total: number) => void
}

/** Por debajo de este tamaño no se sigue partiendo un tramo donde nada contesta. */
const GRANO = 8

/** Lee rangos enteros tolerando huecos. Rellena `v` sobre la marcha, así que un corte deja lo leído hasta ahí. */
export async function volcar(m: Maestro, v: Volcado, rangos: readonly Rango[], o: OpcionesVolcado): Promise<Volcado> {
  const total = rangos.reduce((a, r) => a + r.hasta - r.desde + 1, 0)
  let hechos = 0
  const hueco = (funcion: number, desde: number, hasta: number, motivo: string) => {
    const u = v.huecos.at(-1)
    if (u && u.funcion === funcion && u.motivo === motivo && u.hasta === desde - 1) u.hasta = hasta
    else v.huecos.push({ funcion, desde, hasta, motivo })
  }
  /** Cómo falló el último intento, y si el último hueco anotado fue porque nadie contestó. */
  let fallo: Fallo | null = null, mudo = false
  /** Funciones que el equipo dijo no tener (excepción 1): no hay nada que buscar en ellas. */
  const sinFuncion = new Map<Funcion, string>()
  const probar = async (funcion: Funcion, direccion: number, cantidad: number): Promise<string | null> => {
    o.senal?.throwIfAborted()
    m.reintentos = cantidad > GRANO && !o.prisa ? 1 : 0
    try {
      const w = await m.leer({ id: v.id, funcion, direccion, cantidad })
      const destino = (v.registros[funcion] ??= {})
      w.forEach((x, i) => { destino[direccion + i] = x })
      return null
    } catch (e) {
      if (!(e instanceof ErrorModbus) || e.fallo === 'cerrado') throw e
      fallo = e.fallo
      if (e.codigo === 1) sinFuncion.set(funcion, e.message)
      return e.message
    }
  }
  const leido = (f: number, d: number) => v.registros[f]?.[d] !== undefined
  const tramo = async (f: Funcion, d: number, n: number, hermanoBueno: boolean): Promise<boolean> => {
    if (Array.from({ length: n }, (_, i) => leido(f, d + i)).every(Boolean)) return true
    const motivo = sinFuncion.get(f) ?? await probar(f, d, n)
    if (!motivo) return true
    if (sinFuncion.has(f)) { mudo = false; hueco(f, d, d + n - 1, motivo); return false }
    // Con lo documentado ya leído, buscar registro a registro entre los huecos cuesta minutos y casi nunca da nada.
    if (o.primero) hermanoBueno = false
    const hayConocidas = o.conocidas ? Array.from({ length: n }, (_, i) => o.conocidas!.has(`${f}:${d + i}`) && !leido(f, d + i)).includes(true) : false
    // Partir un tramo mudo cuesta una espera completa por trozo: solo si hay motivo para creer que ahí hay algo.
    const silencio = fallo === 'silencio'
    const poco = n <= GRANO || silencio
    if (n > GRANO && poco && !hermanoBueno && !hayConocidas && !leido(f, d)) hermanoBueno = (await probar(f, d, 1)) === null
    if (n === 1 || (poco && !hermanoBueno && !hayConocidas)) { mudo = silencio; hueco(f, d, d + n - 1, motivo); return false }
    const k = Math.ceil(n / 2)
    const a = await tramo(f, d, k, hermanoBueno)
    const b = await tramo(f, d + k, n - k, a || hermanoBueno)
    return a || b
  }
  for (const b of o.primero ?? []) await probar(b.funcion, b.direccion, b.cantidad)
  let silencios = 0
  for (const r of rangos) {
    const muerta = sinFuncion.get(r.funcion)
    if (muerta) {
      hueco(r.funcion, r.desde, r.hasta, muerta)
      o.alAvanzar?.(v, (hechos += r.hasta - r.desde + 1), total)
      continue
    }
    let vecinoBueno = false
    for (let d = r.desde; d <= r.hasta; d += o.maxRegistros) {
      const n = Math.min(o.maxRegistros, r.hasta - d + 1)
      vecinoBueno = await tramo(r.funcion, d, n, vecinoBueno)
      silencios = vecinoBueno || !mudo ? 0 : silencios + 1
      hechos += n
      o.alAvanzar?.(v, hechos, total)
      // Muchos tramos seguidos sin una sola respuesta: o esa zona no existe o el equipo se fue. Se pasa al rango siguiente.
      if (silencios >= (o.prisa ? 3 : 6) && d + n <= r.hasta) {
        hueco(r.funcion, d + n, r.hasta, 'No se probó: demasiado silencio seguido')
        hechos += r.hasta - (d + n) + 1
        silencios = 0
        break
      }
    }
  }
  v.completo = true
  return v
}
