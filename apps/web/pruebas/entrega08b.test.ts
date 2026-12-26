/** Lo que trajo la 08b: avisos leídos, qué llevar en la agenda, la red anotada, amperios calculados y por qué falta el rendimiento. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Api, type NombreApi } from '@electsun/contratos'
import { avisosDe, nominalTexto, porQueNoRinde, tension480, verAvisos } from '../src/datos/app.ts'
import { bandaCalle, revisionesDe } from '../src/datos/ficha.ts'
import { agendaDe, diaFlota, enlace, estadoDe, FLOTA, marcarLleva, sistemaDe } from '../src/datos/flota.ts'
import { momentoDe } from '../src/datos/sistemas.ts'
import { circuito } from '../src/diagrama/circuito.ts'
import { ErrorDatos, type Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, hora, parar, poner, ponerAhora } from '../src/fuentes/real/tienda.ts'

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const FLOTA0 = Api.Flota.parse(lee('tecnico-flota')), FICHA = Api.FichaSistema.parse(lee('naco-ficha')), HISTORIA = Api.Historia.parse(lee('naco-historia')), ID = FICHA.sistema.id
const pedidos: { n: NombreApi; entrada?: unknown; id?: string }[] = []; let falla = false
const fuente = { pedir: (n: NombreApi, p: { entrada?: unknown; id?: string }) => { pedidos.push({ n, entrada: p.entrada, id: p.id }); return p.entrada === undefined ? new Promise(() => {}) : falla ? Promise.reject(new ErrorDatos(500, 'x', 'No.')) : Promise.resolve({ marcados: 1 }) }, escuchar: () => () => {} } as unknown as Fuente
const un = () => new Promise((ok) => setTimeout(ok, 0)), YO = FLOTA0.agenda.find((v) => v.tecnicoId)!.tecnicoId!
function entra(f: Api.Flota = FLOTA0, ts = f.ts) { pedidos.length = 0; falla = false; arrancar(fuente, { id: YO, nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' }); poner('flota', {}, f); ponerAhora(Date.parse(ts) + 1000) }
const RED: Api.Acometida = { tensionFasesV: 240, tensionNeutroV: 120, fases: 1, frecuenciaHz: 60, origen: 'anotada', anotadaPor: 'Persona', fecha: null }
function ficha(red: Api.Acometida | null, lectura: Partial<Api.Lectura> = {}) {
  const f = { ...FICHA, red, lectura: { ...FICHA.lectura!, ...lectura } }; entra(FLOTA0, FICHA.lectura!.ts); poner('fichaSistema', { id: ID }, f); poner('historia', { id: ID, consulta: { periodo: 'dia', fecha: '2026-12-26' } }, HISTORIA); ponerAhora(Date.parse(FICHA.lectura!.ts) + 2000)
  const x = FLOTA.find((q) => q.id === ID)!, s = sistemaDe(x), d = diaFlota(x, hora.h), e = estadoDe(x); return { x, s, C: circuito(s, d, hora.h, e, momentoDe(d, hora.h, hora.h, e)), calle: revisionesDe(x, hora.h).find((r) => r.id === 'calle')! }
}
afterEach(parar)

describe('la campana', () => {
  const A = FLOTA0.alertas[0]!, con = (L: (boolean | undefined)[]): Api.Flota => ({ ...FLOTA0, alertas: L.map((leido, i) => ({ ...A, alerta: { ...A.alerta, id: `00000000-0000-4000-8000-00000000000${i}`, gravedad: 'aviso' as const }, ...(leido === undefined ? {} : { leido }) })) })
  it('cuenta los no leídos; si el servidor no lo dice, cuentan', () => { entra(con([true, false, undefined])); expect(avisosDe('tecnico')).toBe(2) })
  it('al abrirla quedan vistos y se manda una vez', async () => { entra(con([true, false, false])); verAvisos(); expect(avisosDe('tecnico')).toBe(0); verAvisos(); await un(); const M = pedidos.filter((p) => p.n === 'avisosLeidos'); expect(M).toHaveLength(1); expect((M[0]!.entrada as { ids: string[] }).ids).toHaveLength(2) })
  it('si no se pudo, vuelven a contar', async () => { entra(con([false])); falla = true; verAvisos(); await un(); await un(); expect(avisosDe('tecnico')).toBe(1) })
})
describe('qué llevar', () => {
  const L: Api.ItemLlevar[] = [{ id: 'pinza', nombre: 'Pinza', cantidad: 1, tipo: 'herramienta', listo: false } as Api.ItemLlevar], ts = FLOTA0.ts
  const con = (llevar?: Api.ItemLlevar[] | null): Api.Flota => ({ ...FLOTA0, hechas: [], agenda: [{ ...FLOTA0.agenda[0]!, tecnicoId: YO, estado: 'programada', programada: new Date(Date.parse(ts) + 3_600_000).toISOString(), ...(llevar === undefined ? {} : { llevar }) }] })
  it('sale de la agenda, sin pedir cada visita', () => { entra(con(L)); expect(agendaDe(0).p?.lleva.map((l) => l.id)).toEqual(['pinza']); ponerAhora(hora.ms + 1000); agendaDe(0); expect(pedidos.some((p) => p.n === 'visita')).toBe(false) })
  it('la oficina, al marcarlo, lo ve ya, y vuelve si falla', async () => { enlace.lleva = null; entra(con(L)); const id = agendaDe(0).p!.visita!; const p = marcarLleva(id, 'pinza', true); ponerAhora(hora.ms + 1000); expect(agendaDe(0).p!.lleva[0]).toMatchObject({ listo: true }); await p; falla = true; await marcarLleva(id, 'pinza', false); ponerAhora(hora.ms + 1000); expect(agendaDe(0).p!.lleva[0]).toMatchObject({ listo: true }) })
})
describe('la red', () => {
  it('anotada, da el rango: el mismo que pide el servidor al medir', () => { const { s, calle } = ficha(RED); expect(nominalTexto(s, false)).toBe('120/240 V nominales'); expect(calle.ok).toEqual([208, 252]); expect(bandaCalle(120)!.ok).toEqual([108, 132]); expect(bandaCalle(208)!.ok).toEqual([187, 229]) })
  it('propuesta, no juzga nada y se dice', () => { const { s, calle } = ficha({ ...RED, origen: 'propuesta' }); expect(nominalTexto(s, false)).toBe('Sin confirmar, ≈ 120/240 V'); expect(calle).toMatchObject({ ok: null, nota: 'sin', pie: 'falta anotar la red' }) })
  it('sin anotar, tampoco', () => { const { s, calle } = ficha(null); expect(nominalTexto(s, false)).toBe('Red sin anotar'); expect(calle.nota).toBe('sin') })
  it('las tres fases salen de lo anotado', () => { expect(tension480(ficha({ ...RED, tensionFasesV: 208, fases: 3 }).s)).toBe(true); expect(tension480(ficha(RED).s)).toBe(false) })
})
describe('los amperios', () => {
  it('son los del servidor, marcados como cuenta', () => { const { C } = ficha(RED, { corrientesCalculadas: { calle: 6.2, casa: 3.7, inversor: null } }); expect([C.T.calle!.a, C.T.casa!.a, C.T.inversor!.a]).toEqual([6.2, 3.7, null]); expect([C.T.calle!.calc, C.T.casa!.calc, C.T.bateria!.calc]).toEqual([true, true, undefined]) })
  it('si no los da, faltan: aquí no se calculan', () => { const { C } = ficha(RED); expect([C.T.calle!.a, C.T.casa!.a, C.T.inversor!.a]).toEqual([null, null, null]) })
})
it('el rendimiento que falta dice por qué', () => { entra({ ...FLOTA0, sistemas: FLOTA0.sistemas.map((s) => ({ ...s, rendimiento: { valor: null, motivo: 'averiado' as const } })) }); expect(porQueNoRinde(FLOTA[0]!)).toBe('averiado'); entra(); expect(porQueNoRinde(FLOTA.find((x) => FLOTA0.sistemas.find((s) => s.id === x.id)!.rendimiento.valor !== null)!)).toBeNull() })
