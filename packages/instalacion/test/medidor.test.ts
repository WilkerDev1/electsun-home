/** El medidor y el bypass: lo que se puede decir del contador de la calle con lo que lee el inversor. Contado a mano. */
import { describe, expect, it } from 'vitest'
import { ahora, comparar, debeMarcar, preguntas, vista, type LecturaMedidor, type Tramo } from '../src/index.ts'
import { veElMedidor } from '../src/medidor.ts'
import { casa, con, corto, servicio, supone, TARDE, ver } from './ayuda.ts'

const DIA = 86_400_000, T0 = Date.UTC(2026, 10, 1, 4), dia = (n: number) => T0 + n * DIA
/** Un tramo por día, con lo comprado y lo entregado cada día. */
const dias = (n: number, importada: number | null = 10, exportada: number | null = 4, desde = 0): Tramo[] => Array.from({ length: n }, (_, k) => ({ desde: dia(desde + k), hasta: dia(desde + k + 1), importada, exportada }))
const lee = (n: number, kwh: number, entregado?: number): LecturaMedidor => ({ ts: dia(n), kwh, ...(entregado !== undefined && { entregado }) })
const W = (x: string) => x.split(' · ')[0]

describe('los tres casos del dueño', () => {
  it('1. con toda la casa detrás del inversor, el medidor sale aproximado', () => {
    const i = casa(), a = ahora(i, { 'inversor:inv': TARDE })
    expect(a.piezas['medidor']!.potencia).toEqual({ valor: 500, tipo: 'estimado', supone: ['nada_antes'] })
    expect(veElMedidor(i)).toEqual(['nada_antes'])
    // Alguien fue y miró que no cuelga nada: sigue siendo aproximado, son dos aparatos.
    expect(veElMedidor(con(i, 'medidor', { directo: true }))).toEqual(['cuentan_igual'])
    expect(corto(debeMarcar(i, [lee(0, 24180)], dias(20), dia(20)).marca)).toBe('≈24380')
  })
  it('2. si cuelga algo antes del inversor, falta: solo «al menos», y se dice por qué', () => {
    // Un aire conectado al breaker principal, sin pasar por el inversor.
    const i = con(casa(), 'medidor', { directo: false })
    expect(W(ver(i, TARDE, 'medidor'))).toBe('cuelga_antes')
    // Por el breaker principal quizá pasa también lo que cuelga: tampoco se sabe. Lo que entra al inversor, sí.
    expect(['calle', 'principal', 'pinza'].map((x) => W(ver(i, TARDE, x)))).toEqual(['cuelga_antes', 'cuelga_antes', '500'])
    expect(W(ver(i, TARDE, 'pinza>inversor:inv'))).toBe('500')
    // Sin breaker principal, lo que cuelga sale del medidor mismo: se sabe lo que va al inversor y no lo que el medidor marca.
    const s = { ...i, piezas: i.piezas.filter((p) => p.id !== 'principal'), cables: [...i.cables.filter((c) => c.de !== 'principal' && c.a !== 'principal'), { id: 'm', de: 'medidor', a: 'pinza' }] }
    expect(['medidor', 'calle', 'pinza'].map((x) => W(ver(s, TARDE, x)))).toEqual(['cuelga_antes', 'cuelga_antes', '500'])
    const m = debeMarcar(i, [lee(0, 24180)], dias(20), dia(20))
    expect([corto(m.marca), corto(m.alMenos), corto(m.comprado)]).toEqual(['cuelga_antes', '≈24380', '=200'])
    // Lo mismo con un tablero de respaldo: lo demás de la casa cuelga antes.
    const r = debeMarcar(casa({ casa: 'respaldo' }), [lee(0, 100)], dias(20), dia(20))
    expect([corto(r.marca), corto(r.alMenos)]).toEqual(['no_lo_ve', '≈300'])
  })
  it('3. con el bypass puesto, la casa y el medidor faltan: nunca son cero', () => {
    const L = { ...TARDE, 'carga.potencia': 0, 'red.potencia': 0, 'inversor.potencia': 0 }
    const i = con(casa({ bypass: true }), 'bypass', { puesto: true })
    expect(['casa', 'carga', 'tablero-casa', 'bypass', 'medidor', 'principal', 'calle'].map((x) => W(ver(i, L, x)))).toEqual(Array(7).fill('bypass_puesto'))
    // Lo que entra al inversor sí se lee, y ese cero es de verdad.
    expect(W(ver(i, L, 'breaker-bateria'))).toBe('-600')
    expect(W(ver(i, L, 'entrada>pinza'))).toBe('0')
    // La casa tiene luz de la calle: el voltaje sí se sabe.
    expect(ahora(i, { 'inversor:inv': L }).piezas['carga']).toMatchObject({ tension: { valor: 240 }, viva: true })
    const m = debeMarcar(i, [lee(0, 24180)], dias(20, 1, 0), dia(20))
    expect([corto(m.marca), corto(m.alMenos)]).toEqual(['bypass_puesto', '≈24200'])
  })
  it('el indicio del bypass sirve para preguntar, no para afirmarlo', () => {
    const cero = { 'inversor:inv': { ...TARDE, 'carga.potencia': 12 } }, nose = casa({ bypass: true })
    expect(preguntas(nose, cero)).toEqual([{ pieza: 'bypass', texto: '¿Está puesto el bypass?' }])
    expect(W(ver(nose, cero, 'casa'))).toBe('quizas_bypass')
    expect(W(ver(nose, cero, 'medidor'))).toBe('quizas_bypass')
    // Si alguien dijo que no está puesto, se cree, pero sale aproximado y se pregunta igual.
    const no = con(nose, 'bypass', { puesto: false })
    expect([W(ver(no, cero, 'carga')), preguntas(no, cero).length]).toEqual(['≈12', 1])
    // La casa gastando del inversor: no parece puesto y no se pregunta, pero sin enclavamiento podría tomar también de la calle.
    expect(preguntas(nose, { 'inversor:inv': TARDE })).toEqual([])
    expect([W(ver(nose, TARDE, 'salida')), W(ver(nose, TARDE, 'carga')), W(ver(nose, TARDE, 'medidor'))]).toEqual(['4800', '≈4800', '≈500'])
    expect(supone(ahora(nose, { 'inversor:inv': TARDE }).piezas['carga']!.potencia)).toEqual(['bypass_sin_poner'])
    // Por el otro lado no se enseña un cero: nadie lo ha leído.
    expect(W(ver(nose, TARDE, 'entrada>bypass'))).toBe('no_lo_ve')
    // Lo que marca el medidor es de días: ahí sí hay que suponer que no se puso.
    expect([...veElMedidor(nose), '|', ...veElMedidor(con(nose, 'bypass', { puesto: false }))]).toEqual(['bypass_sin_poner', 'nada_antes', '|', 'bypass_sin_poner', 'nada_antes'])
    // Con la pinza en la entrada, da igual.
    expect(veElMedidor(casa({ bypass: true, pinza: 'entrada' }))).toEqual(['nada_antes'])
    // Dicen que está puesto, pero el inversor ve gastar a la casa: se les cree, y se pregunta.
    expect(W(ver(con(nose, 'bypass', { puesto: true }), TARDE, 'carga'))).toBe('bypass_puesto')
    expect(preguntas(con(nose, 'bypass', { puesto: true }), { 'inversor:inv': TARDE })).toEqual([{ pieza: 'bypass', texto: '¿Sigue puesto el bypass?' }])
    // Sin luz en la calle no hay de dónde tomar, y sin lecturas no hay indicio. Sin bypass en la casa, tampoco.
    expect(preguntas(nose, { 'inversor:inv': { ...cero['inversor:inv'], 'red.tension': 0 } })).toEqual([])
    expect([preguntas(nose, {}), preguntas(casa(), cero)]).toEqual([[], []])
  })
})

describe('lo que ve el inversor, según cómo esté conectada la casa', () => {
  it.each([
    ['toda la casa', casa(), 'toda', true, []],
    ['respaldo, pinza junto al inversor', casa({ casa: 'respaldo' }), 'respaldo', false, ['casa']],
    ['respaldo, pinza en la entrada', casa({ casa: 'respaldo', pinza: 'entrada' }), 'toda', true, ['casa']],
    ['respaldo, sin decir la pinza', casa({ casa: 'respaldo', pinza: null }), null, null, ['casa']],
    ['inyección con pinza', casa({ tipo: 'inyeccion', pinza: 'entrada' }), 'toda', true, ['casa']],
    ['inyección sin pinza', casa({ tipo: 'inyeccion', pinza: 'no' }), 'nada', false, ['casa']],
    ['aislado', casa({ tipo: 'aislado' }), 'toda', false, []],
  ])('%s', (_, i, consumo, medidor, fuera) => expect(vista(i)).toEqual({ consumo, medidor, fuera }))
})

describe('lo que debería marcar', () => {
  const i = casa()
  it('una sola cifra que sube y baja, o dos por separado', () => {
    expect(corto(debeMarcar(con(i, 'medidor', { registros: 'neto' }), [lee(0, 5000)], dias(20), dia(20)).marca)).toBe('≈5120')
    const dos = debeMarcar(con(i, 'medidor', { registros: 'dos' }), [lee(0, 5000, 900)], dias(20), dia(20))
    expect([corto(dos.marca), corto(dos.entregado)]).toEqual(['≈5200', '≈980'])
    // Enseña dos y solo se anotó una.
    expect(corto(debeMarcar(con(i, 'medidor', { registros: 'dos' }), [lee(0, 5000)], dias(20), dia(20)).entregado)).toBe('falta_lectura')
  })
  it('sin saber cuántas cifras enseña, se dice qué se supuso', () => {
    expect(supone(debeMarcar(i, [lee(0, 5000)], dias(20), dia(20)).marca)).toEqual(['cuentan_igual', 'nada_antes', 'registro_consumo'])
    const sinNeta = casa({ servicio: servicio({ medicionNeta: false }) })
    expect(supone(debeMarcar(sinNeta, [lee(0, 5000)], dias(20), dia(20)).marca)).toContain('entregado_no_cuenta')
  })
  it('con transformadores de corriente, el medidor marca una parte', () => {
    expect(corto(debeMarcar(con(i, 'medidor', { multiplicador: 40 }), [lee(0, 5000)], dias(20), dia(20)).marca)).toBe('≈5005')
  })
  it('los ratos sin datos se dicen, y si son muchos no hay cifra', () => {
    const uno = [...dias(9), ...dias(10, 10, 4, 10)], m = debeMarcar(i, [lee(0, 5000)], uno, dia(20))
    expect(m.huecos).toEqual([{ desde: dia(9), hasta: dia(10) }])
    // Falta un día de veinte: 190 y no 200. No se rellena, se avisa.
    expect(corto(m.marca)).toBe('≈5190')
    expect(supone(m.marca)).toContain('historia_incompleta')
    const poco = debeMarcar(i, [lee(0, 5000)], dias(10), dia(20))
    expect([corto(poco.marca), corto(poco.alMenos)]).toEqual(['falta_historia', '≈5100'])
    // Un día que llegó vacío es un hueco, no un cero.
    expect(debeMarcar(i, [lee(0, 5000)], [...dias(19), ...dias(1, null, null, 19)], dia(20)).huecos).toEqual([{ desde: dia(19), hasta: dia(20) }])
  })
  it('se leyó el medidor a mitad del día: ese día cuenta a medias, y se dice', () => {
    const m = debeMarcar(i, [{ ts: dia(0.5), kwh: 5000 }], dias(20), dia(20))
    expect([corto(m.marca), corto(m.comprado)]).toEqual(['≈5195', '≈195'])
    expect(supone(m.comprado)).toEqual(['a_prorrata'])
  })
  it('sin ninguna lectura anotada, o sin medidor, no hay de dónde partir', () => {
    expect(corto(debeMarcar(i, [], dias(20), dia(20)).marca)).toBe('falta_lectura')
    expect(corto(debeMarcar(i, [lee(30, 9)], dias(20), dia(20)).marca)).toBe('falta_lectura')
    expect(corto(debeMarcar(casa({ tipo: 'aislado' }), [lee(0, 9)], dias(20), dia(20)).marca)).toBe('sin_calle')
  })
  it('con dos lecturas se sabe el ritmo de lo que no ve, y se sigue', () => {
    // En 20 días el medidor subió 500 y el inversor contó 200: 15 al día se van por donde no ve.
    const c = con(i, 'medidor', { directo: false }), m = debeMarcar(c, [lee(0, 1000), lee(20, 1500)], dias(30, 10, 0), dia(30))
    expect(corto(m.marca)).toBe('≈1750')
    expect(supone(m.marca)).toEqual(['cuentan_igual', 'sigue_igual'])
    // Sin inversor que lea nada, el medidor sigue a su ritmo.
    expect(corto(debeMarcar(casa({ tipo: 'inyeccion', pinza: 'no' }), [lee(0, 1000), lee(20, 1500)], [], dia(30)).marca)).toBe('≈1750')
  })
})

describe('al anotar otra lectura', () => {
  const i = casa()
  it('dice cuánto se fue por donde el inversor no ve', () => {
    expect(comparar(i, lee(0, 1000), lee(20, 1500), dias(20, 10, 0))).toEqual({
      dias: 20, real: { valor: 500, tipo: 'calculado' }, visto: { valor: 200, tipo: 'calculado' }, fuera: { valor: 300, tipo: 'calculado' }, fueraAlDia: { valor: 15, tipo: 'calculado' },
    })
  })
  it('con las dos cifras, lo comprado menos lo entregado', () => {
    // Compró 260 y entregó 80: 180. El inversor contó 200 − 80 = 120. Los otros 60 no los vio.
    const c = comparar(i, lee(0, 1000, 500), lee(20, 1260, 580), dias(20))
    expect([c.real, c.visto, c.fuera].map(corto)).toEqual(['=180', '=120', '=60'])
  })
  it('un medidor que marca menos que antes no cuadra, salvo que sea neto', () => {
    expect(corto(comparar(i, lee(0, 1000), lee(20, 900), dias(20)).fuera)).toBe('no_cuadra')
    expect(corto(comparar(con(i, 'medidor', { registros: 'neto' }), lee(0, 1000), lee(20, 900), dias(20, 1, 6)).real)).toBe('=-100')
  })
  it('si entrega por un lado y algo gasta antes, una sola cifra no los separa', () => {
    expect(corto(comparar(con(i, 'medidor', { directo: false }), lee(0, 1000), lee(20, 1500), dias(20)).fuera)).toBe('no_lo_ve')
  })
  it('con media historia no se compara', () => {
    expect(corto(comparar(i, lee(0, 1000), lee(20, 1500), dias(10)).fuera)).toBe('falta_historia')
  })
})

