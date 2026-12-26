import test from 'node:test'
import assert from 'node:assert/strict'
import { FLOTA, JORNADA, proximaDe, vivoDe } from '../src/datos/flota.ts'
import { activas, agendar, cancelar, CIERRA, deTecnico, estadoVisita, horasDe, hueco, huecosPara, itemDe, lee, mesesDinero, mover, pagar, porAgendar, porCobrar, reinicia, renovar, rindeDe, sumaDe, TECNICOS, totalDe } from '../src/datos/negocio.ts'

const AHORA = 11.6
const pisan = () => { const V = activas(lee().visitas), r: string[] = []; for (const a of V) for (const b of V) if (a.id < b.id && a.tecnico === b.tecnico && a.dia === b.dia && a.hora < b.hora + b.dura - 1e-6 && b.hora < a.hora + a.dura - 1e-6) r.push(`${a.id}/${b.id}`); return r }

test('cada sistema tiene un técnico y uno solo', () => { for (const x of FLOTA) assert.equal(TECNICOS.filter((t) => t.provincias.includes(x.provincia)).length, 1, x.nombre) })
test('de fábrica nadie tiene dos visitas a la vez, ni fuera de horario', () => { reinicia(); assert.deepEqual(pisan(), []); for (const v of lee().visitas) assert.ok(v.hora >= 8 && v.hora + v.dura <= CIERRA && FLOTA.some((x) => x.id === v.sistema), v.id) })
test('se mueva como se mueva, dos visitas del mismo técnico no se pisan y ninguna queda en el pasado', () => {
  reinicia(); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 1500; i++) {
    const L = lee().visitas, v = L[Math.floor(r() * L.length)]!, a = { tecnico: TECNICOS[Math.floor(r() * 4)]!.id, dia: Math.floor(r() * 14) - 2, hora: 6 + r() * 14 }, m = mover(v.id, a, AHORA)
    if (m) { const n = lee().visitas.find((q) => q.id === v.id)!; assert.ok(n.dia >= 0 && (n.dia > 0 || n.hora >= AHORA), 'en el pasado'); assert.ok(n.hora >= 8 && n.hora + n.dura <= CIERRA + 1e-6); assert.notEqual(n.dia % 7, 5, 'domingo') }
    if (i % 50 === 0) assert.deepEqual(pisan(), [], `paso ${i}`)
  }
  assert.deepEqual(pisan(), []); reinicia()
})
test('lo hecho y lo que está en curso no se mueve ni se cancela', () => { reinicia(); for (const v of lee().visitas) if (estadoVisita(v, AHORA) !== 'programada') { assert.equal(mover(v.id, { tecnico: 't4', dia: 3, hora: 15 }, AHORA), null); assert.equal(cancelar(v.id, 'No había nadie', AHORA), null) } })
test('cancelar pide un motivo, y deshacer la devuelve', () => { reinicia(); const v = lee().visitas.find((q) => estadoVisita(q, AHORA) === 'programada')!; assert.equal(cancelar(v.id, ' ', AHORA), null); const d = cancelar(v.id, 'El cliente no puede', AHORA)!; assert.equal(estadoVisita(lee().visitas.find((q) => q.id === v.id)!, AHORA), 'cancelada'); d(); assert.equal(estadoVisita(lee().visitas.find((q) => q.id === v.id)!, AHORA), 'programada') })
test('lo que la oficina mueve cambia la jornada del técnico y la próxima visita', () => {
  reinicia(); const antes = JORNADA.map((p) => p.item.id), v = lee().visitas.find((q) => q.tecnico === 't1' && q.dia === 0 && q.hora === 16)!, m = mover(v.id, { tecnico: 't1', dia: 2, hora: 16 }, AHORA)!
  assert.ok(!JORNADA.some((p) => p.item.id === v.sistema)); assert.equal(proximaDe(itemDe(v.sistema)), 2); m.deshacer(); assert.deepEqual(JORNADA.map((p) => p.item.id), antes)
})
test('los huecos que se proponen existen, y agendar saca la solicitud de la cola', () => {
  reinicia(); for (const q of porAgendar(lee())) { const H = huecosPara(lee().visitas, q.sistema, q.dura, AHORA); assert.equal(H.length, 3, q.id); for (const h of H) assert.equal(hueco(lee().visitas, h.tecnico, h.dia, h.hora, q.dura, AHORA), h.hora) }
  const q = porAgendar(lee())[0]!, [h] = huecosPara(lee().visitas, q.sistema, q.dura, AHORA), a = agendar(q.id, h!, AHORA)!; assert.ok(!porAgendar(lee()).some((x) => x.id === q.id)); assert.ok(deTecnico(lee().visitas, h!.tecnico, h!.dia).some((v) => v.id === a.visita)); assert.deepEqual(pisan(), []); a.deshacer(); assert.ok(porAgendar(lee()).some((x) => x.id === q.id))
})
test('el dinero cuadra: cobrado más pendiente es lo facturado', () => {
  reinicia(); const F = lee().facturas, M = mesesDinero(F), fact = M.reduce((a, m) => a + m.facturado, 0); assert.ok(Math.abs(fact - sumaDe(F)) < 0.01, 'hay facturas fuera de los 12 meses')
  assert.ok(Math.abs(M.reduce((a, m) => a + m.cobrado, 0) + sumaDe(porCobrar(F)) - sumaDe(F)) < 0.01); for (const f of F) assert.ok(f.pagada === null || (f.pagada >= f.emitida && f.pagada <= 0), f.numero)
  const f = porCobrar(F)[0]!, antes = sumaDe(porCobrar(F)); assert.equal(pagar(f.id, 1, 'efectivo'), null, 'una fecha futura'); const d = pagar(f.id, 0, 'transferencia')!; assert.ok(Math.abs(antes - f.total - sumaDe(porCobrar(lee().facturas))) < 0.01); assert.equal(pagar(f.id, 0, 'efectivo'), null, 'dos veces'); d(); assert.ok(Math.abs(antes - sumaDe(porCobrar(lee().facturas))) < 0.01)
})
test('el total de una cotización es la suma de sus líneas más el 18 %', () => { for (const c of lee().cotizaciones) { const s = c.lineas.reduce((a, l) => a + l.cantidad * l.precio, 0); assert.ok(Math.abs(c.total - s * 1.18) < 0.011, c.numero); assert.equal(c.total, totalDe(c.lineas)) } assert.equal(lee().cotizaciones.find((c) => c.sistema === 's0')!.total, 10620, 'la misma que ve el cliente') })
test('renovar suma un año y un contrato vencido cuenta desde hoy', () => { reinicia(); const [a, b] = [lee().contratos.find((c) => c.vence > 0)!, lee().contratos.find((c) => c.vence < 0)!]; renovar(a.sistema); renovar(b.sistema); assert.equal(lee().contratos.find((c) => c.sistema === a.sistema)!.vence, a.vence + 365); assert.equal(lee().contratos.find((c) => c.sistema === b.sistema)!.vence, 365); reinicia() })
test('el rendimiento de hoy en la matriz es el mismo de la tabla, y sin lecturas no hay número', () => { for (const x of FLOTA) { const r = rindeDe(x, AHORA); assert.equal(r.length, 15); assert.equal(r[14], vivoDe(x, AHORA).rinde); for (const v of r) assert.ok(v === null || (v > 0.4 && v < 1.3), `${x.nombre} ${v}`) } assert.equal(rindeDe(FLOTA[29]!, AHORA)[3], null) })
test('las horas de la semana suman lo que hay en la agenda', () => { assert.equal(TECNICOS.reduce((a, t) => a + horasDe(lee().visitas, t.id), 0), activas(lee().visitas).filter((v) => v.dia <= 4).reduce((a, v) => a + v.dura, 0)) })
