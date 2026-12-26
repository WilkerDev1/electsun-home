import { cargarPerfiles } from '@electsun/perfiles'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { situar } from '@/datos/demo/situacion'
import { elegirPerfil } from '../../emulador/src/emulador.ts'
import { porCodigo } from '../../emulador/src/averias.ts'
import { Imagen } from '../../emulador/src/imagen.ts'
import { Operacion } from '../../emulador/src/operacion.ts'
import { config, XTS } from '../../emulador/test/util.ts'
import type { Vista } from '../src/datos'
import { BateriaPorDentro, ciclosDe, duraMin, masOMenos, paraLaFrase, reservaDe, type Bateria } from '../src/equipos/BateriaPorDentro'
import type { Manifiesto } from '../src/equipos/Equipo'
import { diceDe, gravedadDe, luzDe } from '../src/equipos/estado'
import { averias, normalidad, tocada } from '../src/palabras'
import { leer } from '../src/real/leido'
import { mezclar } from '../src/sala/corrientes'
import { verDetalle } from './util'

const M = JSON.parse(readFileSync(new URL('../../../packages/escenas/salida/equipos/equipos.json', import.meta.url), 'utf8')) as Manifiesto
const PERFILES = cargarPerfiles(), C = config('casa-hibrida', { ...XTS, instalada: new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10), apagonesPorDia: 0 }), perfil = elegirPerfil(C, PERFILES), D0 = Math.floor(Date.now() / 86_400_000) * 86400 + 86400
const planta = () => { const o = new Operacion(C, null), i = new Imagen(perfil, o.planta); o.ajustar({ hora: D0 + 15 * 3600, pausado: true, nubes: 0.1, redPresente: true }); return { o, ver: () => verDetalle(o, i, perfil) } }
const aviso = (gravedad: string, clase = 'equipo') => ({ gravedad, clase })

describe('las luces del equipo', () => {
  const xts = (estado: Parameters<typeof gravedadDe>[0]['estado'], ...avisos: ReturnType<typeof aviso>[]) => luzDe(M, 'weco-xts', { estado, avisos })
  it('un XTS: verde, azul en espera, rojo que parpadea con un aviso y fijo con una falla', () => {
    expect([xts('en_red'), xts('cargando'), xts('espera'), xts('comprobando'), xts('en_red', aviso('aviso')), xts('falla'), xts('en_red', aviso('critica')), xts(null)])
      .toEqual(['luz-bien', 'luz-bien', 'luz-espera', 'luz-espera', 'luz-aviso', 'luz-falla', 'luz-falla', null])
    const l = M.piezas['weco-xts']!.luces as Record<string, { enciende?: number; ritmo?: string }>
    expect([l['luz-aviso']!.enciende, l['luz-falla']!.ritmo]).toEqual([1, 'fija'])
  })
  it('un apagón no es una avería suya, pero sí algo que contar', () => {
    expect(xts('respaldo', aviso('aviso', 'red'))).toBe('luz-bien:sin_calle')
    expect(gravedadDe({ estado: 'respaldo', avisos: [aviso('aviso', 'red')] })).toBe('aviso')
    expect(xts('respaldo', aviso('aviso', 'red'), aviso('aviso'))).toBe('luz-aviso')
    // El que no tiene cómo decirlo aparte enciende el aviso.
    expect(luzDe(M, 'luxpower-lxp', { estado: 'respaldo', avisos: [aviso('aviso', 'red')] })).toBe('luz-aviso')
  })
  it('lo informativo no enciende nada, y una marca sin luz de espera sigue en verde', () => {
    expect([xts('en_red', aviso('info')), gravedadDe({ estado: 'en_red', avisos: [aviso('info')] }), luzDe(M, 'luxpower-lxp', { estado: 'espera', avisos: [] }), luzDe(null, null, { estado: 'espera', avisos: [] })]).toEqual(['luz-bien', null, 'luz-bien', 'luz-bien'])
  })
  it('de un código provocado a su luz', () => {
    const { o, ver } = planta(), luz = () => luzDe(M, 'weco-xts', diceDe(ver())), pon = (x: Record<string, boolean>) => { o.ajustar(porCodigo(perfil, o.planta, x)); o.planta.avanzar(o.planta.estado.t + 60) }
    expect(luz()).toBe('luz-bien')
    pon({ C8: true }); expect([luz(), averias(ver()), tocada(ver())]).toEqual(['luz-aviso', 1, true])
    pon({ C9: true }); expect([luz(), ver().inversor.estado]).toEqual(['luz-falla', 'falla'])
    // «Todo normal» lo quita todo, y lo que manda vale para la API.
    const n = normalidad(ver())
    expect(n.codigos).toEqual({ C8: false, C9: false })
    pon(n.codigos!); expect([averias(ver()), tocada(ver()), ver().codigos.length]).toEqual([0, o.planta.control.nubes !== null, 0])
  })
  it('los males de la batería y el modo también se devuelven', () => {
    const { o, ver } = planta()
    expect(normalidad(ver())).not.toHaveProperty('modo')
    o.ajustar({ bateria: ['celda_floja', 'caliente'], modo: 'auto' })
    expect(averias(ver())).toBe(2)
    expect(normalidad(ver())).toMatchObject({ bateria: [], modo: null })
  })
})

describe('la batería por dentro', () => {
  const NADA: Bateria = { guardado: null, capacidad: null, reserva: null, gasta: null, tension: null, corte: null, tope: null, celdaMax: null, celdaMin: null, temperatura: null, temperaturaMax: null, temperaturaMin: null, salud: null, ciclos: null, cargado: null, usado: null, admite: null, da: null, horas: null }
  const dice = (b: Partial<Bateria>) => renderToStaticMarkup(createElement(BateriaPorDentro, { b: { ...NADA, ...b } })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  it('lo que no se ha leído no se pinta', () => {
    expect(renderToStaticMarkup(createElement(BateriaPorDentro, { b: NADA }))).toBe('')
    expect(dice({ temperatura: { n: 31 } })).toBe('Temperatura 31 °C')
    expect(dice({ tension: { n: 53.1 } })).toBe('Tensión 53.1 V')
    // Sin saber cuánto le cabe, ni kWh ni horas.
    expect(dice({ gasta: { n: 900 }, usado: { n: 500 } })).toBe('Usado en total 500 kWh')
  })
  it('cuánto dura, con lo que gasta ahora y sin contar lo que no se usa', () => {
    const reserva = reservaDe(10, 10)
    expect(duraMin({ guardado: { n: 10 }, gasta: { n: 1000 }, reserva })).toBe(540)
    expect([duraMin({ guardado: { n: 10 }, gasta: { n: 5 }, reserva }), duraMin({ guardado: null, gasta: { n: 900 }, reserva }), duraMin({ guardado: { n: 10 }, gasta: null, reserva }), duraMin({ guardado: { n: 1 }, gasta: { n: 900 }, reserva: reservaDe(16, 10) })]).toEqual([null, null, null, 0])
    // 16 kWh al 98 %, con 261 W y hasta el 10 %: no las 60 h de vaciarla entera.
    expect(masOMenos(duraMin({ guardado: { n: 15.7 }, gasta: { n: 261 }, reserva: reservaDe(16, 10) })!)).toBe('54 h')
    expect([masOMenos(42), masOMenos(540), masOMenos(6 * 1440)]).toEqual(['40 min', '9 h', '6 días'])
  })
  it('sin saber hasta dónde baja, no dice cuánto dura; y un 0 es que se gasta entera', () => {
    expect(reservaDe(16, null)).toBeNull()
    expect(dice({ guardado: { n: 15.7, cuenta: true }, capacidad: { n: 16 }, gasta: { n: 261 } })).toBe('≈ 15.7 kWh guardados, de 16.0 kWh')
    expect(dice({ guardado: { n: 15.7 }, capacidad: { n: 16 }, gasta: { n: 261 }, reserva: reservaDe(16, 10) })).toContain('≈ 54 h con los 261 W de la casa, hasta el 10%')
    expect(duraMin({ guardado: { n: 8 }, gasta: { n: 1000 }, reserva: reservaDe(16, 0) })).toBe(480)
  })
  it('la frase cuenta con la misma reserva', () => {
    const frase = (soc: number, kwh: number | null, reserva: number | null) => { const g = paraLaFrase(soc, kwh, reserva); return situar({ pv: 0, carga: 1000, red: 0, bateria: 1000, soc: g.soc }, { tipo: 'hibrido', sinLuz: true, bateriaKwh: g.bateriaKwh, nube: null, minuto: 1200, escena: 'casa' }) }
    expect(paraLaFrase(60, 16, 10)).toEqual({ soc: 60, bateriaKwh: 16 })
    expect([frase(60, 10, 10).autonomiaMin, frase(60, 10, 30).autonomiaMin, frase(60, 10, 0).autonomiaMin]).toEqual([300, 180, 360])
    expect(frase(30, 10, 30).fraseCampo).toBe('Se fue la luz y no queda batería')
    expect(frase(60, 10, null).fraseCampo).toBe('Se fue la luz. Va con la batería')
  })
  it('los ciclos que salen de una cuenta llevan «≈»; los que dice la batería, no', () => {
    expect(ciclosDe(null, { n: 1280 }, { n: 16 })).toMatchObject({ n: 80, cuenta: true })
    expect([ciclosDe({ n: 75 }, { n: 1280 }, { n: 16 }), ciclosDe(null, { n: 1280 }, null)]).toEqual([{ n: 75 }, null])
    expect(dice({ ciclos: ciclosDe(null, { n: 1280 }, { n: 16 }) })).toBe('Ciclos completos ≈ 80')
  })
  it('una celda que se separa se marca, y se dice por cuánto', () => {
    const b = (min: number) => renderToStaticMarkup(createElement(BateriaPorDentro, { b: { ...NADA, tension: { n: 53 }, corte: { n: 47.5 }, tope: { n: 58.4 }, celdaMax: { n: 3.33 }, celdaMin: { n: min } } }))
    expect(b(3.32)).toContain('10 mV'); expect(b(3.32)).not.toContain('data-mal'); expect(b(3.32)).not.toContain('data-lejos')
    expect(b(3.25)).toContain('80 mV'); expect(b(3.25)).toContain('data-mal'); expect(b(3.25)).toContain('data-lejos')
  })
})

describe('la batería real dando luz', () => {
  it('con signo +, el cable va hacia la casa y la frase lo dice', () => {
    const ts = new Date(1e12).toISOString(), v = { ritmoS: 5, valores: Object.fromEntries(Object.entries({ 'bateria.potencia': 910, 'red.potencia': 0, 'carga.potencia': 910, 'pv.potencia': 0, 'bateria.soc': 61 }).map(([k, valor]) => [k, { valor, ts }])) } as unknown as Vista
    const l = leer(v, perfil, 1e12 + 500), n = (k: string) => l.n(k)!
    const c = mezclar({ strings: [{ w: 0, perdido: 0 }], bat: n('bateria.potencia'), red: n('red.potencia'), recibe: n('carga.potencia'), ac: n('carga.potencia') - n('red.potencia'), aparatos: [], calor: 0 })
    expect([c.bateria.w, c.inversor.w, c.casa.mezcla]).toEqual([910, 910, [0, 1, 0]])
    expect(situar({ pv: 0, carga: 910, red: 0, bateria: 910, soc: 61 }, { tipo: 'hibrido', sinLuz: false, bateriaKwh: Number.MIN_VALUE, nube: null, minuto: 1200, escena: 'casa' })).toMatchObject({ fraseCampo: 'La casa va con la batería', bateria: 'en_uso' })
  })
})
