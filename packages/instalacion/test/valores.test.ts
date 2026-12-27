/** Lo que pasa por cada pieza, contado a mano. En corto: `4300` medido, `=4300` calculado, `≈4300` estimado, y si falta, por qué. */
import { describe, expect, it } from 'vitest'
import { Grafo } from '../src/grafo.ts'
import { ahora, type Instalacion, type Pieza, type Valores } from '../src/index.ts'
import { cable, cadena, casa, con, corto, equipos, insertar, servicio, SOLIS, supone, TARDE, ver, XTS } from './ayuda.ts'

const sin = (v: Valores, ...k: string[]): Valores => Object.fromEntries(Object.entries(v).filter(([x]) => !k.includes(x)))

describe('una casa normal: todo pasa por el inversor', () => {
  const i = casa()
  it('cada tramo lleva lo que lee el inversor, y los amperios de alterna son aproximados', () => {
    expect(ver(i, TARDE, 'string:s1')).toBe('3500 · 350 · 10 · no_aplica')
    expect(ver(i, TARDE, 'fusible:s2')).toBe('1400 · 280 · 5 · falta_amperios')
    expect(ver(i, TARDE, 'pinza>inversor:inv')).toBe('500 · 240 · ≈2.08 · falta_cable')
    // Del otro lado del breaker, solo si no cuelga nada en medio: alguien tiene que mirarlo.
    expect(ver(i, TARDE, 'principal')).toBe('≈500 · 240 · ≈2.08 · falta_amperios')
    expect(ver(con(i, 'medidor', { directo: true }), TARDE, 'principal')).toBe('500 · 240 · ≈2.08 · falta_amperios')
    // 4800 / 240: sin factor de potencia ni reparto, es lo menos que puede ser.
    expect(ver(i, TARDE, 'salida')).toBe('4800 · 240 · ≈20 · falta_amperios')
    expect(ver(i, TARDE, 'carga')).toBe('4800 · 240 · ≈20 · no_aplica')
    expect([ver(i, TARDE, 'casa'), ver(con(i, 'medidor', { directo: true }), TARDE, 'casa')]).toEqual(['≈4800', '4800'])
    expect(supone(ahora(i, { 'inversor:inv': TARDE }).piezas['salida']!.corriente)).toEqual(['factor_potencia', 'reparto_fases'])
  })
  it('el tanto por ciento sale cuando alguien anota de cuánto es, y no antes', () => {
    // 20 A en uno de 100; 12 A en dos de 200 en paralelo; 10 A en uno de 15.
    expect(ver(con(i, 'salida', { amperios: 100 }), TARDE, 'salida')).toBe('4800 · 240 · ≈20 · ≈0.2')
    expect(ver(con(i, 'breaker-bateria', { amperios: 200, cuantos: 2 }), TARDE, 'breaker-bateria')).toBe('-600 · 50 · 12 · =0.03')
    expect(ver(con(i, 'fusible:s1', { amperios: 15 }), TARDE, 'fusible:s1')).toBe('3500 · 350 · 10 · =0.667')
    // La batería y el inversor traen su tope en la ficha: 8 kW.
    expect(ver(i, TARDE, 'inversor:inv')).toBe('4300 · no_aplica · no_aplica · =0.538')
  })
  it('la batería: la suma se mide en su breaker, y lo de cada una es la mitad', () => {
    const a = ahora(i, { 'inversor:inv': TARDE })
    expect(ver(i, TARDE, 'barra>breaker-bateria')).toBe('-600 · 50 · 12 · falta_cable')
    expect(ver(i, TARDE, 'barra')).toBe('-600 · 50 · 12 · falta_amperios')
    expect(a.piezas['bateria:bat:1']).toMatchObject({ potencia: { valor: -300, tipo: 'estimado', supone: ['baterias_iguales'] }, corriente: { valor: 6 }, sentido: 'vuelta', viva: true })
    // Con un monitor propio en una, la otra deja de ser una suposición.
    const L = { 'inversor:inv': TARDE, 'bateria:bat:1': { corriente: -9, tension: 50 } }
    expect(ver(i, L, 'bateria:bat:1').split(' · ').slice(0, 3)).toEqual(['=-450', '50', '9'])
    expect(ver(i, L, 'bateria:bat:2').split(' · ').slice(0, 3)).toEqual(['=-150', '50', '=3'])
  })
  it('lo que no se leyó falta, y no arrastra lo demás', () => {
    const L = sin(TARDE, 'red.potencia', 'bateria.potencia', 'bateria.corriente', 'pv.2.potencia', 'pv.2.corriente')
    expect(ver(i, L, 'principal')).toBe('sin_lectura · 240 · sin_lectura · falta_amperios')
    expect(ver(i, L, 'breaker-bateria')).toBe('sin_lectura · 50 · sin_lectura · falta_amperios')
    expect(ver(i, L, 'string:s2')).toBe('sin_lectura · 280 · sin_lectura · no_aplica')
    expect(ver(i, L, 'string:s1')).toBe('3500 · 350 · 10 · no_aplica')
    // Sin vatios, voltios por amperios es una cuenta.
    expect(ver(i, sin(TARDE, 'pv.1.potencia'), 'string:s1')).toBe('=3500 · 350 · 10 · no_aplica')
  })
  it('sin monitoreo, con monitoreo que no ha dicho nada, y lo que no lleva corriente', () => {
    expect(Object.values(ahora(casa({ monitoreo: false }), {}).piezas).map((p) => corto(p.potencia)).every((x) => ['sin_monitoreo', 'no_aplica'].includes(x))).toBe(true)
    expect(corto(ahora(casa({ monitoreo: false }), {}).casa)).toBe('sin_monitoreo')
    expect(corto(ahora(i, {}).casa)).toBe('sin_lectura')
    expect(ver(i, TARDE, 'protector')).toBe('no_aplica · no_aplica · no_aplica · no_aplica')
  })
})

describe('el voltaje', () => {
  it('cada marca lo da a su manera: de una fase, de las dos o entre ellas', () => {
    const i = casa(), v = (x: Valores) => corto(ahora(i, { 'inversor:inv': x }).piezas['principal']!.tension)
    expect(v({ 'red.tension': 241 })).toBe('241')
    // Una sola fase: se supone que la otra está igual. Con las dos, se suman.
    expect(v({ 'red.tension': 121 })).toBe('≈242')
    expect(v({ 'red.1.tension': 121, 'red.2.tension': 119 })).toBe('=240')
  })
  it('sin luz en la calle se ve el cero, y detrás de un breaker no se sabe', () => {
    const L = { ...TARDE, 'red.tension': 0, 'red.potencia': 0 }, i = casa({ casa: 'respaldo' }), a = ahora(i, { 'inversor:inv': L })
    expect(a.piezas['pinza']).toMatchObject({ tension: { valor: 0, tipo: 'medido' }, viva: false })
    // Puede ser un apagón o el breaker del inversor abierto: el tablero de la casa podría tener luz.
    expect(corto(a.piezas['tablero']!.tension)).toBe('luz_o_breaker')
    expect(a.piezas['tablero']!.viva).toBe(null)
    expect(a.piezas['salida']!.viva).toBe(true)
  })
  it('sin saber el servicio, se supone 120/240 y se dice', () => {
    const a = ahora(casa({ servicio: null }), { 'inversor:inv': { ...TARDE, 'red.tension': 121 } })
    expect(a.piezas['principal']!.tension).toMatchObject({ valor: 242, tipo: 'estimado', supone: ['fases_iguales', 'servicio_120_240'] })
  })
})

describe('por fase', () => {
  it('en 120/240, con cada fase medida: manda la más cargada', () => {
    // 1800 W en una y 3000 en la otra, a 120 V: 15 y 25 A. Repartido habría dicho 20.
    const L = { ...TARDE, 'crudo.carga.1.potencia': 1800, 'crudo.carga.2.potencia': 3000, 'red.1.tension': 120, 'red.2.tension': 120, 'respaldo.1.tension': 120, 'respaldo.2.tension': 120 }
    const p = ahora(casa(), { 'inversor:inv': L }).piezas['salida']!
    expect(corto(p.corriente)).toBe('≈25')
    expect(p.fases?.map(corto)).toEqual(['≈15', '≈25'])
    expect(supone(p.corriente)).toEqual(['factor_potencia'])
  })
  it('hay marcas que dan las fases con el signo al revés: vale el que cuadra con el total', () => {
    const fases = (a: number, b: number) => ahora(casa(), { 'inversor:inv': { ...TARDE, 'red.1.tension': 120, 'red.2.tension': 120, 'crudo.red.1.potencia': a, 'crudo.red.2.potencia': b } }).piezas['principal']!.fases?.map(corto)
    expect(fases(-380, -120)).toEqual(['≈3.17', '≈1'])
    expect(fases(380, 120)).toEqual(['≈3.17', '≈1'])
    // Si no cuadra de ninguna forma, no se usan.
    expect(fases(380, 500)).toBeUndefined()
  })
  it('120/208 de tres fases: 14 400 W son 40 A por fase', () => {
    const i = casa({ servicio: servicio({ voltaje: '120/208', fases: 3 }) }), L = { ...TARDE, 'carga.potencia': 14410, 'respaldo.tension': 208, 'red.tension': 208 }
    expect(ver(con(i, 'salida', { amperios: 50 }), L, 'salida')).toBe('14410 · 208 · ≈40 · ≈0.8')
    // Solo dos de las tres fases: entre ellas serían 69 A, pero lo que va a neutro pide 60, y eso es lo menos.
    expect(ver(con(i, 'salida', { amperios: 100, polos: 2 }), L, 'salida')).toBe('14410 · 208 · ≈60.04 · ≈0.6')
  })
  it('277/480: 41 570 W son 50 A por fase, leída entre fases o a neutro', () => {
    const i = casa({ tipo: 'inyeccion', servicio: servicio({ voltaje: '277/480', fases: 3 }), pinza: 'entrada' }), L = (V: number) => ({ 'inversor.potencia': 41570, 'red.tension': V, 'red.potencia': -1000 })
    expect(ver(con(i, 'breaker-inversor', { amperios: 80 }), L(480), 'breaker-inversor')).toBe('41570 · 480 · ≈50 · ≈0.625')
    expect(ver(i, L(277), 'breaker-inversor')).toMatch(/^41570 · ≈480 · ≈50 /)
    expect(ver(con(i, 'medidor', { directo: true }), L(480), 'casa')).toBe('=40570')
  })
})

describe('otras formas de conectar la casa', () => {
  const RESPALDO = { ...TARDE, 'respaldo.potencia': 0, 'carga.potencia': 1200, 'red.potencia': -3100 }
  it('con tablero de respaldo y la pinza junto al inversor: lo demás de la casa no se ve', () => {
    const i = casa({ casa: 'respaldo', pinza: 'inversor' })
    expect(ver(i, RESPALDO, 'salida')).toBe('1200 · 240 · ≈5 · falta_amperios')
    expect(ver(i, RESPALDO, 'breaker-inversor')).toBe('-3100 · 240 · ≈12.92 · falta_amperios')
    expect(ver(i, RESPALDO, 'tablero>casa')).toBe('no_lo_ve · 240 · no_lo_ve · falta_cable')
    expect(ver(i, RESPALDO, 'casa')).toBe('no_lo_ve')
  })
  it('sin decir dónde va la pinza se toma lo normal, y se dice', () => {
    const a = ahora(casa({ casa: 'respaldo', pinza: null }), { 'inversor:inv': RESPALDO })
    expect(a.piezas['salida']!.potencia).toMatchObject({ valor: 1200, tipo: 'estimado', supone: ['pinza_en_inversor'] })
    expect(corto(a.piezas['medidor']!.potencia)).toBe('falta_pinza')
    // También con toda la casa detrás: si la pinza estuviera en la entrada, contaría lo que cuelgue en medio.
    const t = casa({ pinza: null })
    expect([ver(t, TARDE, 'salida'), ver(t, TARDE, 'principal>inversor:inv')].map((x) => x.split(' · ')[0])).toEqual(['≈4800', '≈500'])
    expect(supone(ahora(t, { 'inversor:inv': TARDE }).piezas['medidor']!.potencia).sort()).toEqual(['nada_antes', 'pinza_en_inversor'])
    // Salvo que alguien haya mirado que no cuelga nada, o que el inversor dé aparte lo que sale por su respaldo.
    expect(ver(con(t, 'medidor', { directo: true }), TARDE, 'salida').split(' · ')[0]).toBe('≈4800')
    expect(ver(t, { ...TARDE, 'respaldo.potencia': 4790 }, 'salida').split(' · ')[0]).toBe('4790')
  })
  it('con la pinza en la entrada, su consumo es el de toda la casa', () => {
    const i = casa({ casa: 'respaldo', pinza: 'entrada' }), L = { ...RESPALDO, 'carga.potencia': 4000, 'red.potencia': -300, 'respaldo.potencia': 1200 }
    // El inversor da 4300: 1200 salen por el respaldo y 3100 vuelven al tablero, de donde 300 van a la calle. Quedan 2800.
    expect(ver(i, L, 'casa')).toBe('≈4000')
    expect([ver(i, L, 'pinza'), ver(i, L, 'medidor')].map((x) => x.split(' · ')[0])).toEqual(['-300', '≈-300'])
    expect(ver(i, L, 'salida')).toMatch(/^1200 /)
    expect(ver(i, L, 'tablero>casa').split(' · ')[0]).toBe('no_lo_ve')
  })
  it('un WeCo XTS de verdad, con toda la casa en su salida de respaldo', () => {
    // Leído el 26 de diciembre de 2026: vende 4761 W y la casa gasta 147 + 334. El voltaje, 130,6 y 129,9 V por fase.
    const L = {
      'pv.1.potencia': 2507, 'pv.2.potencia': 2731, 'red.potencia': -4761, 'red.1.tension': 130.6, 'red.2.tension': 129.9, 'bateria.corriente': 0, 'bateria.potencia': 0,
      'crudo.respaldo.1.potencia': 147, 'crudo.respaldo.2.potencia': 334, 'crudo.respaldo.1.corriente': 1.12, 'crudo.respaldo.2.corriente': 2.58, 'respaldo.potencia': 481, 'carga.potencia': 481,
    }
    const i = casa({ equipos: equipos(XTS, 2), pinza: null })
    // Los vatios de la casa salen por el cable de BACKUP, medidos aunque nadie haya dicho dónde va la pinza.
    expect(ver(con(i, 'salida', { amperios: 70 }), L, 'inversor:inv>salida')).toBe('481 · ≈260.5 · 2.58 · falta_cable')
    expect(ver(con(i, 'salida', { amperios: 70 }), L, 'salida')).toBe('481 · ≈260.5 · 2.58 · =0.037')
    expect(ahora(i, { 'inversor:inv': L }).piezas['salida']!.fases!.map(corto)).toEqual(['1.12', '2.58'])
    expect(ver(i, L, 'casa')).toBe('≈481')
    // 4761 / 260,5: 18,3 A saliendo a la calle.
    expect(ver(i, L, 'medidor')).toBe('≈-4761 · =260.5 · ≈18.28 · falta_amperios')
    expect(ahora(i, { 'inversor:inv': L }).piezas['medidor']!.sentido).toBe('vuelta')
    // La batería, quieta: ese cero sí se leyó.
    expect(ahora(i, { 'inversor:inv': L }).piezas['breaker-bateria']).toMatchObject({ potencia: { valor: 0, tipo: 'medido' }, corriente: { valor: 0, tipo: 'medido' }, sentido: 'quieto' })
    // Con el bypass puesto, su consumo llega ausente: la casa falta y lo de los paneles sigue.
    const b = con(casa({ equipos: equipos(XTS, 2), bypass: true }), 'bypass', { puesto: true }), M = { ...L, 'carga.potencia': null, 'respaldo.potencia': 0, 'crudo.respaldo.1.potencia': 0, 'crudo.respaldo.2.potencia': 0 }
    expect([ver(b, M, 'casa'), ver(b, M, 'medidor').split(' · ')[0], ver(b, M, 'string:s1').split(' · ')[0]]).toEqual(['bypass_puesto', 'bypass_puesto', '2507'])
  })
  it('con luz, un cero en el respaldo es de la marca y no de la casa', () => {
    expect(ver(casa(), { ...TARDE, 'respaldo.potencia': 0 }, 'salida').split(' · ')[0]).toBe('4800')
    expect(ver(casa(), { ...sin(TARDE, 'carga.potencia'), 'respaldo.potencia': 0 }, 'salida').split(' · ')[0]).toBe('sin_lectura')
    // Sin calle, ese cero es de verdad: la casa está apagada.
    expect(ver(casa(), { ...sin(TARDE, 'carga.potencia'), 'respaldo.potencia': 0, 'red.tension': 0 }, 'salida').split(' · ')[0]).toBe('0')
  })
  it('solo inyección: el inversor da lo suyo; la casa solo se sabe con pinza en la entrada', () => {
    const e = [...equipos(SOLIS)], L = { 'pv.1.potencia': 3000, 'pv.1.tension': 300, 'inversor.potencia': 4200, 'red.tension': 240 }
    const i = casa({ tipo: 'inyeccion', equipos: e })
    expect(ver(i, L, 'breaker-inversor')).toBe('4200 · 240 · ≈17.5 · falta_amperios')
    expect(ver(i, L, 'casa')).toBe('falta_pinza')
    const p = casa({ tipo: 'inyeccion', equipos: e, pinza: 'entrada' })
    expect(ver(p, { ...L, 'red.potencia': -3000 }, 'casa')).toBe('≈1200')
    expect(ver(con(p, 'medidor', { directo: true }), { ...L, 'red.potencia': -3000 }, 'casa')).toBe('=1200')
    expect(ver(con(p, 'medidor', { directo: true }), { ...L, 'red.potencia': -3000, 'carga.potencia': 1200 }, 'casa')).toBe('1200')
    // Lo que entra al tablero no se resta de lo que sale: por la barra pasan los 4200.
    expect(ver(con(p, 'medidor', { directo: true }), { ...L, 'red.potencia': -3000 }, 'tablero')).toBe('=4200 · 240 · ≈17.5 · falta_amperios')
    // Otro aparato en la casa que nadie dijo que mide: sin pinza, no hay nada que contar.
    expect(ver(casa({ tipo: 'inyeccion', equipos: e, pinza: 'no' }), L, 'casa')).toBe('no_lo_ve')
  })
  it('aislado, con generador a su borne', () => {
    const i = casa({ tipo: 'aislado', generador: 'inversor' }), L = { ...sin(TARDE, 'red.tension', 'red.potencia'), 'generador.potencia': 2000, 'generador.tension': 240 }
    expect(i.piezas.some((p) => ['calle', 'medidor'].includes(p.clase))).toBe(false)
    expect(ver(con(i, 'breaker-generador', { amperios: 30 }), L, 'breaker-generador')).toBe('2000 · 240 · ≈8.33 · ≈0.278')
    expect(ver(i, L, 'casa')).toBe('4800')
  })
  it('generador con transferencia: nadie lee de dónde toma', () => {
    const i = casa({ generador: 'transferencia' })
    expect(ver(i, TARDE, 'medidor').split(' · ')[0]).toBe('≈500')
    expect(supone(ahora(i, { 'inversor:inv': TARDE }).piezas['medidor']!.potencia)).toEqual(expect.arrayContaining(['transferencia_en_calle', 'nada_antes']))
    // El generador parado es una suposición: no se enseña un cero que nadie leyó.
    expect(ver(i, TARDE, 'generador').split(' · ')[0]).toBe('no_lo_ve')
    const en = con(i, 'transferencia', { posicion: 'breaker-generador' })
    expect(ver(en, TARDE, 'generador').split(' · ')[0]).toBe('≈500')
    // Si se ve pasar corriente por una de las entradas, ya no hace falta suponer.
    expect(ver(i, { 'inversor:inv': TARDE, 'breaker-generador': { potencia: 500 } }, 'transferencia').split(' · ')[0]).toBe('500')
    expect(ver(en, TARDE, 'medidor').split(' · ')[0]).toBe('no_lo_ve')
  })
  it('dos strings en una entrada: se mide la suma, no cada uno', () => {
    const i = casa({ strings: [cadena(1, 1), cadena(2, 1), cadena(3, 2)] })
    expect(ver(i, TARDE, 'seccionador>inversor:inv:pv.1')).toBe('3500 · 350 · 10 · falta_cable')
    expect(ver(i, TARDE, 'string:s1')).toBe('comparten_entrada · 350 · comparten_entrada · no_aplica')
    expect(ver(i, TARDE, 'string:s3')).toBe('1400 · 280 · 5 · no_aplica')
    // Una pinza en uno de los dos, y el otro sale por la resta.
    expect(ver(i, { 'inversor:inv': TARDE, 'fusible:s1': { corriente: 6 } }, 'string:s2')).toBe('comparten_entrada · 350 · =4 · no_aplica')
  })
  it('dos inversores en paralelo: del que no se lee no se dice nada', () => {
    const i = casa({ equipos: equipos(XTS, 2, 2) }), L = { 'inversor:inv:1': TARDE }
    expect(ver(i, L, 'inversor:inv:2')).toBe('sin_lectura · no_aplica · no_aplica · sin_lectura')
    expect(ver(i, L, 'casa')).toBe('faltan_inversores')
    const los2 = { ...L, 'inversor:inv:2': { ...TARDE, 'carga.potencia': 4000 } }
    expect(ver(i, los2, 'casa')).toBe('≈8800')
    expect(ver(i, los2, 'salida').split(' · ')[0]).toBe('=8800')
  })
})

describe('los amperios cruzan lo mismo que los vatios, suponiendo lo mismo', () => {
  // Una casa a 240 V que compra 430 W por líneas muy distintas: 0,70 y 3,10 A. A partes iguales serían 1,79.
  const L: Valores = { ...TARDE, 'red.potencia': 430, 'crudo.red.1.corriente': 0.7, 'crudo.red.2.corriente': 3.1 }
  const A = (i: Instalacion, v: Valores, id: string) => { const a = ahora(i, { 'inversor:inv': v }), x = a.piezas[id] ?? a.cables[id]!; return [corto(x.corriente), x.fases?.map(corto) ?? null, supone(x.corriente)] }
  it('del inversor a la calle, por el breaker principal y el medidor', () => {
    const i = casa({ pinza: null })
    expect(A(i, L, 'principal>inversor:inv')).toEqual(['3.1', ['0.7', '3.1'], []])
    for (const id of ['principal', 'medidor', 'calle']) expect(A(i, L, id)).toEqual(['≈3.1', ['≈0.7', '≈3.1'], ['nada_antes']])
    // Si alguien miró que no cuelga nada, el breaker lleva lo leído.
    expect(A(con(i, 'medidor', { directo: true }), L, 'principal')).toEqual(['3.1', ['0.7', '3.1'], []])
    expect(A(con(i, 'medidor', { directo: false }), L, 'principal')).toEqual(['cuelga_antes', null, []])
  })
  it('el breaker se juzga con la línea más cargada', () => {
    expect(ver(con(casa({ pinza: null }), 'principal', { amperios: 10 }), L, 'principal').split(' · ')[3]).toBe('≈0.31')
  })
  it('el 0 A de una línea vale si sus vatios también se leyeron y son cero', () => {
    // 648 W a 240 V, todos por una línea: 5,40 A. A partes iguales serían 2,70.
    const i = casa({ pinza: null }), v: Valores = { ...TARDE, 'red.potencia': 648, 'crudo.red.1.corriente': 0, 'crudo.red.2.corriente': 5.4 }, W = (una: number, otra: number): Valores => ({ ...v, 'crudo.red.1.potencia': una, 'crudo.red.2.potencia': otra })
    expect(A(casa(), W(0, 648), 'pinza>inversor:inv')).toEqual(['5.4', ['0', '5.4'], []])
    expect(A(casa(), W(0, 648), 'medidor')).toEqual(['≈5.4', ['≈0', '≈5.4'], ['nada_antes']])
    // Sin decir dónde va la pinza, esos vatios quizá son de otro sitio. Y si esa línea llevara algo, podría ser la más cargada.
    expect(A(i, W(0, 648), 'principal>inversor:inv')).toEqual(['≈5.4', ['≈0', '5.4'], ['pinza_en_inversor']])
    // Sin los vatios de esa línea, no se sabe si el cero se leyó o falta.
    expect(A(i, v, 'principal>inversor:inv').slice(0, 2)).toEqual(['≈2.7', null])
    expect(A(i, { ...v, 'crudo.red.2.potencia': 648 }, 'principal>inversor:inv').slice(0, 2)).toEqual(['≈2.7', null])
    // Con vatios en esa línea, el cero es falso: mandan ellos.
    expect(A(i, W(120, 528), 'principal>inversor:inv').slice(0, 2)).toEqual(['≈4.4', ['≈1', '≈4.4']])
    // Si ninguna marca, siguen mandando los vatios.
    expect(A(i, { ...W(0, 648), 'crudo.red.2.corriente': 0 }, 'principal>inversor:inv').slice(0, 2)).toEqual(['≈5.4', ['≈0', '≈5.4']])
    const r: Valores = { ...TARDE, 'respaldo.potencia': 960, 'crudo.respaldo.1.corriente': 8.3, 'crudo.respaldo.2.corriente': 0, 'crudo.respaldo.1.potencia': 960, 'crudo.respaldo.2.potencia': 0 }
    expect(A(i, r, 'salida')).toEqual(['8.3', ['8.3', '0'], []])
  })
  it('sin amperios leídos, los vatios de cada línea también cruzan', () => {
    const v: Valores = { ...TARDE, 'red.potencia': 480, 'crudo.red.1.potencia': 120, 'crudo.red.2.potencia': 360 }, i = casa({ pinza: null })
    for (const id of ['principal>inversor:inv', 'principal', 'calle']) expect(A(i, v, id).slice(0, 2)).toEqual(['≈3', ['≈1', '≈3']])
    expect(A(i, v, 'principal>inversor:inv')[2]).toContain('pinza_en_inversor')
    // Lo mismo en uno de solo inyección, donde se supone la pinza en la entrada.
    const y = casa({ tipo: 'inyeccion', equipos: equipos(SOLIS), pinza: null })
    expect(A(y, v, 'medidor').slice(0, 2)).toEqual(['≈3', ['≈1', '≈3']])
    expect(A(y, v, 'medidor')[2]).toContain('pinza_en_entrada')
  })
  it('con la pinza en la entrada, de ella al inversor', () => {
    const i = casa({ pinza: 'entrada' })
    expect(A(i, L, 'pinza')[0]).toBe('≈3.1')
    expect(A(i, L, 'principal')[1]).toEqual(['≈0.7', '≈3.1'])
  })
  it('por un bypass y una transferencia, si por la otra entrada no viene nada', () => {
    const v: Valores = { ...TARDE, 'respaldo.potencia': 1200, 'crudo.respaldo.1.corriente': 2, 'crudo.respaldo.2.corriente': 8 }
    expect(A(casa({ bypass: true }), v, 'carga')).toEqual(['≈8', ['≈2', '≈8'], ['bypass_sin_poner']])
    // Puesto, la casa puede tomar de los dos lados: lo del inversor no es lo de la casa.
    expect(A(con(casa({ bypass: true }), 'bypass', { puesto: true }), v, 'carga')).toEqual(['bypass_puesto', null, []])
    const g = casa({ tipo: 'inyeccion', equipos: equipos(SOLIS), pinza: 'entrada', generador: 'transferencia' }), por = g.cables.find((c) => c.de === 'transferencia')!.id
    const con2 = { principal: { potencia: 900, '1.corriente': 1, '2.corriente': 6.5 } }, x = ahora(con(g, 'medidor', { directo: true }), con2).cables[por]!
    expect([corto(x.potencia), corto(x.corriente), x.fases?.map(corto)]).toEqual(['=900', '6.5', ['1', '6.5']])
    // Y del generador, si es de él de donde toma.
    const y = ahora(g, { 'breaker-generador': { potencia: 2000, '1.corriente': 4, '2.corriente': 13 } }).cables[por]!
    expect([corto(y.potencia), corto(y.corriente)]).toEqual(['=2000', '13'])
  })
  it('en un cruce no se suman, y donde alguien midió otra cosa no pasan', () => {
    const i = casa({ pinza: null })
    // El medidor marca 1500 W: algo cuelga antes. Los 3,1 A del inversor no son los suyos.
    const a = ahora(i, { 'inversor:inv': L, medidor: { potencia: 1500 } })
    expect([corto(a.piezas['medidor']!.corriente), a.piezas['medidor']!.fases]).toEqual(['≈6.25', null])
    const b = ahora(i, { 'inversor:inv': L, medidor: { potencia: 1500, corriente: 9 } })
    expect([corto(b.piezas['medidor']!.corriente), b.piezas['medidor']!.fases]).toEqual(['9', null])
    const c = ahora(i, { 'inversor:inv': L, medidor: { corriente: 9 } })
    expect([corto(c.piezas['medidor']!.corriente), c.piezas['medidor']!.fases]).toEqual(['9', null])
  })
})

describe('un aparato propio manda', () => {
  it('lo que se mide en una pieza corrige a sus vecinas', () => {
    const i = casa({ casa: 'respaldo', pinza: 'inversor' }), L = { 'inversor:inv': { ...TARDE, 'carga.potencia': 1200, 'red.potencia': -3100 }, medidor: { potencia: -800 } }
    // 800 a la calle de los 3100 que entrega el inversor: la casa gasta los otros 2300.
    expect(ver(i, L, 'medidor').split(' · ')[0]).toBe('-800')
    expect(ver(i, L, 'tablero>casa').split(' · ')[0]).toBe('≈2300')
    expect(ver(i, L, 'casa')).toBe('≈3500')
  })
  it('lo que se mide en la pieza vale más que lo del inversor, aunque no den lo mismo', () => {
    const i = casa(), L = { 'inversor:inv': { ...TARDE, 'respaldo.potencia': 4800 }, salida: { potencia: 4700 } }
    expect(ver(i, L, 'salida').split(' · ')[0]).toBe('4700')
    expect(ver(i, L, 'salida>tablero-casa').split(' · ')[0]).toBe('4700')
  })
  it('las fases del inversor con el signo cambiado se restan bien de las de un circuito', () => {
    let i = casa()
    i = { ...i, piezas: [...i.piezas, { id: 'b', clase: 'breaker', nombre: 'Aire', polos: 2 }, { id: 'aire', clase: 'carga', nombre: 'Aire' }], cables: [...i.cables, { id: 'c1', de: 'tablero-casa', a: 'b' }, { id: 'c2', de: 'b', a: 'aire' }] }
    const L = { 'inversor:inv': { ...TARDE, 'respaldo.potencia': 1800, 'crudo.respaldo.1.potencia': -600, 'crudo.respaldo.2.potencia': -1200 }, b: { potencia: 480, '1.potencia': 240, '2.potencia': 240 } }
    // Quedan 360 y 960 W a 120 V.
    expect(ahora(i, L).piezas['carga']!.fases!.map((x) => corto(x))).toEqual(['≈3', '≈8'])
  })
  it('un interruptor inteligente en un circuito, y una pinza que solo da amperios', () => {
    let i = casa()
    i = { ...i, piezas: [...i.piezas, { id: 'b-bomba', clase: 'breaker', nombre: 'Bomba', amperios: 20, polos: 2 }, { id: 'bomba', clase: 'carga', nombre: 'Bomba', motor: true }], cables: [...i.cables, { id: 'c1', de: 'tablero-casa', a: 'b-bomba' }, { id: 'c2', de: 'b-bomba', a: 'bomba' }] }
    expect(ver(i, { 'inversor:inv': TARDE, 'b-bomba': { potencia: 1500, corriente: 7.5, tension: 239 } }, 'b-bomba')).toBe('1500 · 239 · 7.5 · =0.375')
    expect(ver(i, { 'inversor:inv': TARDE, 'b-bomba': { potencia: 1500 } }, 'carga').split(' · ')[0]).toBe('=3300')
    expect(ver(i, { 'inversor:inv': TARDE, 'b-bomba': { corriente: 7.5 } }, 'b-bomba')).toBe('≈1800 · 240 · 7.5 · =0.375')
    // Sin decir de cuántos polos es, sus vatios no dan los amperios: a 120 V serían el doble. Ni se sabe a qué voltaje va.
    expect(ver(con(i, 'b-bomba', { polos: null }), { 'inversor:inv': TARDE, 'b-bomba': { potencia: 1500 } }, 'b-bomba')).toBe('1500 · falta_polos · falta_polos · falta_polos')
  })
})

describe('cuando dos cosas se contradicen', () => {
  const W = (x: string) => x.split(' · ')[0]
  it('una carga no da corriente: si la resta sale negativa, falta', () => {
    let i = casa()
    i = { ...i, piezas: [...i.piezas, { id: 'b', clase: 'breaker', nombre: 'Aire', polos: 2 }, { id: 'aire', clase: 'carga', nombre: 'Aire' }], cables: [...i.cables, { id: 'c1', de: 'tablero-casa', a: 'b' }, { id: 'c2', de: 'b', a: 'aire' }] }
    // La pinza del aire da 25 A, que serían 6000 W, y del inversor salen 4800: el aire gasta menos de lo que parece.
    expect(W(ver(i, { 'inversor:inv': TARDE, b: { corriente: 25 } }, 'b'))).toBe('≈6000')
    expect(W(ver(i, { 'inversor:inv': TARDE, b: { corriente: 25 } }, 'carga'))).toBe('no_lo_ve')
  })
  it('si por el bypass no cuadra, la casa falta: no se elige un lado', () => {
    const i = casa({ bypass: true, pinza: null }), L = { 'inversor:inv': { ...TARDE, 'respaldo.potencia': 500, 'red.potencia': 3000 }, medidor: { potencia: 200 } }
    // Con la pinza donde se supone, por el bypass volverían 2800 a la calle, y del inversor solo salen 500.
    expect(W(ver(i, L, 'carga'))).toBe('quizas_bypass')
    // Si en cambio le llegan 200 de más por la calle, toma de los dos lados.
    expect(W(ver(i, { ...L, medidor: { potencia: 3200 } }, 'carga'))).toBe('≈700')
  })
  it('lo que alguien anotó de la transferencia solo lo desmiente algo que no suponga nada', () => {
    const base = casa({ tipo: 'inyeccion', equipos: equipos(SOLIS), pinza: 'entrada', generador: 'transferencia' }), i = con(base, 'transferencia', { posicion: 'breaker-generador' })
    const L = { 'inversor:inv': { ...TARDE, 'inversor.potencia': 900, 'red.potencia': 1800, 'carga.potencia': 2700 } }, V = (x: string) => x.split(' · ')[1]
    // Los 1800 de la entrada pueden ser de algo que cuelgue antes de la transferencia.
    expect(V(ver(i, L, 'generador'))).toBe('≈240')
    // Medidos en el breaker, y sin nada antes, son de la transferencia: ya no está en el generador.
    expect(V(ver(con(i, 'medidor', { directo: true }), { ...L, principal: { potencia: 1800 } }, 'generador'))).toBe('no_lo_ve')
  })
  it('la pinza de la entrada no ve lo que da un generador', () => {
    const i = casa({ tipo: 'inyeccion', equipos: equipos(SOLIS), pinza: 'entrada', generador: 'transferencia' }), L = { ...TARDE, 'inversor.potencia': 900, 'red.potencia': 0, 'carga.potencia': 900 }
    expect(ver(i, L, 'casa')).toBe('≈900')
    // Con el generador dando 4000, esos 900 no son la casa: son lo del inversor.
    expect(ver(i, { 'inversor:inv': L, generador: { potencia: 4000 } }, 'casa')).toBe('≈4900')
    expect(ver({ ...i, piezas: i.piezas.map((p) => (p.id === 'casa' ? { ...p, resto: false } : p)) }, { 'inversor:inv': L, generador: { potencia: 4000 } }, 'casa')).toBe('no_lo_ve')
  })
})

describe('«lo demás de la casa» con algo en medio', () => {
  const medio = (i: Instalacion, clase: Pieza['clase'], id = 'nuevo', en = 'tablero-casa>carga') => insertar(i, en, { id, clase, nombre: 'En medio' }, `${id}>`)
  it('un breaker, una pinza o los dos seguidos no quitan nada de lo que se sabía', () => {
    const base = casa(), b = medio(base, 'breaker')
    for (const i of [b, medio(base, 'pinza'), medio(b, 'seccionador', 'otro', 'nuevo>')]) {
      expect(ver(i, TARDE, 'carga')).toBe(ver(base, TARDE, 'carga'))
      expect(ver(i, TARDE, 'nuevo').split(' · ').slice(0, 3)).toEqual(ver(base, TARDE, 'carga').split(' · ').slice(0, 3))
    }
  })
  it('si lo que hay en medio va a una carga cualquiera, el tablero sigue abierto', () => {
    const i = medio(casa(), 'breaker'), suelta = { ...i, piezas: i.piezas.map((p) => (p.id === 'carga' ? { ...p, resto: false } : p)) }
    expect(ver(suelta, TARDE, 'nuevo')).toBe(ver({ ...casa(), piezas: casa().piezas.map((p) => (p.id === 'carga' ? { ...p, resto: false } : p)) }, TARDE, 'carga').replace(/ · [^·]*$/, ' · falta_amperios'))
  })
  it('lo demás de otro tablero no cierra el principal', () => {
    const i = casa({ casa: 'respaldo', pinza: 'entrada' }), j = { ...i, piezas: i.piezas.filter((p) => p.id !== 'casa'), cables: i.cables.filter((c) => c.a !== 'casa') }
    expect(new Grafo(j).cuadra('tablero')).toBe(false)
    expect(new Grafo(medio(i, 'breaker', 'nuevo', 'tablero>casa')).cuadra('tablero')).toBe(true)
  })
})

describe('cuánto voltaje se pierde', () => {
  it('30 m de 10 AWG de cobre con 10 A de un string: 2,4 V', () => {
    // Tabla 8 del NEC: 1,24 Ω por cada 1000 pies del 10 AWG trenzado a 75 °C, 4,07 mΩ por metro. Ida y vuelta, 60 m.
    const c = ahora(cable(casa(), 'string:s1>fusible:s1', { calibre: '10 AWG', material: 'cobre', largoM: 30 }), { 'inversor:inv': TARDE }).cables['string:s1>fusible:s1']!
    expect(c.caidaV.valor).toBeCloseTo(60 * 0.00407 * 10, 1)
    expect(c.caida.valor).toBeCloseTo(0.007, 3)
    expect([corto(c.uso), supone(c.caidaV)]).toEqual(['≈0.286', ['cable_caliente']])
  })
  it('en tres fases es raíz de tres y no el doble; sin largo no se dice', () => {
    const i = casa({ servicio: servicio({ voltaje: '120/208', fases: 3 }) }), id = 'inversor:inv>salida', L = { 'inversor:inv': { ...TARDE, 'carga.potencia': 14410, 'respaldo.tension': 208 } }
    // 3/0 de cobre: 0,0766 Ω por cada 1000 pies.
    expect(ahora(cable(i, id, { calibre: '3/0 AWG', material: 'cobre', largoM: 40 }), L).cables[id]!.caidaV.valor).toBeCloseTo(Math.sqrt(3) * 40 * 0.0766 / 304.8 * 40, 1)
    expect(corto(ahora(cable(i, id, { calibre: '3/0 AWG', material: 'cobre' }), L).cables[id]!.caidaV)).toBe('falta_largo')
  })
})
