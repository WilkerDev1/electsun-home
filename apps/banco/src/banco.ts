import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { cargarPerfiles } from '@electsun/perfiles'
import { z } from 'zod'
import { canal } from '../../emulador/src/canal.ts'
import { cargarLugares, RUTA_PLANTAS } from '../../emulador/src/config.ts'
import { arrancar, type Emulador } from '../../emulador/src/emulador.ts'
import { cuerpo, json, type Rutas } from '../../emulador/src/servidor.ts'
import type { Puesto } from '../../emulador/src/puesto.ts'
import { encenderAgentes } from './agentes.ts'
import { CAMINOS, type Camino, PorVentana } from './camino.ts'
import { type Ficha, LinkAbierto } from './link.ts'
import { type Planta, probar } from './pruebas.ts'
import { protocolos } from './protocolos.ts'

export interface ListaLinks { links: Ficha[]; caminos: { id: Camino; nombre: string; hecho: boolean }[]; /** Por qué no hay emulados, si no los hay. */ sinEmular: string | null }
export interface OpcionesBanco {
  /** Carpeta propia: la del emulador, la de los Link emulados y la lista de los añadidos. */
  datos: string
  /** 0: el que haya libre. */
  puerto?: number
  /** Primer puerto de las ventanas de los emulados. Sin él, los que haya libres. */
  ventanas?: number
  ritmoS?: number
}
export interface Banco { puerto: number; links: ReadonlyMap<string, LinkAbierto>; emulador: Emulador; parar: () => Promise<void> }

const Anadir = z.strictObject({ puerto: z.int().min(1024).max(65535), nombre: z.string().trim().min(1).max(40).optional() })
const Guardados = z.array(Anadir).max(20)
const NOMBRES: Record<string, string> = { villa: 'Villa', casa: 'Casa', finca: 'Finca', edificio: 'Edificio', comercio: 'Negocio', fabrica: 'Fábrica' }

/** Unos cuantos puertos libres, todos distintos. */
async function libres(cuantos: number): Promise<number[]> {
  const s = await Promise.all(Array.from({ length: cuantos }, () => new Promise<ReturnType<typeof createServer>>((ok, no) => { const x = createServer(); x.once('error', no); x.listen(0, '127.0.0.1', () => ok(x)) })))
  const p = s.map((x) => (x.address() as { port: number }).port)
  await Promise.all(s.map((x) => new Promise((ok) => x.close(ok))))
  return p
}

const plantaDe = (p: Puesto): Planta => ({
  perfil: p.perfil.id, serie: p.config.serie, encendido: () => p.operacion.planta.foto.encendido, escrituras: () => p.puerto?.cuentas.escrituras ?? 0, soltar: (suelto) => p.ajustarCable({ suelto }),
})

/** El servidor de la app: el emulador con sus Links, los añadidos y la biblioteca de protocolos, en un solo puerto de esta máquina. */
export async function abrir(o: OpcionesBanco): Promise<Banco> {
  const lugares = cargarLugares(RUTA_PLANTAS), perfiles = cargarPerfiles(), ventanas = o.ventanas ? lugares.map((_, i) => o.ventanas! + i) : await libres(lugares.length)
  const links = new Map<string, LinkAbierto>(), archivo = join(o.datos, 'links.json')
  let sinEmular: string | null = null
  const guardar = () => {
    mkdirSync(dirname(archivo), { recursive: true })
    writeFileSync(`${archivo}.tmp`, JSON.stringify([...links.values()].filter((l) => l.camino === 'ventana').map((l) => ({ puerto: l.puerto, nombre: l.nombre })), null, 2))
    renameSync(`${archivo}.tmp`, archivo)
  }
  const anadir = ({ puerto, nombre }: z.infer<typeof Anadir>) => {
    const l = new LinkAbierto({ id: `v${puerto}`, camino: 'ventana', nombre: nombre ?? `Puerto ${puerto}`, puerto, conexion: new PorVentana(puerto) })
    links.set(l.id, l)
    return l
  }

  const rutas: Rutas = async (camino, req, res) => {
    const [raiz, id, vista, ...resto] = camino, lee = req.method === 'GET'
    if ((raiz !== 'links' && raiz !== 'protocolos') || resto.length) return false
    const no = (codigo: number, que: string, mensaje: string) => { json(res, codigo, { codigo: que, mensaje }); return true }
    if (raiz === 'protocolos') {
      if (!lee) return no(405, 'metodo', 'Aquí solo se mira')
      const p = protocolos(perfiles, [...emulador.puestos].map(([nombre, x]) => ({ nombre, escena: x.config.escena, elegida: x.elegida, combinaciones: x.opciones() })))
      const dato = id ? p.uno(id) : p.lista()
      if (!dato || vista) return no(404, 'no_existe', 'No hay ese protocolo')
      json(res, 200, dato)
      return true
    }
    if (!id) {
      if (lee) { json(res, 200, { links: [...links.values()].map((l) => l.ficha), caminos: (Object.keys(CAMINOS) as Camino[]).map((c) => ({ id: c, ...CAMINOS[c] })), sinEmular } satisfies ListaLinks); return true }
      if (req.method !== 'POST') return no(405, 'metodo', 'Método no admitido')
      const e = Anadir.safeParse(await cuerpo(req))
      if (!e.success) return no(400, 'entrada', 'El puerto va de 1024 a 65535')
      if (e.data.puerto === emulador.puerto || ventanas.includes(e.data.puerto) || links.has(`v${e.data.puerto}`)) return no(409, 'ya_esta', 'Ese Link ya está en la lista')
      if (links.size >= 23) return no(409, 'muchos', 'No caben más')
      const l = anadir(e.data)
      guardar()
      json(res, 200, l.ficha)
      return true
    }
    const l = links.get(id)
    if (!l) return no(404, 'no_existe', 'No hay ese Link')
    if (!vista && req.method === 'DELETE') {
      if (l.camino !== 'ventana') return no(409, 'emulado', 'Los emulados no se quitan')
      l.cerrar(); links.delete(id); guardar()
      json(res, 200, { ok: true })
      return true
    }
    if (vista === 'pruebas' && req.method === 'POST') {
      if (l.probando) return no(409, 'probando', 'Ya se está probando')
      const p = l.planta ? emulador.puestos.get(l.planta) : undefined
      l.probando = true; l.pruebas = []; l.cambio()
      void probar(l, p ? plantaDe(p) : null, (r) => { l.pruebas = [...l.pruebas!, r]; l.cambio() })
        .catch((e: Error) => { l.pruebas = [...l.pruebas!, { que: 'La prueba', bien: false, dato: e.message }] })
        .finally(() => { l.probando = false; l.cambio() })
      json(res, 200, l.ficha)
      return true
    }
    if (!lee) return no(405, 'metodo', 'Método no admitido')
    if (!vista) { json(res, 200, l.ficha); return true }
    if (vista === 'perfil') { const p = await l.perfil(); return p ? (json(res, 200, p), true) : no(404, 'no_existe', 'Aún no se ha reconocido ningún inversor') }
    if (vista === 'vivo') { vivo(l, req, res); return true }
    return no(404, 'no_existe', 'Ruta desconocida')
  }

  const emulador: Emulador = await arrancar({ plantas: lugares, perfiles, datos: o.datos, puerto: o.puerto ?? 0, ventanas: ventanas.map((n) => `http://127.0.0.1:${n}`), rutas })
  const puestos = [...emulador.puestos]
  const agentes = await encenderAgentes(puestos.map(([nombre, p], i) => ({ ruta: p.puerto!.opciones.ruta, datos: join(o.datos, 'links', nombre), puerto: ventanas[i]!, ritmoS: o.ritmoS ?? 5 })))
    .catch((e: Error) => { sinEmular = e.message; return null })
  if (agentes) puestos.forEach(([nombre, p], i) => links.set(nombre, new LinkAbierto({ id: nombre, camino: 'emulado', nombre: NOMBRES[p.config.escena] ?? nombre, planta: nombre, conexion: new PorVentana(ventanas[i]!) })))
  try { for (const x of Guardados.parse(JSON.parse(readFileSync(archivo, 'utf8')))) anadir(x) } catch { /* aún no hay */ }

  return {
    puerto: emulador.puerto, links, emulador,
    parar: async () => {
      for (const l of links.values()) l.cerrar()
      await agentes?.parar()
      await emulador.parar()
    },
  }
}

function vivo(l: LinkAbierto, req: IncomingMessage, res: ServerResponse): void {
  const c = canal(req, res), dejar = l.oir((e) => { if (!c.lleno()) c.manda(e.que, e.dato) }), latido = setInterval(() => c.manda('latido', 0), 10_000)
  res.on('close', () => { clearInterval(latido); dejar() })
}
