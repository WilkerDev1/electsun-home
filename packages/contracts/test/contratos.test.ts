import { describe, expect, it } from 'vitest'
import { claveValida, importesDe, metricaDe, METRICAS, MsgOrden, Perfil, RUTAS } from '../src/index.ts'
import { campos, type Contexto, faltantes, PLANTILLA, sugeridos, visible } from '../src/visita.ts'

const base = {
  esquema: 1, id: 'prueba', version: '0.1.0', marca: 'X', familia: 'X', modelos: ['X'], tipoSistema: 'hibrido', estado: 'documentado',
  comunicacion: { baudios: [9600], ids: [1], funciones: [4], maxRegistros: 40, pausaMs: 100, esperaMs: 500 },
  identificacion: { umbral: 1, pruebas: [{ funcion: 4, direccion: 0, cantidad: 1, regla: { tipo: 'responde' }, puntos: 1, descripcion: 'x' }] },
}
const reg = (extra: object) => ({ clave: 'bateria.soc', funcion: 4, direccion: 5, tipo: 'u16', descripcion: 'x', fuentes: ['x'], confianza: 'una', ...extra })

describe('métricas', () => {
  it('no repite claves', () => expect(new Set(METRICAS.map((m) => m.clave)).size).toBe(METRICAS.length))
  it('resuelve los números de string', () => {
    expect(metricaDe('pv.3.tension')?.clave).toBe('pv.*.tension')
    expect(claveValida('pv.x.tension')).toBe(false)
    expect(claveValida('falla.E001')).toBe(true)
  })
})

describe('perfil', () => {
  it('acepta uno correcto', () => expect(Perfil.safeParse({ ...base, registros: [reg({})] }).success).toBe(true))
  it('rechaza funciones de escritura', () => {
    for (const f of [5, 6, 15, 16, 22, 23]) expect(Perfil.safeParse({ ...base, registros: [reg({ funcion: f })] }).success).toBe(false)
  })
  it('rechaza claves repetidas o inventadas y anchos imposibles', () => {
    expect(Perfil.safeParse({ ...base, registros: [reg({}), reg({})] }).success).toBe(false)
    expect(Perfil.safeParse({ ...base, registros: [reg({ clave: 'inventada' })] }).success).toBe(false)
    expect(Perfil.safeParse({ ...base, registros: [reg({ tipo: 'u32le' })] }).success).toBe(false)
  })
})

describe('mensajes y rutas', () => {
  it('no existe ninguna orden de escritura', () => {
    const permitidas = ['identificar', 'escaneo_profundo', 'ritmo']
    expect(MsgOrden.options.map((o) => o.shape.orden.value).sort()).toEqual([...permitidas].sort())
  })
  it('los técnicos no llegan a los precios', () => {
    for (const r of [RUTAS.cotizaciones, RUTAS.facturas, RUTAS.responderCotizacion]) expect(r.roles).not.toContain('tecnico')
  })
  it('no repite método y ruta', () => {
    const rutas = Object.values(RUTAS).map((r) => `${r.metodo} ${r.ruta}`)
    expect(new Set(rutas).size).toBe(rutas.length)
  })
})

describe('visita', () => {
  const c: Contexto = { tipo: 'hibrido', string: [{ id: 's1', nombre: 'String 1' }, { id: 's2', nombre: 'String 2' }], bateria: [{ id: 'b1', nombre: 'Batería 1' }] }
  it('repite los campos por string y batería, y solo pide los pasos del tipo de sistema', () => {
    const claves = campos(PLANTILLA, c).map((h) => h.clave)
    expect(claves).toContain('string_corriente#s2')
    expect(claves).toContain('soc#b1')
    expect(campos(PLANTILLA, { ...c, tipo: 'inyeccion' }).some((h) => h.paso.id === 'bateria')).toBe(false)
  })
  it('una respuesta mala sugiere el hallazgo que dice la plantilla, no el código', () => {
    const s = sugeridos(PLANTILLA, c, { tierra_ok: false, sombras: 'vegetacion' })
    expect(s.find((x) => x.campo === 'tierra_ok')).toMatchObject({ tipo: 'averia', severidad: 'alta' })
    for (const p of PLANTILLA.pasos) for (const f of p.campos) if (f.siFalla.includes('hallazgo')) {
      expect(f.hallazgo?.titulo, f.id).toBeTruthy()
      expect(f.hallazgo!.titulo, f.id).not.toBe(f.etiqueta)
    }
  })
  it('el hallazgo cuenta lo que pasa, no repite la pregunta', () => {
    const s = sugeridos(PLANTILLA, c, { cables_ok: false, 'string_aislamiento#s2': 0.4, sombras: 'vegetacion' })
    expect(s.map((x) => x.titulo)).toEqual(['Hay sombras sobre los paneles', 'Cables o conectores en mal estado', 'Aislamiento bajo · String 2'])
    expect(s.map((x) => x.descripcion)).toEqual(['Paneles y estructura · Sombras: Vegetación', 'Visto en paneles y estructura.', expect.stringContaining('Aislamiento · String 2: 0.4 MΩ')])
    // Una visita vieja lleva su plantilla, sin títulos.
    const vieja = structuredClone(PLANTILLA)
    for (const p of vieja.pasos) for (const f of p.campos) delete f.hallazgo?.titulo
    expect(sugeridos(vieja, c, { cables_ok: false })[0]!.titulo).toBe('Cables y conectores bien: No')
  })
  it('un campo oculto por su condición no se enseña ni se reclama', () => {
    const p = { id: 'x', version: 1, titulo: 'x', pasos: [{ id: 'p', titulo: 'P', aplicaA: ['hibrido' as const], campos: [
      { id: 'danos', etiqueta: 'Daños', tipo: 'si_no' as const, obligatorio: true, siFalla: [] },
      { id: 'cuales', etiqueta: 'Cuáles', tipo: 'texto' as const, obligatorio: true, siFalla: [], siCampo: { campo: 'danos', valores: ['si'] } },
    ] }] }
    const cuales = campos(p, c)[1]!
    expect(visible(cuales, { danos: false })).toBe(false)
    expect(faltantes(p, c, { danos: false }, [])).toEqual([])
    expect(visible(cuales, { danos: true })).toBe(true)
    expect(faltantes(p, c, { danos: true }, []).map((f) => f.campo)).toEqual(['cuales'])
  })
})

describe('dinero', () => {
  const lineas = [{ cantidad: 3, precio: 33.33 }, { cantidad: 1, precio: 0.1 }]
  it('suma el ITBIS sobre el subtotal, al centavo', () => {
    expect(importesDe(lineas)).toEqual({ subtotal: 100.09, impuesto: 18.02, total: 118.11 })
  })
  it('lo cubierto no se cobra, pero se sabe cuánto valía', () => {
    expect(importesDe(lineas, true)).toEqual({ subtotal: 100.09, impuesto: 0, total: 0 })
  })
})
