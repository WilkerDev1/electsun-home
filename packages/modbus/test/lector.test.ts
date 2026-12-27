import type { Perfil } from '@electsun/contratos'
import { Registro } from '@electsun/contratos'
import { describe, expect, it } from 'vitest'
import { AJUSTES, avisosDe, buscar, decodificar, LectorPerfil, Maestro, planificar } from '../src/index.ts'
import { Esclavo, type OpcionesEsclavo, perfilPrueba } from './esclavo.ts'

const reg = (clave: string, direccion: number, extra: object = {}) =>
  Registro.parse({ clave, funcion: 4, direccion, tipo: 'u16', descripcion: clave, fuentes: ['prueba'], confianza: 'una', ...extra })
const lector = async (o: Partial<OpcionesEsclavo>, p: Partial<Perfil>) => {
  const e = new Esclavo({ registros: {}, ...o })
  return { e, l: new LectorPerfil(new Maestro(await e.abridor()(AJUSTES), { reintentos: 0 }), perfilPrueba(p), 1) }
}

describe('decodificar', () => {
  it.each<[object, number[], unknown]>([
    [{ escala: 0.1 }, [532], 53.2],
    [{ tipo: 's16', escala: 0.1 }, [0xfff6], -1],
    [{ tipo: 'u32le', palabras: 2 }, [1, 1], 65537],
    [{ tipo: 'u32be', palabras: 2 }, [1, 1], 65537],
    [{ tipo: 's32le', palabras: 2 }, [0xffff, 0xffff], -1],
    [{ tipo: 's32be', palabras: 2 }, [0xffff, 0xfffe], -2],
    [{ tipo: 'u8', byte: 'alto' }, [0x6232], 0x62],
    [{ tipo: 'u8', byte: 'bajo' }, [0x6232], 0x32],
    [{ tipo: 's8', byte: 'bajo' }, [0x00ff], -1],
    [{ escala: 0.1, desplazamiento: -100 }, [1250], 25],
    [{ tipo: 'ascii', palabras: 2 }, [0x4142, 0x4300], 'ABC'],
    [{ tipo: 'ascii', palabras: 2, byte: 'intercambiado' }, [0x4241, 0x0043], 'ABC'],
  ])('%j %j → %j', (x, w, valor) => expect(decodificar(reg('crudo.x', 0, x), w)).toEqual({ ok: true, valor }))

  it('ausente, imposible y desconocido no son un cero', () => {
    expect(decodificar(reg('bateria.soc', 0, { ausente: [0xffff] }), [0xffff])).toMatchObject({ ok: false, motivo: 'ausente' })
    expect(decodificar(reg('red.potencia', 0, { tipo: 's32be', palabras: 2, ausente: [0x7fffffff] }), [0x7fff, 0xffff])).toMatchObject({ motivo: 'ausente' })
    expect(decodificar(reg('bateria.soc', 0), [240])).toMatchObject({ ok: false, motivo: 'invalido' })
    expect(decodificar(reg('inversor.estado', 0, { enums: { 1: 'en_red' } }), [9])).toMatchObject({ ok: false, motivo: 'invalido' })
    expect(decodificar(reg('identidad.serie', 0, { tipo: 'ascii', palabras: 2 }), [0, 0])).toMatchObject({ motivo: 'ausente' })
  })
  it('alarmas por bit y por código', () => {
    const r = reg('falla.1', 0, { tipo: 'bits', bits: { 3: { codigo: 'E3', texto: 'Aislamiento', gravedad: 'critica' } } })
    expect(avisosDe(r, [0b1000])).toEqual([{ codigo: 'E3', texto: 'Aislamiento', gravedad: 'critica', clase: 'equipo', asunto: 'otro', tipo: 'falla', registro: 'falla.1' }])
    expect(avisosDe(r, [0b10])).toMatchObject([{ codigo: 'falla.1.b1' }])
    expect(avisosDe(reg('alarma.codigo', 0, { enums: { 0: 'Sin alarma', 5: 'Ventilador' } }), [5])).toMatchObject([{ texto: 'Ventilador' }])
    expect(avisosDe(r, [0])).toEqual([])
  })
})

describe('lector', () => {
  const registros = [reg('bateria.soc', 0), reg('bateria.soh', 1), reg('pv.potencia', 5), reg('red.potencia', 60, { tipo: 's16' }), reg('energia.hoy.pv', 90, { ritmo: 'lenta', escala: 0.1 })]
  it('agrupa sin pasarse del máximo ni saltarse huecos grandes', () => {
    const p = perfilPrueba({ registros: [...Array.from({ length: 100 }, (_, i) => reg(`crudo.r${i}`, i)), reg('bateria.soc', 200)] })
    expect(planificar(p, p.registros).map((b) => [b.direccion, b.cantidad])).toEqual([[0, 40], [40, 40], [80, 20], [200, 1]])
  })
  it('el tope de potencia es el del tamaño que dice el equipo: una casa no lo abre, y uno roto tampoco', async () => {
    const con = async (nominal: number | null, pv: number, red: number) => {
      const R = [reg('identidad.potenciaNominal', 0, { tipo: 'u32be', palabras: 2, ritmo: 'unica' }), reg('pv.potencia', 10, { tipo: 'u32be', palabras: 2 }), reg('red.potencia', 12, { tipo: 's32be', palabras: 2 }), reg('bateria.soc', 14)]
      const { l } = await lector({ registros: { 4: { 0: (nominal ?? 0) >> 16, 1: (nominal ?? 0) & 0xffff, 10: pv >> 16, 11: pv & 0xffff, 12: (red >> 16) & 0xffff, 13: red & 0xffff, 14: 240 } } }, { registros: nominal === null ? R.slice(1) : R })
      if (nominal !== null) await l.leer('unica')
      return (await l.leer('rapida')).valores
    }
    expect(await con(null, 110_000, -110_000)).toEqual({})
    expect(await con(8000, 110_000, -110_000)).toEqual({})
    expect(await con(80_000, 110_000, -390_000)).toEqual({ 'pv.potencia': 110_000, 'red.potencia': -390_000 })
    expect(await con(80_000, 130_000, -2_000_000)).toEqual({})
    expect(await con(900_000_000, 110_000, 0)).toEqual({ 'red.potencia': 0 })
  })
  it('separa ritmos', async () => {
    const { l, e } = await lector({ registros: { 4: { 0: 80, 1: 99, 2: 0, 3: 0, 4: 0, 5: 3000, 60: 0xff38, 90: 123 } } }, { registros })
    expect((await l.leer('rapida')).valores).toEqual({ 'bateria.soc': 80, 'bateria.soh': 99, 'pv.potencia': 3000, 'red.potencia': -200 })
    expect((await l.leer('lenta')).valores).toEqual({ 'energia.hoy.pv': 12.3 })
    expect(e.peticiones).toHaveLength(3)
  })
  it.each(['excepcion', 'silencio'] as const)('salva el resto del bloque y no tropieza dos veces (%s)', async (huecos) => {
    const { l, e } = await lector({ huecos, registros: { 4: { 0: 80, 5: 3000, 60: 10 } } }, { registros: registros.toReversed() })
    let v = await l.leer('rapida')
    if (huecos === 'silencio') v = await l.leer('rapida')
    expect(v.valores).toMatchObject({ 'bateria.soc': 80, 'pv.potencia': 3000, 'red.potencia': 10 })
    expect(v.valores).not.toHaveProperty('bateria.soh')
    if (huecos === 'excepcion') {
      expect(v.fallidas).toEqual(['bateria.soh'])
      const antes = e.peticiones.length
      expect((await l.leer('rapida')).valores).toMatchObject({ 'bateria.soc': 80 })
      expect(e.peticiones.length - antes).toBe(3)
    }
  })
  it('derivados: con `ceroSinMedir`, un 0 justo queda ausente, y cualquier otro valor sale', async () => {
    const derivados = [{ clave: 'carga.potencia', descripcion: '', ceroSinMedir: true, terminos: [{ clave: 'pv.potencia', factor: 1 }, { clave: 'red.potencia', factor: 1 }] }]
    const leer = (pv: number, red: number, d = derivados) => lector({ registros: { 4: { 0: 1, 1: 1, 2: 0, 3: 0, 4: 0, 5: pv, 60: red } } }, { registros, derivados: d }).then((x) => x.l.leer('rapida'))
    const cero = await leer(0, 0)
    expect([cero.valores['carga.potencia'], cero.ausentes.includes('carga.potencia'), cero.fallidas, cero.motivos['carga.potencia']]).toEqual([undefined, true, [], 'da 0: no se está midiendo'])
    expect((await leer(3000, 0)).valores['carga.potencia']).toBeGreaterThan(0)
    expect((await leer(0, 0, derivados.map(({ ceroSinMedir: _, ...d }) => d as typeof derivados[number]))).valores['carga.potencia']).toBe(0)
  })
  it('derivados: suma, y ausente si falta un término', async () => {
    const derivados = [{ clave: 'carga.potencia', descripcion: '', terminos: [{ clave: 'pv.potencia', factor: 1 }, { clave: 'red.potencia', factor: 1 }] }]
    const a = await lector({ registros: { 4: { 0: 1, 1: 1, 2: 0, 3: 0, 4: 0, 5: 3000, 60: 0xff38 } } }, { registros, derivados })
    expect((await a.l.leer('rapida')).valores['carga.potencia']).toBe(2800)
    const b = await lector({ registros: { 4: { 0: 1, 1: 1, 2: 0, 3: 0, 4: 0, 5: 3000 } } }, { registros, derivados })
    const v = await b.l.leer('rapida')
    expect(v.valores).not.toHaveProperty(['carga.potencia'])
    expect(v.fallidas).toContain('carga.potencia')
  })
  it('si no contesta nadie, todo es fallido y termina pronto', async () => {
    const { l } = await lector({ id: 9 }, { registros: Array.from({ length: 30 }, (_, i) => reg(`crudo.r${i}`, i * 20)) })
    const t0 = Date.now()
    const v = await l.leer('rapida')
    expect(v).toMatchObject({ valores: {}, huboRespuesta: false })
    expect(v.fallidas).toHaveLength(30)
    expect(Date.now() - t0).toBeLessThan(600)
  })
  it('si se duerme antes de haberlo leído todo, tampoco se eterniza', async () => {
    const rapidos = [reg('bateria.soc', 200), reg('pv.potencia', 260)], lentos = Array.from({ length: 24 }, (_, i) => reg(`crudo.r${i}`, i, { ritmo: 'lenta' }))
    const { l, e } = await lector({ registros: { 4: { 200: 80, 260: 10 } } }, { registros: [...lentos, ...rapidos] })
    expect((await l.leer('rapida')).huboRespuesta).toBe(true)
    e.o = { ...e.o, id: 9 }
    const antes = e.recibido.length
    expect(await l.leer('rapida', 'lenta')).toMatchObject({ valores: {}, huboRespuesta: false })
    expect(e.recibido.length - antes).toBeLessThanOrEqual(2)
  })
})

describe('búsqueda', () => {
  const a = perfilPrueba()
  const b = perfilPrueba({ id: 'otro', comunicacion: { ...a.comunicacion, baudios: [19200], ids: [1, 5] }, identificacion: { umbral: 2, pruebas: [{ ...a.identificacion.pruebas[0]!, regla: { tipo: 'igual', valores: [8] } }] } })
  const con = (n: number, x: Partial<OpcionesEsclavo> = {}) => new Esclavo({ registros: { 4: { 0: n } }, ...x })
  it('encuentra velocidad, ID y perfil', async () => {
    const r = await buscar(con(8, { id: 5, ajustes: { baudios: 19200, paridad: 'N', bitsParada: 1 } }).abridor(), { perfiles: [a, b] })
    expect(r.hallazgo).toMatchObject({ id: 5, dialecto: 'rtu', perfil: { id: 'otro' }, ajustes: { baudios: 19200 } })
    expect(r.pistas).toMatchObject([{ tipo: 'ruido', ajustes: { baudios: 9600 } }])
    expect(r.hallazgo!.explicacion).toContain('código 7')
  })
  it('responde alguien desconocido: lo dice y no elige', async () => {
    const { hallazgo } = await buscar(con(99).abridor(), { perfiles: [a, b] })
    expect(hallazgo).toMatchObject({ perfil: null, id: 1 })
    expect(hallazgo!.explicacion).toContain('no lo conozco')
  })
  it('un empate no elige a nadie', async () => {
    const { hallazgo } = await buscar(con(7).abridor(), { perfiles: [a, perfilPrueba({ id: 'gemelo', marca: 'Otra' })] })
    expect(hallazgo!.perfil).toBeNull()
    expect(hallazgo!.explicacion).toContain('Empate')
  })
  it('un empate dentro de la misma marca elige y lo avisa', async () => {
    const { hallazgo } = await buscar(con(7).abridor(), { perfiles: [a, perfilPrueba({ id: 'gemelo', familia: 'Q' })] })
    expect(hallazgo).toMatchObject({ perfil: { id: 'prueba' } })
    expect(hallazgo!.explicacion).toContain('familia dudosa')
  })
  it('nadie: null, y el barrido largo encuentra lo raro', async () => {
    expect((await buscar(con(7, { id: 77 }).abridor(), { perfiles: [a], esperaMs: 40 })).hallazgo).toBeNull()
    const raro = con(7, { id: 7, ajustes: { baudios: 4800, paridad: 'E', bitsParada: 1 } })
    const r = await buscar(raro.abridor(), { perfiles: [a], exhaustiva: true, esperaMs: 40, baudios: [9600, 4800], ids: [1, 7] })
    expect(r.hallazgo).toMatchObject({ id: 7, ajustes: { baudios: 4800, paridad: 'E' }, perfil: { id: 'prueba' } })
  }, 20_000)
  it('prueba primero donde contestó la última vez', async () => {
    const r = await buscar(con(8, { id: 5, ajustes: { baudios: 19200, paridad: 'N', bitsParada: 1 } }).abridor(), {
      perfiles: [a, b], conocida: { ajustes: { baudios: 19200, paridad: 'N', bitsParada: 1 }, id: 5, dialecto: 'rtu' },
    })
    expect(r).toMatchObject({ probadas: 1, hallazgo: { id: 5 } })
  })
})

describe('avisos: el sentido sale del perfil, no del texto', () => {
  const codigo = (clave: string, x: object = {}) => reg(clave, 0, x)
  it('por bit y por código llevan clase, asunto y registro', () => {
    const bits = reg('falla.1', 0, { tipo: 'bits', bits: { 0: { codigo: 'F35', texto: 'Sin red', gravedad: 'aviso', clase: 'red', asunto: 'apagon' } } })
    expect(avisosDe(bits, [1])).toMatchObject([{ clase: 'red', asunto: 'apagon', registro: 'falla.1' }])
    const r = codigo('falla.codigo', { enums: { 7: 'Voltaje fuera', 8: 'Ventilador', 9: 'Sin falla' }, porCodigo: { 7: { clase: 'red', asunto: 'voltaje_calle' } } })
    expect(avisosDe(r, [7])).toMatchObject([{ clase: 'red', asunto: 'voltaje_calle', gravedad: 'aviso' }])
    expect(avisosDe(r, [8])).toMatchObject([{ clase: 'equipo', asunto: 'otro', gravedad: 'critica' }])
  })
  it('lo sin documentar de la batería es de la batería', () => {
    expect(avisosDe(codigo('alarma.bms.proteccion', { tipo: 'bits' }), [0]).length).toBe(0)
    expect(avisosDe(codigo('alarma.bms.proteccion', { tipo: 'bits', bits: {} }), [1])).toMatchObject([{ clase: 'bateria', asunto: 'otro' }])
  })
  it('«sin alarma» es un cero, nunca un texto que parezca un aviso', () => {
    const r = codigo('alarma.bms.aviso', { enums: { 1: 'Celda alta' } })
    expect(decodificar(r, [0])).toEqual({ ok: true, valor: 0 })
    expect(decodificar(r, [1])).toEqual({ ok: true, valor: 'Celda alta' })
    expect(decodificar(codigo('falla.codigo', { enums: { 3: 'Sin falla' } }), [3])).toEqual({ ok: true, valor: 0 })
  })
})

describe('respaldo', () => {
  const registros = [reg('inversor.estado', 0, { enums: { 2: 'en_red' } }), reg('red.tension', 1, { escala: 0.1 })]
  it.each([[0, 'respaldo'], [1200, 'en_red']])('un «normal» con la calle a %i décimas de voltio es %s', async (w, estado) => {
    const { l } = await lector({ registros: { 4: { 0: 2, 1: w } } }, { registros })
    expect((await l.leer('rapida')).valores['inversor.estado']).toBe(estado)
  })
})
