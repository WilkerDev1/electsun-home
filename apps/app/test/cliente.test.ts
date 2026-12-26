import { describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { esMala, PLANTILLA } from '@electsun/contratos/visita'
import { fotoDemo } from '../src/datos/demo/fotos.ts'
import { repartir as delServidor } from '../../api/src/dominio/energia.ts'
import { escribirLink, leerCodigo, tipoDeSolicitud } from '../src/pantallas/cliente/logica.ts'
import { decir, emparejar, partesRevisadas } from '../src/pantallas/comun/informe.ts'
import { repartoSol } from '../src/pantallas/comun/sol.ts'
import { repartir } from '../src/datos/demo/planta.ts'
import { contraElAnterior, rato } from '../src/formato.ts'
import { cuartosDia } from '../src/ui/cuartos.ts'

describe('la demostración sirve el día como el servidor', () => {
  const PV = [null, 0, 500, 3000], CARGA = [null, 0, 400, 2000], RED = [null, -2000, 0, 300, 2500], BATERIA = [null, -1500, 0, 600, 2500]
  const casos = PV.flatMap((pv) => CARGA.flatMap((carga) => RED.flatMap((red) => BATERIA.map((bateria) => ({ pv, carga, red, bateria })))))
  it('reparte la luz igual en todos los casos', () => {
    for (const c of casos) expect({ c, r: repartir(c) }).toEqual({ c, r: delServidor(c) })
  })
  it('un cuarto de hora sin lecturas es un hueco, no un cero', () => {
    const punto = (min: number, pv: number | null) => ({ ts: new Date(min * 60_000).toISOString(), pv, carga: pv, origen: pv === null ? null : { solar: pv, bateria: 0, red: 0 } }) as Api.Punto
    const c = cuartosDia([punto(0, 100), punto(5, 300), punto(45, null)], 0)
    expect([c.pv[0], c.sol[0]]).toEqual([200, 200])
    expect(c.pv.slice(1, 4)).toEqual([null, null, null])
    expect(c.sol[3]).toBeNull()
  })
})

describe('los periodos en palabras', () => {
  it('nombra contra qué compara', () => {
    expect(contraElAnterior('mes', '2026-11-10')).toBe('que en octubre')
    expect(contraElAnterior('mes', '2026-01-10')).toBe('que en diciembre')
    expect(contraElAnterior('anio', '2025-06-01')).toBe('que en 2024')
    expect(contraElAnterior('dia', '2026-12-25')).toBe('que el jueves')
    expect(contraElAnterior('semana', '2026-12-14')).toBe('que la semana anterior')
  })
  it('dice cuánto duró', () => {
    expect([rato(5), rato(60), rato(80), rato(1440)]).toEqual(['5 min', '1 h', '1 h 20 min', '24 h'])
  })
})

describe('el código de la caja', () => {
  it('lee la dirección que imprime el Link', () => {
    expect(leerCodigo('https://app.example.com/vincular?l=EL-DEMO-0002&c=123456')).toEqual({ linkId: 'EL-DEMO-0002', codigo: '123456' })
  })
  it('lee el número escrito, con o sin guiones ni código', () => {
    expect(leerCodigo('el-demo-0002 123456')).toEqual({ linkId: 'EL-DEMO-0002', codigo: '123456' })
    expect(leerCodigo('ELDEMO0002')).toEqual({ linkId: 'EL-DEMO-0002', codigo: null })
    expect(leerCodigo('https://app.example.com/vincular?l=EL-DEMO-0002&c=12')).toEqual({ linkId: 'EL-DEMO-0002', codigo: null })
  })
  it('no confunde un código cualquiera con un equipo', () => {
    for (const x of ['', 'EL-DEMO', 'https://example.com/hotel', 'HOTELPARAISO2026', 'EL-DEMO-00021']) expect(leerCodigo(x), x).toBeNull()
  })
  it('pone los guiones mientras se teclea y deja borrar', () => {
    const tecleado = [...'eldemo0002'].reduce((v, letra) => escribirLink(v + letra), '')
    expect(tecleado).toBe('EL-DEMO-0002')
    expect(escribirLink('EL-')).toBe('EL')
    expect(escribirLink('E')).toBe('E')
    expect(escribirLink('demo0002')).toBe('EL-DEMO-0002')
  })
  it('una dirección con un tipo desconocido cae en «otra cosa»', () => {
    expect([tipoDeSolicitud('garantia'), tipoDeSolicitud('nada'), tipoDeSolicitud(undefined)]).toEqual(['garantia', 'otro', 'otro'])
  })
})

describe('el informe de una visita', () => {
  const foto = (id: string, campo: string, tipo: Api.Foto['tipo']) => ({ id, campo, tipo }) as Api.Foto
  it('junta el antes y el después del mismo sitio y deja fuera las de los hallazgos', () => {
    const r = emparejar([foto('1', 'antes_paneles', 'antes'), foto('2', 'antes_inversor', 'antes'), foto('3', 'despues_paneles', 'despues'), foto('4', 'despues_equipos', 'despues'), foto('5', 'foto_techo', 'otro'), foto('6', 'hallazgo:x', 'danio')])
    expect(r.pares.map(([a, d]) => [a.id, d.id])).toEqual([['1', '3'], ['2', '4']])
    expect(r.sueltas.map((f) => f.id)).toEqual(['5'])
  })
  it('dice cada respuesta como se entiende', () => {
    const campo = (x: Partial<Api.Campo>) => x as Api.Campo
    expect(decir(campo({ tipo: 'numero', unidad: 'V' }), 0)).toBe('0 V')
    expect(decir(campo({ tipo: 'si_no' }), false)).toBe('No')
    expect(decir(campo({ tipo: 'opcion', opciones: [{ valor: 'polvo', etiqueta: 'Polvo' }] as Api.Campo['opciones'] }), 'polvo')).toBe('Polvo')
    expect(decir(campo({ tipo: 'numero', unidad: 'A' }), { noMedido: 'sin pinza' })).toBe('— (sin pinza)')
  })
})

it('cada campo de foto de la plantilla tiene su propia foto de ejemplo', () => {
  const campos = PLANTILLA.pasos.flatMap((p) => p.campos).filter((c) => c.tipo === 'foto').map((c) => c.id)
  expect(new Set([...campos, 'suciedad'].map(fotoDemo)).size).toBe(campos.length + 1)
})

describe('lo que se revisó, dicho al dueño', () => {
  const h = (paso: string, id: string, tipo: Api.Campo['tipo'], extra: Partial<Api.Campo> = {}) => ({ clave: id, paso: { id: paso, titulo: paso }, campo: { id, etiqueta: id, tipo, obligatorio: true, siFalla: ['hallazgo'], ...extra } as Api.Campo })
  const hojas = [h('bateria', 'bms_comunica', 'si_no', { fallaCon: ['no'] }), h('bateria', 'bornes_ok', 'si_no', { fallaCon: ['no'] }), h('strings', 'string_corriente', 'numero', { min: 5 }), h('paneles', 'suciedad', 'opcion', { opciones: [{ valor: 'mucha', etiqueta: 'Mucha' }], fallaCon: ['mucha'] }), h('respaldo', 'respaldo_ok', 'si_no', { fallaCon: ['no'] }), h('llegada', 'sitio_seguro', 'si_no', { fallaCon: ['no'] })]
  it('una línea por parte, con lo que se encontró', () => {
    const p = partesRevisadas(hojas, { bms_comunica: true, bornes_ok: true, string_corriente: 2, suciedad: 'mucha', respaldo_ok: { noMedido: 'sin permiso' }, sitio_seguro: false }, esMala)
    expect(p).toEqual([
      { clave: 'bateria', nombre: 'Batería', estado: 'bien', dice: [] },
      { clave: 'strings', nombre: 'Paneles', estado: 'mal', dice: ['Un grupo de paneles no mide lo normal', 'suciedad: mucha'] },
      { clave: 'respaldo', nombre: 'Respaldo', estado: 'sin_medir', dice: [] },
    ])
  })
  it('sin respuestas no dice que todo está bien', () => expect(partesRevisadas(hojas, {}, esMala)).toEqual([]))
})

describe('a dónde fue el sol', () => {
  const t = { pv: 163, carga: 150.8, importada: 41.2, exportada: 51.9, cargaBateria: 64.4, descargaBateria: 62.7, autonomia: 0.73, ahorroEstimado: null }, o = { solar: 46.9, bateria: 62.7, red: 41.2 }
  it('las partes salen del servidor', () => expect(repartoSol({ totales: t, origenConsumo: o })).toEqual({ casa: 46.9, bateria: 64.4, calle: 51.9 }))
  it('si no cuadran, no se reparte a ojo', () => {
    expect(repartoSol({ totales: { ...t, cargaBateria: 120 }, origenConsumo: o })).toBeNull()
    expect(repartoSol({ totales: { ...t, exportada: null }, origenConsumo: o })).toBeNull()
    expect(repartoSol({ totales: { ...t, pv: null }, origenConsumo: o })).toBeNull()
  })
})
