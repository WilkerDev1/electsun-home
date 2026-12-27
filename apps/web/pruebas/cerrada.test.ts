import { describe, expect, it } from 'vitest'
import { armaCerrada, enPalabras } from '../src/datos/cerrada.ts'
import { SIN_ITEM } from '../src/datos/flota.ts'
import type { Abierta } from '../src/datos/trabajos.ts'
import type { PasoV } from '../src/datos/visita.ts'
import { SIN_CAMPO } from '../src/fuentes/real/campo.ts'

const P: PasoV[] = [{ id: 'protecciones', titulo: 'Protecciones y tierra', aplicaA: ['hibrido'], campos: [
  { id: 'tierra_ok', tipo: 'si_no', etiqueta: 'Tierra conectada', siFalla: ['hallazgo'], fallaCon: ['no'] },
  { id: 'string_aislamiento', tipo: 'numero', etiqueta: 'Aislamiento', unidad: 'MΩ' },
  { id: 'trabajo_notas', tipo: 'texto', etiqueta: 'Otros trabajos' },
] }]
const hallazgo = (q: Record<string, unknown>) => ({ severidad: 'media', descripcion: '', estado: 'abierto', fotos: [], queda: null, campo: null, tipo: 'averia', ...q })
/** Lo que la API manda de una visita cerrada; al cliente le llega sin `cierre` ni las notas. */
const visita = (mas: Record<string, unknown> = {}, hallazgos: unknown[] = []) => ({ v: { id: 'v1', sistemaId: 's1', sistema: 'Casa Demo', tipo: 'correctiva', estado: 'cerrada', tecnico: 'Rafael Demo', dia: '2026-12-20', programada: '2026-12-20T13:00:00Z', resumen: null, proxima: null, llevar: null, cambios: [], fotos: [], respuestas: { tierra_ok: false, string_aislamiento: { noMedido: 'No era seguro' } }, hallazgos, ...mas }, x: SIN_ITEM, P, c: { tipo: 'hibrido', string: [], bateria: [] }, aplazado: null, titulo: 'Visita', strings: [], equipos: [] }) as unknown as Abierta

describe('una visita ya cerrada', () => {
  it('dice lo contestado en palabras, y lo que no se contestó no lo inventa', () => {
    const d = armaCerrada(visita(), SIN_CAMPO, null)
    expect(d.medido[0]!.datos).toEqual([
      { k: 'tierra_ok', t: 'Tierra conectada', v: 'No', mal: true, nota: null },
      { k: 'string_aislamiento', t: 'Aislamiento', v: 'No se midió: no era seguro', mal: false, nota: null },
    ])
    expect(enPalabras(P[0]!.campos[2]!, undefined)).toBeNull()
    expect([d.informe.firma, d.informe.proxima, d.informe.apagado, d.dicho.length, d.fotos.length]).toEqual([undefined, null, null, 0, 0])
  })
  it('lo descartado no sale en el informe ni se recomienda, y la oficina ve por qué', () => {
    const d = armaCerrada(visita({}, [hallazgo({ id: 'h1', titulo: 'Borne flojo' }), hallazgo({ id: 'h2', titulo: 'Cable pelado', estado: 'descartado', motivoDescarte: 'Era otro cable' }), hallazgo({ id: 'h3', titulo: 'Extractor', tipo: 'mejora', estado: 'descartado', motivoDescarte: 'Ya hay uno' })]),
      { ...SIN_CAMPO, propuestas: { p1: { tipo: 'mejora', que: 'Extractor', n: 1, por: '' } } }, null)
    expect(d.informe.averias.map((h) => h.titulo)).toEqual(['Borne flojo'])
    expect([d.informe.pendientes, d.informe.propuestas]).toEqual([1, []])
    expect(d.descartadas.map((q) => `${q.t}: ${q.porque}`)).toEqual(['Cable pelado: Era otro cable', 'Extractor: Ya hay uno'])
  })
  it('dice qué quedó sin resolver, con el porqué que anotó el técnico, y si nadie lo marcó', () => {
    const d = armaCerrada(visita({ cierre: { dicho: false, quien: null, cuando: '2026-12-20T15:00:00Z', nota: null, resueltos: [], pendientes: [{ id: 'm1', texto: 'No carga' }] } }), { ...SIN_CAMPO, notas: { 'sin:m1': ' Falta la pieza', tablero: 'Volver con un breaker' } }, null)
    expect(d.dicho).toEqual([{ dicho: false, quien: null, nota: null, resueltos: [], pendientes: [{ t: 'No carga', porque: 'Falta la pieza' }] }])
    expect(d.notas.map((n) => n.texto)).toEqual(['Volver con un breaker'])
  })
  it('las piezas sin nombre no se pierden', () => expect(armaCerrada(visita(), { ...SIN_CAMPO, piezas: { mc4: 4, breaker: 1 } }, null).informe.piezas).toEqual(expect.arrayContaining([{ t: 'Conector MC4', n: 4 }, { t: 'Breaker', n: 1 }])))
})
