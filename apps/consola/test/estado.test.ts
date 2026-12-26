import { ESTADOS_INVERSOR } from '@electsun/contratos'
import { cargarPerfiles } from '@electsun/perfiles'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { detalle } from '../../emulador/src/detalle.ts'
import { elegirPerfil } from '../../emulador/src/emulador.ts'
import { crc, Esclavo, reconocer } from '../../emulador/src/esclavo.ts'
import { Imagen } from '../../emulador/src/imagen.ts'
import { Operacion } from '../../emulador/src/operacion.ts'
import type { Trafico } from '../../emulador/src/puerto.ts'
import { config } from '../../emulador/test/util.ts'
import { valorDe } from '../src/bus/palabras'
import { lecturasDe } from '../src/bus/trama'
import { descansa, estadoInversor, nombreEstado } from '../src/estado'
import { bateriaAhora } from '../src/palabras'
import { calorDe, corrientesDe } from '../src/sala/corrientes'
import { planoSala } from '../src/sala/plano'
import { riosDe } from '../src/sala/rios'

const haceDias = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10), D0 = Math.floor(Date.now() / 86_400_000) * 86400 + 86400
const MOMENTOS = [
  ['mediodía', 16, {}], ['tarde', 21.8, {}], ['noche', 26, {}], ['madrugada', 32, {}], ['amanecer', 34.7, {}], ['apagón de noche', 26, { redPresente: false }], ['apagón de día', 16, { redPresente: false }],
  ['vuelve la luz', 16, { redPresente: false }, { redPresente: true }], ['fuga', 16, { fallas: ['aislamiento'] }], ['batería muda', 26, { fallas: ['bms_sin_comunicacion'] }], ['calor', 16, { fallas: ['sobretemperatura'] }],
] as const

/** Lo que cuenta la planta y lo que contesta por el cable en el mismo instante, por el camino que sigue cada uno. */
const casos = ['casa-hibrida', 'casa-inyeccion', 'casa-deye'].flatMap((n) => {
  const c = config(n, { instalada: haceDias(4), apagonesPorDia: 0 }), perfil = elegirPerfil(c, cargarPerfiles()), o = new Operacion(c, null), imagen = new Imagen(perfil, o.planta), esclavo = new Esclavo(1, imagen, c.serie)
  const r = perfil.registros.find((x) => x.clave === 'inversor.estado')!, comun = { ts: '2026-01-01T00:00:00Z', direccion: r.direccion, cantidad: 1, funcion: r.funcion, claves: [r.clave], nota: null }
  return MOMENTOS.map(([que, h, ...x], i) => {
    o.ajustar({ hora: D0 + i * 86400 + h * 3600, pausado: true, nubes: 0.1, redPresente: true, fallas: [] })
    for (const y of x) o.ajustar(structuredClone(y) as Parameters<Operacion['ajustar']>[0])
    const cuerpo = Buffer.from([1, r.funcion, r.direccion >> 8, r.direccion & 255, 0, 1]), s = crc(cuerpo), pide = Buffer.concat([cuerpo, Buffer.from([s & 255, s >> 8])])
    const responde = o.planta.foto.encendido ? esclavo.responder(reconocer(pide, false)!.peticion)!.trama.toString('hex') : null
    const lectura = responde ? lecturasDe({ ...comun, sentido: 'rx', hex: pide.toString('hex') } as Trafico, { ...comun, sentido: 'tx', hex: responde } as Trafico, perfil).find((l) => l.clave === r.clave)! : null
    return { nombre: `${n}, ${que}`, que, d: { ...detalle(o, imagen, null), lector: false }, lectura }
  })
})

describe('un solo estado del inversor', () => {
  it.each(casos)('$nombre: la tarjeta y la ficha dicen lo que publica en el cable', ({ d, lectura }) => {
    expect(estadoInversor(d).nombre).toBe(lectura ? valorDe(lectura) : 'Dormido')
    expect(d.inversor.estado).toBe(lectura ? lectura.valor : null)
  })

  it('de noche, sin sol y con la batería en reposo, descansa: ni trabaja ni falla', () => {
    const quietas = casos.filter(({ d }) => d.sol.elevacion <= 0 && d.red.presente && !d.fallas.length && Math.abs(d.bateria?.potencia ?? 0) < 50)
    expect(new Set(quietas.map(({ d }) => d.nombre)).size).toBeGreaterThanOrEqual(2)
    for (const { d, nombre } of quietas) {
      expect(descansa(d), nombre).toBe(true)
      expect(estadoInversor(d).porque).toBe('descansa hasta que salga el sol')
      expect(['En espera', 'Normal', 'Dormido']).toContain(estadoInversor(d).nombre)
      if (d.bateria) expect(bateriaAhora(d)).toBe('en reposo')
      const r = riosDe(corrientesDe(d), planoSala({ ancho: 1440, alto: 334, strings: d.strings.length, bateria: !!d.bateria, aparatos: 11, tactil: false }))
      expect(r.some((x) => x.clase === 'calor'), 'sin calor de trabajo').toBe(false)
    }
    for (const { d, que } of casos) if (['mediodía', 'fuga', 'apagón de noche'].includes(que)) expect(descansa(d) && d.red.presente).toBe(false)
  })

  it('una fuga se publica como falla, y se dice por qué', () => {
    for (const { d, que } of casos) if (que === 'fuga') expect(estadoInversor(d)).toEqual({ nombre: 'En falla', porque: 'por la fuga a tierra' })
  })

  it('cada estado del contrato tiene un nombre, y solo uno en todo el código', () => {
    const nombres = [...ESTADOS_INVERSOR.map(nombreEstado), nombreEstado(null)]
    expect(new Set(nombres).size).toBe(nombres.length)
    const fuentes = readdirSync(new URL('../src/', import.meta.url), { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && f !== 'estado.ts').map((f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')).join('\n')
    for (const x of ['En espera', 'Trabajando', 'En falla', 'Comprobando la red', 'En respaldo', 'Usando la batería']) expect(fuentes, x).not.toContain(x)
  })
})

describe('otros datos que se enseñan en dos sitios', () => {
  it.each(casos)('$nombre: lo que pierde el inversor y su rendimiento cuentan lo mismo', ({ d }) => {
    if (d.inversor.rendimiento === null) return
    const c = corrientesDe(d), entra = c.strings.reduce((s, x) => s + x.w, 0) + Math.max(0, c.bateria.w) + Math.max(0, -c.inversor.w)
    expect(Math.abs((entra - calorDe(d)) / entra - d.inversor.rendimiento)).toBeLessThan(0.015)
  })
})
