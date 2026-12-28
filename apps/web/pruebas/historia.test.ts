/** El Historial: la tira de tiempo y la lista, sin pantalla. Al arrastrar no cambia ni un número, y las dos vistas cuentan lo mismo. */
import { describe, expect, it } from 'vitest'
import type { Carril, DiaL, EventoL, Gravedad } from '../src/datos/alerta.ts'
import { diceTramo, msDe } from '../src/fuentes/real/adaptar/tiempo.ts'
import { cuandoFila, cuentaDe, diasPara, filasDe, pasa, porDia, reparte, SIN_FILTRO, tandas } from '../src/pantallas/alerta/historia.ts'
import { abreEn, acercaEn, alcanceDe, ALCANCES, casilla, CERCA, D, dentro, desgoma, entero, entre, goma, H, junta, LEJOS, M, pellizca, piezas, rueda, sitios, topes, UNA, type Junto, type Tramo } from '../src/pantallas/alerta/tira.ts'
import { diceElegido } from '../src/ui/Elige.tsx'
import { seccionVista } from '../src/pantallas/sistema/Sistema.tsx'

const HOY = 20_816, Z = 'America/Santo_Domingo', AHORA = msDe(HOY, 14, Z), CERO = msDe(HOY - 1000, 0, Z), noche = (k: number) => msDe(HOY - k, 0, Z), dia = (ms: number) => HOY - Math.floor((ms - msDe(0, 0, Z)) / D)
const ev = (n: number, k: number, h: number, q: Partial<EventoL> = {}): EventoL => ({ id: `e${n}`, carril: 'red', t: 'Inestabilidad en la red', desde: noche(k) + h * H, hasta: noche(k) + h * H + 5 * M, abierto: false, g: 'info', alerta: `a${n}`, visita: null, cuando: '', lapso: 'duró 5 min', hora: `${h}:00`, k, dato: '', ...q })
let s = 11; const az = () => (s = (s * 16807) % 2147483647) / 2147483647
const C: Carril[] = ['red', 'red', 'red', 'bateria', 'inversor', 'visitas'], T = Array.from({ length: 300 }, (_, i) => { const c = C[Math.floor(az() * C.length)]!; return ev(i, Math.floor(az() * 90), az() * (13 + 10 * az()), { carril: c, g: c === 'visitas' ? null : (['critica', 'aviso', 'info'] as Gravedad[])[Math.floor(az() * 3)]!, alerta: c === 'visitas' ? null : `a${i}` }) }).filter((e) => e.desde < AHORA).sort((a, b) => a.desde - b.desde)
const cuenta = (L: EventoL[]): DiaL[] => { const R = new Map<string, DiaL>(); for (const e of L) { const id = `${e.k}|${e.carril}|${e.g}`, q = R.get(id); if (q) q.n++; else R.set(id, { k: e.k, c: e.carril, g: e.g, n: 1, fin: null }) } return [...R.values()] }

describe('la tira', () => {
  it('al arrastrar, ningún grupo cambia de número ni de sitio', () => {
    for (const largo of [D, 7 * D, 30 * D]) {
      const tam = casilla(largo, 340, 42), visto = new Map<string, number>()
      for (let b = AHORA; b > AHORA - 60 * D; b -= largo / 7.3) { const a = b - largo, sabe = entero([a, b], tam, CERO, dia, noche)
        for (const j of junta(piezas(T.filter((e) => e.desde < sabe[1] && e.hasta >= sabe[0]), cuenta(T), [sabe], noche), tam, CERO).filter((j) => j.de < b && j.de + j.tam > a)) { if (visto.has(j.id)) expect(visto.get(j.id)).toBe(j.n); visto.set(j.id, j.n) } }
      expect(visto.size).toBeGreaterThan(5)
    }
  })
  it('lo que aún no llegó se cuenta igual: ni de más ni de menos', () => {
    const tam = casilla(30 * D, 340, 42), todo = junta(piezas(T, cuenta(T), [[0, Infinity]], noche), tam, CERO), nada = junta(piezas([], cuenta(T), [], noche), tam, CERO), medio = junta(piezas(T.filter((e) => e.desde >= noche(28) || e.id.endsWith('7')), cuenta(T), [[noche(28), Infinity]], noche), tam, CERO)
    const N = (J: Junto[]) => Object.fromEntries(J.map((j) => [j.id, j.n]).sort()); expect(N(nada)).toEqual(N(todo)); expect(N(medio)).toEqual(N(todo)); expect(todo.reduce((n, j) => n + j.n, 0)).toBe(T.length)
  })
  it('de un día del que solo llegó la mañana se siguen contando todas', () => {
    const L = Array.from({ length: 22 }, (_, i) => ev(500 + i, 3, i)), J = (llegan: number, sabe: Tramo[]) => junta(piezas(L.slice(0, llegan), cuenta(L), sabe, noche), D, CERO)
    const media = noche(3) + 12 * H; expect(J(12, [[noche(5), media], [noche(2), noche(0)]])).toMatchObject([{ n: 22, sabe: false }]); expect(J(22, [[noche(5), noche(0)]])).toMatchObject([{ n: 22, sabe: true }])
  })
  it('dos marcas de un carril nunca se pisan, y una larga acaba donde empieza la siguiente', () => {
    const L = [...T, ev(900, 40, 3, { hasta: AHORA, abierto: true })].sort((a, b) => a.desde - b.desde)
    for (const largo of [D, 7 * D, 30 * D, 365 * D]) { const k = largo / 340, tam = casilla(largo, 340, 42), J = junta(piezas(L, [], [[0, Infinity]], noche), tam, CERO); for (const c of new Set(C)) { const R = sitios(J.filter((j) => j.c === c), (ms) => (ms - CERO) / k, (AHORA - CERO) / k + 15); expect(R.at(-1)!.x + R.at(-1)!.w).toBeLessThanOrEqual((AHORA - CERO) / k + 15.01); R.forEach((r, i) => { const z = R[i + 1]; if (z) expect(r.x + r.w + r.cola).toBeLessThanOrEqual(z.x + 0.01); expect(r.w).toBeGreaterThanOrEqual(UNA - 0.01) }) } }
  })
  it('se frena en hoy y en lo primero, y cede cada vez menos', () => {
    const t = topes(AHORA - 90 * D, AHORA, 7 * D); expect(t[1]).toBeCloseTo(AHORA + 0.42 * D, -3); expect(t[0]).toBeCloseTo(AHORA - 90.42 * D, -3); const c = topes(AHORA - 3 * D, AHORA, 30 * D); expect(c[1] - c[0]).toBeCloseTo(30 * D, -3)
    expect(dentro([AHORA, AHORA + 7 * D], t)[1]).toBe(t[1]); expect(goma(50, 340)).toBeLessThan(30); expect(goma(9999, 340)).toBeLessThan(340); expect(desgoma(goma(80, 340), 340)).toBeCloseTo(80); expect(goma(0, 340)).toBe(0)
  })
  it('la inercia se acaba sola y desde fuera vuelve justo al tope', () => {
    const corre = (x: number, v: number, lo: number, hi: number) => { let r = { x, v, fin: false }, n = 0; while (!r.fin && n++ < 600) r = rueda(r.x, r.v, lo, hi, 16); return { ...r, n } }
    const libre = corre(0, -2, -9999, 100); expect(libre.fin).toBe(true); expect(libre.x).toBeLessThan(-550); expect(libre.x).toBeGreaterThan(-680); expect(corre(0, 3, -9999, 100)).toMatchObject({ fin: true, x: 100 }); expect(corre(-40, 0, 0, 100)).toMatchObject({ fin: true, x: 0 })
  })
  it('al pellizcar, lo de debajo de cada dedo no se mueve; acercar y alejar tienen tope', () => {
    const z = pellizca([AHORA - 5 * D, AHORA - 2 * D], [0.2, 0.8]); expect(z[0] + 0.2 * (z[1] - z[0])).toBeCloseTo(AHORA - 5 * D, -2); expect(z[0] + 0.8 * (z[1] - z[0])).toBeCloseTo(AHORA - 2 * D, -2)
    const q = acercaEn([0, 100 * D], 4, 25 * D); expect(q[1] - q[0]).toBe(25 * D); expect((25 * D - q[0]) / (q[1] - q[0])).toBeCloseTo(0.25); expect(acercaEn([0, D], 1e6, D / 2)[1] - acercaEn([0, D], 1e6, D / 2)[0]).toBe(CERCA); const l = acercaEn([0, D], 1e-6, D / 2); expect(l[1] - l[0]).toBe(LEJOS)
  })
  it('de un año a un día va seguido, y empieza y acaba donde debe', () => { const a: Tramo = [AHORA - 365 * D, AHORA], b: Tramo = [AHORA - 40 * D, AHORA - 39 * D], P = Array.from({ length: 41 }, (_, i) => entre(a, b, i / 40)); expect(P[0]![0]).toBeCloseTo(a[0], -1); expect(P[40]![1]).toBeCloseTo(b[1], -1); for (let i = 1; i < 41; i++) expect(P[i]![1] - P[i]![0]).toBeLessThan(P[i - 1]![1] - P[i - 1]![0]) })
  it('cada alcance se marca solo si es lo que se ve', () => { for (const [k, [, t]] of Object.entries(ALCANCES)) expect(alcanceDe(t)).toBe(k); expect(alcanceDe(3 * D)).toBeNull(); expect(alcanceDe(100 * D)).toBeNull() })
  it('abrir un grupo lo separa; las del mismo minuto ya no se separan', () => {
    const J = junta(piezas(T, [], [[0, Infinity]], noche), casilla(30 * D, 340, 42), CERO); for (let q of J.filter((j) => j.n > 1).slice(0, 12)) { let largo = 30 * D, n = 0; for (; q.n > 1 && n < 12; n++) { const z = abreEn(q, largo); if (!z) break; expect(z[1] - z[0]).toBeLessThan(largo); largo = z[1] - z[0]; const K = junta(piezas(q.E, [], [[0, Infinity]], noche), casilla(largo, 340, 42), CERO); q = K.reduce((a, b) => (b.n > a.n ? b : a)) } expect(n).toBeLessThan(12) }
    const j = junta(piezas([ev(1, 3, 5), { ...ev(2, 3, 5), desde: noche(3) + 5 * H + 30_000 }], [], [[0, Infinity]], noche), D, CERO)[0]!; expect(j.n).toBe(2); expect(abreEn(j, 7 * D)).toBeNull()
  })
  it('la cabecera dice lo que se ve', () => {
    expect(diceTramo(noche(0), noche(-1), AHORA)).toBe('Hoy'); expect(diceTramo(noche(1), noche(0), AHORA)).toBe('Ayer'); const X = [30, 12, 3].map((k) => diceTramo(noche(k), AHORA + D, AHORA)); expect(new Set(X).size).toBe(3); expect(X.every((t) => t.endsWith('hoy'))).toBe(true); expect(diceTramo(noche(40), noche(33), AHORA)).not.toContain('hoy')
    // Un día que no empieza a medianoche lleva sus horas: al correrlo se ve moverse.
    expect(diceTramo(AHORA - 0.94 * D, AHORA + 0.06 * D, AHORA).replace(/\s/g, ' ')).toMatch(/, 3 pm – hoy, 2 pm$/)
  })
})

describe('la lista', () => {
  it('las iguales y seguidas van en una; con otra en medio, no. Una visita nunca se junta', () => {
    const F = filasDe([ev(1, 1, 1), ev(2, 1, 2), ev(3, 1, 3, { t: 'Corte de red' }), ev(4, 1, 4), ev(5, 1, 5, { g: 'aviso' }), ev(6, 1, 6)]); expect(F.map((f) => [f.e.t, f.E.length])).toEqual([['Inestabilidad en la red', 3], ['Corte de red', 1], ['Inestabilidad en la red', 2]]); expect(F[0]!.g).toBe('aviso'); expect(cuandoFila(F[0]!)).toBe('4:00 – 6:00'); expect(cuandoFila(F[1]!)).toBe('3:00, 5 min')
    const v = { carril: 'visitas' as const, alerta: null, g: null, t: 'Visita' }; expect(filasDe([ev(1, 1, 1, v), ev(2, 1, 2, v)])).toHaveLength(2); expect(filasDe([ev(1, 1, 1, { abierto: true }), ev(2, 1, 2)])).toHaveLength(2)
  })
  it('la que empezó hace cuarenta días y acabó hoy llega en dos tandas: sale una vez, en su día y en su hora', () => {
    const larga = ev(1, 40, 15, { hasta: noche(0) + H }), M = porDia([{ L: [larga, ev(3, 0, 2)] }, { L: [ev(2, 40, 10), larga] }], [{ k: 0 }, { k: 40 }], () => true)
    expect([M.get(0)!.map((e) => e.id), M.get(40)!.map((e) => e.id)]).toEqual([['e3'], ['e2', 'e1']]); expect(filasDe(M.get(40)!)[0]!.E).toHaveLength(2)
    expect(porDia([{ L: [larga] }], [{ k: 0 }], () => true).get(0)).toEqual([])
  })
  it('lo que sigue pasando no desaparece mientras no llega lo de ahora, y al llegar sale una sola vez', () => {
    const abierta = ev(1, 40, 15, { hasta: noche(0) + H, abierto: true }), vieja = ev(2, 40, 10), K = [{ k: 40 }], ids = (r: ReturnType<typeof reparte>) => [r.arriba.map((e) => e.id), r.M.get(40)!.map((e) => e.id)]
    expect(ids(reparte([{ L: [vieja, abierta] }], { L: [] }, K, () => true))).toEqual([[], [vieja.id, abierta.id]])
    expect(ids(reparte([{ L: [vieja, abierta] }], { L: [abierta] }, K, () => true))).toEqual([[abierta.id], [vieja.id]])
    // Lo último que se sabe manda: si ya terminó, vuelve a su día terminada. Y desde otra fecha no hay «Ahora».
    const cerrada = { ...abierta, abierto: false }, r = reparte([{ L: [vieja, abierta] }], { L: [cerrada] }, K, () => true); expect(ids(r)).toEqual([[], [vieja.id, abierta.id]]); expect(r.M.get(40)![1]!.abierto).toBe(false)
    expect(ids(reparte([{ L: [vieja, abierta] }], null, K, () => true))).toEqual([[], [vieja.id, abierta.id]])
    // El bloque que ya la da por terminada manda, venga antes o después.
    for (const T of [[{ L: [cerrada] }, { L: [vieja, abierta] }], [{ L: [vieja, abierta] }, { L: [cerrada] }]]) { expect(porDia(T, K, () => true).get(40)!.map((e) => e.abierto)).toEqual([false, false]); expect(reparte(T, { L: [abierta] }, K, () => true).arriba).toEqual([]) }
  })
  it('al llegar otra igual, la tarjeta es la misma', () => { const a = [ev(1, 0, 1), ev(2, 0, 2)]; expect(filasDe([...a, ev(3, 0, 3)])[0]!.id).toBe(filasDe(a)[0]!.id) })
  it('por trozos salen todas, una vez cada una y en su orden: lo mismo que en la línea', () => {
    for (const f of [SIN_FILTRO, { que: ['red', 'visitas'] as Carril[], g: [] }, { que: [], g: ['critica'] as Gravedad[] }]) {
      const S = cuenta(T).filter((d) => pasa(f, d.c, d.g)), van: string[] = []; let caben = 30, r = diasPara(S, 0, caben); for (; r.mas; caben += 30) r = diasPara(S, 0, caben); for (const { k } of r.K) for (const q of filasDe(T.filter((e) => e.k === k && pasa(f, e.carril, e.g)))) van.push(...q.E.map((e) => e.id))
      expect(van).toEqual(T.filter((e) => pasa(f, e.carril, e.g)).reverse().map((e) => e.id)); expect(junta(piezas(T.filter((e) => pasa(f, e.carril, e.g)), S, [[0, Infinity]], noche), 7 * D, CERO).reduce((n, j) => n + j.n, 0)).toBe(van.length)
    }
  })
  it('desde una fecha empieza por ese día, y no pide los meses vacíos', () => { const S = cuenta(T), r = diasPara(S, 40, 10); expect(r.K[0]!.k).toBeGreaterThanOrEqual(40); expect(tandas([{ k: 1 }, { k: 3 }, { k: 200 }, { k: 201 }])).toEqual([[1, 3], [200, 201]]) })
  it('cada filtro cuenta lo que saldría al elegirlo', () => { const S = cuenta(T), q = cuentaDe(S, { que: ['red'], g: ['critica'] }); expect(q.g.critica).toBe(T.filter((e) => e.carril === 'red' && e.g === 'critica').length); expect(q.que.bateria).toBe(T.filter((e) => e.carril === 'bateria' && e.g === 'critica').length) })
})

it('en el botón se lee lo elegido', () => { expect(diceElegido([])).toBe(''); expect(diceElegido(['Red'])).toBe('Red'); expect(diceElegido(['Red', 'Batería'])).toBe('Red y batería'); expect(diceElegido(['Red', 'Inversor'])).toBe('Red e inversor'); expect(diceElegido(['Red', 'Batería', 'Visitas'])).toBe('Red y 2 más') })
it('la pestaña es la de lo que se mira: con solo el final de «Equipos» arriba, ya es «Historial»', () => {
  const R = (corte: number) => [{ s: 'equipos', a: corte - 700, b: corte }, { s: 'historial', a: corte + 24, b: corte + 1500 }]; expect(seccionVista(R(300), 96, 900, 136)).toBe('historial'); expect(seccionVista(R(700), 96, 900, 136)).toBe('equipos')
  // Una corta que aún se ve casi entera sigue siendo la que se mira.
  expect(seccionVista([{ s: 'historial', a: 60, b: 560 }, { s: 'servicio', a: 584, b: 1900 }], 96, 1200, 136)).toBe('historial')
  // Recién llegada a su sitio y entera, se queda, aunque sea corta.
  expect(seccionVista([{ s: 'equipos', a: 96, b: 300 }, { s: 'historial', a: 324, b: 1800 }], 96, 900, 136)).toBe('equipos')
})
