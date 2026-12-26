import test from 'node:test'
import assert from 'node:assert/strict'
import { CLIENTES, DESDE, fichaCliente, filasClientes, HASTA, MESES_LINEA, type Pendiente } from '../src/datos/clientes.ts'
import { FLOTA, POR_INSTALAR } from '../src/datos/flota.ts'
import { confirmar, enviar, invitar, itemDe, lee, pagar, pideHoy, porCobrar, reinicia, renovar, restaura, sumaDe, vacia } from '../src/datos/negocio.ts'

const AHORA = 11.6, plata = (v: number, m = 'DOP') => `${m} ${v}`
const ficha = (id: string) => fichaCliente(id, lee(), AHORA, plata)!, con = (n: number) => CLIENTES.find((c) => c.sistemas.length === n && !c.lotes.length)!

test('cada sistema tiene un dueño y uno solo', () => { for (const x of FLOTA) assert.equal(CLIENTES.filter((c) => c.sistemas.includes(x.id)).length, 1, x.nombre); for (const x of POR_INSTALAR) assert.equal(CLIENTES.filter((c) => c.lotes.includes(x.id)).length, 1, x.nombre) })
test('hay clientes con uno, con varios, con cinco, solo cotizado y sin nada', () => { for (const n of [0, 1, 3, 5]) assert.ok(con(n), String(n)); assert.ok(CLIENTES.some((c) => !c.sistemas.length && c.lotes.length)) })
test('en la ficha solo entra lo suyo, y entre todas no se queda ningún papel fuera', () => {
  reinicia(); const S = lee(), n = { f: 0, q: 0, k: 0 }
  for (const c of CLIENTES) { const F = ficha(c.id), ids = [...c.sistemas, ...c.lotes]; n.f += F.facturas.length; n.q += F.cotizaciones.length; n.k += F.contratos.length; for (const p of [...F.facturas, ...F.cotizaciones, ...F.contratos, ...F.visitas]) assert.ok(ids.includes(p.sistema), `${c.nombre}: ${p.sistema}`) }
  assert.deepEqual(n, { f: S.facturas.length, q: S.cotizaciones.length, k: S.contratos.length })
})
test('dos monedas nunca se suman: cada cuenta lleva la suya', () => {
  reinicia(); let dobles = 0
  for (const c of CLIENTES) { const F = ficha(c.id); if (F.cuentas.length > 1) dobles++; assert.equal(new Set(F.cuentas.map((k) => k.moneda)).size, F.cuentas.length); for (const k of F.cuentas) { const L = porCobrar(F.facturas).filter((f) => (f.moneda ?? 'DOP') === k.moneda); assert.ok(Math.abs(k.debe - sumaDe(L)) < 0.01, c.nombre); assert.ok(Math.abs(k.tramos.reduce((a, t) => a + t.v, 0) - k.debe) < 0.01) } }
  assert.ok(dobles > 0, 'tiene que haber alguno con las dos')
})
test('la lista y la ficha dicen lo mismo de lo que falta y lo que debe', () => { reinicia(); for (const q of filasClientes(lee(), AHORA, plata)) { const F = ficha(q.id); assert.deepEqual(q.P, F.P); assert.equal(sumaDe(q.debe), F.cuentas.reduce((a, k) => a + k.debe, 0)) } })
test('lo pendiente cuadra con lo que cada pantalla pide hoy', () => {
  reinicia(); const S = lee(), P = CLIENTES.flatMap((c) => ficha(c.id).P), de = (q: Pendiente['que']) => P.filter((p) => p.que === q).length
  assert.equal(de('factura'), S.facturas.filter(pideHoy.factura).length); assert.equal(de('contrato'), S.contratos.filter(pideHoy.contrato).length); assert.equal(de('solicitud'), S.solicitudes.filter(pideHoy.solicitud).length)
  for (const c of CLIENTES) { const T = ficha(c.id).P.map((p) => ({ mal: 0, ojo: 1, '': 2 })[p.tono]); assert.deepEqual(T, [...T].sort(), c.nombre) }
})
test('hacerlo desde la ficha lo quita de la lista, y deshacer lo devuelve', () => {
  reinicia(); const hechos = new Set<string>()
  for (const c of CLIENTES) for (const p of ficha(c.id).P) {
    const f = lee().facturas.find((q) => q.id === p.id), hace = { contrato: () => renovar(p.sistema!), visita: () => confirmar(p.id), factura: () => (f ? pagar(p.id, 0, 'efectivo') : null), cotizacion: () => (p.haz === 'Enviar' ? enviar(p.id) : null) }[p.que as string]
    const vuelve = hace?.(); if (!vuelve) continue
    hechos.add(p.que); assert.ok(!ficha(c.id).P.some((q) => q.id === p.id && q.haz === p.haz), `${c.nombre}: ${p.t}`); vuelve(); assert.ok(ficha(c.id).P.some((q) => q.id === p.id && q.haz === p.haz), `${c.nombre}: ${p.t}`)
  }
  assert.deepEqual([...hechos].sort(), ['contrato', 'cotizacion', 'factura', 'visita'])
})
test('invitar cambia el acceso y se deshace', () => { reinicia(); const c = CLIENTES.find((q) => q.acceso.estado === 'sin')!, v = invitar(c.id); assert.equal(ficha(c.id).c.acceso.estado, 'invitado'); v(); assert.equal(ficha(c.id).c.acceso.estado, 'sin') })
test('una oficina recién abierta, sin un papel, no se cae ni inventa', () => {
  vacia(); for (const q of filasClientes(lee(), AHORA, plata)) { assert.deepEqual(q.debe, []); assert.equal(q.planes, 0); const F = ficha(q.id); assert.equal(F.facturas.length + F.cotizaciones.length + F.contratos.length, 0); for (const k of F.cuentas) assert.equal(k.debe + k.anio + k.alMes, 0) }
  restaura()
})
test('la línea del año no enseña nada fuera de su sitio', () => { reinicia(); for (const c of CLIENTES) for (const l of ficha(c.id).linea) { for (const m of l.marcas) assert.ok(m.dia >= DESDE && m.dia <= HASTA, m.t); if (l.plan) assert.ok(l.plan.de >= DESDE && l.plan.a <= HASTA) } assert.equal(MESES_LINEA.filter((m) => m.anio).length, 1) })
test('ningún teléfono es de nadie: todos van en el 555-01xx, y los correos en .example', () => { for (const c of CLIENTES) for (const t of c.contactos) { if (t.telefono) assert.match(t.telefono, /^8[024]9-555-01\d\d$/); if (t.correo) assert.match(t.correo, /\.example$|@ejemplo\.|example\.com$/) } })
test('un cliente que no existe no rompe nada', () => { assert.equal(fichaCliente('no', lee(), AHORA, plata), null); assert.equal(itemDe('no'), undefined) })
