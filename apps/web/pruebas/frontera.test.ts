/** Las dos fuentes tienen que dar lo mismo a las vistas: si a una le falta algo, un parche del diseñador o el modo ficticio se rompen. */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = path.resolve(import.meta.dirname, '../src'), FICTICIA = path.join(SRC, 'fuentes/ficticia')
const archivos = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? archivos(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []))
const VISTAS = archivos(SRC).filter((f) => !f.startsWith(path.join(SRC, 'fuentes')) && !f.startsWith(path.join(SRC, 'datos')))
/** Los nombres que un archivo trae de otro. Los tipos sueltos no cuentan: de esos se ocupa el compilador. */
const trae = (f: string) => [...fs.readFileSync(f, 'utf8').matchAll(/(import|export)\s+(type\s+)?\{([^}]*)\}\s*from\s*'(\.[^']+)'/g)].filter((m) => !m[2]).map((m) => ({ de: path.resolve(path.dirname(f), m[4]!), que: m[3]!.split(',').map((x) => x.trim()).filter((x) => x && !x.startsWith('type ')).map((x) => x.split(/\s+as\s+/)[0]!) }))
const da = async (f: string) => new Set(Object.keys((await import(f)) as object))
const usan = new Map<string, Set<string>>()
for (const v of VISTAS) for (const { de, que } of trae(v)) if (de.startsWith(path.join(SRC, 'datos') + path.sep) || de === path.join(SRC, 'fuentes/motor.ts')) { const s = usan.get(de) ?? new Set(); for (const q of que) s.add(q); usan.set(de, s) }

describe('la frontera entre las vistas y los datos', () => {
  it('las vistas la usan', () => expect([...usan.keys()].map((f) => path.basename(f))).toEqual(expect.arrayContaining(['modelo.ts', 'sistemas.ts', 'flota.ts', 'ficha.ts', 'app.ts', 'motor.ts'])))
  for (const [f, que] of usan) {
    const rel = path.relative(SRC, f), otro = rel.startsWith('datos') ? path.join(FICTICIA, rel) : path.join(FICTICIA, 'motor.ts')
    it(`${rel}: la real y la ficticia dan lo que se les pide`, async () => { const R = await da(f), F = await da(otro); expect([...que].filter((q) => !R.has(q)), 'falta en la real').toEqual([]); expect([...que].filter((q) => !F.has(q)), 'falta en la ficticia').toEqual([]) })
  }
  it('ninguna vista llega a la API ni a una fuente saltándose la frontera', () => { const D = new Set([path.join(SRC, 'main.tsx'), path.join(SRC, 'contexto.tsx')]); expect(VISTAS.filter((f) => !D.has(f) && !f.startsWith(path.join(SRC, 'entrada')) && /from '[^']*(fuentes\/(real|ficticia)|@electsun\/contratos)/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(SRC, f))).toEqual([]) })
  it('la fuente real no sabe nada de la ficticia', () => expect([...archivos(path.join(SRC, 'fuentes/real')), ...archivos(path.join(SRC, 'datos'))].filter((f) => /ficticia/.test(fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''))).map((f) => path.relative(SRC, f))).toEqual([]))
})
