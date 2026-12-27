/** Lo que no se puede sacar restando: las pérdidas de un equipo que no cuenta la casa, y una lectura cuyos bloques no son del mismo instante. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { enlaceDe, puertoDe } from '../src/datos/app.ts'
import { casoDe, energiaDe, revisionesDe } from '../src/datos/ficha.ts'
import { diaFlota, estadoDe, FLOTA, sistemaDe } from '../src/datos/flota.ts'
import { balance } from '../src/datos/modelo.ts'
import { momentoDe } from '../src/datos/sistemas.ts'
import { circuito } from '../src/diagrama/circuito.ts'
import { contadorDe } from '../src/fuentes/real/adaptar/dia.ts'
import { hablaDe } from '../src/fuentes/real/adaptar/sistema.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, hora, parar, poner, ponerAhora } from '../src/fuentes/real/tienda.ts'

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const FLOTA0 = Api.Flota.parse(lee('flota')), FICHA = Api.FichaSistema.parse(lee('naco-ficha')), HISTORIA = Api.Historia.parse(lee('naco-historia')), ID = FICHA.sistema.id
const callada = { pedir: () => new Promise(() => {}), escuchar: () => () => {} } as unknown as Fuente
function abre(cambia: (f: Api.FichaSistema) => Api.FichaSistema = (f) => f, totales: object = {}) {
  arrancar(callada, { id: '00000000-0000-4000-8000-000000000001', nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' })
  const f = cambia(FICHA); poner('flota', {}, FLOTA0); poner('fichaSistema', { id: ID }, f); poner('historia', { id: ID, consulta: { periodo: 'dia', fecha: '2026-12-26' } }, { ...HISTORIA, totales: { ...HISTORIA.totales, ...totales } }); ponerAhora(Date.parse(f.lectura!.ts) + 5000)
  const x = FLOTA.find((q) => q.id === ID)!, s = sistemaDe(x), d = diaFlota(x, hora.h), e = estadoDe(x); return { x, s, d, m: momentoDe(d, hora.h, hora.h, e), C: circuito(s, d, hora.h, e, momentoDe(d, hora.h, hora.h, e)) }
}
const con = (v: Record<string, number>) => (f: Api.FichaSistema): Api.FichaSistema => ({ ...f, lectura: { ...f.lectura!, valores: { ...f.lectura!.valores, ...v } } })
afterEach(parar)

describe('las pérdidas del día', () => {
  // Paneles 20, casa 12, vendido 8: la casa salió de restar, y restarla otra vez da cero.
  const T = { pv: 20, carga: 12, exportada: 8, importada: 0, cargaBateria: 0, descargaBateria: 0 }, de = (t: object) => balance(abre(undefined, { ...T, ...t }).d).perdida
  it('sin saber quién contó la casa, faltan: ni cero ni otra cifra', () => { expect(de({})).toBeNull() })
  it('si la casa es una cuenta, faltan', () => { expect(de({ cargaCalculada: true })).toBeNull(); expect(de({ cargaCalculada: null })).toBeNull() })
  it('si la contó el equipo, salen', () => { expect(de({ cargaCalculada: false, carga: 11.5 })).toBeCloseTo(0.5) })
  it('una cuenta que no cuadra no da pérdidas negativas', () => { expect(de({ cargaCalculada: false, carga: 14 })).toBeNull() })
  it('un inversor sin contadores diarios: cada día es lo que sumó el servidor, y la casa calculada se marca', () => {
    const { x } = abre((f) => ({ ...f, lectura: { ...f.lectura!, valores: Object.fromEntries(Object.entries(f.lectura!.valores).filter(([k]) => !k.startsWith('energia.hoy.'))) } }))
    const punto = { ts: '2026-12-25T04:00:00.000Z', pv: 19, carga: 21, cargaCalculada: true, red: 2, bateria: null, importada: 9, exportada: 7, cargaBateria: 0.5, descargaBateria: 0.4, soc: null, origen: null, sinLuzMin: 0 }
    energiaDe(x, hora.h, 7); poner('historia', { id: ID, consulta: { periodo: 'mes', corridos: 'true', fecha: '2026-12-25' } }, { ...HISTORIA, periodo: 'mes', unidad: 'kWh', puntos: [punto] }); ponerAhora(hora.ms + 1000)
    const E = energiaDe(x, hora.h, 7), ayer = E.find((q) => q.k === 1)!; expect(ayer).toMatchObject({ casa: 21, calculada: true, compra: 9, sale: 7, entra: 0.5, saca: 0.4 }); expect(E.find((q) => q.k === 2)).toMatchObject({ casa: null, compra: null, entra: null }); expect(E.find((q) => q.k === 2)!.calculada).toBeUndefined()
  })
  it('en la tabla por día no hay marca todavía: faltan', () => { const { x } = abre(); expect(energiaDe(x, 7, hora.h).slice(0, -1).every((q) => q.perdida === null)).toBe(true) })
  it('la marca sale de la historia', () => { expect(contadorDe(HISTORIA).casaMedida).toBe(false) })
})
describe('de dónde y adónde', () => {
  // La calle dio 10: 8 a la casa y 2 a la batería, que cargó 5. El resto, del sol.
  const de = (carga: number, solABateria: number | null, comprada = 10) => balance({ ...abre().d, hasta: 0, contador: { sol: 20, casa: 15, entregada: 10, comprada, carga, descarga: 0, casaMedida: false, independencia: 0.467, solABateria, origen: { solar: 7, bateria: 0, red: 8 } } })
  it('si las dos cuentas del servidor coinciden, cada tramo es el suyo', () => { expect(de(5, 3)).toMatchObject({ comprada: 10, solABateria: 3, calleABateria: 2 }) })
  it('si no coinciden, no se dice quién cargó la batería', () => { for (const b of [de(5, 5), de(5, null)]) expect(b).toMatchObject({ comprada: 10, solABateria: null, calleABateria: null }) })
  it('sin nada de la calle a la batería, todo lo que cargó es del sol', () => { expect(de(5, null, 8)).toMatchObject({ solABateria: 5, calleABateria: 0 }) })
  it('la parte sin la calle es la del servidor, no lo comprado entre lo gastado', () => { expect(de(5, 3).independencia).toBe(0.467); expect(contadorDe(HISTORIA).independencia).toBe(HISTORIA.totales.autonomia) })
})
describe('una lectura que no suma', () => {
  // Con nubes los paneles cayeron 540 W entre un bloque y otro: entran 1.460 y salen 2.000.
  const nube = con({ 'pv.potencia': 1460, 'carga.potencia': 480, 'red.potencia': -1520, 'bateria.potencia': 0, 'inversor.potencia': 1960 })
  it('cada cifra es la leída: la casa no se saca restando', () => { expect(abre(nube).m).toMatchObject({ pv: 1.46, casa: 0.48, calle: -1.52, bateria: 0 }) })
  it('la diferencia no es calor', () => { expect(abre(nube).C.perdida).toBeNull(); expect(abre(con({ 'pv.potencia': 3000, 'carga.potencia': 480, 'red.potencia': -1520 })).C.perdida).toBeNull() })
  it('ni una falla: la decide el servidor', () => { const antes = abre(), a = [casoDe(antes.x, hora.h), revisionesDe(antes.x, hora.h).filter((r) => r.nota === 'mal').length], b = abre(nube); expect([casoDe(b.x, hora.h), revisionesDe(b.x, hora.h).filter((r) => r.nota === 'mal').length]).toEqual(a) })
})
describe('por dónde lee el Link', () => {
  const pon = (g: Partial<Api.DiagnosticoMonitoreo>) => (f: Api.FichaSistema): Api.FichaSistema => ({ ...f, monitoreo: { ...f.monitoreo, diagnostico: { ...f.monitoreo.diagnostico!, ...g } } })
  it('por Bluetooth no hay cable ni baudios', () => { const { x, s, C } = abre(pon({ puerto: 'bluetooth', baudios: 9600, direccion: 1 })); expect([enlaceDe(s), puertoDe(x), C.T.datos!.nombre, C.aire]).toEqual(['Bluetooth', 'dirección 1', 'Bluetooth', true]); expect(s.equipos.find((e) => e.id === 'link')?.modelo ?? 'Bluetooth').toMatch(/^Bluetooth/) })
  it('por cable, con su velocidad', () => { const { x, s, C } = abre(pon({ puerto: '/dev/ttyUSB0', baudios: 9600, direccion: 1 })); expect([enlaceDe(s), puertoDe(x), C.aire]).toEqual(['RS485', '9600, dirección 1', false]) })
  it('si el servidor lo dice, manda sobre el puerto', () => { expect(hablaDe({ puerto: '/dev/ttyUSB0', baudios: 9600, via: 'bluetooth' })).toBe('Bluetooth'); const { s } = abre((f) => ({ ...f, monitoreo: { ...f.monitoreo, diagnostico: null }, sistema: { ...f.sistema, monitoreo: { ...f.sistema.monitoreo!, via: 'red' } } })); expect(enlaceDe(s)).toBe('Red') })
  it('si no lo ha dicho, no se supone', () => { const { x, s } = abre(pon({ puerto: null, baudios: null, direccion: null })); expect([enlaceDe(s), puertoDe(x)]).toEqual(['Datos', '—']); expect([hablaDe({ puerto: 'tcp://10.0.0.5:502', baudios: null }), hablaDe(null)]).toEqual(['Red', null]) })
})
it('con una lectura por minuto, o por varios, la cifra sigue siendo de ahora', () => { abre(); for (const s of [60, 180, 600]) { ponerAhora(Date.parse(FICHA.lectura!.ts) + s * 1000); const x = FLOTA.find((q) => q.id === ID)!; expect(momentoDe(diaFlota(x, hora.h), hora.h, hora.h, 'normal').pv).not.toBeNull() } })
