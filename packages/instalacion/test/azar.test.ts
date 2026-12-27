/** Casas al azar contra su verdad. `pnpm muchas` prueba cinco mil; `SEMILLA=1234 CASAS=1` repite una. */
import { describe, expect, it } from 'vitest'
import { PORQUES, SUPUESTOS } from '../src/index.ts'
import { probar, type Veces } from './simulador.ts'

const CASAS = Number(process.env['CASAS'] ?? 600), SEMILLA = Number(process.env['SEMILLA'] ?? 1)
/** Las que en `mundo.ts` no pueden salir. `ahora` nunca las da: son del recibo, del sol o de un breaker que se quedó sin polos ni largo. */
const APARTE = new Set(['segun_el_sol'])

describe('casas al azar', () => {
  const veces: Veces = new Map()
  it(`${CASAS} casas: nada de lo que dice es mentira`, { timeout: 900_000 }, () => expect(probar(SEMILLA, CASAS, veces)).toBe(null))
  it.runIf(CASAS >= 600)('y todos los casos salieron de verdad', () => {
    const faltan = (L: string[]) => L.filter((k) => !(veces.get(k)! >= 3))
    // Cada suposición sirvió para algo, y las que pueden ser falsas lo fueron: si no, no se probó que se dicen.
    expect(faltan(Object.keys(SUPUESTOS).filter((s) => !APARTE.has(s)).map((s) => `supone ${s}`))).toEqual([])
    expect(faltan(['factor_potencia', 'reparto_fases', 'vatios_de_amperios', 'baterias_iguales', 'servicio_120_240', 'fases_iguales', 'salida_como_calle', 'transferencia_en_calle', 'nada_antes', 'pinza_en_inversor', 'historia_incompleta', 'registro_consumo', 'no_se_tapan', 'entrada_sola', 'aparente_de_antes'].map((s) => `falla ${s}`))).toEqual([])
    expect(faltan((Object.keys(PORQUES) as (keyof typeof PORQUES)[]).filter((p) => !['falta_amperios', 'falta_cable', 'falta_largo', 'sin_calle', 'falta_lectura', 'falta_historia', 'no_cuadra', 'no_aplica'].includes(p)).map((p) => `porque ${p}`))).toEqual([])
    expect(faltan(['medido', 'calculado', 'estimado', 'cuadra', 'con uso', 'con caída', 'sentido ida', 'sentido vuelta', 'sentido quieto', 'bypass puesto', 'bypass de los dos lados', 'mismo hilo medidor', 'mismo hilo breaker', 'mismo hilo bypass', 'mismo hilo transferencia', '¿Está puesto el bypass?', '¿Sigue puesto el bypass?'])).toEqual([])
    expect(faltan(['consumo toda', 'consumo respaldo', 'consumo nada', 'consumo null', 'medidor true', 'medidor false', 'medidor null'])).toEqual([])
    expect(faltan(['breaker_pasado', 'cable_pasado', 'carga_continua', 'breaker_no_protege', 'entrada_corto', 'entrada_corta'].map((x) => `aviso ${x}`))).toEqual([])
    expect(faltan(['corte fuente', 'corte puede', 'corte guarda', 'corte nada', 'corte posible', 'corte imposible', 'medidor marca', 'medidor alMenos', 'medidor entregado', 'medidor fuera', 'medidor porque falta_historia', 'medidor porque cuelga_antes', 'medidor porque bypass_puesto'])).toEqual([])
    expect(faltan(['varios inversores', 'diez o más', 'calle de la pinza', 'van en una pieza', 'planta paneles faltan_inversores', 'planta batería faltan_inversores', 'planta batería calculado', 'suma en salida faltan_inversores', 'suma en breaker-bateria faltan_inversores', 'medidor porque falta_pinza_de', 'planta batería estimado', 'lo que saca uno', 'al menos', 'con potencia aparente', 'va holgado'])).toEqual([])
  })
})
