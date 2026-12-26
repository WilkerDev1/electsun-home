import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Perfil } from '@electsun/contratos'
import { cargarPerfiles } from '@electsun/perfiles'
import {
  abridor, type AjustesPuerto, bluetoothDe, buscar, type Busqueda, type Dialecto, type Direccion, esDeRed, Grabador, type Hallazgo, type Maestro, type OpcionesBusqueda, textoAjustes, type Volcado,
} from '@electsun/modbus'
import { Aviso, type Consola } from './consola.ts'
import { HABLA_OTRO, ultimaEscucha } from './escucha.ts'
import { PRIMER_CONTACTO } from './pasos.ts'
import { comoDarPermiso, listarPuertos, porQueNoAparece } from './puertos.ts'
import { MaestroLab } from './vedados.ts'

export interface Opciones {
  puerto?: string; baudios?: number; paridad?: AjustesPuerto['paridad']; id?: number; lux?: boolean; perfil?: string; perfilElegido?: Perfil
  carpeta: string; exhaustiva?: boolean; preguntar?: boolean; todo?: boolean; senal: AbortSignal; c: Consola
}
export interface Ultimo extends Direccion { destino: string; perfil: string | null; carpeta: string; ts: string }
export interface Conexion extends Direccion { maestro: Maestro; perfil: Perfil | null; destino: string; grabacion: string; cerrar(): Promise<void> }

/** Fuera del repositorio, siempre: lo que se lee de una casa lleva números de serie. */
export const CARPETA = join(homedir(), 'Proyectos', 'electsun-home-material', 'capturas-rs485')
export const marcaTiempo = (d = new Date()) => {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/** Escribe en un temporal y renombra: un corte nunca deja el archivo a medias. */
export function guardarJson(archivo: string, datos: unknown) {
  mkdirSync(resolve(archivo, '..'), { recursive: true, mode: 0o700 })
  writeFileSync(archivo + '.tmp', JSON.stringify(datos, null, 1) + '\n', { mode: 0o600 })
  renameSync(archivo + '.tmp', archivo)
}
export const leerJson = <T>(archivo: string): T => {
  try { return JSON.parse(readFileSync(archivo, 'utf8')) as T } catch (e) { throw new Aviso(`No puedo leer ${archivo}: ${(e as Error).message}`) }
}
export const leerUltimo = (carpeta: string): Ultimo | null => (existsSync(join(carpeta, 'ultimo.json')) ? leerJson<Ultimo>(join(carpeta, 'ultimo.json')) : null)
export const guardarUltimo = (carpeta: string, u: Ultimo) => guardarJson(join(carpeta, 'ultimo.json'), u)

export function perfilPorId(id: string): Perfil {
  const todos = cargarPerfiles()
  const p = todos.find((x) => x.id === id)
  if (!p) throw new Aviso(`No existe el perfil «${id}». Hay: ${todos.map((x) => x.id).join(', ')}`)
  return p
}

/** El puerto pedido o el único enchufado, con los permisos comprobados. */
export function elegirDestino(o: Opciones): string {
  // Por ahí solo se mira y se lee lo justo: el resto de órdenes son del cable.
  if (bluetoothDe(o.puerto)) throw new Aviso('Por Bluetooth solo se puede: mirar, y leer o recorrer --perfil weco-xts (o senergy, si es de otra marca).')
  if (o.puerto) return o.puerto
  const puertos = listarPuertos()
  if (!puertos.length) throw new Aviso(porQueNoAparece() ?? 'No hay ningún adaptador USB-RS485 enchufado.')
  const p = puertos.find((x) => x.permiso)
  if (!p) throw new Aviso([`Sin permiso para usar ${puertos[0]!.ruta}.`, ...comoDarPermiso(puertos[0]!)].join('\n'))
  return p.ruta
}

export const grabadorSuelto = (o: Opciones, orden: string) => new Grabador(join(o.carpeta, 'sueltas', `${marcaTiempo()}-${orden}.jsonl`))

export async function buscarInversor(o: Opciones, destino: string, grabador: Grabador, extra: Partial<OpcionesBusqueda> = {}): Promise<Busqueda> {
  // Los segundos corren solos: una pregunta sin respuesta tarda, y una línea quieta parece un programa colgado.
  const t0 = Date.now()
  let que = ''
  const contar = (t = que) => o.c.progreso(`${(que = t)} · ${Math.round((Date.now() - t0) / 1000)} s`)
  const reloj = setInterval(() => { if (que) contar() }, 1000)
  // Donde contestó la última vez se prueba primero: repetir la prueba es cosa de segundos.
  const u = leerUltimo(o.carpeta)
  const libre = !o.exhaustiva && o.baudios === undefined && o.paridad === undefined && o.id === undefined
  try {
    return await buscar(abridor(destino, { grabador }), {
      perfiles: cargarPerfiles(), red: esDeRed(destino), senal: o.senal, exhaustiva: o.exhaustiva ?? false,
      ...(o.baudios && { baudios: [o.baudios] }), ...(o.paridad && { paridades: [o.paridad] }), ...(o.id !== undefined && { ids: [o.id] }),
      ...(libre && u?.destino === destino && { conocida: { ajustes: u.ajustes, id: u.id, dialecto: u.dialecto } }),
      alProbar: (d, i, n) => contar(`Buscando ${i + 1}/${n} · ${textoAjustes(d.ajustes)} · ${d.dialecto === 'lux' ? 'trama Luxpower' : `ID ${d.id}`}`),
      alReconocer: () => contar('Contesta alguien. Viendo la marca (hasta 1 min)'),
      ...extra,
    })
  } catch (e) { throw explicarApertura(e, destino) } finally { clearInterval(reloj) }
}

export function explicarApertura(e: unknown, destino: string): unknown {
  const t = e instanceof Error ? e.message : ''
  if (/lock|busy|EBUSY/i.test(t)) return new Aviso(`Otro programa está usando ${destino}. Ciérralo (¿el Link, un navegador, otra ventana del laboratorio?).`)
  if (/permission|EACCES/i.test(t)) return new Aviso(`Sin permiso para usar ${destino}. Mira «pnpm lab puertos».`)
  if (/ENOENT|no such file/i.test(t)) return new Aviso(`${destino} no existe. ¿Se desenchufó el adaptador?`)
  if (/ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|no contesta/.test(t)) return new Aviso(`No puedo conectar con ${destino}: ${t}`)
  return e
}

/** Dónde contestó, dicho para una persona. */
export const lugar = (destino: string, d: Direccion) =>
  `${esDeRed(destino) ? 'por red' : `a ${textoAjustes(d.ajustes)}`}, ${d.dialecto === 'lux' ? 'trama propia de Luxpower' : `ID ${d.id}`}`

/** Para las órdenes sueltas: usa lo indicado o lo último que funcionó; si no hay nada, busca. */
export async function conectar(o: Opciones, orden: string): Promise<Conexion> {
  const destino = elegirDestino(o)
  if (!esDeRed(destino) && ultimaEscucha(o, destino)?.veredicto === 'ocupado') throw new Aviso(HABLA_OTRO, 2)
  const u = leerUltimo(o.carpeta)
  const previo = u && u.destino === destino && !o.exhaustiva ? u : null
  const forzado = o.baudios !== undefined && o.id !== undefined
  // A un equipo que nunca se ha leído no se le busca probando velocidades e ID.
  if (!forzado && o.perfil && PRIMER_CONTACTO[o.perfil] && previo?.perfil !== o.perfil) throw new Aviso(`Primero: pnpm lab contacto --perfil ${o.perfil}`, 2)
  const g = grabadorSuelto(o, orden)
  if (previo || forzado) {
    const dialecto: Dialecto = o.lux ? 'lux' : forzado ? (destino.startsWith('modbus-tcp') ? 'tcp' : 'rtu') : previo!.dialecto
    const ajustes: AjustesPuerto = { baudios: o.baudios ?? previo!.ajustes.baudios, paridad: o.paridad ?? previo?.ajustes.paridad ?? 'N', bitsParada: 1 }
    const id = o.id ?? previo!.id
    const perfilId = o.perfil ?? (forzado ? null : previo!.perfil)
    const perfil = perfilId ? perfilPorId(perfilId) : null
    const t = await abridor(destino, { grabador: g })(ajustes).catch((e: unknown) => { throw explicarApertura(e, destino) })
    const maestro = new MaestroLab(t, perfil, { dialecto, pausaMs: perfil?.comunicacion.pausaMs ?? 300, esperaMs: perfil?.comunicacion.esperaMs ?? 1500 })
    return { ajustes, id, dialecto, maestro, perfil, destino, grabacion: g.archivo, cerrar: async () => { await t.cerrar(); g.cerrar() } }
  }
  const { hallazgo } = await buscarInversor(o, destino, g)
  if (!hallazgo) { g.cerrar(); throw new Aviso('No contesta nadie. Prueba «pnpm lab» para ver las causas probables.', 2) }
  recordar(o, destino, hallazgo, join(o.carpeta, 'sueltas'))
  return { ...usar(hallazgo, o.perfil ? perfilPorId(o.perfil) : hallazgo.perfil), destino, grabacion: g.archivo, cerrar: async () => { await hallazgo.transporte.cerrar(); g.cerrar() } }
}

export const recordar = (o: Opciones, destino: string, h: Hallazgo, carpeta: string) =>
  guardarUltimo(o.carpeta, { destino, ajustes: h.ajustes, id: h.id, dialecto: h.dialecto, perfil: h.perfil?.id ?? null, carpeta, ts: new Date().toISOString() })

export function usar(h: Hallazgo, perfil = h.perfil) {
  const maestro = new MaestroLab(h.transporte, perfil, { dialecto: h.dialecto, pausaMs: perfil?.comunicacion.pausaMs ?? 300, esperaMs: perfil?.comunicacion.esperaMs ?? 1500 })
  return { ajustes: h.ajustes, id: h.id, dialecto: h.dialecto, maestro, perfil }
}

export const nuevoVolcado = (x: Direccion & { destino: string; perfil: Perfil | null }): Volcado => ({
  esquema: 1, ts: new Date().toISOString(), puerto: x.destino, baudios: esDeRed(x.destino) ? null : x.ajustes.baudios, paridad: x.ajustes.paridad,
  id: x.id, dialecto: x.dialecto, perfil: x.perfil?.id ?? null, registros: {}, huecos: [], completo: false,
})
