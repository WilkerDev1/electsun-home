/** Las cuentas del mapa: quién va con quién, cuál manda en el grupo, a dónde hay que acercarse y dónde caben los nombres. */
import { describe, expect, it } from 'vitest'
import { color } from '../tokens'
import { enMapa } from '../src/datos/mapa.ts'
import { abre, acerca, cajaDe, enGrados, entre, kDe, rotula, sujeta, vecino, zoomDe } from '../src/graficas/andar.ts'
import { agrupa, diceGrupo, encuadra, escalon, GRAVE, JUNTOS, TOPE, type Caja, type Sitio } from '../src/graficas/grupos.ts'
import { colores, estilo, mezcla } from '../src/graficas/calles/estilo.ts'
import { aspecto, FORMA_ESTADO, type Punto } from '../src/graficas/Mapa'
import { FLOTA } from '../src/fuentes/ficticia/datos/flota.ts'

const s = (id: string, x: number, y: number, estado: Sitio['estado'] = 'bien'): Sitio => ({ id, x, y, estado }), PAIS: Caja = [18, 6, 968, 680]
let n = 5; const al = () => ((n = (n * 16807) % 2147483647) / 2147483647), ESTADOS = Object.keys(GRAVE) as Sitio['estado'][]
/** Amontonados en unos pocos sitios, como en la vida. */
const muchos = (cuantos: number) => { n = 5; const P = Array.from({ length: 12 }, () => [60 + al() * 860, 60 + al() * 560]); return Array.from({ length: cuantos }, (_, i) => { const p = P[Math.floor(al() * 12)]!; return s(`q${i}`, p[0]! + (al() - 0.5) * 50, p[1]! + (al() - 0.5) * 50, al() < 0.85 ? 'bien' : ESTADOS[Math.floor(al() * 5)]) }) }

describe('los grupos', () => {
  it('junta los que se pisan a esa escala y los separa al acercarse', () => {
    const S = [s('a', 100, 100), s('b', 110, 100), s('c', 400, 400)]
    expect(agrupa(S, 1, 30).map((g) => g.de.length).sort()).toEqual([1, 2]); expect(agrupa(S, 3.1, 30)).toHaveLength(3)
    expect(agrupa(S, 1, 30).find((g) => g.de.length === 2)).toMatchObject({ x: 105, y: 100 }); expect(agrupa([], 1, 30)).toEqual([])
  })
  it('el peor va siempre el primero: una falla no se esconde detrás de un número', () => {
    const S = muchos(1000)
    for (const k of [0.36, 1, 3, 12]) for (const g of agrupa(S, k, JUNTOS)) expect(GRAVE[S[g.de[0]!]!.estado]).toBe(Math.min(...g.de.map((i) => GRAVE[S[i]!.estado])))
  })
  it('nadie se pierde ni sale dos veces, y lo de otro grupo queda a su distancia', () => {
    const S = muchos(1000), G = agrupa(S, 0.5, JUNTOS); expect(G.flatMap((g) => g.de).sort((a, b) => a - b)).toEqual(S.map((_, i) => i)); expect(G.length).toBeLessThan(80)
    const C = G.map((g) => S[g.de[0]!]!); C.forEach((a, i) => C.forEach((b, j) => { if (j > i) expect(Math.hypot(a.x - b.x, a.y - b.y) * 0.5).toBeGreaterThanOrEqual(JUNTOS - 1e-9) }))
  })
  it('con 1.000 se rehace en lo que dura un fotograma', () => { const S = muchos(1000); agrupa(S, 1); const t = performance.now(); for (let i = 0; i < 20; i++) agrupa(S, 0.4 + i / 10); expect((performance.now() - t) / 20).toBeLessThan(16) })
  it('dentro de un escalón no cambian, y el escalón nunca se pasa', () => { expect(escalon(1)).toBe(1); expect(escalon(1.4)).toBe(1); expect(escalon(1.42)).toBeCloseTo(Math.SQRT2); for (const k of [0.3, 0.77, 5, 23]) { expect(escalon(k)).toBeLessThanOrEqual(k * 1.0001); expect(escalon(k)).toBeGreaterThan(k / 1.42) } })
  it('tiene la forma y el color del peor; si todos van bien, el color de la mayoría', () => {
    const x = FLOTA[0]!, p = (estado: Sitio['estado'], f: Punto['f']): Punto => ({ x: { ...x, estado }, f, kw: 1 })
    expect(aspecto([p('falla', 'sol'), p('bien', 'sol')])).toMatchObject({ forma: FORMA_ESTADO.falla, relleno: 'var(--fallaViva)' }); expect(aspecto([p('sinluz', 'bateria'), p('aviso', 'sol')])).toMatchObject({ forma: 'gema', borde: 'var(--fallaViva)', relleno: 'var(--bateria)' })
    expect(aspecto([p('bien', 'sol'), p('bien', 'calle'), p('bien', 'calle')]).relleno).toBe('var(--calle)'); expect(aspecto([p('sindatos', null)])).toMatchObject({ relleno: 'var(--celda)', raya: true }); expect(aspecto(Array(900).fill(p('bien', 'sol'))).r).toBeLessThan(21)
  })
  it('se dice con palabras', () => { expect(diceGrupo(['falla', 'bien', 'sindatos', 'sindatos'])).toBe('4 sistemas, 1 con falla, 2 sin datos'); expect(diceGrupo(['bien', 'bien'])).toBe('2 sistemas') })
})

describe('abrir un grupo', () => {
  it('se acerca hasta que se separan, y allí de verdad van aparte', () => {
    for (const S of [[s('a', 100, 100), s('b', 103, 101), s('c', 101, 104)], muchos(300)]) for (const g of agrupa(S, 0.4, JUNTOS).filter((q) => q.de.length > 1)) {
      const v = abre(g, S, 360, 260, JUNTOS, TOPE); if (!v) continue
      expect(v.k).toBeGreaterThan(0.4); const D = g.de.map((i) => S[i]!); expect(agrupa(D, escalon(v.k), JUNTOS).length).toBeGreaterThan(1); for (const q of D) expect(Math.abs(q.x - v.x) * v.k).toBeLessThanOrEqual(180)
    }
  })
  it('en el mismo sitio no hay a dónde acercarse', () => { const S = [s('a', 100, 100), s('b', 100, 100), s('c', 100.1, 100)]; expect(abre(agrupa(S, 1)[0]!, S, 360, 260, JUNTOS, TOPE)).toBeNull() })
})

describe('moverse', () => {
  it('encuadra lo que se pide y no deja que el país se pierda', () => {
    const v = encuadra(PAIS, 380, 260); expect(v.k).toBeCloseTo(260 / 674); expect(encuadra([5, 5, 5, 5], 100, 100, 9)).toEqual({ x: 5, y: 5, k: 9 }); expect(cajaDe([{ x: 1, y: 9 }, { x: 4, y: 2 }])).toEqual([1, 2, 4, 9])
    expect(sujeta({ x: -500, y: 9999, k: 0.01 }, PAIS, 0.3, 24)).toEqual({ x: 18, y: 680, k: 0.3 })
  })
  it('acercar deja quieto lo que hay bajo los dedos', () => { const v = { x: 300, y: 300, k: 1 }, z = acerca(v, 3, 50, -20, 0.3, 24); expect(z.x + 50 / z.k).toBeCloseTo(350); expect(z.y - 20 / z.k).toBeCloseTo(280); expect(acerca(v, 100, 0, 0, 0.3, 24).k).toBe(24) })
  it('va de una vista a otra sin rodeos', () => { const a = { x: 300, y: 300, k: 1 }, z = acerca(a, 4, 60, 10, 0.3, 24); expect(entre(a, z, 0)).toEqual(a); const m = entre(a, z, 0.5); expect(m.x + 60 / m.k).toBeCloseTo(360); expect(entre(a, z, 1).x).toBeCloseTo(z.x); expect(entre(a, { ...a, x: 400 }, 0.5).x).toBeCloseTo(350) })
  it('las flechas van al de ese lado', () => { const G = [{ x: 0, y: 0 }, { x: 10, y: 1 }, { x: 4, y: 30 }, { x: -5, y: 0 }]; expect(vecino(G, 0, 'ArrowRight')).toBe(1); expect(vecino(G, 0, 'ArrowDown')).toBe(2); expect(vecino(G, 0, 'ArrowLeft')).toBe(3); expect(vecino(G, 0, 'ArrowUp')).toBe(-1); expect(vecino(G, 0, 'a')).toBe(-1) })
  it('la silueta y las calles hablan del mismo sitio y de la misma escala', () => {
    const p = enMapa(18.486, -69.931), g = enGrados(p.x, p.y); expect(g.lat).toBeCloseTo(18.486, 6); expect(g.lon).toBeCloseTo(-69.931, 6); expect(kDe(zoomDe(3.3))).toBeCloseTo(3.3)
    // A zoom 10, MapLibre pone 512 × 2^10 px en los 360 grados.
    const grado = enMapa(18, -69).x - enMapa(18, -70).x; expect(grado * kDe(10)).toBeCloseTo((512 * 1024) / 360, 3)
  })
})
describe('los nombres al lado', () => {
  const r = (id: string, x: number, grave: number, mas = {}) => ({ id, nombre: id, x, y: 100, r: 8, grave, solo: true, on: false, ...mas }), D = { w: 400, h: 200, cx: 200, cy: 100, cerca: false }, v = { x: 200, y: 100, k: 1 }
  it('con el país entero, solo los graves y el señalado, sin pisarse ni salirse', () => { const R = [r('Uno', 40, 0), r('Dos', 60, 4), r('Tres', 200, 4, { on: true }), r('Cuatro', 390, 1)], T = rotula(R, D, v); expect(T.map((q) => q.id)).toEqual(['Tres', 'Uno', 'Cuatro']); expect(T[2]!.dx).toBeLessThan(0) })
  it('un grupo no lleva nombre y nadie le tapa el número', () => { const T = rotula([r('Uno', 100, 4), r('Grupo', 130, 4, { solo: false, r: 15 })], { ...D, cerca: true }, v); expect(T.map((q) => q.id)).toEqual(['Uno']); expect(T[0]!.dx).toBeLessThan(0) })
})
describe('el estilo de las calles', () => {
  it('no pide nada a otro servidor y las letras son las nuestras', () => { globalThis.location ??= { href: 'https://app.test/' } as Location; const e = estilo('dia'), t = JSON.stringify(e); expect(t.match(/https?:\/\/[^"/]+/g)!.every((u) => u === new URL(location.href).origin)).toBe(true); expect(e.glyphs).toBeUndefined(); expect(e.sprite).toBeUndefined(); expect(t).not.toMatch(/"pois"|icon-image/) })
  it('de día y de noche la tierra se distingue del agua y la letra se lee', () => {
    const L = (c: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! }, contra = (a: string, b: string) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05) }
    for (const t of ['dia', 'noche'] as const) { const c = colores(t); expect(contra(c.letra, c.tierra)).toBeGreaterThan(7); expect(contra(c.letra2, c.tierra)).toBeGreaterThan(4.5); expect(contra(c.agua, c.tierra)).toBeGreaterThan(1.08); for (const f of ['sol', 'fallaViva'] as const) expect(contra(color[t][f], c.tierra)).toBeGreaterThan(1.9) }
    expect(mezcla('#000000', '#ffffff', 0.5)).toBe('#808080')
  })
})
