/** Las capas del mapa grande: qué sale por papel, que cada interruptor mande solo en la suya y cómo se colocan sobre los puntos. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { rutasDelEquipo, sinLuzAhora, visitasDelMapa } from '../src/datos/capas.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, hora, parar, poner, ponerAhora, red } from '../src/fuentes/real/tienda.ts'
import { arma, cajaDeRotulo, type Encima, type Marcas } from '../src/graficas/encima.ts'
import { vecino } from '../src/graficas/andar.ts'
import { alcance, type Grupo } from '../src/graficas/grupos.ts'
import { DENTRO } from '../src/graficas/calles/pais.ts'
import { estilo } from '../src/graficas/calles/estilo.ts'
import { capasDe, cuantoLleva, encendida, encimaDe, guardaGusto, gustoDe, siglasDe, type Gusto } from '../src/pantallas/capasMapa.ts'

const LEE = (f: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', f), 'utf8')) as unknown
const FLOTA = Api.Flota.parse(LEE('admin-flota.json')), SUYA = Api.Flota.parse(LEE('tecnico-flota.json')), muda = { pedir: () => new Promise(() => {}), escuchar: () => () => {} } as unknown as Fuente
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b', O = '00000000-0000-4000-8000-00000000000c', AHORA = '2026-12-28T15:00:00.000Z', HOY = '2026-12-28', DIAS = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(HOY) + i * 864e5).toISOString().slice(0, 10))
type F = typeof FLOTA
const entra = (id: string, rol: 'tecnico' | 'administrador' | 'cliente', f: F) => { arrancar(muda, { id, nombre: 'Persona', correo: 'p@example.com', rol }); poner('flota', {}, { ...f, ts: AHORA }); ponerAhora(Date.parse(AHORA)) }
const visita = (k: number, tecnicoId: string | null, dia: string | null, mas = {}) => ({ ...SUYA.agenda[0]!, id: `10000000-0000-4000-8000-00000000000${k}`, sistemaId: SUYA.sistemas[k]!.id, tecnicoId, dia, estado: 'programada' as const, programada: `${dia ?? HOY}T1${k}:00:00.000Z`, ...mas })
const conAgenda = (f: F, L: ReturnType<typeof visita>[]): F => ({ ...f, agenda: L, hechas: [] })
/** La agenda de la oficina: hoy, dos paradas de A (una hecha) y una de B; y una casa sin fecha. */
const semana = (): Api.SemanaDeAgenda => {
  const S = FLOTA.sistemas, parada = (k: number, estado: string) => ({ visita: `20000000-0000-4000-8000-00000000000${k}`, casa: S[k]!.id, estado, llega: 500 + k, termina: 560 + k, real: { llega: false, termina: false }, km: null, dicho: null, motivos: [], sumados: [], luego: [], tarde: 0 }), jornada = (tecnico: string, dia: string, paradas: object[]) => ({ tecnico, dia, turno: null, camino: 0, trabajo: 0, avisos: [], paradas })
  return { ahora: AHORA, hoy: HOY, zona: 'America/Santo_Domingo', semana: [], dias: DIAS.map((dia) => ({ dia, feriado: null })), tecnicos: [{ id: A, nombre: 'Ana Demo' }, { id: B, nombre: 'Beto Prueba' }], jornadas: [jornada(A, HOY, [parada(0, 'terminada'), parada(1, 'puesta')]), jornada(B, HOY, [parada(2, 'en_curso')]), jornada(B, DIAS[1]!, [parada(3, 'puesta')])], porAgendar: [{ casa: S[4]!.id, visita: null, motivos: [], grave: false, desde: Date.parse(AHORA), minutos: 60, vuelve: null }], avisos: [], visitas: [], casas: [], ausencias: [], descartes: [] } as unknown as Api.SemanaDeAgenda
}
const nada: Gusto = { v: {}, sin: [] }, todas: Gusto = { v: { rutas: true, visitas: true, sinluz: true }, sin: [] }
afterEach(() => parar())

describe('qué ve cada papel', () => {
  it('el técnico, solo lo suyo, aunque le llegara lo de otro', () => {
    entra(A, 'tecnico', conAgenda(SUYA, [visita(0, A, HOY), visita(1, B, HOY), visita(2, A, DIAS[2]!), visita(3, B, null), visita(4, A, null), visita(5, A, '2027-02-01')])); poner('semana', {}, semana())
    const V = visitasDelMapa(11, 'tecnico')!; expect(V.L.map((v) => [v.sistema, v.dia, v.n])).toEqual([[SUYA.sistemas[0]!.id, 0, 28], [SUYA.sistemas[2]!.id, 2, 30], [SUYA.sistemas[4]!.id, null, null]])
    expect(rutasDelEquipo(11, 'admin')).toEqual([]); const C = capasDe('tecnico', 11, 5); expect(C.map((c) => c.id)).toEqual(['sistemas', 'rutas', 'visitas', 'sinluz']); expect(C.some((c) => c.gente)).toBe(false); expect(C.flatMap((c) => c.rutas ?? []).every((r) => !r.ini && !r.nombre)).toBe(true)
    const texto = JSON.stringify(encimaDe(C, todas)); for (const k of [1, 3]) expect(texto).not.toContain(SUYA.sistemas[k]!.id)
  })
  it('la oficina, una ruta por técnico, nunca unidas, y lo que espera fecha', () => {
    entra(O, 'administrador', conAgenda(FLOTA, [visita(0, A, HOY), visita(1, B, DIAS[1]!)])); poner('semana', {}, semana()); const S = FLOTA.sistemas, R = rutasDelEquipo(11, 'admin')!
    expect(R).toEqual([{ id: A, nombre: 'Ana Demo', paradas: [{ sistema: S[0]!.id, hecha: true, curso: false }, { sistema: S[1]!.id, hecha: false, curso: false }] }, { id: B, nombre: 'Beto Prueba', paradas: [{ sistema: S[2]!.id, hecha: false, curso: true }] }])
    const C = capasDe('admin', 11, 9), r = C.find((c) => c.id === 'rutas')!; expect(r.n).toBe(2); expect(r.gente!.map((g) => g.e.t)).toEqual(['AD', 'BP']); expect(new Set(r.rutas!.map((q) => q.color)).size).toBe(2); expect(visitasDelMapa(11, 'admin')).toMatchObject({ falta: false, L: [{ dia: 0 }, { dia: 1 }, { dia: null, sistema: S[4]!.id }] })
    expect(encimaDe(C, { ...todas, sin: [A] }).rutas.map((q) => q.id)).toEqual([B])
  })
  it('mientras no llega la agenda no se sabe, y no es un cero', () => { entra(O, 'administrador', conAgenda(FLOTA, [])); expect(rutasDelEquipo(11, 'admin')).toBeNull(); expect(visitasDelMapa(11, 'admin')!.falta).toBe(true); const C = capasDe('admin', 11, 9); expect(C.filter((c) => c.id === 'rutas' || c.id === 'visitas').map((c) => c.n)).toEqual([null, null]) })
  it('a quien no es de la casa no se le ofrece ninguna', () => { entra(A, 'cliente', conAgenda(SUYA, [])); expect(visitasDelMapa(11, 'cliente')).toBeNull(); expect(capasDe('cliente', 11, 1).map((c) => c.id)).toEqual(['sistemas']) })
})

describe('sin luz de la calle', () => {
  const S = SUYA.sistemas, corte = (s: (typeof S)[number], mas: object = {}, enLinea = true) => ({ ...s, situacion: { ...s.situacion, calle: 'sin_luz' as const, tono: 'aviso' as const, deducida: undefined, ...mas }, monitoreo: { ...S.find((q) => q.monitoreo)!.monitoreo!, enLinea } }), con = (L: object[]): F => ({ ...SUYA, sistemas: [...L, ...S.slice(L.length).map((s) => ({ ...s, situacion: { ...s.situacion, calle: 'con_luz' as const } }))] as F['sistemas'], alertas: [] })
  it('solo quien lo dice ahora: ni el que está sin conexión ni lo deducido', () => { entra(A, 'tecnico', con([corte(S[0]!), corte(S[1]!, {}, false), corte(S[2]!, { deducida: AHORA })])); expect(sinLuzAhora(11)).toEqual([{ sistema: S[0]!.id, horas: null }]) })
  it('desde cuándo, si se sabe; si no, una raya', () => { const f = con([corte(S[0]!)]), al = SUYA.alertas[0] ?? FLOTA.alertas[0]!; entra(A, 'tecnico', { ...f, alertas: [{ ...al, sistemaId: S[0]!.id, alerta: { ...al.alerta, asunto: 'apagon', desde: '2026-12-28T12:30:00.000Z', hasta: null } }] }); expect(sinLuzAhora(11)![0]!.horas).toBeCloseTo(2.5); expect([null, 0.4, 2.5, 50].map(cuantoLleva)).toEqual(['—', '24 min', '2 h', '2 d']) })
  it('con lo que hay ya viejo no se sabe', () => { entra(A, 'tecnico', con([corte(S[0]!)])); ponerAhora(Date.parse(AHORA) + 20 * 60_000); expect(sinLuzAhora(11)).toBeNull() })
  it('sin señal también caduca, aunque la hora que se enseña se haya parado', () => { entra(A, 'tecnico', con([corte(S[0]!)])); red.sinDesde = Date.parse(AHORA); ponerAhora(Date.parse(AHORA) + 5 * 60_000); expect(sinLuzAhora(11)).toHaveLength(1); ponerAhora(Date.parse(AHORA) + 20 * 60_000); expect(hora.ms).toBeLessThan(Date.parse(AHORA) + 60_000); expect(sinLuzAhora(11)).toBeNull() })
})

describe('los interruptores', () => {
  beforeEach(() => { entra(O, 'administrador', conAgenda(FLOTA, [visita(0, A, HOY)])); poner('semana', {}, semana()) })
  it('de entrada, la oficina ve solo los sistemas', () => expect(encimaDe(capasDe('admin', 11, 9), nada)).toEqual({ sistemas: true, rutas: [], marcas: [] }))
  it('apagar una no toca las otras', () => {
    const C = capasDe('admin', 11, 9).map((c) => (c.id === 'sinluz' ? { ...c, n: 1, marcas: { ...c.marcas!, M: [{ id: 'x', t: '2 h', dice: '' }] } } : c)), E = encimaDe(C, todas), sin = (id: string) => encimaDe(C, { ...todas, v: { ...todas.v, [id]: false } })
    expect(E.rutas).toHaveLength(2); expect(E.marcas.map((m) => m.id)).toEqual(['visitas', 'sinluz']); expect(sin('sistemas')).toEqual({ ...E, sistemas: false }); expect(sin('rutas')).toEqual({ ...E, rutas: [] }); expect(sin('visitas')).toEqual({ ...E, marcas: [E.marcas[1]] }); expect(sin('sinluz')).toEqual({ ...E, marcas: [E.marcas[0]] })
  })
  it('una sin nada sale apagada con su cero, y no olvida lo elegido', () => { const c = { ...capasDe('admin', 11, 9)[3]!, n: 0 }; expect(encendida(c, todas)).toBe(false); expect(encendida({ ...c, n: 1 }, todas)).toBe(true) })
  it('se recuerda en el aparato, y lo de una cuenta no vale para otra', () => {
    const D = new Map<string, string>(), antes = globalThis.localStorage; globalThis.localStorage = { getItem: (k: string) => D.get(k) ?? null, setItem: (k: string, v: string) => void D.set(k, v), removeItem: (k: string) => void D.delete(k) } as Storage
    try { guardaGusto('admin', { v: { rutas: true }, sin: [B] }); expect(gustoDe('admin')).toEqual({ v: { rutas: true }, sin: [B] }); expect(gustoDe('tecnico')).toEqual(nada); parar(); entra(B, 'administrador', FLOTA); expect(gustoDe('admin')).toEqual(nada); for (const k of D.keys()) D.set(k, '{roto'); parar(); entra(O, 'administrador', FLOTA); expect(gustoDe('admin')).toEqual(nada) } finally { globalThis.localStorage = antes }
  })
  it('dos técnicos con las mismas iniciales se distinguen', () => { expect(siglasDe(['Rafael Demo', 'Yeison Demo'])).toEqual(['RD', 'YD']); expect(siglasDe(['Rafael Demo', 'Rosa Díaz'])).toEqual(['RaD', 'RoD']); expect(new Set(siglasDe(['Rafael Demo', 'Rafael Demo', 'Ana'])).size).toBe(3) })
})

describe('colocarlas en el mapa', () => {
  const g = (x: number, ...de: number[]): Grupo => ({ x, y: 0, de }), X = g(0, 0, 1), Y = g(9, 2), en = (id: string) => ({ a: X, b: X, c: Y })[id], R = (id: string, ...p: string[]) => ({ id, ini: id, nombre: id, color: id, pasos: p.map((q, i) => ({ id: q, n: i + 1 })) }), pinta: Marcas['pinta'] = (t, hueca) => ({ forma: 'hoja', t, fondo: '', borde: '', grueso: 1, tinta: '', raya: hueca }), E = (x: Partial<Encima>): Encima => ({ sistemas: true, rutas: [], marcas: [], ...x })
  it('dos rutas por el mismo camino son dos líneas, vayan o vuelvan', () => { const { T } = arma(E({ rutas: [R('A', 'a', 'c'), R('B', 'c', 'b')] }), en); expect(T.map((t) => t.color)).toEqual(['A', 'B']); expect(T[0]!.aparta).toBe(T[1]!.aparta); expect(T[0]!.aparta).not.toBe(0); expect(arma(E({ rutas: [R('A', 'a', 'c')] }), en).T[0]!.aparta).toBe(0) })
  it('las etiquetas del mismo punto se apilan, y con más de dos rutas se cuentan', () => { expect(arma(E({ rutas: [R('A', 'a'), R('B', 'b')] }), en).R.map((q) => [q.e.t, q.piso])).toEqual([['A 1', 0], ['B 1', 1]]); expect(arma(E({ rutas: [R('A', 'a'), R('B', 'b'), R('C', 'a')] }), en).R.map((q) => q.e.t)).toEqual(['3 rutas']) })
  it('entre dos puntos vecinos, la etiqueta que caería sobre la otra se aparta', () => {
    const p = g(0, 0), q = g(30, 1), E2 = E({ rutas: [R('AA', 'p'), R('BB', 'q')], marcas: [{ id: 'l', lado: 'no', M: [{ id: 'q', t: '47 min', dice: '' }], varias: String, pinta }] }), sitio = (id: string) => (id === 'p' ? p : q)
    const plano = { k: 1, r: () => 8, G: [p, q] }, cajas = arma(E2, sitio, plano).R.map((o) => { const [a, b, c, d] = cajaDeRotulo(o, 8); return [a + o.g.x, b, c + o.g.x, d] as const }), choca = cajas.some((a, i) => cajas.some((b, j) => i < j && Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 3 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 3)); expect(choca).toBe(false)
    expect(arma(E2, sitio).R.map((o) => o.piso)).toEqual([0, 0, 0])
  })
  it('varias marcas en un punto se cuentan; si alguna tiene fecha, no va hueca', () => { const M = [{ id: 'a', t: '28', dice: 'visita hoy' }, { id: 'b', t: '?', hueca: true, dice: 'espera fecha de visita' }, { id: 'fuera', t: '3', dice: 'x' }], q = arma(E({ marcas: [{ id: 'v', lado: 'se', M, varias: (n) => `${n} visitas`, pinta }] }), en); expect(q.R).toHaveLength(1); expect(q.R[0]!.e).toMatchObject({ t: '×2', raya: false }); expect(q.dice.get(X)).toBe('2 visitas'); expect(q.dice.has(Y)).toBe(false) })
  it('cada capa tiene su lado, y la etiqueta crece hacia fuera: no tapa el centro del punto', () => {
    const caja = (lado: 'ne' | 'se' | 'no', s: string) => cajaDeRotulo({ g: X, lado, piso: 0, e: pinta(s, false) }, 16)
    for (const s of ['1', 'AD 1–3']) { const [a, , , d] = caja('ne', s), [b, c] = caja('se', s), [, , f, h] = caja('no', s); expect(Math.min(a, -d, b, c, -f, -h)).toBeGreaterThan(0) }
    expect(caja('ne', '1')[0]).toBeCloseTo(caja('ne', 'AD 1–3')[0]); expect(caja('no', '1')[2]).toBeCloseTo(caja('no', 'AD 1–3')[2])
  })
})

it('con los sistemas apagados, las flechas del teclado saltan los que no se ven', () => {
  const G: Grupo[] = [0, 10, 20, 30].map((x, i) => ({ x, y: 0, de: [i] })), dice = new Map([[G[0]!, 'parada 1'], [G[3]!, 'parada 2']]), a = (V: Grupo[], g: Grupo) => V[vecino(V, V.indexOf(g), 'ArrowRight')]
  expect(a(alcance(G, true, dice, undefined), G[0]!)).toBe(G[1]); expect(a(alcance(G, false, dice, undefined), G[0]!)).toBe(G[3]); expect(alcance(G, false, dice, G[2])).toEqual([G[0], G[2], G[3]])
})

describe('fuera del país no se rotula', () => {
  const dentro = (x: number, y: number) => { let r = false; DENTRO.forEach(([a, b], i) => { const [c, d] = DENTRO.at(i - 1)!; if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) r = !r }); return r }
  it('los pueblos de la frontera, cada uno en su lado', () => { for (const [x, y] of [[-71.708, 19.549], [-71.693, 19.315], [-71.705, 18.877], [-71.85, 18.494], [-71.744, 18.037], [-69.93, 18.48], [-68.37, 18.58]] as const) expect(dentro(x, y), `${x}`).toBe(true); for (const [x, y] of [[-71.726, 19.549], [-71.764, 18.866], [-72.2, 19.76], [-72.33, 18.54], [-71.79, 18.05]] as const) expect(dentro(x, y), `${x}`).toBe(false); expect(DENTRO[0]).toEqual(DENTRO.at(-1)) })
  it('lo llevan las tres capas de lugares', () => { globalThis.location ??= { href: 'https://app.test/' } as Location; for (const l of estilo('dia').layers.filter((q) => /^n-(barrio|lugar|ciudad)$/.test(q.id))) expect(JSON.stringify((l as { filter?: unknown }).filter)).toContain('"within"') })
})
