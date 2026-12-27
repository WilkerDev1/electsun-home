/** Lo que se dice de este momento solo lo puede decir una lectura de este momento. Con el Link callado, ni cifra grande ni «Todo bien». */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { duerme, sinAhora } from '../src/datos/app.ts'
import { casoDe, revisionesDe } from '../src/datos/ficha.ts'
import { diaFlota, estadoDe, FLOTA, sistemaDe, vivoDe } from '../src/datos/flota.ts'
import { balance } from '../src/datos/modelo.ts'
import { calleDe, entradasDeSistema, finDe, lecturas, lecturasDe, momentoDe } from '../src/datos/sistemas.ts'
import { circuito } from '../src/diagrama/circuito.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { cuandoFue, diaDe } from '../src/fuentes/real/adaptar/tiempo.ts'
import { arrancar, hora, parar, poner, ponerAhora, vivas } from '../src/fuentes/real/tienda.ts'

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const FLOTA0 = Api.Flota.parse(lee('flota')), FICHA = Api.FichaSistema.parse(lee('naco-ficha')), HISTORIA = Api.Historia.parse(lee('naco-historia')), ID = FICHA.sistema.id, MS = Date.parse(FICHA.ts)
const callada = { pedir: () => new Promise(() => {}), escuchar: () => () => {} } as unknown as Fuente
/** La app abierta en la ficha de Villa Naco, a los `min` minutos de la última lectura, con la ficha que se diga. */
function abre(min: number, cambia: (f: Api.FichaSistema) => Api.FichaSistema = (f) => f) {
  arrancar(callada, { id: '00000000-0000-4000-8000-000000000001', nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' })
  const f = cambia(FICHA), fuera = f.sistema.monitoreo?.enLinea === false
  poner('flota', {}, fuera ? { ...FLOTA0, sistemas: FLOTA0.sistemas.map((s) => (s.id === ID ? { ...s, estado: 'sin_conexion' as const } : s)) } : FLOTA0)
  poner('fichaSistema', { id: ID }, f); poner('historia', { id: ID, consulta: { periodo: 'dia', fecha: '2026-12-26' } }, HISTORIA); ponerAhora(Date.parse(f.lectura!.ts) + min * 60_000)
  let x = FLOTA.find((q) => q.id === ID)!; sistemaDe(x); ponerAhora(hora.ms); x = FLOTA.find((q) => q.id === ID)!
  const d = diaFlota(x, hora.h), e = estadoDe(x), m = momentoDe(d, hora.h, hora.h, e); return { x, d, e, m, s: sistemaDe(x), R: revisionesDe(x, hora.h) }
}
const caido = (f: Api.FichaSistema): Api.FichaSistema => ({ ...f, casos: [], sistema: { ...f.sistema, monitoreo: { ...f.sistema.monitoreo!, enLinea: false }, situacion: { ...f.sistema.situacion, tono: 'sin_datos' } } })
afterEach(parar)

describe('con una lectura de ahora', () => {
  it('se enseña y se puede decir que está bien', () => { const { x, m, R } = abre(0.2); expect(m.pv).toBe((FICHA.lectura!.valores['pv.potencia'] as number) / 1000); expect(casoDe(x, hora.h)).toBeNull(); expect(sinAhora(x)).toBeNull(); expect(R.filter((r) => r.nota === 'bien').length).toBeGreaterThan(2) })
})
describe.each([['el Link se cayó hace dos minutos', 2, caido], ['la lectura es de hace una hora', 60, (f: Api.FichaSistema) => f], ['el servidor ya la da por antigua', 5, (f: Api.FichaSistema) => ({ ...f, lectura: { ...f.lectura!, antigua: true } })]] as const)('si %s', (_t, min, cambia) => {
  it('la cifra grande falta: no es la de antes', () => { const { x, m, s, d, e } = abre(min, cambia); expect([m.pv, m.casa, m.bateria, m.calle, m.soc]).toEqual([null, null, null, null, null]); if (e === 'sindatos') expect(vivoDe(x, hora.h).pv).toBeNull(); const l = lecturas(s, d, hora.h, e); expect([l.inversorTemp, l.inversorKw, l.bateriaV, l.strings[0]!.v]).toEqual([null, null, null, null]); expect(calleDe(s, hora.h, false).tension).toBeNull() })
  it('el diagrama tampoco la enseña', () => { const { s, d, e, m } = abre(min, cambia), C = circuito(s, d, hora.h, e, m); expect(Object.values(C.T).flatMap((t) => [t.kw, t.v, t.a]).filter((v) => v !== null)).toEqual([]); expect(C.modo).toBeNull() })
  it('no dice «Todo bien»: dice que no hay lectura y de cuándo es la última', () => { const { x } = abre(min, cambia); expect(casoDe(x, hora.h)).toBeNull(); expect(sinAhora(x)).toMatchObject({ t: 'Sin lectura reciente', d: 'La última, a las 12:33\u00a0pm' }) })
  it('los kWh de hoy no bajan al callarse: son los del contador', () => { const { d } = abre(min, cambia); expect(balance(d, finDe(ID, 'sindatos') * 6).sol).toBe(HISTORIA.totales.pv) })
  it('la revisión no pone ninguna marca buena, y lo que enseña lleva su hora', () => { const { R } = abre(min, cambia); expect(R.length).toBeGreaterThan(3); expect(R.filter((r) => r.nota === 'bien')).toEqual([]); const t = R.find((r) => r.id === 'inversor')!; expect(t).toMatchObject({ nota: 'sin', v: FICHA.lectura!.valores['inversor.temperatura'], pie: 'a las 12:33\u00a0pm' }) })
})
it('una falla que estaba no se borra porque falte la lectura', () => { const { R } = abre(60, (f) => ({ ...f, lectura: { ...f.lectura!, valores: { ...f.lectura!.valores, 'inversor.temperatura': 200 } } })); expect(R[0]).toMatchObject({ id: 'inversor', nota: 'mal', pie: 'a las 12:33\u00a0pm' }) })
it('el inversor que se apaga sin sol descansa: ni bien ni falta de datos', () => { const { x, s } = abre(480, (f) => ({ ...f, sistema: { ...f.sistema, situacion: { ...f.sistema.situacion, tono: 'descanso' } } })); expect(duerme(s)).toBe(true); expect(sinAhora(x)).toMatchObject({ t: 'Descansa', n: 'luna' }) })
it('un apagón se sigue viendo aunque el inversor haya callado: lo deduce el servidor', () => { const { d } = abre(60); expect(momentoDe(d, hora.h, hora.h, 'sinluz')).toMatchObject({ pv: null, sinLuz: true }) })
it('si llega otra lectura después de saber que cayó, vuelve a valer', () => { const { x } = abre(2, caido); vivas.set(ID, { ...FICHA.lectura!, ts: new Date(MS + 60_000).toISOString() }); ponerAhora(MS + 70_000); expect(sinAhora(x)).toBeNull() })
it('cuándo fue, como se dice', () => { const h = diaDe('2026-12-26'); expect([cuandoFue({ dia: h, h: 13.1 }, h), cuandoFue({ dia: h, h: 15.34 }, h), cuandoFue({ dia: h, h: 10 }, h), cuandoFue({ dia: h - 2, h: 9 }, h)]).toEqual(['a la 1:06\u00a0pm', 'a las 3:20\u00a0pm', 'a las 10:00\u00a0am', 'el 24 dic']) })
it('lo pedido antes de conocer los strings no se queda: el techo entero no es el primer string', () => { const { s, d } = abre(0.2), sin = { ...s, entradas: undefined }; expect(lecturasDe(sin, d)[72]!.strings).toHaveLength(1); expect(lecturasDe(s, d)[72]!.strings).toHaveLength(entradasDeSistema(s).length); expect(entradasDeSistema(s).length).toBeGreaterThan(1) })
