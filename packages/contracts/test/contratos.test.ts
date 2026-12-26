import { describe, expect, it } from 'vitest'
import { claveValida, metricaDe, METRICAS, MsgOrden, Perfil, RUTAS } from '../src/index.ts'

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
