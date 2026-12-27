/** Un Link que lee varios inversores en el mismo cable (API 19d): `linkId` se repite y la fila es `linkId` + `idModbus`. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { escanea, escaneoDe } from '../src/datos/app.ts'
import { linksDe } from '../src/datos/ficha.ts'
import { itemDe } from '../src/datos/negocio.ts'
import { porQueNoSeBorra, porQueNoSeDeshace, sePuedeBorrar, sePuedeDesdecir, type Cotizacion } from '../src/datos/negocio.ts'
import { asignaDirecciones, direccionesDe, marchaDe } from '../src/datos/vinculo.ts'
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
  arrancar({ pedir: (r: string, p: unknown) => { if (r !== 'escanear' && r !== 'decirCanales') return new Promise(() => {}); pidio.push([r, p]); if (r === 'decirCanales') return Promise.resolve(FICHA.sistema.monitoreo); return Promise.resolve({ id: escaneo(++n) }) }, escuchar: () => () => {} } as unknown as Fuente, { id: 'a', nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' })
  ponerAhora(Date.parse(FICHA.ts)); poner('flota', {}, FLOTA)
  poner('fichaSistema', { id: ID }, Api.FichaSistema.parse({ ...FICHA, sistema: { ...FICHA.sistema, monitoreo: { ...FICHA.sistema.monitoreo!, linkId: LINK, links }, equipos: [...FICHA.sistema.equipos.filter((e) => e.tipo !== 'inversor'), INV, { ...INV, id: OTRO_INV }] } }))
  publicar()
  return { x: itemDe(ID), pidio }
}
afterEach(() => parar())

describe('varios inversores en un cable', () => {
  it('cada fila tiene su clave y su dirección, en el orden de los inversores', () => {
    const L = linksDe(monta([fila(2, OTRO_INV), fila(1, INV.id)]).x)
    expect(L.map((q) => [q.nombre, q.id, q.clave, q.idModbus])).toEqual([['Inversor 1', LINK, `${LINK}/1`, 1], ['Inversor 2', LINK, `${LINK}/2`, 2]])
  })
  it('escanear manda la dirección de la fila elegida', async () => {
    const { x, pidio } = monta([fila(1, INV.id), fila(2, OTRO_INV)])
    expect(await escanea(x, linksDe(x)[1])).toBeNull()
    expect(pidio).toEqual([['escanear', { id: ID, consulta: { link: LINK, idModbus: 2 } }]])
  })
  it('cada fila enseña los escaneos de su inversor o, sin saber cuál es, los de su dirección', () => {
    const e = (k: number, inversorId: string | null, idModbus: number | null | undefined, n: number) => ({ id: escaneo(k), sistemaId: ID, inversorId, ...(idModbus !== undefined && { idModbus }), estado: 'listo', pedido: '2026-12-26T12:00:00Z', duracionMs: 1, error: null, secciones: [{ titulo: 'Ajustes', filas: Array.from({ length: n }, (_, i) => ({ clave: `config.c${i}`, etiqueta: 'C', valor: '1', nivel: 'normal' })) }], deducido: [] })
    const { x } = monta([fila(1, INV.id), fila(2, null), fila(3, null)]), [a, b, c] = linksDe(x)
    // El primero es de antes: sin dirección.
    poner('escaneos', { id: ID }, [e(91, null, 2, 2), e(92, INV.id, undefined, 1)] as never); publicar()
    expect([a, b, c].map((q) => escaneoDe(x, q).total)).toEqual([1, 2, 0])
  })
  it('lo recién vinculado no está completo hasta que contestan todos', () => {
    monta([fila(1, INV.id), fila(2, OTRO_INV, { ultimaLectura: null, inversorDetectado: null })])
    expect(marchaDe(ID, LINK)).toMatchObject({ detectado: '1 de 2', detectados: false, lectura: '1 de 2', leidos: false, enLinea: true })
    parar(); monta([fila(1, INV.id), fila(2, OTRO_INV)])
    const m = marchaDe(ID, LINK); expect(m).toMatchObject({ detectado: '2 × SNA 6000', detectados: true, leidos: true }); expect(m.lectura).toMatch(/12:30/)
  })
})

describe('decir qué inversor es cada dirección', () => {
  it('las direcciones salen en orden, con lo que se sabe', () => { monta([fila(2, null, { inversorDetectado: null }), fila(1, INV.id)]); expect(direccionesDe(ID, LINK)).toEqual([{ idModbus: 1, inversorId: INV.id, detectado: 'SNA 6000' }, { idModbus: 2, inversorId: null, detectado: null }]) })
  it('va la lista entera, con su Link', async () => {
    const { pidio } = monta([fila(1, INV.id), fila(2, null)]), canales = [{ idModbus: 1, inversorId: OTRO_INV }, { idModbus: 2, inversorId: INV.id }]
    expect(await asignaDirecciones(ID, LINK, canales)).toBeNull()
    expect(pidio).toEqual([['decirCanales', { id: ID, consulta: { link: LINK }, entrada: { canales } }]])
  })
})

describe('lo que no se puede con una cotización se sabe antes', () => {
  const c = (mas: Partial<Cotizacion>) => ({ id: 'q', estado: 'borrador', ...mas }) as Cotizacion, anotada = () => ({ quien: 'Persona', dia: 0, via: null, ms: Date.parse(FICHA.ts) - 3600_000 })
  it('un borrador que ya salió no se borra', () => { expect(sePuedeBorrar(c({}))).toBe(true); expect(porQueNoSeBorra(c({ salio: false }))).toBeNull(); expect(sePuedeBorrar(c({ salio: true }))).toBe(false); expect(porQueNoSeBorra(c({ salio: true }))).toContain('se queda guardada') })
  it('la respuesta se deshace o se dice por qué no', () => {
    monta([])
    expect(sePuedeDesdecir(c({ estado: 'aceptada', anotada: anotada(), noSeDeshace: null }))).toBe(true)
    const no = c({ estado: 'aceptada', anotada: anotada(), noSeDeshace: 'ya_cobrado' }); expect(sePuedeDesdecir(no)).toBe(false); expect(porQueNoSeDeshace(no)).toContain('ya está pagado')
    // Pasadas las 24 h con la pantalla abierta, aunque la lista aún dijera que sí.
    expect(porQueNoSeDeshace(c({ anotada: { ...anotada(), ms: Date.parse(FICHA.ts) - 90_000_000 }, noSeDeshace: null }))).toContain('24 horas')
    // La que contestó el cliente no se deshace desde aquí, y no hay nada que explicar.
    expect([sePuedeDesdecir(c({ estado: 'aceptada' })), porQueNoSeDeshace(c({ estado: 'aceptada' }))]).toEqual([false, null])
  })
})
