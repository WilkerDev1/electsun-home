/** Lo que falta por anotar, lo que se puede decir sin monitoreo, y que todo encaje con los contratos y los perfiles. */
import { Api, claveValida } from '@electsun/contratos'
import { CATALOGO } from '@electsun/catalogo'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ahora, dato, deberian, faltas, gasto, limites, MANUALES, PORQUES, SUPUESTOS } from '../src/index.ts'
import { cable, cadena, casa, con, corto, DEYE, equipos, LXP, servicio, TARDE } from './ayuda.ts'

const donde = (x: ReturnType<typeof faltas>) => x.map((f) => `${f.donde}: ${f.datos.join(', ')}`)

describe('qué falta por anotar', () => {
  it('sin monitoreo, lo primero es conectarlo, y se dice qué abre', () => {
    const F = faltas(casa({ monitoreo: false, servicio: null })), [primero] = F
    // Sin lecturas, lo que se gana es saber cuánto aguanta cada cosa: también sale.
    expect(F.find((x) => x.donde === 'salida')).toMatchObject({ datos: ['amperios'], gana: 'Saber cuánto aguanta y si protege su cable', abre: ['salida.limite.corriente'] })
    expect(donde(F)).toEqual(expect.arrayContaining(['servicio: voltaje, fases', 'medidor: lectura', 'salida>tablero-casa: calibre, material, largoM']))
    expect(primero).toMatchObject({ donde: 'inversor:inv', datos: ['monitoreo'], gana: 'Ver en vivo lo que pasa por cada pieza' })
    expect(primero!.abre).toEqual(expect.arrayContaining(['casa', 'salida.potencia', 'string:s1.potencia', 'medidor.potencia']))
  })
  it('con un tablero de respaldo, lo primero es decir dónde va la pinza', () => {
    const F = faltas(casa({ casa: 'respaldo', pinza: null }))
    expect(donde(F)[0]).toBe('inversor:inv: pinza')
    expect(donde(faltas(casa({ casa: 'respaldo' })))).not.toContain('inversor:inv: pinza')
    // Con toda la casa detrás importa menos, pero también quita un «≈».
    expect(donde(faltas(casa({ pinza: null })))).toContain('inversor:inv: pinza')
  })
  it('entre cosas iguales, primero la que más lleva; y lo que se anota desaparece', () => {
    const F = donde(faltas(casa())), breakers = F.filter((x) => / amperios$/.test(x) && x !== 'servicio: amperios')
    expect(breakers.indexOf('salida: amperios')).toBeLessThan(breakers.indexOf('principal: amperios'))
    expect(donde(faltas(con(casa(), 'salida', { amperios: 100 })))).not.toContain('salida: amperios')
    const lleno = cable(casa(), 'salida>tablero-casa', { calibre: '3/0 AWG', material: 'cobre' })
    expect(donde(faltas(lleno)).filter((x) => x.startsWith('salida>tablero-casa'))).toEqual(['salida>tablero-casa: largoM'])
  })
  it('pide la lectura del medidor, cómo están las protecciones, el servicio y de dónde toma la transferencia', () => {
    expect(donde(faltas(casa()))).toEqual(expect.arrayContaining(['medidor: lectura', 'medidor: directo', 'protector: visto', 'tierra: visto']))
    expect(donde(faltas(casa(), { conLectura: true }))).not.toContain('medidor: lectura')
    expect(donde(faltas(casa({ generador: 'transferencia' })))).toContain('transferencia: posicion')
    expect(donde(faltas(casa({ servicio: null })))).toEqual(expect.arrayContaining(['servicio: voltaje, fases', 'servicio: amperios', 'servicio: medicionNeta']))
    // El cable de la distribuidora no se anota.
    expect(donde(faltas(casa())).some((x) => x.startsWith('calle>medidor'))).toBe(false)
  })
})

describe('sin monitoreo', () => {
  it('los topes, con su origen; lo que nadie anotó no sale', () => {
    const i = con(con(casa({ monitoreo: false, servicio: servicio({ amperios: 200 }), equipos: equipos(LXP, 2) }), 'salida', { amperios: 100 }), 'breaker-bateria', { amperios: 200, cuantos: 2 }), L = limites(cable(i, 'salida>tablero-casa', { calibre: '3/0 AWG', material: 'cobre' }))
    // 200 A a 240 V son 48 kW.
    expect(L['calle']).toEqual([{ que: 'corriente', unidad: 'A', valor: 200, de: 'anotado' }, { que: 'potencia', unidad: 'W', valor: 48000, de: 'anotado' }, { que: 'voltaje', unidad: 'V', valor: 240, de: 'anotado' }])
    expect(L['salida']).toEqual([{ que: 'corriente', unidad: 'A', valor: 100, de: 'anotado' }, { que: 'potencia', unidad: 'W', valor: 24000, de: 'anotado' }])
    // En continua, el voltaje no es el de la casa.
    expect(L['breaker-bateria']).toEqual([{ que: 'corriente', unidad: 'A', valor: 400, de: 'anotado' }])
    expect(L['string:s1']).toEqual([{ que: 'potencia', unidad: 'W', valor: 5900, de: 'ficha' }, { que: 'voltaje', unidad: 'V', valor: 514, de: 'ficha' }, { que: 'corriente', unidad: 'A', valor: 14.4, de: 'ficha' }])
    expect(L['salida>tablero-casa']).toMatchObject([{ valor: 200, de: 'norma', fuente: { titulo: expect.stringContaining('310.16') } }])
    expect(L['inversor:inv']).toMatchObject([{ que: 'potencia', valor: 12000 }, { valor: 25, de: 'manual', puerto: 'pv.1' }, { valor: 15, puerto: 'pv.2' }])
    expect([L['principal'], L['medidor']]).toEqual([undefined, undefined])
  })
  it('lo que deberían dar los paneles, repartido por su tamaño', () => {
    // 10 y 5 paneles iguales, 6 kW entre todos.
    const r = deberian(casa({ strings: [cadena(1, 1, 10), cadena(2, 2, 5)] }), 6000)
    expect([r['string:s1'], r['string:s2']]).toEqual([{ valor: 4000, tipo: 'estimado', supone: ['segun_el_sol'] }, { valor: 2000, tipo: 'estimado', supone: ['segun_el_sol'] }])
    expect(corto(deberian({ ...casa(), equipos: equipos(DEYE).map((e) => ({ ...e, tecnica: null })) }, 6000)['string:s1']!)).toBe('no_aplica')
  })
  it('el recibo de la luz', () => {
    const DIA = 86_400_000, r = gasto({ desde: 0, hasta: 30 * DIA, kwh: 900, importe: 9000 })
    expect([r.alDiaKwh, r.mediaW, r.porKwh].map(corto)).toEqual(['=30', '=1250', '=10'])
    expect(corto(gasto({ desde: 0, hasta: 30 * DIA, kwh: 900 }).porKwh)).toBe('falta_lectura')
    expect(corto(gasto({ desde: DIA, hasta: 0, kwh: 900 }).alDiaKwh)).toBe('falta_lectura')
  })
})

describe('encaja con lo que ya hay', () => {
  it('todo valor pasa por el `Dato` de los contratos', () => {
    for (const x of [ahora(casa({ casa: 'respaldo', bypass: true }), { 'inversor:inv': TARDE }), ahora(casa({ monitoreo: false }), {})]) {
      for (const p of [...Object.values(x.piezas), ...Object.values(x.cables)]) for (const v of [p.potencia, p.tension, p.corriente, p.uso]) expect(() => Api.Dato.parse(dato(v))).not.toThrow()
    }
    for (const [k, p] of Object.entries(PORQUES)) expect(() => Api.Dato.parse(dato({ valor: null, motivo: p.motivo, porque: k as keyof typeof PORQUES }))).not.toThrow()
    expect(Object.values(SUPUESTOS).every((x) => x.length > 10)).toBe(true)
  })
  it('las lecturas usan las claves de los contratos', () => {
    expect(Object.keys(TARDE).filter((k) => !claveValida(k))).toEqual([])
    const usadas = readFileSync(join(import.meta.dirname, '../src/ahora.ts'), 'utf8').match(/lee\('([a-z]+\.[a-z]+)'\)/g)!.map((x) => x.slice(5, -2))
    expect(new Set(usadas).size).toBe(5)
    expect(usadas.filter((k) => !claveValida(k))).toEqual([])
  })
  it('cada manual es de un equipo del catálogo', () => {
    const ids = new Set(CATALOGO.map((x: { id: string }) => x.id))
    expect(Object.keys(MANUALES).filter((x) => !ids.has(x))).toEqual([])
  })
  it('los perfiles que dan las fases usan las claves que aquí se leen', () => {
    const dir = join(dirname(createRequire(import.meta.url).resolve('@electsun/perfiles')), '../perfiles'), claves = readdirSync(dir).filter((f) => f.endsWith('.json')).flatMap((f) => {
      const p = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { registros: { clave?: string }[]; catalogo?: string[] }
      return p.registros.map((r) => r.clave ?? '').filter((k) => /^crudo\.(red|carga|respaldo)\.\d\.(potencia|corriente)$/.test(k)).map((k) => `${f}: ${k}`)
    })
    expect(claves).toEqual(expect.arrayContaining(['weco-xt.json: crudo.red.1.potencia', 'weco-xt.json: crudo.carga.1.potencia', 'weco-xts.json: crudo.red.1.potencia', 'weco-xts.json: crudo.respaldo.1.potencia', 'weco-xts.json: crudo.red.1.corriente']))
  })
})
