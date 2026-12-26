/** Las cuentas del prototipo: lo que entra es igual a lo que sale, en cada pantalla que enseña energía. `npm run pruebas` */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { circuito } from '../src/diagrama/circuito.ts'
import { energiaDe } from '../src/datos/ficha.ts'
import { diaFlota, estadoDe, FLOTA, sistemaDe } from '../src/datos/flota.ts'
import { balance, ETA, horaDe, N, type Dia } from '../src/datos/modelo.ts'
import { hoyDe, momentoDe, SISTEMAS, type Estado, type Sistema } from '../src/datos/sistemas.ts'

const HORAS = [3, 7.5, 11.6, 14, 17.65, 20.9]
const casi = (a: number, b: number, que: string, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${que}: ${a.toFixed(4)} contra ${b.toFixed(4)}`)
function revisa(nombre: string, s: Sistema, d: Dia, estado: Estado, ahora: number) {
  for (let i = 0; i < N; i++) {
    if (d.pv[i] === null) continue
    casi(d.casa[i]!, ETA * (d.pv[i]! + d.bateria[i]!) + d.calle[i]!, `${nombre}, ${horaDe(i).toFixed(2)} h, casa`)
    assert.ok(d.pv[i]! >= -1e-9 && d.casa[i]! >= -1e-9, `${nombre}: potencia negativa`)
    if (d.soc[i] !== null) assert.ok(d.soc[i]! >= 0 && d.soc[i]! <= 100.1, `${nombre}: batería a ${d.soc[i]} %`)
    if (d.sinLuz[i]) casi(d.calle[i]!, 0, `${nombre}: calle con la luz ida`)
  }
  // El diagrama: strings, batería, salida del inversor, calle y casa.
  for (const h of [ahora, Math.max(0, ahora - 1.5), Math.min(23.5, ahora + 2)]) {
    const m = momentoDe(d, h, ahora, estado), C = circuito(s, d, h, estado, m)
    if (m.pv === null) { assert.equal(C.T.casa!.kw, null, `${nombre}: sin lectura no hay cifra`); assert.equal(C.T.inversor!.kw, null); assert.equal(C.perdida, null); continue }
    casi(C.strings.reduce((a, q) => a + q.kw!, 0), m.pv, `${nombre}: strings contra paneles`)
    casi(C.T.inversor!.kw! + C.T.calle!.kw!, C.T.casa!.kw!, `${nombre}: inversor y calle contra la casa`)
    casi(m.pv + m.bateria! - C.T.inversor!.kw!, C.perdida!, `${nombre}: pérdida`)
    casi(C.perdida!, (1 - ETA) * (m.pv + m.bateria!), `${nombre}: pérdida del ${((1 - ETA) * 100).toFixed(1)} %`)
  }
  // El balance del día.
  const b = balance(d, Math.round(ahora * 6)), pv = d.pv.slice(0, Math.round(ahora * 6)).reduce<number>((a, v) => a + (v ?? 0), 0) / 6, casa = d.casa.slice(0, Math.round(ahora * 6)).reduce<number>((a, v) => a + (v ?? 0), 0) / 6
  casi(b.sol, pv, `${nombre}: sol del balance`); casi(b.casa, casa, `${nombre}: casa del balance`)
  casi(b.sol + b.bateriaSale + b.calleCasa, b.casa + b.solBateria + b.solCalle + b.perdida, `${nombre}: entra contra sale`)
  assert.ok(b.solCasa >= -1e-6, `${nombre}: sol a la casa negativo`)
}
const CASOS: Record<string, string> = { 'Villa Naco': 'híbrido', 'Nave Haina': 'de red, un string caído', 'Finca Jamao': 'aislado', 'Colmado La Fe': 'sin luz', 'Casa Gazcue': 'sin datos', 'Finca Constanza': 'batería caliente', 'Casa Alma Rosa': 'produce menos', 'Villa Cabrera': 'recién instalado' }
for (const [n, que] of Object.entries(CASOS)) test(`${n}, ${que}`, () => { const x = FLOTA.find((q) => q.nombre === n)!; for (const ahora of HORAS) revisa(n, sistemaDe(x), diaFlota(x, ahora), estadoDe(x), ahora) })
test('Los demás de la flota', () => { for (const x of FLOTA) if (!CASOS[x.nombre]) for (const ahora of HORAS) revisa(x.nombre, sistemaDe(x), diaFlota(x, ahora), estadoDe(x), ahora) })
test('Los del cliente, en cada estado', () => { for (const s of SISTEMAS) for (const e of ['normal', 'sinluz', 'falla', 'sindatos'] as const) if (!(s.tipo === 'aislado' && e === 'sinluz')) for (const ahora of HORAS) revisa(`${s.nombre}, ${e}`, s, hoyDe(s, e, ahora), e, ahora) })
test('La energía de 30 días', () => { for (const x of FLOTA) for (const q of energiaDe(x, 11.6, 30)) casi(q.pv + q.saca + q.compra, q.casa + q.entra + q.sale + q.perdida, `${x.nombre}, ${q.t}`) })
test('Lo que se lee en pantalla cuadra con un decimal', () => {
  for (const x of FLOTA) { const d = diaFlota(x, 11.6), e = estadoDe(x), m = momentoDe(d, 11.6, 11.6, e); if (m.pv === null) continue; const C = circuito(sistemaDe(x), d, 11.6, e, m), r = (v: number) => Math.round(v * 10) / 10; casi(r(C.T.inversor!.kw!) + r(C.T.calle!.kw!), r(C.T.casa!.kw!), x.nombre, 0.1001) }
})
