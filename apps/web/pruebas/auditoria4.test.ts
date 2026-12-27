/** Lo que encontró la auditoría 4 en la web, para que no vuelva. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Api } from '@electsun/contratos'
import { calleSemana } from '../src/datos/hogar.ts'
import { balance, N } from '../src/datos/modelo.ts'
import { SISTEMAS } from '../src/datos/sistemas.ts'
import { diaDeHistoria } from '../src/fuentes/real/adaptar/dia.ts'
import { crearCola, type EnDisco, type Pendiente } from '../src/fuentes/real/cola.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, hora, parar, poner, ponerAhora, publicar } from '../src/fuentes/real/tienda.ts'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lee = (n: string): any => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const FICHA = Api.FichaSistema.parse(lee('cliente-ficha')), ID = FICHA.sistema.id, TS = FICHA.ts, FL = lee('cliente-flota') as Api.Flota, C = lee('cliente-calle') as Api.Calle

describe('la calle, 7 días, con las horas que dice el servidor', () => {
  const muda = { pedir: () => new Promise(() => {}), escuchar: () => () => {} } as unknown as Fuente
  const casa = (tipo: Api.FichaSistema['sistema']['tipo']) => { poner('flota', {}, { ...FL, ts: TS, sistemas: [{ ...FL.sistemas[0]!, id: ID, tipo, ultimaLectura: FICHA.lectura!.ts, estado: 'bien', situacion: FICHA.sistema.situacion }] } as never); poner('fichaSistema', { id: ID }, { ...FICHA, sistema: { ...FICHA.sistema, tipo } }) }
  beforeEach(() => { arrancar(muda, { id: 'c', nombre: 'Persona', correo: 'p@example.com', rol: 'cliente' }); ponerAhora(Date.parse(TS)); casa(FICHA.sistema.tipo) })
  afterEach(() => parar())
  /** El tercer día contando desde hoy, con lo que se diga leído. */
  const semana = (leido: [string, string][], mas: object = {}) => { const k = C.puntos.length - 3, f = C.puntos[k]!.fecha; poner('calle', { id: ID, consulta: { periodo: 'semana', corridos: 'true' } }, Api.Calle.parse({ ...C, cortes: [], cubrio: { si: 0, no: 0, noSeSabe: 0 }, ...mas, puntos: C.puntos.map((p, i) => ({ ...p, minutosSinLuz: 0, cortes: 0, ...(i === k ? { horasLeidas: 1, leido: leido.map(([a, b]) => ({ desde: `${f}T${a}:00.000Z`, hasta: `${f}T${b}:00.000Z` })) } : {}) })) })); publicar(); return calleSemana(SISTEMAS[0]!, 'normal', hora.h) }
  it('un día leído una sola hora solo tiene esa hora', () => { const d = semana([['14:00', '15:00']]).dias.at(-3)!; expect([d.leido, d.tramos]).toEqual([true, [[10, 11]]]) })
  it('un día sin ningún rato leído sale sin leer', () => expect(semana([]).dias.at(-3)!.leido).toBe(false))
  it('sin ese campo vale la cuenta de siempre', () => expect(semana([['14:00', '15:00']]).dias.at(-4)!.tramos).toEqual([[0, 24]]))
  it('la cifra dice de cuántas horas sale', () => { expect(semana([['14:00', '15:00']], { leidas: { horas: 98.4, de: 160, diasSinTramos: 0 } }).dice).toBe('en 98 h leídas'); expect(semana([['14:00', '15:00']], { leidas: { horas: 0.4, de: 160, diasSinTramos: 0 } }).dice).toBe('en menos de 1 h leída') })
  it('en los de solo inyección la noche no se juzga, y un hueco de día sí se ve', () => { casa('inyeccion'); const d = semana([['11:20', '15:00'], ['18:00', '21:50']]).dias.at(-3)!; expect(d.tramos).toHaveLength(2); expect(d.tramos[0]![0]).toBe(0); expect(d.tramos[0]![1]).toBeCloseTo(11, 1); expect(d.tramos[1]![0]).toBeCloseTo(14, 1); expect(d.tramos[1]![1]).toBe(24) })
})
describe('lo que nadie midió no se le apunta al sol', () => {
  const T = { pv: 0, carga: 24, importada: null, exportada: null, cargaBateria: 0, descargaBateria: 0, cargaCalculada: true, autonomia: 1, ahorroEstimado: null }
  const b = (mas: object) => balance(diaDeHistoria({ puntos: [], totales: T, origenConsumo: { solar: 24, bateria: 0, red: 0 }, destinoSolar: null, ...mas } as unknown as Api.Historia, '2026-06-01', 'America/Santo_Domingo', null, null), N)
  const cero = { sol: { casa: 0, bateria: 0, calle: 0, resto: 0 }, calle: { casa: 0, bateria: 0, resto: 0 }, bateria: { casa: 0, calle: 0, resto: 0 }, sinOrigen: { casa: 0, bateria: 0, calle: 0 }, diasFuera: 0 }
  it('un aislado con planta, un día sin sol: del sol, cero; 24 sin origen; y «sin la calle» no se sabe', () => { for (const mas of [{}, { repartoEnergia: { ...cero, sinOrigen: { casa: 24, bateria: 0, calle: 0 } } }]) { const q = b(mas); expect([q.solCasa, q.sinOrigen, q.independencia]).toEqual([0, 24, null]) } })
  it('cada cinta es la del servidor, y lo que entra suma lo que sale', () => {
    const r = { sol: { casa: 10, bateria: 6, calle: 3, resto: 1 }, calle: { casa: 4, bateria: 1, resto: 0 }, bateria: { casa: 5, calle: 1, resto: 0.5 }, sinOrigen: { casa: 0.2, bateria: 0, calle: 0 }, diasFuera: 0 }
    const q = b({ repartoEnergia: r, totales: { ...T, pv: 20, importada: 5, descargaBateria: 6.5, carga: 19.2, cargaBateria: 7, exportada: 4, autonomia: 0.8, cargaCalculada: false } })
    expect([q.solCasa, q.solABateria, q.calleABateria, q.bateriaCasa, q.calleCasa]).toEqual([10, 6, 1, 5, 4]); expect(q.sol! + q.comprada! + q.bateriaSale! + q.sinOrigen!).toBeCloseTo(q.casa! + q.solBateria! + q.solCalle! + q.perdida!, 6); expect(q.independencia).toBe(0.8); expect(q.autoconsumo).toBeCloseTo(1 - 3 / 20, 6)
  })
  it('la planta y lo sin saber entran en la cuenta: las partes llegan al total', () => {
    const o = { solar: 10, bateria: 4, red: 2, generador: 6, sinOrigen: 2 }, r = { sol: { casa: 10, bateria: 5, calle: 0, resto: 0 }, calle: { casa: 2, bateria: 0, resto: 0 }, bateria: { casa: 4, calle: 0, resto: 0 }, generador: { casa: 6, bateria: 1, resto: 0.5 }, sinOrigen: { casa: 2, bateria: 0, calle: 0 }, diasFuera: 0 }
    const t = { ...T, pv: 15, importada: 2, descargaBateria: 4, carga: 24, cargaBateria: 6, exportada: 0, autonomia: null, motivo: 'sin_origen' }, q = b({ origenConsumo: o, repartoEnergia: r, totales: t })
    expect([q.planta, q.plantaCasa, q.sinOrigen, q.independencia]).toEqual([7.5, 6, 2, null]); expect(q.solCasa! + q.bateriaCasa! + q.calleCasa! + q.plantaCasa! + q.sinOrigen!).toBeCloseTo(q.casa!, 6)
    expect(q.sol! + q.comprada! + q.bateriaSale! + q.planta! + q.sinOrigen!).toBeCloseTo(q.casa! + q.solBateria! + q.solCalle! + q.perdida!, 6)
    const s = b({ origenConsumo: o, totales: t }); expect([s.solCasa, s.plantaCasa, s.sinOrigen, s.perdida, s.independencia]).toEqual([10, 6, 2, null, null]); expect(s.solCasa! + s.bateriaCasa! + s.calleCasa! + s.plantaCasa! + s.sinOrigen!).toBeCloseTo(24, 6)
  })
  it('lo que la batería había cargado de la calle no cuenta como propio, aunque hoy salga de ella', () => expect(b({ repartoEnergia: { ...cero, bateria: { ...cero.bateria, casa: 24 } }, totales: { ...T, autonomia: 0 } })).toMatchObject({ bateriaCasa: 24, independencia: 0 }))
  it('si el servidor no sabe la autonomía, aquí tampoco', () => expect(b({ repartoEnergia: cero, totales: { ...T, pv: 24, autonomia: null } }).independencia).toBeNull())
  it('con días a los que les falta algo, ese reparto no vale para el día', () => expect(b({ repartoEnergia: { ...cero, diasFuera: 1 } }).reparto).toBeNull())
})
describe('la cola y la libreta', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
  const HORA = 3_600_000
  async function alAtrasar(atras: number) {
    vi.useFakeTimers({ now: Date.parse('2026-12-26T12:00:00Z') })
    let d: EnDisco = { pendientes: [], rechazos: [] }; const enviar = vi.fn(async (_: Pendiente) => {}), cola = crearCola({ enviar, guardar: async (x) => { d = JSON.parse(JSON.stringify(x)) as EnDisco }, leer: async () => d })
    cola.sesion('u'); await vi.advanceTimersByTimeAsync(10); await cola.agregar({ tipo: 'quitarFoto', visitaId: 'v1', id: 'f1', desde: Date.now() + 7500 })
    vi.setSystemTime(Date.now() - atras); await cola.agregar({ tipo: 'respuestas', visitaId: 'v1', respuestas: { a: true } }); return { enviar, cola }
  }
  it('si el reloj se corrige tres horas, o treinta días, hacia atrás, la cola sigue', async () => { for (const h of [3, 720]) { const { enviar, cola } = await alAtrasar(h * HORA); await vi.advanceTimersByTimeAsync(9000); expect([enviar.mock.calls.length, cola.estado().pendientes.length]).toEqual([2, 0]); cola.cerrar(); vi.useRealTimers() } })
  it('sin mover el reloj, lo que se puede deshacer espera su rato', async () => { const { enviar, cola } = await alAtrasar(0); await vi.advanceTimersByTimeAsync(5000); expect(enviar.mock.calls.length).toBe(0); await vi.advanceTimersByTimeAsync(4000); expect(enviar.mock.calls.length).toBe(2); cola.cerrar() })
  it('dos pestañas: lo que anotó una de otra visita sigue ahí, y lo que no cupo no se pierde de la memoria', async () => {
    const L = new Map<string, string>(); let lleno = false
    vi.stubGlobal('localStorage', { getItem: (k: string) => L.get(k) ?? null, setItem: (k: string, v: string) => { if (lleno) throw new Error('lleno'); L.set(k, v) }, removeItem: (k: string) => void L.delete(k), key: (i: number) => [...L.keys()][i] ?? null, get length() { return L.size } })
    const abrir = async () => { vi.resetModules(); return import('../src/fuentes/real/libreta.ts') }, pausa = () => new Promise((r) => setTimeout(r, 20)), A = await abrir(), B = await abrir(); A.libretaDe('u', 'v1'); B.libretaDe('u', 'v1')
    A.anota('u', 'v1', (l) => ({ ...l, llego: { porque: 'cancelada', motivo: null }, alla: 'v1-aparte' })); await pausa(); B.anota('u', 'v2', (l) => ({ ...l, paso: 'inversor' as never })); await pausa(); const D = await abrir()
    expect([D.libretaDe('u', 'v1').alla, D.libretaDe('u', 'v2').paso]).toEqual(['v1-aparte', 'inversor'])
    lleno = true; B.anota('u', 'v3', (l) => ({ ...l, alla: 'x' })); await pausa(); expect(B.libretaSinDisco()).toBe(true); lleno = false; B.anota('u', 'v2', (l) => ({ ...l, alla: 'y' })); await pausa()
    const E = await abrir(); expect([E.libretaDe('u', 'v3').alla, E.libretaDe('u', 'v1').alla, B.libretaSinDisco()]).toEqual(['x', 'v1-aparte', false])
  })
})
