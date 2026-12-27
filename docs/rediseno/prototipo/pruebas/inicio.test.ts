import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { SISTEMAS } from '../src/datos/sistemas.ts'
import { fabricaDe, pendientesDe, type Hay } from '../src/datos/inicio.ts'
import { acomoda, altoDe, cierra, COLS, type Pieza, type Sitio, type Talla } from '../src/panel/rejilla.ts'

// Las tallas, tal como están en la pantalla.
const T = new Map<string, Talla[]>(); for (const m of readFileSync(new URL('../src/pantallas/ClienteEscritorio.tsx', import.meta.url), 'utf8').matchAll(/id: '(\w+)', nombre: [^[]*tallas: \[((?:\{ w: \d+, h: \d+ \}(?:, )?)+)\]/g)) T.set(m[1]!, [...m[2]!.matchAll(/w: (\d+), h: (\d+)/g)].map((q) => ({ w: +q[1]!, h: +q[2]! })))
const huecos = (S: Sitio[]) => COLS * altoDe(S) - S.reduce((a, s) => a + s.w * s.h, 0), solapa = (S: Sitio[]) => S.some((a, i) => S.some((b, j) => j > i && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h))
const piezas = (h: Hay): Pieza[] => fabricaDe(h).map((q) => { const t = T.get(q.id)?.[q.t]; assert.ok(t, `${q.id} ${q.t}`); return { id: q.id, ...t } })
const B = [true, false], CASAS: Hay[] = [0, 1, 30].flatMap((dias) => B.flatMap((bateria) => B.flatMap((calle) => B.flatMap((link) => B.flatMap((tarifa) => B.flatMap((plan) => B.flatMap((visita) => [0, 1, 5].map((papeles) => ({ dias, bateria, calle, link, tarifa, plan, visita, papeles })))))))))

test('las tarjetas se leen de la pantalla', () => assert.ok(T.size > 22, `${T.size}`))
test(`el inicio cierra sus filas en ${CASAS.length} casas distintas, sin repetir ni tapar`, () => { for (const h of CASAS) { const L = piezas(h), S = cierra(acomoda(L)); assert.equal(huecos(S), 0, JSON.stringify(h)); assert.ok(!solapa(S)); assert.equal(new Set(L.map((q) => q.id)).size, L.length) } })
test('con todo lleno no hace falta estirar nada', () => { const A = acomoda(piezas({ dias: 345, bateria: true, calle: true, link: true, tarifa: true, plan: true, visita: true, papeles: 5 })); assert.equal(huecos(A), 0); assert.deepEqual(cierra(A), A) })
test('recién puesta: nada de lo que aún no tiene qué contar', () => { const L = fabricaDe({ dias: 1, bateria: true, calle: true, link: true, tarifa: false, plan: false, visita: false, papeles: 0 }).map((q) => q.id); for (const id of ['papeles', 'visita', 'contrato', 'ahorro', 'retorno', 'generacion', 'calor', 'mes']) assert.ok(!L.includes(id), id); assert.ok(L.includes('pendiente')) })
test('de fábrica son pocas piezas y no pasan de pantalla y media a 1440 × 900', () => { for (const h of CASAS) { const L = piezas(h), filas = altoDe(cierra(acomoda(L))); assert.ok(L.length >= 5 && L.length <= 8, `${L.length}`); /* 68 de barra y 69.3 por fila */ assert.ok(68 + filas * 69.3 <= 1350, `${filas} filas, ${JSON.stringify(h)}`) } })
test('lo pendiente nunca sale vacío, y como mucho una cosa pide respuesta con color', () => { for (const s of SISTEMAS) for (const h of CASAS) { const L = pendientesDe(s, h); assert.ok(L.length > 0 && L.length < 6); assert.ok(L.filter((q) => q.pide).length <= 1); assert.equal(L.some((q) => q.que === 'tarifa'), !h.tarifa) } })
test('ordenado a mano, cerrar nunca tapa, achica ni alarga la página', () => {
  let r = 7; const azar = () => (r = (r * 48271) % 2147483647) / 2147483647; let antes = 0, luego = 0
  for (let n = 0; n < 400; n++) { const L = [...T].map(([id, t]) => ({ id, ...t[Math.floor(azar() * t.length)]! })).sort(() => azar() - 0.5).slice(0, 6 + Math.floor(azar() * 16)), A = acomoda(L), S = cierra(A); assert.ok(!solapa(S)); assert.equal(altoDe(S), altoDe(A)); S.forEach((s, i) => assert.ok(s.w >= A[i]!.w && s.h >= A[i]!.h)); antes += huecos(A); luego += huecos(S) }
  // Con un orden cualquiera puede quedar un hueco rodeado por cuatro tarjetas, que ninguna cubre sin tapar a otra.
  assert.ok(luego < antes * 0.15, `${luego} de ${antes}`)
})
