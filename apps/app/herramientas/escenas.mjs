/**
 * Trae a la app los edificios que ya estén en packages/escenas/salida y escribe src/escena/catalogo.ts.
 * Un edificio sin paquete usa la casa y no sale en el selector. node herramientas/escenas.mjs
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
const aqui = (r) => fileURLToPath(new URL(r, import.meta.url))
const NOMBRES = { casa: 'Casa', villa: 'Villa', edificio: 'Edificio', comercio: 'Comercio', fabrica: 'Fábrica', finca: 'Finca' }
/** Medidas de la casa mientras su paquete no las traiga. El formato es el de `medidas()` en packages/escenas/fuente/estudio.py. */
const SIN_MEDIDAS = { caja: [0.147, 0.335, 0.905, 0.9], alero: 0.335, techo: [[0.147, 0.485], [0.29, 0.376], [0.37, 0.39], [0.448, 0.336], [0.905, 0.433]], equipos: [0.545, 0.62, 0.715, 0.79] }
const CABLES = { paneles: ['paneles_inversor', 1], bateria: ['bateria_inversor', -1], casa: ['inversor_casa', 1], calle: ['red_inversor', -1] }
const r4 = (v) => +v.toFixed(4)

/** En los paquetes sin `equipos` el cable cruza los paneles y el césped: solo se enseña lo que va por la pared de equipos. */
function podar(J) {
  if (J.equipos) return J
  const [x0, y0, x1, y1] = SIN_MEDIDAS.equipos, dentro = ([x, y]) => x > x0 - 0.03 && x < x1 + 0.03 && y > y0 - 0.03 && y < y1 + 0.09
  for (const f of Object.values(J.flujos)) for (const t of f.tramos) if (!t.puntos.every(dentro)) t.oculto = true
  return J
}
/** Lo más alto de la escena, jardín incluido, en 40 columnas. Con eso la luna no se esconde tras las palmas. */
async function copas(archivo) {
  const { data, info } = await sharp(archivo).greyscale().raw().toBuffer({ resolveWithObject: true }), n = 40
  return Array.from({ length: n + 1 }, (_, i) => { const x = Math.min(info.width - 1, Math.round((i / n) * info.width)); let y = 0; while (y < info.height && data[(y * info.width + x) * info.channels] < 60) y += 2; return r4(Math.min(1, y / info.height)) })
}

const lineas = [], usadas = new Map()
for (const [id, nombre] of Object.entries(NOMBRES)) {
  const origen = aqui(`../../../packages/escenas/salida/${id}`), listo = existsSync(`${origen}/escena.json`) && existsSync(`${origen}/respaldo-dia.webp`), de = listo ? id : 'casa'
  if (listo) {
    const destino = aqui(`../public/escenas/${id}`)
    rmSync(destino, { recursive: true, force: true }); cpSync(origen, destino, { recursive: true })
    mkdirSync(aqui('../assets/escenas'), { recursive: true })
    for (const x of ['dia', 'noche']) { copyFileSync(`${origen}/respaldo-${x}.webp`, aqui(`../assets/escenas/${id}-${x}.webp`)); rmSync(`${destino}/respaldo-${x}.webp`) }
    const J = podar(JSON.parse(readFileSync(`${origen}/escena.json`, 'utf8')))
    writeFileSync(`${destino}/escena.json`, JSON.stringify(J))
    const cables = Object.fromEntries(Object.entries(CABLES).flatMap(([k, [f, s]]) => { const t = (J.flujos[f]?.tramos ?? []).filter((z) => !z.oculto).map((z) => z.puntos.map((p) => [r4(p[0]), r4(p[1])])); return t.length ? [[k, s > 0 ? t : t.map((z) => z.reverse()).reverse()]] : [] }))
    const m = { ...SIN_MEDIDAS, ...Object.fromEntries(Object.keys(SIN_MEDIDAS).flatMap((k) => (J[k] ? [[k, J[k]]] : []))) }
    usadas.set(id, `ruta: '/escenas/${id}', proporcion: ${r4(J.ancho / J.alto)}, caja: ${JSON.stringify(m.caja)}, alero: ${m.alero}, techo: ${JSON.stringify(m.techo)}, equipos: ${JSON.stringify(m.equipos)}, copas: ${JSON.stringify(await copas(`${origen}/${J.alfa}`))}, dia: require('../../assets/escenas/${id}-dia.webp') as number, noche: require('../../assets/escenas/${id}-noche.webp') as number, cables: ${JSON.stringify(cables)}`)
    console.log(id, J.equipos ? 'con sus medidas' : 'con medidas por defecto')
  } else console.log(id, 'todavía no: usa la casa')
  lineas.push([id, nombre, de, listo])
}
writeFileSync(aqui('../src/escena/catalogo.ts'), `// Generado por herramientas/escenas.mjs. No editar.
import type { Api } from '@electsun/contratos'
import type { Tramo } from './flujos'
import type { Punto2 } from './paquete'

/** Cajas y puntos en fracción de la imagen, con el origen arriba a la izquierda. */
export interface Edificio {
  nombre: string
  /** Si tiene su propio render. Los demás enseñan la casa y no se ofrecen en el selector. */
  listo: boolean
  /** Carpeta del paquete, servida por la web. */
  ruta: string
  proporcion: number
  /** El edificio sin jardín: [x0, y0, x1, y1]. */
  caja: readonly [number, number, number, number]
  /** Lo más alto del edificio. */
  alero: number
  /** Silueta del techo, de izquierda a derecha. */
  techo: readonly Punto2[]
  /** La pared de los equipos: a donde se acerca la vista. */
  equipos: readonly [number, number, number, number]
  /** Lo más alto de la escena, jardín incluido, por columnas. */
  copas: readonly number[]
  /** Respaldo sin WebGL y primera imagen mientras cargan las capas. */
  dia: number
  noche: number
  /** Tramos de cable a la vista, en el sentido de la app. */
  cables: Partial<Record<Tramo, readonly (readonly Punto2[])[]>>
}
type Render = Omit<Edificio, 'nombre' | 'listo'>
${[...usadas].map(([id, t]) => `const ${id}: Render = { ${t} }`).join('\n')}
export const EDIFICIOS: Record<Api.Escena, Edificio> = {
${lineas.map(([id, nombre, de, listo]) => `  ${id}: { nombre: '${nombre}', listo: ${listo}, ...${de} },`).join('\n')}
}
`)
