/** El color de la app va con la hora de verdad y nunca con la que se mira; las noches de las gráficas y los colores de los strings salen iguales en todas. */
import { describe, expect, it } from 'vitest'
import { color, colorString, STRINGS } from '../tokens.ts'
import { PONE, SALE, salePone } from '../src/fuentes/ficticia/datos/modelo.ts'
import { resume, TOPE_LINEAS } from '../src/graficas/muchos.ts'
import type { Linea } from '../src/graficas/Traza'
import { DIA_ANCHO, nochesDe } from '../src/graficas/ventana.ts'
import { buenRato, CALMA, minutosDelTema, temaA } from '../src/ui/tema.ts'
import fs from 'node:fs'

describe('el tema', () => {
  it('lo elegido en Ajustes no depende de ninguna hora', () => { for (const h of [0, 6, 12, 18.5, 23]) { expect(temaA('dia', h)).toBe('dia'); expect(temaA('noche', h)).toBe('noche') } })
  it('se pone antes de dibujar, y ningún fondo del tema se funde por su cuenta: la barra se quedaba blanca de noche', () => {
    const lee = (f: string) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), m = lee('main.tsx')
    expect(m.indexOf('visteAlAbrir()\n')).toBeGreaterThan(0); expect(m.indexOf('visteAlAbrir()\n')).toBeLessThan(m.indexOf('createRoot(document'))
    expect(lee('estilos.css')).not.toMatch(/transition:[^;}]*background(-color)? var\(--efectoLento\)/)
  })
  it('según la hora: de día claro y de noche oscuro', () => { expect(temaA('hora', 12)).toBe('dia'); expect(temaA('hora', 21)).toBe('noche'); expect(temaA('hora', 3)).toBe('noche') })
  it('los minutos que se le dan al binario son los del cambio', () => { const [a, z] = minutosDelTema(); for (const [m, t] of [[a - 1, 'noche'], [a, 'dia'], [z - 1, 'dia'], [z, 'noche']] as const) expect(temaA('hora', m / 60)).toBe(t); expect(a).toBeGreaterThan(300); expect(z).toBeLessThan(1200) })
  it('el contexto lo calcula con la hora de verdad, no con la que se mira', () => {
    const c = fs.readFileSync(new URL('../src/contexto.tsx', import.meta.url), 'utf8'); expect(c).toMatch(/tema = useTemaPuesto\(ahora,/); expect(c).not.toMatch(/temaA\(/)
  })
  const quieto = { sinTocar: CALMA, mirando: false, hoja: false, escribe: false }
  it('al anochecer cambia tras un rato sin tocar', () => { expect(buenRato(quieto)).toBe(true); expect(buenRato({ ...quieto, sinTocar: Infinity })).toBe(true) })
  it('y no mientras se toca, se mira otra hora, hay una hoja abierta o se escribe', () => { for (const q of [{ sinTocar: CALMA - 1 }, { mirando: true }, { hoja: true }, { escribe: true }]) expect(buenRato({ ...quieto, ...q })).toBe(false) })
})

describe('las noches', () => {
  const sol = (i: number): [number, number] => [7 - i * 0.1, 18 + i * 0.1]
  it('un día: hasta que sale y desde que se pone', () => expect(nochesDe([0, 24], 1, sol, 600)).toEqual([[0, 7], [18, 24]]))
  it('varios: una por noche, con el sol de cada día', () => {
    const N = nochesDe([0, 72], 3, sol, 200); expect(N).toHaveLength(4); expect(N[0]).toEqual([0, 7]); expect(N[1]![0]).toBeCloseTo(18); expect(N[1]![1]).toBeCloseTo(24 + 6.9); expect(N[2]![0]).toBeCloseTo(24 + 18.1); expect(N[3]![0]).toBeCloseTo(48 + 18.2); expect(N[3]![1]).toBe(72)
  })
  it('de cerca, solo las que asoman', () => { expect(nochesDe([9, 16], 1, sol, 2000)).toEqual([]); expect(nochesDe([17, 20], 1, sol, 2000)).toEqual([[18, 24]]); expect(nochesDe([30, 45], 3, sol, 900)).toHaveLength(2) })
  it('con demasiados días, ninguna', () => { expect(nochesDe([0, 720], 30, sol, DIA_ANCHO - 1)).toEqual([]); expect(nochesDe([0, 720], 30, sol, DIA_ANCHO)).toHaveLength(31) })
  it('las de hoy son las de la gráfica principal; las de otro día, las suyas', () => { expect(salePone(0)).toEqual([SALE, PONE]); expect(salePone(200)[0]).not.toBeCloseTo(SALE, 1) })
})

describe('un color por string', () => {
  it('ocho distintos, en los dos temas, y ninguno es de otra cosa', () => {
    for (const t of [color.dia, color.noche]) { const S = Array.from({ length: STRINGS }, (_, i) => t[`string${i + 1}` as 'string1']); expect(new Set(S).size).toBe(8); for (const k of ['sol', 'solTrazo', 'bateria', 'bateriaTrazo', 'casa', 'calle', 'bien', 'aviso', 'falla', 'fallaViva'] as const) expect(S).not.toContain(t[k]) }
    expect(STRINGS).toBe(TOPE_LINEAS); expect(colorString(2)).toBe('var(--string3)')
  })
  const L = (n: number, flojo: number, k: number): Linea[] => Array.from({ length: n }, (_, i) => ({ id: `a${i}`, nombre: `${i + 1}`, v: Array(144).fill(i === flojo ? k : 10), color: colorString(i), fina: true }))
  it('con más de ocho, la que se señala lleva su color, y la que no da casi nada, el de falla', () => {
    expect(resume(L(20, 4, 5), 'strings').find((q) => q.id === 'a4')!.color).toBe(colorString(4)); expect(resume(L(20, 4, 0.5), 'strings').find((q) => q.id === 'a4')!.color).toBe('var(--fallaViva)')
    expect(resume(L(20, 4, 5), 'strings', 'a10').find((q) => q.id === 'a10')!.color).toBe(colorString(10))
  })
  it('hasta ocho, tal cual', () => { const S = L(8, 0, 10); expect(resume(S, 'strings')).toBe(S) })
})
