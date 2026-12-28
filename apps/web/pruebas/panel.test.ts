/** Personalizar: lo que se guarda desde cualquier vista no pierde las tarjetas que hoy no salen, y las cuentas de la página. */
import { compone, pon, quita, recoge, type Cambios, type Hay, type Vista } from '@electsun/vistas'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Editor, Fuente } from '../src/panel/useEditor.ts'

type Funcion = 'cobros' | 'cotizaciones' | 'hoja' | 'planes'
let fuera: Funcion[] = []
vi.mock('../src/datos/funciones.ts', () => ({ apagadas: () => fuera }))
const { useEditor, FLOTA_HAY, PAPEL } = await import('../src/panel/useEditor.ts')
const { empuje, enFilas, enTramos, porColumnas, puestoEn } = await import('../src/panel/filas.ts')
const { corre } = await import('../src/panel/llevar.ts')
const { valorFinal } = await import('../src/graficas/ventana.ts')
const { cambiaG, cuadra, enfrenta, nombreSolo } = await import('../src/graficas/propia.ts')
beforeEach(() => { fuera = []; vi.stubGlobal('location', { search: '' }) })

const CASA: Hay = { dias: 200, clima: true, bateria: true, calle: true, link: true, tarifa: true, plan: true, visita: true, papeles: 3 }
/** La vista tal como la tiene quien la edita. `mio` cambia con cada gesto, igual que en la app. */
function abre(vista: Vista, hay: Hay, mio: Cambios = {}, mas: { forma?: 'movil' | 'ancho'; tiene?: (t: string) => boolean; oficina?: boolean } = {}) {
  const q = { mio, guardados: [] as Cambios[] }, forma = mas.forma ?? 'movil', personal = PAPEL[vista] === 'cliente' ? 'mio' : 'todos'
  const E = (): Editor => {
    let e: Editor | null = null
    const fuente: Fuente = { capas: { [mas.oficina ? 'sistema' : personal]: q.mio }, disponibles: undefined, mio: q.mio, rechazo: null, guarda: (c) => { q.mio = c; q.guardados.push(c) }, original: () => { const a = q.mio; q.mio = {}; return () => { q.mio = a } }, ...(mas.oficina && { oficina: true }) }
    renderToString(createElement(() => { e = useEditor({ vista, forma, hay, fuente, tiene: mas.tiene ?? (() => true) }); return null })); return e!
  }
  const ve = (h = hay, apagadas: Funcion[] = []) => compone({ vista, forma, papel: PAPEL[vista], hay: h, capas: { [mas.oficina ? 'sistema' : personal]: q.mio }, disponibles: undefined, apagadas }).cartas.map((c) => c.id)
  return { q, E, ve, ids: () => E().cartas.map((c) => c.id) }
}

describe('lo que hoy no sale no se pierde', () => {
  it('inicio de la oficina con funciones apagadas: mover otra deja las escondidas en su sitio', () => {
    const v = abre('inicio-admin', FLOTA_HAY), todas = v.ve(); fuera = ['cobros', 'cotizaciones', 'planes']
    const V = v.ids(); for (const id of ['cotizado', 'cobros', 'contratos']) expect(V).not.toContain(id)
    v.E().mueve('actividad', 0); const luego = v.ve()
    expect(luego[0] === 'actividad' || luego[1] === 'actividad').toBe(true)
    expect([...luego].sort()).toEqual([...todas].sort())
    // Las que no se tocaron siguen en el orden que tenían, con las escondidas entre ellas.
    expect(luego.filter((x) => x !== 'actividad')).toEqual(todas.filter((x) => x !== 'actividad'))
  })
  it('en el tablero de la computadora vuelve con su talla', () => {
    const v = abre('inicio-admin', FLOTA_HAY, {}, { forma: 'ancho' }); v.E().ponOrden(v.E().cartas.map((c) => ({ id: c.id, t: c.id === 'cobros' ? 2 : c.t })))
    fuera = ['cobros']; v.E().ponOrden([...v.E().cartas].reverse().map((c) => ({ id: c.id, t: c.t }))); fuera = []
    expect(v.E().cartas.find((c) => c.id === 'cobros')?.t).toBe(2)
  })
  it('la quitada a mano sigue quitada, y la recogida, recogida', () => {
    const v = abre('inicio-admin', FLOTA_HAY); v.E().quitar('cotizado'); v.E().recoger('cobros', true); fuera = ['cotizaciones', 'cobros']
    v.E().mueve('vence', 0); v.E().arriba('actividad'); v.E().anadir('mapa'); fuera = []
    expect(v.ids()).not.toContain('cotizado'); expect(v.E().cartas.find((c) => c.id === 'cobros')?.recogida).toBe(true)
  })
  it('ficha: mover en un sistema sin batería ni lecturas no quita lo del que sí las tiene', () => {
    const x = abre('sistema-tecnico', FLOTA_HAY); x.E().anadir('autonomia', 3); x.E().quitar('vatios'); const antes = x.ve()
    const y = abre('sistema-tecnico', { ...FLOTA_HAY, bateria: false }, x.q.mio); expect(y.ids()).not.toContain('autonomia'); y.E().mueve('historial', 2)
    x.q.mio = y.q.mio; const luego = x.ve(); expect(luego).toContain('autonomia'); expect(luego).not.toContain('vatios'); expect([...luego].sort()).toEqual([...antes].sort())
    expect(luego.filter((q) => q !== 'historial')).toEqual(antes.filter((q) => q !== 'historial'))
  })
  it('ficha: lo que la computadora no pinta aparte no pierde su sitio en el teléfono', () => {
    const v = abre('sistema-admin', FLOTA_HAY, {}, { tiene: (t) => t !== 'diagnostico' }); v.E().mueve('equipos', 2); expect(v.ve().slice(0, 2)).toEqual(['diagrama', 'diagnostico'])
  })
  it('lo del cliente: igual al quitar, añadir y volver atrás', () => {
    const sin = { ...CASA, calle: false, bateria: false }, v = abre('energia-cliente', CASA); v.E().anadir('cortes', 1); v.E().anadir('autonomia', 1); const antes = v.ve()
    const w = abre('energia-cliente', sin, v.q.mio), id = w.E().anadir('grafica', 0, 0); expect(id).toMatch(/^grafica:/); w.E().quitar('picos'); w.E().mueve('historico', 0)
    v.q.mio = w.q.mio; expect([...v.ve()].sort()).toEqual([...antes.filter((q) => q !== 'picos'), id].sort())
  })
  it('lo que ajusta la oficina tampoco, y no apunta nada como visto', () => {
    const v = abre('inicio-cliente', { ...CASA, bateria: false }, pon({}, 'autonomia'), { oficina: true }); v.E().mueve('semana', 0); expect(v.ve(CASA)).toContain('autonomia'); expect(v.q.mio.conocidas).toBeUndefined()
  })
  it('las funciones del paquete no tocan a las demás', () => { const c = recoge(quita(pon({}, 'cortes'), 'picos'), 'mes', true); expect(JSON.stringify(c)).toMatch(/cortes/); expect(JSON.stringify(c)).toMatch(/picos/) })
})

describe('cuentas de la página', () => {
  it('las filas llenan las doce columnas y ninguna pasa por delante de otra', () => {
    expect([...enFilas([{ id: 'a', w: 4 }, { id: 'b', w: 4 }, { id: 'c', w: 12 }, { id: 'd', w: 7 }, { id: 'e', w: 5 }])]).toEqual([['a', 6], ['b', 6], ['c', 12], ['d', 7], ['e', 5]])
    for (let n = 0; n < 200; n++) { const L = Array.from({ length: 1 + (n % 9) }, (_, i) => ({ id: `${i}`, w: 1 + ((n * 7 + i * 5) % 12) })), W = enFilas(L); let s = 0; for (const q of L) { s += W.get(q.id)!; if (s === 12) s = 0; expect(s).toBeLessThan(12) } expect(s).toBe(0) }
  })
  it('lo seguido que está igual va junto', () => expect(enTramos([1, 2, 12, 13, 3], (x) => x > 9)).toEqual([{ recogidas: false, de: [1, 2] }, { recogidas: true, de: [12, 13] }, { recogidas: false, de: [3] }]))
  it('dónde cae la que se lleva: nunca encima de lo que no se mueve ni fuera', () => { expect(puestoEn(10, 260, 300, 100, 1, 6)).toBe(2); expect(puestoEn(500, 130, 300, 100, 2, 6)).toBe(3); expect(puestoEn(10, -50, 300, 100, 1, 6, 2)).toBe(2); expect(puestoEn(10, 9000, 300, 100, 1, 6)).toBe(5) })
  it('en la raya entre dos puestos se queda donde está, y pasada la raya cambia', () => {
    // Fichas de 100: la raya entre la 2 y la 3 está en 300. Con el pulso del dedo no cambia; doce más allá, sí.
    for (const y of [292, 300, 311]) expect(puestoEn(10, y, 300, 100, 1, 6, 0, 2)).toBe(2)
    expect(puestoEn(10, 313, 300, 100, 1, 6, 0, 2)).toBe(3); for (const y of [308, 300, 289]) expect(puestoEn(10, y, 300, 100, 1, 6, 0, 3)).toBe(3)
    expect(puestoEn(10, 287, 300, 100, 1, 6, 0, 3)).toBe(2)
    // En dos columnas, también de lado.
    expect(puestoEn(330, 50, 300, 100, 2, 6, 0, 0)).toBe(0); expect(puestoEn(340, 50, 300, 100, 2, 6, 0, 0)).toBe(1)
  })
  it('corre igual de rápido a 60 que a 120 cuadros por segundo', () => {
    const en = (hz: number) => { let px = 0, resto = 0; for (let i = 0; i < hz; i++) { const q = corre(7, 1000 / hz, resto); px += q.px; resto = q.resto } return px }
    expect(Math.abs(en(60) - en(120))).toBeLessThanOrEqual(1); expect(corre(18, 5000).px).toBeLessThan(60)
  })
  it('la página corre solo junto a los bordes, y más cuanto más cerca', () => { expect(empuje(400, 60, 800)).toBe(0); expect(empuje(70, 60, 800)).toBeLessThan(empuje(120, 60, 800)); expect(empuje(120, 60, 800)).toBeLessThan(0); expect(empuje(790, 60, 800)).toBeGreaterThan(0); expect(empuje(9000, 60, 800)).toBe(18) })
  it('en tableta cada una va a la columna más corta, y las anchas solas', () => {
    expect(porColumnas([{ id: 'a', w: 6, alto: 500 }, { id: 'b', w: 6, alto: 200 }, { id: 'c', w: 6, alto: 200 }, { id: 'd', w: 12, alto: 300 }, { id: 'e', w: 6, alto: 100 }])).toEqual([{ a: ['a'], b: ['b', 'c'] }, { ancha: 'd' }, { ancha: 'e' }])
  })
})

describe('gráfica propia', () => {
  const kwh = (k: string) => k.endsWith('energia') || k === 'pv.potencia', base = { medidas: ['pv.potencia', 'bateria.soc'], periodo: 'dia', forma: 'area' } as const
  it('ninguna combinación se queda sin poderse dibujar', () => {
    for (const periodo of ['dia', 'semana', 'mes', 'anio'] as const) for (const forma of ['linea', 'area', 'barras'] as const) for (const medidas of [['pv.potencia'], ['bateria.soc'], ['pv.potencia', 'bateria.soc']]) {
      const c = cuadra({ medidas, periodo, forma }, kwh); expect(c.medidas.length).toBeGreaterThan(0); if (c.forma === 'barras') { expect(c.periodo).not.toBe('dia'); expect(c.medidas.every(kwh)).toBe(true) } if (c.periodo === 'anio') expect(c.forma).toBe('barras')
    }
  })
  it('lo que se acaba de pedir se respeta y lo demás lo sigue', () => { expect(cambiaG({ ...base, medidas: ['pv.potencia'] }, { forma: 'barras' }, kwh)).toMatchObject({ forma: 'barras', periodo: 'semana' }); expect(cambiaG({ medidas: ['pv.potencia'], periodo: 'anio', forma: 'barras' }, { forma: 'linea' }, kwh)).toMatchObject({ forma: 'linea', periodo: 'mes' }) })
  it('en el título cada medida se lee como una sola cosa', () => {
    const n = (nombre: string, grupo = 'Batería') => nombreSolo({ nombre, grupo })
    expect([n('Batería, potencia'), n('String 1, corriente', 'Paneles'), n('Carga'), n('Temperatura', 'Inversor'), n('Paneles', 'Paneles')]).toEqual(['Potencia de la batería', 'Corriente del string 1', 'Carga de la batería', 'Temperatura del inversor', 'Paneles'])
  })
  it('en reposo se dice lo último leído, y no algo de hace días como si fuera de ahora', () => {
    const f = (v: (number | null)[]) => ({ desde: 0, paso: 1, v })
    expect([valorFinal(f([1, 2, null]), 2.5), valorFinal(f([1, 2, 4]), 2), valorFinal(f([7, ...Array<null>(30).fill(null)]), 30)]).toEqual([2, 4, null])
  })
  it('dos meses se comparan solo con los días leídos enteros en los dos', () => {
    const d = (sol: number | null, faltan = 0) => ({ sol, casa: null, comprado: null, vendido: null, faltan, calculada: false }) as never
    expect(enfrenta([d(10), d(null), d(5), d(9)], [d(8), d(7), d(4, 1), d(9)], 3, ['sol', 'casa'])).toMatchObject([{ k: 'sol', este: 10, otro: 8, dias: 1 }])
  })
})
