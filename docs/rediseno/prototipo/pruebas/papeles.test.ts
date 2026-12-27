import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agendar, confirmar, lee, otroDia, responder } from '../src/datos/negocio.ts'
import { cotizacionesDe, documentosDe, elDia, facturasDe, garantiasDe, mensajePago, otrosDias, pagadoPorMes, pesa, queda, vistaVisitas } from '../src/datos/papeles.ts'
import { SISTEMAS } from '../src/datos/sistemas.ts'

const AHORA = 11.6, villa = SISTEMAS[0]!
test('los plazos se dicen como se hablan', () => { assert.deepEqual([queda(1), queda(45), queda(330), queda(3000), elDia(0), elDia(1), pesa(214_000), pesa(6_800_000)], ['1 día', '45 días', '11 meses', '8 años', 'hoy', 'mañana', '214 kB', '6.8 MB']) })
for (const s of SISTEMAS) {
  test(`${s.nombre}: cada cotización suma lo que dice, y lo cubierto no se cobra`, () => { for (const q of cotizacionesDe(s, lee(), AHORA)) { const t = q.lineas.reduce((a, l) => a + l.cantidad * l.precio, 0); assert.equal(q.subtotal, t); assert.ok(Math.abs(q.total - (q.cubierto ? 0 : q.subtotal + q.impuesto)) < 1, q.numero); if (q.pide) assert.ok(q.vence >= 0) } })
  test(`${s.nombre}: una factura pagada tiene su fecha, y una pendiente no`, () => { const L = facturasDe(s, lee()); for (const f of L) assert.equal(f.pagada !== null, f.estado === 'pagada', f.numero); const doce = pagadoPorMes(L).reduce((a, m) => a + m.v, 0); assert.ok(doce <= L.filter((f) => f.estado === 'pagada' && f.moneda === 'DOP').reduce((a, f) => a + f.total, 0)) })
  test(`${s.nombre}: ninguna garantía dura más de lo que duraba entera`, () => { for (const e of garantiasDe(s)) for (const g of e.garantias) { assert.ok(g.quedan <= g.entera, e.modelo); assert.equal(g.estado === 'vencida', g.quedan < 0) } })
  test(`${s.nombre}: los días para mover una visita no son domingo ni el que ya tiene`, () => { for (const v of vistaVisitas(s, lee(), AHORA).proximas) for (const d of otrosDias(v)) { assert.ok(d.dia > 0 && d.dia !== v.dia && (d.manana || d.tarde)); assert.notEqual(new Date(Date.UTC(2027, 0, 12 + d.dia)).getUTCDay(), 0) } })
}
test('sin calle no hay permiso de medición neta', () => { assert.ok(documentosDe(villa).some((d) => d.tipo === 'permiso')); assert.ok(!documentosDe(SISTEMAS[2]!).some((d) => d.tipo === 'permiso')) })
test('pagar pide la cuenta por WhatsApp y no pone ninguna', () => { const L = facturasDe(villa, lee()).slice(0, 2), t = mensajePago(L, villa.nombre, false); assert.ok(L.every((f) => t.includes(f.numero)) && t.includes('4,800') && /datos de la cuenta/.test(t)); assert.ok(!/\d{9,}/.test(t.replace(/[^\d ]/g, ''))) })
test('aceptar una cotización deja una visita por confirmar; confirmarla y moverla la dejan puesta', () => {
  const q = cotizacionesDe(villa, lee(), AHORA).find((c) => c.pide)!; responder(q.id, true); for (const d of [6, 7, 8, 9]) if (agendar(q.id, { tecnico: 't1', dia: d, hora: 14 }, AHORA)) break
  const c = cotizacionesDe(villa, lee(), AHORA).find((x) => x.id === q.id)!; assert.equal(c.estado, 'aceptada'); assert.ok(!c.pide && c.visita?.estado === 'confirmar')
  const id = c.visita!.id, v = () => vistaVisitas(villa, lee(), AHORA).proximas.find((x) => x.id === id)!; confirmar(id); assert.equal(v().estado, 'puesta')
  const d = otrosDias(v())[0]!; otroDia(id, d.dia, d.tarde); assert.equal(v().dia, d.dia); assert.equal(v().estado, 'puesta')
})
