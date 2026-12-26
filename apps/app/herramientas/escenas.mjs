/**
 * Trae a la app los edificios que ya estén en packages/escenas/salida y escribe src/escena/catalogo.ts.
 * Los que falten usan el render de prueba. node herramientas/escenas.mjs
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const aqui = (r) => fileURLToPath(new URL(r, import.meta.url))
const NOMBRES = { casa: 'Casa', villa: 'Villa', edificio: 'Edificio', comercio: 'Comercio', fabrica: 'Fábrica', finca: 'Finca' }
/** Altura del alero, de 0 a 1: ahí nace la curva del día. Se ajusta a ojo por edificio. */
const ALERO = { prueba: 0.17 }
const CABLES = { paneles: ['paneles_inversor', 1], bateria: ['bateria_inversor', -1], casa: ['inversor_casa', 1], calle: ['red_inversor', -1] }
const lineas = []
for (const [id, nombre] of Object.entries(NOMBRES)) {
  const origen = aqui(`../../../packages/escenas/salida/${id}`), hay = existsSync(`${origen}/escena.json`), de = hay ? id : 'prueba'
  if (hay) {
    rmSync(aqui(`../public/escenas/${id}`), { recursive: true, force: true })
    cpSync(origen, aqui(`../public/escenas/${id}`), { recursive: true })
    mkdirSync(aqui('../assets/escenas'), { recursive: true })
    for (const x of ['dia', 'noche']) copyFileSync(`${origen}/${x}.webp`, aqui(`../assets/escenas/${id}-${x}.webp`))
  }
  const J = JSON.parse(readFileSync(aqui(`../public/escenas/${de}/escena.json`), 'utf8'))
  const cables = Object.fromEntries(Object.entries(CABLES).flatMap(([k, [f, s]]) => { const t = J.flujos[f]?.tramos.filter((z) => !z.oculto).flatMap((z) => z.puntos.map((p) => [p[0], p[1]])); return t?.length > 1 ? [[k, s > 0 ? t : t.reverse()]] : [] }))
  lineas.push(`  ${id}: { nombre: '${nombre}', ruta: '/escenas/${de}', proporcion: ${+(J.ancho / J.alto).toFixed(4)}, alero: ${ALERO[de] ?? 0.17}, dia: require('../../assets/escenas/${de}-dia.webp') as number, noche: require('../../assets/escenas/${de}-noche.webp') as number, cables: ${JSON.stringify(cables)} },`)
  console.log(id, hay ? 'del paquete' : 'provisional')
}
writeFileSync(aqui('../src/escena/catalogo.ts'), `// Generado por herramientas/escenas.mjs. No editar.
import type { Api } from '@electsun/contratos'
import type { Tramo } from './flujos'
import type { Punto2 } from './paquete'

export interface Edificio {
  nombre: string
  /** Carpeta del paquete, servida por la web. */
  ruta: string
  proporcion: number
  /** Altura del alero, de 0 a 1: ahí nace la curva del día. */
  alero: number
  /** Respaldo sin WebGL. */
  dia: number
  noche: number
  /** Cables a la vista, en el sentido de la app. */
  cables: Partial<Record<Tramo, readonly Punto2[]>>
}
export const EDIFICIOS: Record<Api.Escena, Edificio> = {
${lineas.join('\n')}
}
`)
