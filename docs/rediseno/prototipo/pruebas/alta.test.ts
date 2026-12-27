/** Crear un sistema a medias: qué falta y quién lo sabe, qué se corrige sin perder lo demás y qué cuadra con el inversor. `npm run pruebas` */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { alCambiar, borradorDeCliente, compara, corrige, creaCliente, descarta, eligeComo, empieza, enLinea, entradasDe, equipoDe, faltaDe, kwpDe, leeUbicacion, leidoDemo, panelesPorTension, perfilDe, perfilNuevo, PLANTILLAS, ponEquipo, provinciaDe, reparte, tensionDe } from '../src/datos/alta.ts'
import { busca, fichaDe, rango } from '../src/datos/catalogo.ts'
import { CLIENTES } from '../src/datos/clientes.ts'
import { historialDe, puestaDe, puestosDe } from '../src/datos/ficha.ts'
import { FLOTA, sistemaDe } from '../src/datos/flota.ts'
import { itemDe } from '../src/datos/negocio.ts'
import { stringsDe } from '../src/datos/sistemas.ts'
import { anota, guarda, instalacionDe } from '../src/instalacion/perfil.ts'
import { revisar } from '../src/instalacion/motor.ts'
import { ordena } from '../src/instalacion/orden.ts'

const LXP = fichaDe('eq-inv-luxpowertek-lxp-lb-us-12k')!, CS = fichaDe('eq-mod-cs-590')!, PG = fichaDe('eq-bat-hinaess-powergem-plus-14-3-kwh')!
const lleno = () => ponEquipo(ponEquipo(ponEquipo(ponEquipo(ponEquipo(perfilNuevo('toda'), 'inversor', { ficha: LXP }), 'panel', { ficha: CS }), 'panel', { cantidad: 20 }), 'bateria', { ficha: PG }), 'bateria', { cantidad: 2 })
const sitio = { nombre: 'X', sector: '', provincia: '', lat: null, lon: null, escena: 'casa' as const, referencia: '' }

test('cada plantilla sin un solo dato se puede dibujar, y dice qué falta en la oficina, en la casa y con el monitoreo', () => {
  for (const { id } of PLANTILLAS) for (const forma of ['alta', 'ancha'] as const) {
    const p = perfilNuevo(id), i = instalacionDe(p); assert.deepEqual(revisar(i), [], id); assert.ok(ordena(i, forma, {}).tarjetas.length >= 4)
    const F = faltaDe(p, sitio, false); assert.deepEqual(F.filter((q) => q.momento === 'oficina').map((q) => q.id), ['sitio', 'inversor', 'panel', ...(id === 'inyeccion' ? [] : ['bateria'])]); assert.equal(F.filter((q) => q.momento === 'monitoreo').length, 1); assert.ok(F.some((q) => q.momento === 'casa'))
    assert.equal(new Set(F.map((q) => q.id)).size, F.length, `${id}: algo sale dos veces`); for (const q of F) assert.ok(q.gana && !/undefined|null/.test(q.t + q.gana), q.t)
  }
})
test('la oficina acaba con el sitio y los equipos; lo de la casa sigue pendiente', () => {
  const F = faltaDe(lleno(), { ...sitio, lat: 18.5, lon: -69.9 }, false); assert.equal(F.filter((q) => q.momento === 'oficina').length, 0); assert.ok(F.some((q) => q.id === 'reparto')); assert.ok(F.some((q) => q.id === 'serie'))
  assert.equal(kwpDe(lleno()), 11.8)
})
test('anotar un breaker lo quita de lo pendiente y no toca lo demás', () => {
  const p = lleno(), n = (q: typeof p) => faltaDe(q, null, false).reduce((a, x) => a + x.n, 0), q = anota(p, 'salida', { amperios: 60, polos: 2 }, 'Rafael Peña', 1); assert.ok(n(q) < n(p)); assert.equal(q.equipos, p.equipos)
})
test('otra cantidad de paneles pide repartirlos otra vez; otro modelo, no', () => {
  const p = reparte(lleno(), [{ enSerie: 10, mppt: 1 }, { enSerie: 10, mppt: 2 }]); assert.ok(!p.sinRepartir); assert.equal(ponEquipo(p, 'panel', { ficha: fichaDe('eq-mod-cs-595')! }).strings.length, 2); const q = ponEquipo(p, 'panel', { cantidad: 22 }); assert.ok(q.sinRepartir); assert.equal(q.strings[0]!.enSerie, 22)
})
test('la tensión de un string sale de su ficha, y sin ficha no se inventa', () => {
  const p = lleno(); assert.ok(Math.abs(tensionDe(p, 10).v! - 514) < 0.01); assert.equal(tensionDe(p, 10).tope, 600); assert.equal(entradasDe(p), 3); assert.equal(tensionDe(perfilNuevo('toda'), 10).v, null); assert.equal(panelesPorTension(430, 43.6), 10); assert.equal(panelesPorTension(430, null), null)
})
test('el catálogo: los de su tipo, primero los que más se ponen, y se busca en cualquier orden', () => {
  assert.ok(busca('inversor', 'hibrido').every((f) => !/SUN2000|PRIMO|GR1P/.test(f.modelo))); assert.ok(busca('inversor', 'inyeccion').every((f) => !/LXP|XTS/.test(f.modelo))); assert.ok(busca('inversor', 'hibrido')[0]!.puestos > 0)
  assert.equal(busca('inversor', 'hibrido', '12 lux')[0]!.id, LXP.id); assert.equal(busca('panel', 'hibrido', 'jinko 590').every((f) => f.marca === 'Jinko Solar'), true); assert.deepEqual([rango('90V-560V'), rango('80 - 800 V'), rango('120-500V')], [[90, 560], [80, 800], [120, 500]])
})
test('la ubicación: coordenadas, enlaces largos, y se dice cuándo no se puede', () => {
  const ok = { lat: 18.4861, lon: -69.9312 }
  for (const t of ['18.4861, -69.9312', 'https://www.google.com/maps/place/X/@18.4861,-69.9312,17z', 'https://maps.google.com/?q=18.4861,-69.9312', 'https://www.google.com/maps/place/A/@18.5,-69.9,15z/data=!3m1!3d18.4861!4d-69.9312', 'https://maps.google.com/?q=18.4861%2C-69.9312']) assert.deepEqual(leeUbicacion(t), ok, t)
  assert.equal(leeUbicacion('https://maps.app.goo.gl/abc123'), 'corto'); assert.equal(leeUbicacion('40.4168, -3.7038'), 'fuera'); assert.equal(leeUbicacion('la casa azul'), null)
  let bien = 0; for (const x of FLOTA) if (provinciaDe(x.lat, x.lon) === x.provincia) bien++; assert.ok(bien >= FLOTA.length * 0.8, `${bien} de ${FLOTA.length}`)
})
test('con el inversor delante: lo que falta se llena, lo que cuadra no se pregunta y lo que no, se dice', () => {
  const p = lleno(), si = compara(p, leidoDemo(p, 'n41', false, false)); assert.ok(si.every((c) => c.cuadra !== 'no'), JSON.stringify(si)); assert.equal(si.find((c) => c.id === 'strings')!.cuadra, 'nuevo')
  const q = si.reduce((a, c) => (c.cuadra === 'nuevo' && c.usa ? c.usa(a) : a), p); assert.deepEqual(q.strings.map((s) => s.enSerie), [10, 10]); assert.equal(q.servicio!.voltaje, '120/240'); assert.ok(q.series!.inversor); assert.ok(compara(q, leidoDemo(q, 'n41', false, false)).every((c) => c.cuadra === 'si' || c.id === 'serie'))
  const no = compara(q, leidoDemo(q, 'n41', true, false)); assert.deepEqual(no.filter((c) => c.cuadra === 'no').map((c) => c.id), ['modelo', 'strings'])
  assert.ok(!compara(p, leidoDemo(p, 'n41', false, true)).some((c) => c.id === 'strings'), 'de noche no se cuentan strings')
})
test('de la oficina a la flota: se crea, se deja a medias, se conecta y ya es un sistema más', () => {
  const c = creaCliente('Prueba Uno', '809-555-0190', false), b = empieza(c.id); assert.equal(empieza(c.id).id, b.id, 'no se empieza dos veces'); assert.deepEqual(CLIENTES.find((q) => q.id === c.id)!.lotes, [b.id]); assert.equal(itemDe(b.id).porInstalar, true)
  eligeComo(b.id, 'toda'); guarda(b.id, reparte(ponEquipo(ponEquipo(ponEquipo(perfilDe(b.id), 'inversor', { ficha: LXP }), 'panel', { ficha: CS }), 'panel', { cantidad: 27 }), [9, 9, 9].map((enSerie, i) => ({ enSerie, mppt: i + 1 })))); alCambiar(b.id)
  assert.deepEqual(stringsDe(sistemaDe(itemDe(b.id))), [9, 9, 9]); assert.ok(!FLOTA.some((x) => x.id === b.id)); enLinea(b.id, 11.6)
  const x = FLOTA.find((q) => q.id === b.id)!; assert.equal(x.sinLink, false); assert.equal(x.porInstalar, false); assert.deepEqual([c.lotes, c.sistemas], [[], [b.id]])
})
test('lo cotizado trae sus equipos y al descartarlo vuelve a estar solo cotizado', () => {
  const c = CLIENTES.find((q) => q.nombre === 'Rosario Almonte')!, b = empieza(c.id), p = perfilDe(b.id); assert.equal(b.id, 'n40'); assert.equal(b.como, true); assert.equal(equipoDe(p, 'panel')!.cantidad, 20); assert.equal(equipoDe(p, 'bateria')!.modelo, PG.modelo); descarta(b.id); assert.equal(borradorDeCliente(c.id), null); assert.deepEqual(c.lotes, ['n40'])
})

test('un sistema recién creado no enseña medidas, visitas ni series que nadie anotó', () => {
  const c = creaCliente('Prueba Vacía', '', false), b = empieza(c.id); eligeComo(b.id, 'toda', { generador: true, bypass: true })
  assert.equal(perfilDe(b.id).como.generador, 'inversor'); assert.equal(perfilDe(b.id).como.bypass, true)
  guarda(b.id, { ...lleno(), series: { inversor: 'DEMO-1' } }); alCambiar(b.id); enLinea(b.id, 11.6)
  const x = FLOTA.find((q) => q.id === b.id)!; assert.deepEqual(historialDe(x), [])
  const P = puestosDe(x); assert.equal(P.find((q) => q.id === 'inversor')!.serie, 'DEMO-1'); assert.equal(P.find((q) => q.id === 'bateria')!.serie, '—')
  assert.deepEqual(puestaDe(x, 11.6).filter((q) => q.v === 'Por medir').map((q) => q.t), ['Strings medidos', 'Aislamiento y tierra', 'Respaldo probado'])
})
test('sin calle y sin generador no se le pone uno por su cuenta', () => {
  const c = creaCliente('Prueba Aislada', '', false), b = empieza(c.id); eligeComo(b.id, 'aislado', { generador: false }); assert.equal(perfilDe(b.id).como.generador, null)
})
test('corregir uno que ya funciona cambia su ficha y no toca sus garantías ni sus demás equipos', () => {
  const x = FLOTA.find((q) => q.id === 's0')!, antes = sistemaDe(x).equipos, p = lleno(); guarda('s0', p); corrige('s0')
  const y = FLOTA.find((q) => q.id === 's0')!, L = sistemaDe(y).equipos; assert.equal(y.kwp, kwpDe(p)); assert.equal(L.find((e) => e.id === 'inversor')!.modelo, LXP.modelo); assert.deepEqual(L.map((e) => [e.id, e.garantia]), antes.map((e) => [e.id, e.garantia]))
})
