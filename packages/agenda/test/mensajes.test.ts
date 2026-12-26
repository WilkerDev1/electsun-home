import { describe, expect, it } from 'vitest'
import { alrededor, enPalabras, enPunto, MANANA, mensajeCliente, mensajeTecnico, TARDE } from '../src/index.ts'
import { agenda, alas, h, hecho, visita } from './ayuda.ts'

const HOY = '2027-01-12'
const x = agenda('7:30', [visita('Naco', 'rafael', HOY, 1), visita('Gazcue', 'rafael', HOY, 2, { dicho: alrededor(h('10:30')) }), visita('Haina', 'ramona', '2027-01-14', 1)])

describe('los textos para WhatsApp', () => {
  it('la jornada de un técnico', () => {
    expect(mensajeTecnico(x, 'rafael', HOY, { 'v-Naco': { direccion: 'Calle Falsa #3', llevar: ['pinza', '2 MC4'] } })).toBe(`*Martes 12 de enero* · Rafael

*1. ≈ 8:05 am · Casa Naco*
Motivo m-Naco
Llevar: pinza, 2 MC4
Calle Falsa #3
https://maps.google.com/?q=18.478,-69.932

*2. ≈ 9:45 am · Casa Gazcue*
Se le dijo ≈ 10:30 am
Motivo m-Gazcue
https://maps.google.com/?q=18.468,-69.897

≈ 12 km en total`)
    // A media mañana solo lleva lo que falta.
    expect(mensajeTecnico(alas(x, '9:30', hecho('termine', 'Naco', '9:20')), 'rafael', HOY)).toMatch(/\*1\. ≈ 9:40 am · Casa Gazcue\*/)
    expect(mensajeTecnico(x, 'yeison', HOY)).toBe('*Martes 12 de enero* · Yeison\nSin visitas.')
  })
  it('lo que se le dijo, en palabras', () => {
    expect([MANANA, TARDE, alrededor(h('10:10')), enPunto(h('13:00')), enPunto(h('10:30')), { desde: h('8:00'), hasta: h('11:00') }].map(enPalabras))
      .toEqual(['por la mañana', 'por la tarde', '≈ 10 am', 'a la 1 pm', 'a las 10:30 am', 'de 8 am a 11 am'])
  })
  it('al cliente se le dice lo que se guardó, no la estimación', () => {
    expect(mensajeCliente(x, 'v-Haina', 'Laura')).toBe('Hola, Laura. El jueves 14 de enero pasa Ramona, de Electsun, por Casa Haina: Motivo m-Haina. ¿Le viene bien?')
    expect(mensajeCliente(x, 'v-Gazcue')).toBe('Hola. Hoy, martes 12 de enero, ≈ 10:30 am, pasa Rafael, de Electsun, por Casa Gazcue: Motivo m-Gazcue. ¿Le viene bien?')
    expect(mensajeCliente(alas(x, '8:00', hecho('salgo', 'Naco', '7:55')), 'v-Naco')).toBe('Hola. Rafael, de Electsun, va en camino a Casa Naco. Llega ≈ 8 am.')
    expect(mensajeCliente(alas(x, '9:30', hecho('termine', 'Naco', '9:20')), 'v-Naco')).toBeNull()
  })
})
