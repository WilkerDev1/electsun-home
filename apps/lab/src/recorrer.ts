import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Perfil } from '@electsun/contratos'
import { bluetoothDe, ErrorModbus, type Funcion, Grabador, type Maestro, type Rango, sinVedados, type Vedado, type Volcado } from '@electsun/modbus'
import { conBluetooth } from '@electsun/modbus/bluetooth'
import { comparar } from './analisis.ts'
import { guardarJson, leerJson, marcaTiempo, nuevoVolcado, type Opciones } from './conexion.ts'
import { Aviso } from './consola.ts'
import { MaestroLab } from './vedados.ts'

const F = 3 as Funcion, TRAMO = 32, GRANO = 8
/** Cada cuánto se mira si el equipo sigue como estaba. */
const VIGILA = 10_000

/** Al recorrer a ciegas no se pregunta nada de esto, además de lo vedado siempre. */
export const FUERA: readonly Vedado[] = [
  { funcion: 3, desde: 0x1a10, hasta: 0x1a17, que: 'el número de serie' },
  { funcion: 3, desde: 0x1600, hasta: 0x1600, que: 'un bloque de 126 registros, se pidan los que se pidan' },
  { funcion: 3, desde: 0x3000, hasta: 0x31ff, que: 'el reloj, la red y la clave del módulo' },
  { funcion: 3, desde: 0x6000, hasta: 0x60ff, que: 'las órdenes de encender y apagar' },
]
/** Lo que ya se vio en un equipo real: dónde hay algo y dónde no. */
export const VISTO: Record<string, { vivas: string[]; huecos: string[] }> = {
  'weco-xts': {
    vivas: ['1001-105F', '1248-124F', '1300-133F', '134C-13FF', '1400-145F', '2000-203F', '2046-205F', '2080-20BF', '2100-219F', '21B4-21BF', '1A00-1A0F', '1A18-1A9F', '5000-509F', '5100-511F'],
    huecos: ['1000-1000', '1060-10FF', '1100-1247', '1250-12FF', '1340-134B', '1460-14FF', '2040-2045', '2060-207F', '20C0-20FF', '21A0-21B3', '21C0-21D2', '1AA0-1AFF', '50A0-50FF', '2200-22FF'],
  },
}

// En un pariente que no se ha recorrido, por el mismo sitio, pero sin dar ningún hueco por sabido.
VISTO.senergy = { vivas: VISTO['weco-xts']!.vivas, huecos: [] }

const hex = (n: number) => n.toString(16).toUpperCase().padStart(4, '0')
const texto = (r: Pick<Rango, 'desde' | 'hasta'>) => `${hex(r.desde)}-${hex(r.hasta)}`
export function leerZona(t: string): Rango {
  const m = /^(?:0x)?([\da-f]{1,4})(?:-(?:0x)?([\da-f]{1,4}))?$/i.exec(t)
  const desde = parseInt(m?.[1] ?? '', 16), hasta = parseInt(m?.[2] ?? m?.[1] ?? '', 16)
  if (!m || hasta < desde) throw new Aviso(`«${t}» no es una zona. En hexadecimal: 5000-511F`)
  return { funcion: F, desde, hasta }
}
const quitar = (rs: Rango[], x: Pick<Rango, 'desde' | 'hasta'>) => rs.flatMap((r) =>
  r.hasta < x.desde || r.desde > x.hasta ? [r] : [{ ...r, hasta: x.desde - 1 }, { ...r, desde: x.hasta + 1 }].filter((y) => y.hasta >= y.desde))
const juntar = (ds: number[]) => ds.sort((a, b) => a - b).reduce<{ desde: number; hasta: number }[]>((rs, d) => {
  const u = rs.at(-1)
  if (u && d <= u.hasta + 1) u.hasta = d; else rs.push({ desde: d, hasta: d })
  return rs
}, [])

export interface Recorrido { preguntas: number; parada: string | null; pendiente: string[] }
class Parar extends Error {}

/**
 * Lee zonas enteras gastando pocas preguntas: 32 registros de una vez, y si no están todos parte hasta 8.
 * Más fino solo donde el primero de los 8 contesta, en el borde de lo vivo y donde el perfil dice que hay algo: uno a uno, un hueco de 32 cuesta
 * 60 preguntas. Algo suelto de menos de 8 en medio de un hueco puede escaparse; con `fino` (--exhaustiva), no.
 */
export async function recorrer(m: Pick<Maestro, 'leer' | 'ajenas'>, v: Volcado, zonas: readonly Rango[], o: { perfil: Perfil | null; topeMs: number; fino?: boolean; ahora?: () => number; senal?: AbortSignal; alAvanzar?: () => void }): Promise<Recorrido> {
  const ahora = o.ahora ?? Date.now, t0 = ahora()
  const vistos = (v.registros[3] ??= {}), negados = new Set<number>()
  const conocidas = new Set(o.perfil?.registros.flatMap((r) => Array.from({ length: r.palabras }, (_, i) => r.direccion + i)))
  const bloques = sinVedados(zonas, o.perfil, FUERA).flatMap((r) => {
    const bs: { d: number; n: number }[] = []
    for (let d = r.desde; d <= r.hasta;) { const n = Math.min(TRAMO - (d % TRAMO), r.hasta - d + 1); bs.push({ d, n }); d += n }
    return bs
  })
  let preguntas = 0, parada: string | null = null, antes = '', mirado = 0
  const pedir = async (direccion: number, cantidad: number): Promise<number[] | null> => {
    o.senal?.throwIfAborted()
    if (ahora() - t0 >= o.topeMs) throw new Parar('Se acabó el tiempo de esta pasada.')
    preguntas++
    try {
      const w = await m.leer({ id: v.id, funcion: F, direccion, cantidad })
      if (m.ajenas) throw new Parar('Ha llegado una trama que no es nuestra: lo último puede estar mezclado.')
      return w
    } catch (e) {
      if (e instanceof ErrorModbus && e.fallo === 'excepcion' && e.codigo === 2) return null
      if (e instanceof ErrorModbus) throw new Parar(`${e.message} en ${hex(direccion)}. No insisto.`)
      throw e
    }
  }
  const comprobar = async () => {
    const w = [...await pedir(0x101d, 4) ?? [], ...await pedir(0x2013, 1) ?? []], ya = w.join(',')
    if (w.length < 5) throw new Parar('No dice su estado: así no lo recorro.')
    // Las de calle y paneles (0x101F) van y vienen con la luz: valen como punto de partida, pero si cambian se para.
    if (w[0] === 5 || w[1] || w[4]) throw new Parar('El inversor tiene una falla encendida.')
    if (antes && ya !== antes) throw new Parar('Ha cambiado el estado del inversor o ha salido un aviso.')
    antes = ya
    mirado = ahora()
  }
  const guardar = async (d: number, n: number) => {
    const w = await pedir(d, n)
    w?.forEach((x, i) => { vistos[d + i] = x })
    return Boolean(w)
  }
  const tramo = async (d: number, n: number, afinar: boolean): Promise<boolean> => {
    if (await guardar(d, n)) return true
    if (n > 1 && n <= GRANO && !afinar) afinar = Array.from({ length: n }, (_, i) => conocidas.has(d + i)).includes(true) || await guardar(d, 1)
    if (n === 1 || (n <= GRANO && !afinar)) { for (let i = 0; i < n; i++) negados.add(d + i); return false }
    const k = Math.ceil(n / 2)
    const a = await tramo(d, k, afinar), b = await tramo(d + k, n - k, afinar)
    // Una mitad sí y la otra no: el borde puede caer dentro de la que falló. Un registro basta para saberlo.
    if (n > GRANO && a !== b && !afinar) {
      const [desde, borde] = a ? [d + k, d + k] : [d + k - Math.min(GRANO, k), d + k - 1]
      if (vistos[borde] === undefined && await guardar(borde, 1)) await tramo(desde, Math.min(GRANO, a ? n - k : k), true)
    }
    return a || b
  }
  let hechos = 0
  try {
    await comprobar()
    for (const b of bloques) {
      if (ahora() - mirado >= VIGILA) await comprobar()
      await tramo(b.d, b.n, o.fino ?? false)
      hechos++
      o.alAvanzar?.()
    }
    await comprobar()
  } catch (e) { if (!(e instanceof Parar)) throw e; parada = e.message } finally {
    v.huecos = juntar([...negados].filter((d) => vistos[d] === undefined)).map((x) => ({ funcion: 3, ...x, motivo: 'dirección que no existe' }))
    v.completo = hechos === bloques.length && !parada
  }
  return { preguntas, parada, pendiente: juntar(bloques.slice(hechos).flatMap((b) => Array.from({ length: b.n }, (_, i) => b.d + i))).map(texto) }
}

/** Los recorridos anteriores del mismo equipo, del más viejo al más nuevo. */
const anteriores = (carpeta: string, perfil: Perfil) => {
  try {
    return readdirSync(carpeta).filter((x) => x.endsWith('-recorrido-volcado.json')).sort().map((x) => ({ archivo: join(carpeta, x), v: leerJson<Volcado>(join(carpeta, x)) })).filter((x) => x.v.perfil === perfil.id)
  } catch { return [] }
}

export async function ordenRecorrer(o: Opciones, pedidas: string[], segundos: number, decidir: (texto: string) => Promise<boolean>): Promise<number> {
  const { c } = o, perfil = o.perfilElegido, ble = bluetoothDe(o.puerto), visto = perfil && VISTO[perfil.id]
  if (!ble || !perfil || !visto) throw new Aviso(`Recorrer es solo por Bluetooth: pnpm lab recorrer --puerto ble --perfil ${Object.keys(VISTO).join('|')}. Por cable, «volcar --rango».`)
  const carpeta = join(o.carpeta, 'sueltas'), previos = anteriores(carpeta, perfil)
  // Los huecos de otras pasadas no se vuelven a preguntar, salvo con --exhaustiva.
  const huecos = o.exhaustiva ? [] : [...visto.huecos.map(leerZona), ...previos.flatMap((p) => p.v.huecos)]
  const zonas = huecos.reduce(quitar, sinVedados((pedidas.length ? pedidas : visto.vivas).map(leerZona), perfil, FUERA))
  if (!zonas.length) throw new Aviso('Ahí no queda nada que preguntar: o no se lee nunca o ya se vio que está vacío (--exhaustiva para repetir).')
  c.titulo(`Recorrido · ${zonas.reduce((a, r) => a + r.hasta - r.desde + 1, 0)} registros, ${segundos} s como mucho`)
  c.di(`  ${zonas.map(texto).join('  ')}`)
  if (!(await decidir('Son solo lecturas, y mientras tanto la app se queda sin datos. ¿Empiezo?'))) { c.di('No se ha preguntado nada.'); return 2 }

  const base = join(carpeta, `${marcaTiempo()}-recorrido`), archivo = `${base}-volcado.json`, com = perfil.comunicacion
  const g = new Grabador(`${base}.jsonl`)
  const v = nuevoVolcado({ ajustes: { baudios: com.baudios[0]!, paridad: com.paridad, bitsParada: com.bitsParada }, id: com.ids[0]!, dialecto: 'rtu', destino: 'bluetooth', perfil })
  v.baudios = null
  let r: Recorrido | null = null
  try {
    await conBluetooth({ ...(ble.nombre && { nombre: ble.nombre }), senal: o.senal, grabador: g, alPaso: (x) => c.di(`  ${x}…`) }, async (t) => {
      const m = new MaestroLab(t, perfil, { pausaMs: 250, esperaMs: 2500, reintentos: 0 }, FUERA)
      r = await recorrer(m, v, zonas, { perfil, topeMs: segundos * 1000, fino: o.exhaustiva ?? false, senal: o.senal, alAvanzar: () => guardarJson(archivo, v) })
    })
  } finally { g.cerrar(); guardarJson(archivo, v) }
  const { preguntas, parada, pendiente } = r as unknown as Recorrido
  const leidos = Object.keys(v.registros[3] ?? {}).length
  c.bien(`${leidos} registros con ${preguntas} preguntas: ${archivo}`)
  if (v.huecos.length) c.di(`  Vacío: ${v.huecos.map(texto).join('  ')}`)
  if (parada) c.ojo(parada)
  if (pendiente.length) c.di(`Falta: pnpm lab recorrer ${pendiente.join(' ')} --puerto ble --perfil ${perfil.id}`)
  const previo = previos.at(-1)
  const cambios = previo ? comparar(previo.v, v, perfil).filter((x) => x.antes !== null && x.despues !== null).length : null
  if (cambios) c.di(`Cambian ${cambios} desde la vez anterior: pnpm lab comparar ${previo!.archivo} ${archivo}`)
  c.resultado({ archivo, registros: leidos, preguntas, parada, pendiente, huecos: v.huecos.map(texto), cambios })
  return parada || !leidos ? 2 : 0
}
