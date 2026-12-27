/**
 * Escribe src/casa/escena/catalogo.ts con los edificios que ya estén en packages/escenas/salida: node herramientas/escenas.mjs
 * Un edificio sin paquete usa la casa y no sale en el selector.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
const aqui = (r) => fileURLToPath(new URL(r, import.meta.url))
const NOMBRES = { casa: 'Casa', villa: 'Villa', edificio: 'Edificio', comercio: 'Comercio', fabrica: 'Fábrica', finca: 'Finca' }
const CABLES = { paneles: ['paneles_inversor', 1], bateria: ['bateria_inversor', -1], casa: ['inversor_casa', 1], calle: ['red_inversor', -1] }
const r4 = (v) => +v.toFixed(4)

/** Lo más alto de la escena, jardín incluido, en 40 columnas. Con eso la luna no se esconde tras las palmas. */
async function copas(archivo) {
  const { data, info } = await sharp(archivo).greyscale().raw().toBuffer({ resolveWithObject: true }), n = 40
  return Array.from({ length: n + 1 }, (_, i) => { const x = Math.min(info.width - 1, Math.round((i / n) * info.width)); let y = 0; while (y < info.height && data[(y * info.width + x) * info.channels] < 60) y += 2; return r4(Math.min(1, y / info.height)) })
}

const lineas = [], respaldos = [], usadas = new Map()
for (const [id, nombre] of Object.entries(NOMBRES)) {
  const origen = aqui(`../../../packages/escenas/salida/${id}`), listo = existsSync(`${origen}/escena.json`) && existsSync(`${origen}/respaldo-dia.webp`), de = listo ? id : 'casa'
  if (listo) {
    for (const [x, n] of [['dia', 'Dia'], ['noche', 'Noche']]) respaldos.push(`import ${id}${n} from '../../../../../packages/escenas/salida/${id}/respaldo-${x}.webp'`)
    const J = JSON.parse(readFileSync(`${origen}/escena.json`, 'utf8'))
    const cables = Object.fromEntries(Object.entries(CABLES).flatMap(([k, [f, s]]) => { const t = (J.flujos[f]?.tramos ?? []).filter((z) => !z.oculto).map((z) => z.puntos.map((p) => [r4(p[0]), r4(p[1])])); return t.length ? [[k, s > 0 ? t : t.map((z) => z.reverse()).reverse()]] : [] }))
    usadas.set(id, `ruta: '/escenas/${id}', proporcion: ${r4(J.ancho / J.alto)}, caja: ${JSON.stringify(J.caja)}, alero: ${J.alero}, techo: ${JSON.stringify(J.techo)}, equipos: ${JSON.stringify(J.equipos)}, copas: ${JSON.stringify(await copas(`${origen}/${J.alfa}`))}, dia: ${id}Dia, noche: ${id}Noche, cables: ${JSON.stringify(cables)}`)
    console.log(id, 'listo')
  } else console.log(id, 'todavía no: usa la casa')
  lineas.push([id, nombre, de, listo])
}
writeFileSync(aqui('../src/casa/escena/catalogo.ts'), `// Generado por herramientas/escenas.mjs. No editar.
${respaldos.join('\n')}
import type { Api } from '@electsun/contratos'
import type { Tramo } from './flujos'
import type { Punto2 } from './paquete'

/** Cajas y puntos en fracción de la imagen, con el origen arriba a la izquierda. */
export interface Edificio {
  nombre: string
  /** Si tiene su propio render. Los demás enseñan la casa y no se ofrecen en el selector. */
  listo: boolean
  /** Carpeta del paquete, servida por el emulador. */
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
  dia: string
  noche: string
  /** Tramos de cable a la vista, en el sentido de los contratos. */
  cables: Partial<Record<Tramo, readonly (readonly Punto2[])[]>>
}
type Render = Omit<Edificio, 'nombre' | 'listo'>
${[...usadas].map(([id, t]) => `const ${id}: Render = { ${t} }`).join('\n')}
export const EDIFICIOS: Record<Api.Escena, Edificio> = {
${lineas.map(([id, nombre, de, listo]) => `  ${id}: { nombre: '${nombre}', listo: ${listo}, ...${de} },`).join('\n')}
}
`)
