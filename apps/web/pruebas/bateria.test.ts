/** La batería: qué se lee, qué se calcula de lo leído y qué no ocupa sitio porque su equipo no lo da. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { anotaReserva, anotaUso, barraTension, bateriaDe, enMarcha, reservaDe, respaldoSupuesto, siSeVaLaLuz, usoDe } from '../src/datos/bateria.ts'
import { revisionesDe } from '../src/datos/ficha.ts'
import { diaFlota, estadoDe, FLOTA, sistemaDe } from '../src/datos/flota.ts'
import { reloj } from '../src/datos/modelo.ts'
import { lecturas, limitesDe, topeEntrada } from '../src/datos/sistemas.ts'
import { arrancar, hora, parar, poner, ponerAhora, publicar } from '../src/fuentes/real/tienda.ts'
import { plazos } from '../src/pantallas/sistema/plazos.ts'

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const FLOTA0 = Api.Flota.parse(lee('flota')), FICHA = Api.FichaSistema.parse(lee('naco-ficha')), ID = FICHA.sistema.id
afterEach(parar)
/** Villa Naco con otras lecturas. `sin`: lo que su equipo deja de dar. */
function monta(valores: Record<string, number> = {}, sin: RegExp = /^$/, ahora?: object) {
  const V = { ...Object.fromEntries(Object.entries(FICHA.lectura!.valores).filter(([k]) => !sin.test(k))), ...valores }, f = Api.FichaSistema.parse({ ...FICHA, lectura: { ...FICHA.lectura!, valores: V } })
  arrancar({ pedir: () => new Promise(() => {}) } as never, { id: FLOTA0.agenda.find((v) => v.tecnicoId)!.tecnicoId!, nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' }); poner('flota', {}, FLOTA0); poner('fichaSistema', { id: ID }, f); ponerAhora(Date.parse(f.lectura!.ts) + 1000)
  if (ahora) poner('bateria', { id: ID, consulta: { periodo: 'dia' } }, { ahora } as never)
  const x = FLOTA.find((q) => q.id === ID)!, s = sistemaDe(x), d = diaFlota(x, hora.h), l = lecturas(s, d, hora.h, estadoDe(x)); return { x, s, l, B: (soc: number | null) => bateriaDe(s, l, soc, d, hora.h) }
}

describe('lo que se calcula', () => {
  it('lo guardado es la carga de lo que cabe hoy, con su salud', () => { const B = monta({ 'bateria.soh': 90 }).B(50); expect(B.cabe).toBeCloseTo(16.08 * 0.9); expect(B.guardada).toBeCloseTo(16.08 * 0.45) })
  it('sin carga leída no hay nada guardado, ni cero', () => expect(monta().B(null).guardada).toBeNull())
  it('los ciclos del equipo mandan', () => expect(monta({ 'energia.total.descargaBateria': 500 }).B(50).ciclos).toEqual({ v: 223, cuenta: false, de: 8000 }))
  it('si no los lleva, salen de lo que ha dado, y se dice que es una cuenta', () => { const c = monta({ 'energia.total.descargaBateria': 321.6, 'bateria.soh': 100 }, /ciclos/).B(50).ciclos!; expect(c.cuenta).toBe(true); expect(c.v).toBeCloseTo(20); expect(c.de).toBe(8000) })
  it('y sin contador tampoco hay ciclos', () => expect(monta({}, /ciclos|energia\.total/).B(50).ciclos).toBeNull())
  it('cuánto dura y a dónde va lo dice el servidor', () => {
    const antes = monta().B(50); expect([antes.dura, antes.rumbo]).toEqual([null, null]); const ts = new Date(hora.ms + 2 * 3_600_000).toISOString(), r = monta({}, /^$/, { autonomiaMin: { valor: 300, tipo: 'estimado' }, estimacion: { tipo: 'llena', ts } }).B(50)
    expect(r.dura).toBe(5); expect(r.rumbo).toMatchObject({ que: 'llena' }); expect(r.rumbo!.falta).toBeCloseTo(2)
  })
})
describe('para qué se usa', () => {
  it('sin anotar no se sabe, y lo que aguanta lo dice el servidor', () => { const { s } = monta(); expect(usoDe(s)).toBeNull(); expect(siSeVaLaLuz(s)).toBeNull(); const q = monta({}, /^$/, { autonomiaMin: { valor: null, motivo: 'sin_datos' }, siSeVaLaLuz: { horas: { valor: 12.4, tipo: 'estimado' }, supuesto: true } }).s; expect(siSeVaLaLuz(q)).toEqual({ horas: 12.4, supuesto: true }) })
  it('se anota al momento, se deshace y, si no entra, vuelve', async () => {
    const { s } = monta(), P: unknown[] = []; let mal: Error | null = null, dice = ''; parar(); arrancar({ pedir: (_: string, p: { entrada?: unknown }) => { if (!p.entrada) return new Promise(() => {}); P.push(p.entrada); return mal ? Promise.reject(mal) : Promise.resolve({}) }, escuchar: () => () => {} } as never, { id: 'a', nombre: 'P', correo: 'p@example.com', rol: 'administrador' }); poner('flota', {}, FLOTA0); poner('fichaSistema', { id: ID }, FICHA); publicar()
    const atras = anotaUso(s, 'respaldo', (t) => { dice = t }); expect(usoDe(s)).toBe('respaldo'); atras(); expect(usoDe(s)).toBeNull(); expect(P).toEqual([{ usoBateria: 'respaldo' }, { usoBateria: null }])
    mal = new Error('No llega'); anotaUso(s, 'diario', (t) => { dice = t }); await new Promise((ok) => setTimeout(ok, 0)); expect(usoDe(s)).toBeNull(); expect(dice).toBe('No llega')
  })
})
describe('la reserva', () => {
  const con = (pct: number | null, supuesta: boolean) => { const q = monta({}, /^$/, { autonomiaMin: { valor: 300, tipo: 'estimado' }, reserva: { pct: pct ?? 10, supuesta } }); poner('fichaSistema', { id: ID }, { ...FICHA, sistema: { ...FICHA.sistema, reservaPct: pct, situacion: { ...FICHA.sistema.situacion, reservaSupuesta: supuesta } } }); publicar(); return sistemaDe(FLOTA.find((x) => x.id === ID)!) }
  it('anotada, es la de la casa y tiene su franja', () => { const s = con(20, false); expect(reservaDe(s)).toEqual({ pct: 20, supuesta: false }); expect(s.planta.reserva).toBe(20); expect(respaldoSupuesto(s)).toBe(false) })
  it('sin anotar se dice que es supuesta, y no hay franja', () => { const s = con(null, true); expect(reservaDe(s)).toEqual({ pct: 10, supuesta: true }); expect(s.planta.reserva).toBeUndefined(); expect(respaldoSupuesto(s)).toBe(true) })
  it('se anota, y si el servidor no la acepta vuelve a como estaba y se dice', async () => {
    const s = con(null, true), P: unknown[] = []; let mal: unknown = null, dice = ''; parar(); arrancar({ pedir: (n: string, p: { entrada?: unknown }) => { if (!p.entrada) return new Promise(() => {}); P.push([n, p.entrada]); return mal ? Promise.reject(mal) : Promise.resolve({}) }, escuchar: () => () => {} } as never, { id: 'a', nombre: 'P', correo: 'p@example.com', rol: 'administrador' }); poner('flota', {}, FLOTA0); poner('fichaSistema', { id: ID }, { ...FICHA, sistema: { ...FICHA.sistema, reservaPct: null } })
    const atras = anotaReserva(s, 25, (t) => { dice = t }); expect(reservaDe(s)).toEqual({ pct: 25, supuesta: false }); atras(); expect(P).toEqual([['editarSistema', { reservaPct: 25 }], ['editarSistema', { reservaPct: null }]])
    mal = new Error('No llega'); anotaReserva(s, 40, (t) => { dice = t }); await new Promise((ok) => setTimeout(ok, 0)); expect(reservaDe(s)?.pct).not.toBe(40); expect(dice).toBe('No llega')
  })
})
describe('lo que admite cada entrada', () => {
  const con = (m: object) => { const { s } = monta(); poner('fichaSistema', { id: ID }, { ...FICHA, equipos: FICHA.equipos.map((e) => (e.tecnica?.tipo === 'inversor' ? { ...e, tecnica: { ...e.tecnica, ...m } } : e)) }); publicar(); return s }
  it('si no son iguales, cada string tiene el suyo', () => { const s = con({ corrientePorEntradaA: null, corrientesPorEntradaA: [25, 15, 15] }); expect([0, 1].map((i) => topeEntrada(s, i))).toEqual([25, 15]); expect(limitesDe(s).aMax).toBeNull() })
  it('sin la lista vale la de todas, y sin ninguna falta', () => { expect(topeEntrada(con({ corrientePorEntradaA: 18, corrientesPorEntradaA: null }), 1)).toBe(18); expect(topeEntrada(con({ corrientePorEntradaA: null, corrientesPorEntradaA: null }), 0)).toBeNull() })
})
describe('lo que falta', () => {
  it('vaciándose hacia la casa, las dos cuentas son la misma: sale una', () => expect(plazos({ dura: 5.2, rumbo: { que: 'minimo', falta: 5, a: 22 } })).toEqual([['≈ 5 h', `para el mínimo, ${reloj(22)}`]]))
  it('llenándose, las dos', () => expect(plazos({ dura: 59.6, rumbo: { que: 'llena', falta: 1.5, a: 14.5 } }).map(([v]) => v)).toEqual(['≈ 1 h 30', '≈ 2 días']))
  it('sin saberlo, ninguna', () => expect(plazos({ dura: null, rumbo: null })).toEqual([]))
})
describe('lo que da su equipo', () => {
  it('los límites de tensión son los suyos', () => { const B = monta({ 'crudo.bateria.tensionMaxima': 58.4, 'crudo.bateria.tensionMinima': 47.5, 'crudo.bateria.limiteCarga': 0, 'crudo.bateria.limiteDescarga': 200 }).B(50); expect(B.tension!.bueno).toEqual([47.5, 58.4]); expect(B.admite).toEqual({ carga: 0, descarga: 200 }) })
  it('un límite sin leer, o los dos al revés, no son un límite', () => expect([barraTension(null, 58), barraTension(47, null), barraTension(58, 47)]).toEqual([undefined, undefined, undefined]))
  it('el calor de las celdas, solo si da las dos', () => { expect(monta({ 'crudo.bateria.celda.temperaturaMax': 28, 'crudo.bateria.celda.temperaturaMin': 27 }).B(50).calorCeldas).toEqual([27, 28]); expect(monta({ 'crudo.bateria.celda.temperaturaMax': 28 }).B(50).calorCeldas).toBeNull() })
  it('las horas en marcha', () => { expect(enMarcha(monta({ 'inversor.horas': 2681 }).s)).toBe(2681); expect(enMarcha(monta().s)).toBeNull() })
})
describe('la revisión no pide lo que el equipo no puede dar', () => {
  const ids = (sin?: RegExp) => { const { x } = monta({}, sin); return revisionesDe(x, hora.h).map((r) => r.id) }
  it('con todo, salen todas', () => expect(ids()).toEqual(expect.arrayContaining(['bateria', 'celdas', 'inversor', 'calle'])))
  it('sin celdas ni temperaturas, esas no salen', () => { const L = ids(/bateria\.celda|temperatura/); for (const k of ['bateria', 'celdas', 'inversor']) expect(L).not.toContain(k); expect(L).toContain('calle') })
})
