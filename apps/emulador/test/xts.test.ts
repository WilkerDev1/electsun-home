import { cargarPerfiles } from '@electsun/perfiles'
import { describe, expect, it } from 'vitest'
import { porCodigo } from '../src/averias.ts'
import type { ConfigPlanta } from '../src/config.ts'
import { Esclavo } from '../src/esclavo.ts'
import { Imagen } from '../src/imagen.ts'
import type { Ajustes } from '../src/operacion.ts'
import type { Planta } from '../src/planta.ts'
import { perdido, plantaEn, XTS } from './util.ts'
import { aprovechado } from '../src/xts.ts'

const PERFIL = cargarPerfiles().find((p) => p.id === 'weco-xts')!
const DIA = '2026-03-15'
type Trozo = Partial<ConfigPlanta> & { nubes?: number | null }
const xts = (hora: number, o: Trozo = {}) => { const p = plantaEn('casa-hibrida', DIA, hora, { ...XTS, apagonesPorDia: 0, ...o }); return { p, img: new Imagen(PERFIL, p) } }
const con = (bateria: Partial<NonNullable<ConfigPlanta['bateria']>>): Trozo => ({ bateria: { ...XTS.bateria!, ...bateria } })
/** Lo que se lee por el cable, a mano: sin pasar por el perfil ni por el paquete modbus. */
const u16 = (i: Imagen, d: number) => i.leer(3, d, 1)![0]!
const s32 = (i: Imagen, d: number) => { const [a, b] = i.leer(3, d, 2)!; return ((a! << 16) | b!) }
const W = (i: Imagen, d: number) => s32(i, d) / 10
const lee = (i: Imagen) => ({
  paneles: W(i, 0x1012) + W(i, 0x1016), calle: [W(i, 0x1300), W(i, 0x1302)] as const, casa: [W(i, 0x1353), W(i, 0x1359)] as const, entrega: W(i, 0x1037), bateria: W(i, 0x2009),
  estado: u16(i, 0x101d), a1: u16(i, 0x101f), soc: u16(i, 0x2000),
})
const suma = (x: readonly number[]) => x.reduce((a, b) => a + b, 0)
/** Hace lo que haría `Operacion`, sin su reloj. */
const ajustar = (p: Planta, a: Ajustes) => {
  if (a.fallas) p.control.fallas = new Set(a.fallas)
  for (const [k, x] of a.codigos ?? []) if (x) p.control.codigos.set(k, x); else p.control.codigos.delete(k)
  if (a.redPresente !== undefined) p.control.redCortada = !a.redPresente
  p.paso(1); p.paso(1)
}

describe('las potencias del XTS', () => {
  it('vendiendo: la calle es una resta sin pérdidas, repartida por fase, y lo entregado de verdad es menos', () => {
    const { img } = xts(12), x = lee(img)
    expect(x.paneles).toBeGreaterThan(5000)
    expect(Math.abs(suma(x.calle) - (suma(x.casa) - x.paneles - x.bateria))).toBeLessThan(1)
    for (const w of [...x.calle, ...x.casa]) expect(Math.sign(w)).toBe(w === x.calle[0] || w === x.calle[1] ? -1 : 1)
    expect(x.calle[0]).not.toBeCloseTo(x.calle[1], 0)
    // 0x1037 sí lleva las pérdidas: con la casa, un 97 o 98 % de lo que dan los paneles.
    expect((x.entrega + suma(x.casa)) / x.paneles).toBeGreaterThan(0.955)
    expect((x.entrega + suma(x.casa)) / x.paneles).toBeLessThan(0.985)
  })

  it('comprando, 0x1037 es negativo y la calle positiva', () => {
    const x = lee(xts(20.5).img)
    expect(suma(x.calle)).toBeGreaterThan(200)
    expect(x.entrega).toBeLessThan(-200)
  })

  it('la casa sale por BACKUP haya calle o no, y 0x130A y 0x1336 dan 0 con ella encendida', () => {
    const { p, img } = xts(20.5)
    for (const corta of [false, true]) {
      ajustar(p, { redPresente: !corta })
      const { casa } = lee(img)
      expect(suma(casa)).toBeCloseTo(p.foto.cargaW, 0)
      expect(Math.min(...casa)).toBeGreaterThan(20)
      expect([s32(img, 0x130a), s32(img, 0x1336)]).toEqual([0, 0])
      // Cada fase cuadra consigo misma: V × A = W.
      for (const [v, a, w] of [[0x1350, 0x1351, 0x1353], [0x1356, 0x1357, 0x1359]] as const) expect(Math.abs(u16(img, v) / 10 * s32(img, a) / 100 - W(img, w))).toBeLessThan(3)
    }
  })

  it('los VA: el total es la suma de las dos líneas, y nunca bajan de los W', () => {
    for (const h of [3, 12, 20.5]) {
      const { img } = xts(h), va = [W(img, 0x1380), W(img, 0x1382)]
      expect(Math.abs(W(img, 0x134e) - suma(va))).toBeLessThan(0.3)
      va.forEach((x, i) => expect(x).toBeGreaterThan(lee(img).casa[i]!))
    }
  })

  it('con los aires los VA suben más que los W, y los amperios siguen siendo W entre V', () => {
    const { p, img } = xts(20.5), pon = (aires: boolean) => { p.control.aparatos = { aires }; p.control.diaAparatos = p.estado.dia; p.paso(1); return { w: suma(lee(img).casa), va: W(img, 0x134e) } }
    const sin = pon(false), con = pon(true)
    expect(con.w - sin.w).toBeGreaterThan(500)
    expect(con.va - sin.va).toBeGreaterThan(1.1 * (con.w - sin.w))
    // Por el cable pasa lo que dan los VA, bastante más de lo que marca.
    for (const [v, a, w, va] of [[0x1350, 0x1351, 0x1353, 0x1380], [0x1356, 0x1357, 0x1359, 0x1382]] as const) {
      const V = u16(img, v) / 10, A = s32(img, a) / 100
      expect(Math.abs(A - W(img, w) / V)).toBeLessThan(0.02)
      expect(W(img, va) / V).toBeGreaterThan(1.1 * A)
    }
  })

  it('un aparato de 240 V tira de las dos fases por igual', () => {
    const { p, img } = xts(12), antes = lee(img).casa
    p.control.aparatos = { bomba: true }; p.control.diaAparatos = p.estado.dia; p.paso(1)
    const sube = lee(img).casa.map((w, i) => w - antes[i]!)
    expect(suma(sube)).toBeGreaterThan(700)
    expect(Math.abs(sube[0]! - sube[1]!)).toBeLessThan(60)
  })

  it('la calle anda por 130 V en cada fase, todo el día, y nunca se suelta por eso', () => {
    const { p, img } = xts(1)
    for (let i = 0; i < 24 * 12 - 13; i++) {
      p.avanzar(p.estado.t + 300, 60)
      for (const d of [0x131a, 0x131b]) { expect(u16(img, d)).toBeGreaterThan(1240); expect(u16(img, d)).toBeLessThan(1322) }
      expect(p.estado.conectado).toBe(true)
    }
  })

  it('PV3 está libre: 0 V y 0 A, con restos solo cuando el sol sube', () => {
    const { p, img } = xts(9, { nubes: 0.45 })
    let subiendo = 0, restos = 0, bajando = 0
    for (let i = 0; i < 1800; i++) {
      p.paso(1)
      expect([u16(img, 0x1018), u16(img, 0x1019)]).toEqual([0, 0])
      const w = W(img, 0x101a), sube = p.foto.pvSube > 0.5
      if (sube) subiendo++
      if (w > 0) { expect(w).toBeGreaterThanOrEqual(2); expect(w).toBeLessThanOrEqual(1145); if (sube) restos++; else bajando++ }
    }
    expect(bajando).toBe(0)
    expect(restos / subiendo).toBeGreaterThan(0.15)
    expect(restos / subiendo).toBeLessThan(0.32)
    expect(u16(img, 0x1a3b)).toBe(3)
  })
})

describe('los bloques de una vuelta no son del mismo instante', () => {
  /** Lo peor que descuadra una vuelta en diez minutos, con un segundo entre bloque y bloque. */
  const descuadre = (nubes: number) => {
    const { p, img } = xts(11, { nubes })
    let peor = 0
    for (let i = 0; i < 120; i++) {
      const paneles = lee(img).paneles; p.paso(1)
      const calle = suma(lee(img).calle); p.paso(1)
      const casa = suma(lee(img).casa); p.paso(1)
      const bateria = lee(img).bateria; p.avanzar(p.estado.t + 2)
      peor = Math.max(peor, Math.abs(casa - paneles - bateria - calle))
    }
    return peor
  }
  it('con nubes, paneles, casa y calle no suman', () => expect(descuadre(0.5)).toBeGreaterThan(80))
  it('con el cielo despejado casi suman', () => expect(descuadre(0)).toBeLessThan(80))
})

describe('los contadores', () => {
  it('suben a saltos de cinco minutos, y entre salto y salto están parados', () => {
    const { p, img } = xts(11)
    for (const d of [0x1027, 0x1334]) {
      const cambios: number[] = []
      let antes = s32(img, d)
      for (let i = 0; i < 1800; i++) { p.paso(1); const x = s32(img, d); if (x !== antes) { expect(x).toBeGreaterThan(antes); cambios.push(p.estado.t); antes = x } }
      expect(cambios.length).toBe(6)
      for (const t of cambios) expect(t % 300).toBeLessThan(1)
    }
  })

  it('el total va en kWh enteros y sus milésimas aparte, y a medianoche lo de hoy vuelve a cero', () => {
    const { p, img } = xts(23.9)
    expect(s32(img, 0x1021) + u16(img, 0x104c) / 1000).toBeCloseTo(p.estado.publicado!.total.pv, 2)
    expect(s32(img, 0x1027)).toBeGreaterThan(10_000)
    p.avanzar(p.estado.t + 900)
    expect(s32(img, 0x1027)).toBe(0)
    expect(s32(img, 0x1360)).toBeLessThan(30)
  })
})

describe('lo que se aprovecha', () => {
  const cuenta = (x: { pv: number; exportada: number; carga: number; importada: number }) => [Math.floor(100 * (1 - x.exportada / x.pv)), Math.floor(100 * Math.max(0, 1 - x.importada / x.carga))]
  it('autoconsumo y autosuficiencia salen de los contadores publicados, sin decimales', () => {
    const { p, img } = xts(18, con({ modo: 'auto' })), { hoy, total } = p.estado.publicado!
    expect([u16(img, 0x2160), u16(img, 0x2161)]).toEqual(cuenta(hoy))
    expect([u16(img, 0x2166), u16(img, 0x2167)]).toEqual(cuenta(total))
    expect(u16(img, 0x2160)).toBeGreaterThan(5); expect(u16(img, 0x2160)).toBeLessThan(100)
    expect(s32(img, 0x1368) / 100).toBeCloseTo(hoy.pv - hoy.exportada, 1)
  })
  it('sin sol todavía no se divide entre cero, y comprar para la batería no baja de 0', () => {
    expect(aprovechado({ pv: 0, exportada: 0, carga: 0, importada: 0 })).toEqual([0, 0])
    expect(aprovechado({ pv: 10, exportada: 6.67, carga: 5, importada: 9 })).toEqual([33, 0])
  })
  it('el mes empieza de nuevo; el año y lo de siempre siguen', () => {
    const p = plantaEn('casa-hibrida', '2026-03-31', 20, { ...XTS, ...con({ modo: 'auto' }), apagonesPorDia: 0 }), img = new Imagen(PERFIL, p)
    expect(u16(img, 0x2162)).toBe(u16(img, 0x2166))
    p.avanzar(p.estado.t + 5 * 3600)
    expect(p.estado.alEmpezar?.mes?.pv).toBeCloseTo(p.estado.total.pv - p.estado.hoy.pv, 6)
    expect(p.estado.alEmpezar?.anio).toBeUndefined()
    // De madrugada aún no ha producido nada este mes.
    expect([u16(img, 0x2162), u16(img, 0x2164)]).toEqual([0, u16(img, 0x2166)])
    expect(u16(img, 0x2166)).toBeGreaterThan(0)
  })
})

describe('las protecciones de la calle', () => {
  /** Lo leído, como lo dice el perfil. */
  const dice = (img: Imagen, clave: string) => { const r = PERFIL.registros.find((x) => x.clave === clave)!; return Number((u16(img, r.direccion) * r.escala).toFixed(3)) }
  it('las de IEEE 1547, y la espera es la que hace la planta', () => {
    const { p, img } = xts(12), t = 'config.red.tension.', f = 'config.red.frecuencia.'
    expect([dice(img, `${t}alta.1`), dice(img, `${t}baja.1`), dice(img, `${t}alta.2`), dice(img, `${t}baja.2`)]).toEqual([140.4, 75.6, 144, 60])
    expect([dice(img, `${f}alta.bajaDesde`), dice(img, `${f}alta.bajaHasta`), dice(img, `${f}baja.subeDesde`), dice(img, `${f}baja.subeHasta`)]).toEqual([60.2, 62.7, 59.8, 57.3])
    expect([dice(img, 'config.red.primeraConexion.espera'), dice(img, 'config.red.reconexion.espera')]).toEqual([p.config.inversor.comprobacionS, 300])
    expect([u16(img, 0x5101), u16(img, 0x510e)]).toEqual([18, 1])
  })
  it('lo que va sin interpretar contesta lo mismo que el real, y el perfil tampoco le da sentido', () => {
    const { img } = xts(12), palabras = { 0x211b: 20, 0x214a: 90, 0x5002: 7000, 0x5003: 4000, 0x5006: 160, 0x5007: 160, 0x5117: 0, 0x5118: 0 }
    for (const [d, x] of Object.entries(palabras)) { expect(u16(img, Number(d))).toBe(x); expect(PERFIL.registros.find((r) => r.direccion === Number(d))!.descripcion).toMatch(/sin interpretar/) }
  })
  it('todas las del perfil tienen valor, y fuera de la zona no contesta', () => {
    const { img } = xts(12), enCero = PERFIL.registros.filter((r) => r.direccion >= 0x5000 && u16(img, r.direccion) === 0).map((r) => r.direccion)
    expect(enCero.sort((a, b) => a - b)).toEqual([0x5025, 0x5026, 0x5065, 0x5106, 0x5117, 0x5118, 0x511d])
    expect(img.leer(3, 0x50a0, 1)).toBeNull()
  })
})

describe('los modos de trabajo', () => {
  const vivir = (p: Planta, horas: number, mira: (p: Planta) => void) => { for (let i = 0; i < horas * 60; i++) { p.paso(60); mira(p) } }

  it('viene con la batería primero: 0x2100 = 3', () => expect(u16(xts(12).img, 0x2100)).toBe(3))

  it('batería primero: de noche carga de la calle, a fondo, y la casa también vive de la calle', () => {
    const { p, img } = xts(2, con({ modo: 'auto' }))
    p.estado.bateria!.soc = 0.5
    p.control.modo = 'bateria'; p.paso(1); p.paso(1)
    const x = lee(img)
    expect(x.bateria).toBeLessThan(-5000)
    expect(suma(x.calle)).toBeCloseTo(suma(x.casa) - x.bateria, 0)
    expect(-p.foto.inversorW).toBeGreaterThan(-x.bateria) // rectificar cuesta
  })

  it('batería primero: con calle no la usa nunca, y llena no vuelve a cargar hasta el 95 %', () => {
    const { p } = xts(1)
    vivir(p, 24, () => { expect(p.foto.pila!.p).toBeLessThanOrEqual(0); expect(p.estado.bateria!.soc).toBeGreaterThan(0.95) })
    p.estado.bateria!.soc = 0.96; p.estado.llena = true
    p.paso(60)
    expect(p.foto.pila!.p).toBe(0)
    p.estado.bateria!.soc = 0.94
    p.paso(60)
    expect(p.foto.pila!.p).toBeLessThan(-500)
  })

  it('automático: de noche la casa sale de la batería', () => {
    const { p, img } = xts(20.5, con({ modo: 'auto' }))
    expect(lee(img).bateria).toBeGreaterThan(200)
    expect(u16(img, 0x2100)).toBe(0)
  })

  it('por horario: carga de madrugada, se usa en la hora pico y el resto del día la deja quieta', () => {
    const { p, img } = xts(0.1, con({ modo: 'horario' }))
    expect(u16(img, 0x2100)).toBe(2)
    const h = { carga: 0, quieta: 0, uso: 0 }
    vivir(p, 23.7, () => {
      const hora = (p.estado.t - 4 * 3600) % 86400 / 3600, w = p.foto.pila!.p
      if (hora < 6) { h.carga -= w; expect(w).toBeLessThanOrEqual(0) } else if (hora > 18.02 && hora < 22) { h.uso += w; expect(w).toBeGreaterThanOrEqual(0) } else if (hora > 6.02 && hora < 18) h.quieta += Math.abs(w)
    })
    expect(h.carga).toBeGreaterThan(1000); expect(h.uso).toBeGreaterThan(1000); expect(h.quieta).toBe(0)
  })

  it.each(['auto', 'horario', 'bateria'] as const)('en «%s» la energía cuadra en cada paso', (modo) => {
    const { p } = xts(0.5, { ...con({ modo }), apagonesPorDia: 1, nubes: null })
    p.control.nubes = null
    let antes = p.energiaBateria(), peor = 0
    vivir(p, 72, () => {
      const f = p.foto, ahora = p.energiaBateria()
      const residuo = f.pvW + f.redW - f.cargaW - perdido(f) - (ahora - antes) * 60000
      antes = ahora
      peor = Math.max(peor, Math.abs(residuo) / Math.max(500, f.pvW + Math.abs(f.redW) + Math.abs(f.pila!.p)))
      for (const w of Object.values(f.perdidas)) expect(w).toBeGreaterThan(-1e-6)
      expect(Math.abs(f.inversorW)).toBeLessThanOrEqual(p.nominal + 1)
    })
    expect(peor).toBeLessThan(0.01)
  })
})

describe('un apagón', () => {
  it.each([12, 20.5])('a las %d: A2 y nada más, estado 4 y la batería descargando con signo +', (hora) => {
    const { p, img } = xts(hora, { nubes: 1 })
    expect(lee(img)).toMatchObject({ estado: 3, a1: 0 })
    p.control.aparatos = { bomba: true, aires: true }; p.control.diaAparatos = p.estado.dia
    ajustar(p, { redPresente: false })
    const x = lee(img)
    expect([x.estado, x.a1, u16(img, 0x101e), u16(img, 0x1020), u16(img, 0x2013)]).toEqual([4, 1 << 2, 0, 0, 0])
    expect(x.bateria).toBeGreaterThan(200)
    expect(s32(img, 0x2007)).toBeGreaterThan(0)
    expect(x.calle).toEqual([0, 0])
    expect(x.entrega).toBe(0)
    expect([u16(img, 0x131a), u16(img, 0x131b)]).toEqual([0, 0])
    const soc = p.estado.bateria!.soc
    p.avanzar(p.estado.t + 1800, 10)
    expect(p.estado.bateria!.soc).toBeLessThan(soc)
  })
})

describe('los tres estados vistos el 26-dic-2026', () => {
  it('de noche y en reposo, suelto con luz en la calle, y la vuelta', () => {
    const { p, img } = xts(20.5), v = () => ({ red: u16(img, 0x131a) / 10, casa: u16(img, 0x1350) / 10 })
    const enReposo = () => {
      const x = lee(img)
      expect(x).toMatchObject({ estado: 3, a1: 0, paneles: 0, bateria: 0 })
      expect(suma(x.calle)).toBeCloseTo(suma(x.casa), 0)
      expect(Math.abs(v().red - v().casa)).toBeLessThan(3)
      expect(s32(img, 0x1364)).toBe(0)
    }
    enReposo()

    ajustar(p, porCodigo(PERFIL, p, { A6: true }))
    const suelto = () => {
      const x = lee(img)
      expect([x.estado, x.a1, x.calle]).toEqual([4, 1 << 13, [0, 0]])
      // Paneles más batería dan la casa, con lo que se pierde por el camino.
      expect(x.bateria).toBeGreaterThan(suma(x.casa)); expect(s32(img, 0x2007)).toBeGreaterThan(0)
      // La calle sigue ahí, con su tensión; la de la casa la pone él.
      expect(v().red).toBeGreaterThan(124); expect(v().casa).toBeGreaterThan(118); expect(v().casa).toBeLessThan(121)
      expect(u16(img, 0x1338)).toBeGreaterThan(5900)
    }
    suelto()

    // Se arregla la causa: espera lo suyo, con el mismo estado y el aviso puesto, y vuelve solo sin tocar la batería.
    ajustar(p, porCodigo(PERFIL, p, { A6: false }))
    p.avanzar(p.estado.t + 200); suelto()
    p.avanzar(p.estado.t + 100); enReposo()
  })
  it('lo de los paneles a la casa: lo que gasta si sobra sol, y los kWh de hoy también enteros', () => {
    const { p, img } = xts(12)
    expect(W(img, 0x1364)).toBeCloseTo(suma(lee(img).casa), 0)
    expect(s32(img, 0x1025)).toBe(Math.floor(s32(img, 0x1027) / 1000))
    expect(s32(img, 0x1366) / 100).toBeCloseTo(p.estado.publicado!.total.pv - p.estado.publicado!.total.exportada, 1)
    for (const [va, w] of [[0x1380, 0x1353], [0x1382, 0x1359]] as const) expect(s32(img, va)).toBeGreaterThan(s32(img, w))
  })
})

describe('cada código, en su bit', () => {
  const REGISTROS = ['falla.1', 'alarma.1', 'alarma.2', 'falla.2'].map((k) => PERFIL.registros.find((r) => r.clave === k)!)
  const { p, img } = xts(12)
  const bits = () => REGISTROS.map((r) => u16(img, r.direccion))

  it('son los cuatro registros del manual', () => expect(REGISTROS.map((r) => r.direccion)).toEqual([0x101e, 0x101f, 0x1020, 0x2013]))

  it.each(REGISTROS.flatMap((r, i) => Object.entries(r.bits!).map(([b, d]) => [d.codigo, d.texto, i, Number(b), d] as const)))('%s, %s', (codigo, _, i, b, d) => {
    expect(bits()).toEqual([0, 0, 0, 0])
    ajustar(p, porCodigo(PERFIL, p, { [codigo]: true }))
    p.avanzar(p.estado.t + 200) // el calor tarda
    const v = bits()
    expect(v[i]! & (1 << b)).toBeTruthy()
    // Ninguno arrastra a otro.
    expect(v.map((x, k) => (k === i ? x & ~(1 << b) : x))).toEqual([0, 0, 0, 0])
    const { estado } = lee(img)
    if (codigo === 'CN') expect(estado).toBe(1)
    else if (d.clase === 'red') expect(estado).toBe(4)
    else if (d.gravedad === 'critica' && d.clase === 'equipo') expect(estado).toBe(5)
    else expect(estado).toBe(3)
    expect(img.encendidos()).toEqual([{ codigo, texto: d.texto, gravedad: d.gravedad, clase: d.clase }])
    ajustar(p, porCodigo(PERFIL, p, { [codigo]: false }))
    p.avanzar(p.estado.t + 1500, 10)
    expect(lee(img).estado).toBe(3)
  })

  it('un código que no existe se dice', () => expect(() => porCodigo(PERFIL, p, { ZZ: true })).toThrow('ZZ'))
  it('la calle mala se ve en lo que se mide: alta, baja y fuera de frecuencia', () => {
    const mide = (c: string) => { ajustar(p, porCodigo(PERFIL, p, { [c]: true })); const x = [u16(img, 0x131a) / 10, u16(img, 0x1338) / 100]; ajustar(p, porCodigo(PERFIL, p, { [c]: false })); return x }
    expect(mide('A0')[0]).toBeGreaterThan(132)
    expect(mide('A1')[0]).toBeLessThan(105)
    expect(mide('A3')[1]).toBeGreaterThan(60.5)
    expect(mide('A4')[1]).toBeLessThan(59.3)
  })
})

describe('la batería por dentro, con la forma de la real', () => {
  const dentro = (img: Imagen) => ({ alta: u16(img, 0x2017), baja: u16(img, 0x2019), t: [0x201b, 0x201c, 0x201e].map((d) => u16(img, d)) })

  it('en reposo: celdas a 1 mV, las tres temperaturas iguales y los límites del BMS', () => {
    const { p, img } = xts(12), x = dentro(img)
    expect(x.alta - x.baja).toBeLessThanOrEqual(2)
    expect(x.alta * 16 / 1000).toBeCloseTo(u16(img, 0x2006) / 10, 0)
    expect(new Set(x.t).size).toBe(1)
    expect([0x2030, 0x2031, 0x2035, 0x202d, 0x202e].map((d) => u16(img, d))).toEqual([584, 475, 20000, 0xaaaa, 0x02aa])
    expect(u16(img, 0x2033)).toBe(0) // llena: ya no admite
    expect(s32(img, 0x1360) / 100).toBeCloseTo(p.estado.publicado!.hoy.carga, 1)
    expect(s32(img, 0x1362)).toBeGreaterThan(s32(img, 0x1360))
    expect(s32(img, 0x1023)).toBe(36) // instalada la víspera a medianoche
  })

  it('al cargar o descargar fuerte las celdas se abren y la temperatura sube', () => {
    const { p, img } = xts(2, con({ modo: 'auto' }))
    p.estado.bateria!.soc = 0.3
    p.paso(1); const quieta = dentro(img)
    p.control.modo = 'bateria'
    p.avanzar(p.estado.t + 3600, 10)
    const x = dentro(img)
    expect(x.alta - x.baja).toBeGreaterThan(10)
    expect(x.alta - x.baja).toBeLessThan(40)
    expect(x.t[1]).toBeGreaterThan(x.t[2]!)
    expect(x.t[0]).toBeGreaterThan(quieta.t[0]!)
  })

  it('una celda floja se separa de las demás, y más cuanto más se le pide', () => {
    const { p, img } = xts(20.5, con({ modo: 'auto' })), antes = dentro(img)
    p.control.bateria.add('celda_floja'); p.paso(1)
    const x = dentro(img)
    expect(x.baja).toBeLessThan(antes.baja - 40)
    expect(Math.abs(x.alta - antes.alta)).toBeLessThan(5)
    p.control.aparatos = { aires: true, bomba: true, calentador: true }; p.control.diaAparatos = p.estado.dia; p.paso(1)
    expect(dentro(img).baja).toBeLessThan(x.baja - 20)
    expect(img.mudas()).toContain('celda_floja') // el XTS no tiene un aviso para esto: solo se ve en las celdas
  })

  it('caliente: pasa de 50 °C en minutos, da D5 y deja de trabajar; curada, se enfría', () => {
    const { p, img } = xts(12)
    p.control.bateria.add('caliente')
    p.avanzar(p.estado.t + 600)
    expect(dentro(img).t[0]).toBeGreaterThan(50)
    expect(img.encendidos().map((x) => x.codigo)).toEqual(['D5'])
    p.avanzar(p.estado.t + 1200)
    expect(p.foto.limites).toEqual({ carga: 0, descarga: 0 })
    p.control.bateria.clear()
    p.avanzar(p.estado.t + 3600, 10)
    expect(dentro(img).t[0]).toBeLessThan(45)
    expect(img.encendidos()).toEqual([])
  })

  it('en el corte: 47,5 V, D3, no da más y sin la calle la casa se apaga; la cuenta del día sigue cuadrando', () => {
    const { p, img } = xts(20.5)
    p.control.bateria.add('corte'); p.paso(1); p.paso(1)
    expect(u16(img, 0x2006)).toBe(475)
    expect(u16(img, 0x2000)).toBe(2)
    expect(img.encendidos().map((x) => x.codigo)).toEqual(['D3'])
    expect(p.foto.cargaW).toBeGreaterThan(100) // la casa vive de la calle
    expect(Math.abs(p.errorBalance())).toBeLessThan(0.02)
    p.control.redCortada = true; p.paso(1); p.paso(1)
    expect(p.foto.cargaW).toBe(0)
    p.control.redCortada = false; p.control.bateria.clear()
    p.avanzar(p.estado.t + 1800, 10)
    expect(p.foto.pila!.p).toBeLessThan(-1000)
    expect(u16(img, 0x2000)).toBeGreaterThan(5)
  })
})

describe('sigue siendo de solo lectura', () => {
  it.each([5, 6, 15, 16, 22, 23])('la función %d se rechaza', (funcion) => {
    const r = new Esclavo(1, xts(12).img, XTS.serie).responder({ id: 1, funcion, direccion: 0x2100, cantidad: 1, trama: 'rtu', serie: null })
    expect(r).toMatchObject({ excepcion: 1, escritura: true })
  })
})
