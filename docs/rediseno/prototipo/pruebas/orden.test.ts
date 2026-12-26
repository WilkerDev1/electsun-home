import assert from 'node:assert/strict'
import test from 'node:test'
import { plantilla, insertar, type Equipo, type Modelo } from '../src/instalacion/motor.ts'
import { dondeEsta, esquema } from '../src/instalacion/grupos.ts'
import { ANCHO, cabe, ordena, PASO, pisa, SIMBOLO, type Caja, type Forma, type Orden } from '../src/instalacion/orden.ts'

const eq = (n: number, b: number): Equipo[] => [{ id: 'pan', tipo: 'panel', cantidad: 20 }, { id: 'inv', tipo: 'inversor', cantidad: n }, ...(b ? [{ id: 'bat', tipo: 'bateria', cantidad: b }] : [])].map((e) => ({ catalogoId: null, modelo: 'X', tecnica: null, ...e }) as Equipo)
const TIPOS: Pick<Modelo, 'tipo' | 'casa'>[] = [{ tipo: 'hibrido' }, { tipo: 'hibrido', casa: 'respaldo' }, { tipo: 'inyeccion' }, { tipo: 'aislado' }]
const modelos: Modelo[] = TIPOS.flatMap((t) => [null, 'inversor', 'red', 'transferencia'].flatMap((generador) => [false, true].flatMap((bypass) => [['inversor', 1, 1], ['entrada', 2, 3], ['no', 4, 7]].flatMap(([pinza, n, b]) => [2, 3, 4, 9, 14].map((k) => ({ ...t, generador, bypass: bypass && t.tipo !== 'aislado', pinza, monitoreo: k !== 3, equipos: eq(n as number, t.tipo === 'inyeccion' ? 0 : (b as number)), strings: Array.from({ length: k }, (_, i) => ({ id: `s${i}`, mppt: i + 1, nombre: `String ${i + 1}`, panelId: 'pan', enSerie: 10 })) }) as Modelo)))))
const choca = (a: Caja, b: Caja, aire = 0) => a.x < b.x + b.w + aire && b.x < a.x + a.w + aire && a.y < b.y + b.h + aire && b.y < a.y + a.h + aire
/** Todo lo que estaría mal en un dibujo. */
function mal(o: Orden): string[] {
  const R: string[] = [], S = o.trazos.filter((t) => t.simbolo).map((t) => ({ id: t.h.id, x: t.simbolo![0] - SIMBOLO / 2, y: t.simbolo![1] - SIMBOLO / 2, w: SIMBOLO, h: SIMBOLO }))
  o.tarjetas.forEach((a, i) => { if (a.x < 0 || a.y < 0 || a.x + a.w > o.w || a.y + a.h > o.h) R.push(`${a.g.id} se sale`); o.tarjetas.slice(0, i).forEach((b) => { if (choca(a, b)) R.push(`${a.g.id} tapa ${b.g.id}`) }) })
  for (const t of o.trazos) for (const c of o.tarjetas) if (pisa(t.pts, { x: c.x + 1, y: c.y + 1, w: c.w - 2, h: c.h - 2 })) R.push(`${t.h.id} cruza ${c.g.id}`)
  S.forEach((a, i) => { for (const c of o.tarjetas) if (choca(a, c)) R.push(`el símbolo de ${a.id} tapa ${c.g.id}`); S.slice(0, i).forEach((b) => { if (choca(a, b)) R.push(`el símbolo de ${a.id} tapa el de ${b.id}`) }) })
  return R
}
const nombre = (m: Modelo) => `${m.tipo}/${m.casa ?? ''}/${m.generador}/${m.bypass ? 'bypass' : ''}/${m.equipos[1]!.cantidad}/${m.strings.length}`

test('ordenado solo, nada tapa nada: ni tarjetas, ni cables, ni símbolos', () => {
  for (const m of modelos) for (const f of ['alta', 'ancha'] as Forma[]) assert.deepEqual(mal(ordena(plantilla(m), f)), [], `${nombre(m)} ${f}`)
})
test('no se pierde ninguna pieza ni ningún cable', () => {
  for (const m of modelos) {
    const i = plantilla(m), e = esquema(i), piezas = [...e.grupos.flatMap((g) => [...g.piezas, ...g.ramas]), ...e.hilos.flatMap((h) => [...h.pasa.flatMap((g) => g.piezas), ...h.ramas])].map((p) => p.id)
    for (const p of i.piezas) assert.ok(piezas.includes(p.id) || p.completo, `${nombre(m)}: falta ${p.id}`)
    assert.equal(new Set(piezas).size, piezas.length, `${nombre(m)}: una pieza sale dos veces`)
    for (const c of i.cables) assert.ok(dondeEsta(e, c.id) || dondeEsta(e, c.a) || dondeEsta(e, c.de), `${nombre(m)}: falta el cable ${c.id}`)
  }
})
test('lo que no tiene sitio propio en el dibujo no se queda sin cable', () => {
  for (const m of modelos) { const e = esquema(plantilla(m)); for (const g of e.grupos) assert.ok(e.hilos.some((h) => h.de === g.id || h.a === g.id), `${nombre(m)}: ${g.id} suelto`) }
})
test('movido a mano, lo que se soltó donde cabe se queda ahí y lo demás se aparta', () => {
  let r = 7; const azar = () => (r = (r * 16807) % 2147483647) / 2147483647
  for (let v = 0; v < 260; v++) {
    const m = modelos[Math.floor(azar() * modelos.length)]!, i = plantilla(m), f: Forma = azar() > 0.5 ? 'alta' : 'ancha', o = ordena(i, f), t = o.tarjetas.filter((q) => !q.g.union)[Math.floor(azar() * o.tarjetas.filter((q) => !q.g.union).length)]!, x = Math.floor((azar() * (ANCHO[f] - t.w)) / PASO), y = Math.floor((azar() * o.h) / PASO), z = ordena(i, f, { [t.g.id]: [x, y] }), q = z.tarjetas.find((k) => k.g.id === t.g.id)!
    assert.deepEqual([q.x, q.y], [x * PASO, y * PASO], nombre(m)); const M = mal(z).filter((k) => !/símbolo/.test(k)); assert.deepEqual(M, [], `${nombre(m)} ${f} ${t.g.id} en ${x},${y}`)
  }
})
test('no se puede soltar encima de otra', () => { const o = ordena(plantilla(modelos[0]!), 'alta'), a = o.tarjetas.find((t) => t.g.clase === 'inversor')!, b = o.tarjetas.find((t) => t.g.clase === 'panel')!; assert.equal(cabe(o, 'panel', a.x, a.y), false); assert.equal(cabe(o, 'panel', b.x, b.y), true); assert.equal(cabe(o, 'panel', -PASO, b.y), false) })
test('una pieza metida en un cable aparece en su hilo', () => { const i = plantilla(modelos[0]!), j = insertar(i, 'tablero-casa>carga', { id: 'nuevo', clase: 'breaker', nombre: 'Breaker de la bomba' }, 'nuevo>carga'), h = esquema(j).hilos.find((q) => q.a === 'carga')!; assert.deepEqual(h.pasa.map((g) => g.id), ['nuevo']); assert.deepEqual(mal(ordena(j, 'alta')), []) })
test('el teléfono y la pantalla ancha tienen cada uno su disposición', () => { const i = plantilla(modelos[0]!); assert.notDeepEqual(ordena(i, 'alta').tarjetas.map((t) => [t.x, t.y]), ordena(i, 'ancha').tarjetas.map((t) => [t.x, t.y])) })
