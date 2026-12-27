/** Un Link que lee varios inversores en el mismo cable (API 19d): `linkId` se repite y la fila es `linkId` + `idModbus`. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { escanea, escaneoDe } from '../src/datos/app.ts'
import { linksDe } from '../src/datos/ficha.ts'
import { itemDe } from '../src/datos/negocio.ts'
import { marchaDe } from '../src/datos/vinculo.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, parar, poner, ponerAhora, publicar } from '../src/fuentes/real/tienda.ts'

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const FLOTA = Api.Flota.parse(lee('admin-flota')), FICHA = Api.FichaSistema.parse(lee('naco-ficha')), ID = FICHA.sistema.id, INV = FICHA.sistema.equipos.find((e) => e.tipo === 'inversor')!
const LINK = 'EL-AB12-CD34', OTRO_INV = '00000000-0000-4000-8000-000000000101'
type Uno = NonNullable<NonNullable<Api.FichaSistema['sistema']['monitoreo']>['links']>[number]
const fila = (idModbus: number, inversorId: string | null, mas: Partial<Uno> = {}): Uno => ({ linkId: LINK, idModbus, inversorId, enLinea: true, ultimaLectura: '2026-12-26T16:30:00.000Z', inversorDetectado: 'SNA 6000', ...mas })

// El número de cada escaneo no se repite entre pruebas: lo pedido se recuerda mientras viva la app.
let n = 0
const escaneo = (k: number) => `00000000-0000-4000-8000-0000000002${String(k).padStart(2, '0')}`
function monta(links: Uno[]) {
  const pidio: [string, unknown][] = []
  arrancar({ pedir: (r: string, p: unknown) => { if (r !== 'escanear') return new Promise(() => {}); pidio.push([r, p]); return Promise.resolve({ id: escaneo(++n) }) }, escuchar: () => () => {} } as unknown as Fuente, { id: 'a', nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' })
  ponerAhora(Date.parse(FICHA.ts)); poner('flota', {}, FLOTA)
  poner('fichaSistema', { id: ID }, Api.FichaSistema.parse({ ...FICHA, sistema: { ...FICHA.sistema, monitoreo: { ...FICHA.sistema.monitoreo!, linkId: LINK, links }, equipos: [...FICHA.sistema.equipos.filter((e) => e.tipo !== 'inversor'), INV, { ...INV, id: OTRO_INV }] } }))
  publicar()
  return { x: itemDe(ID), pidio }
}
afterEach(() => parar())

describe('varios inversores en un cable', () => {
  it('cada fila tiene su clave y su dirección, en el orden de los inversores', () => {
    const L = linksDe(monta([fila(2, OTRO_INV), fila(1, INV.id)]).x)
    expect(L.map((q) => [q.nombre, q.id, q.clave, q.idModbus, q.dudoso])).toEqual([['Inversor 1', LINK, `${LINK}/1`, 1, false], ['Inversor 2', LINK, `${LINK}/2`, 2, false]])
  })
  it('escanear manda la dirección de la fila elegida', async () => {
    const { x, pidio } = monta([fila(1, INV.id), fila(2, OTRO_INV)])
    expect(await escanea(x, linksDe(x)[1])).toBeNull()
    expect(pidio).toEqual([['escanear', { id: ID, consulta: { link: LINK, idModbus: 2 } }]])
  })
  it('sin saber de quién son, una fila no enseña el escaneo de otra', async () => {
    // Otro Link: lo pedido en la prueba anterior se sigue recordando.
    const OTRO = 'EL-ZZ99-YY88', { x } = monta([fila(1, null, { linkId: OTRO }), fila(2, null, { linkId: OTRO })]), [a, b] = linksDe(x)
    expect([a!.dudoso, b!.dudoso]).toEqual([true, true])
    await escanea(x, a)
    poner('escaneos', { id: ID }, [{ id: escaneo(n), sistemaId: ID, inversorId: null, estado: 'listo', pedido: '2026-12-26T12:00:00Z', duracionMs: 1, error: null, secciones: [{ titulo: 'Ajustes', filas: [{ clave: 'config.modo', etiqueta: 'Modo', valor: 'SBU', nivel: 'normal' }] }], deducido: [] }] as never); publicar()
    expect(escaneoDe(x, a).total).toBe(1); expect(escaneoDe(x, b)).toMatchObject({ total: 0, cuando: null, va: false })
  })
  it('lo recién vinculado no está completo hasta que contestan todos', () => {
    monta([fila(1, INV.id), fila(2, OTRO_INV, { ultimaLectura: null, inversorDetectado: null })])
    expect(marchaDe(ID, LINK)).toMatchObject({ detectado: '1 de 2', detectados: false, lectura: '1 de 2', leidos: false, enLinea: true })
    parar(); monta([fila(1, INV.id), fila(2, OTRO_INV)])
    const m = marchaDe(ID, LINK); expect(m).toMatchObject({ detectado: '2 × SNA 6000', detectados: true, leidos: true }); expect(m.lectura).toMatch(/12:30/)
  })
})
