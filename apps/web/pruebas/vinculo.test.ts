/** Vincular un Link: el código sale de la dirección y no queda escrito, va solo en el cuerpo, y lo que diga el servidor se dice. */
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Api } from '@electsun/contratos'
import { escribirLink, leerEnlace, tomaVinculo } from '../src/fuentes/real/vinculo.ts'

const tel = vi.hoisted(() => new Map<string, string>())
vi.stubGlobal('localStorage', { getItem: (k: string) => tel.get(k) ?? null, setItem: (k: string, v: string) => void tel.set(k, v), removeItem: (k: string) => void tel.delete(k), key: (i: number) => [...tel.keys()][i] ?? null, get length() { return tel.size } })
const LINK = 'EL-AB12-CD34', OTRO = 'EL-ZZ99-YY88', CODIGO = '000000', URL_QR = `https://app.example.com/vincular?l=${LINK}&c=${CODIGO}`

describe('el enlace del código', () => {
  const abre = (pathname: string, search: string, hash = '') => { const h: string[] = []; return { p: tomaVinculo({ pathname, search, hash }, { replaceState: (_: unknown, __: string, u?: string | URL | null) => void h.push(String(u)) }), h } }
  it('el código sale de la dirección al llegar', () => { expect(abre('/vincular', `?l=${LINK}&c=${CODIGO}`)).toEqual({ p: { linkId: LINK, codigo: CODIGO, por: 'qr' }, h: ['/'] }) })
  it('detrás de la almohadilla también vale, y sale igual de la dirección', () => {
    expect(abre('/vincular', `?l=${LINK}`, `#c=${CODIGO}`)).toEqual({ p: { linkId: LINK, codigo: CODIGO, por: 'qr' }, h: ['/'] })
    expect(leerEnlace(`https://app.example.com/vincular?l=${LINK}#c=${CODIGO}`)).toEqual({ linkId: LINK, codigo: CODIGO })
    expect(abre('/vincular', `?l=${LINK}`, '#c=12').p).toEqual({ linkId: LINK, por: 'qr' })
  })
  it('sin datos, o mal puestos, abre la hoja vacía y también limpia', () => { for (const s of ['', '?c=123456', '?l=cualquier-cosa&c=1']) expect(abre('/vincular/', s)).toEqual({ p: {}, h: ['/'] }) })
  it('un código que no son seis números no se toma', () => { expect(abre('/vincular', `?l=${LINK}&c=12ab56`).p).toEqual({ linkId: LINK, por: 'qr' }) })
  it('en otra página no toca nada', () => { expect(abre('/sistemas', `?l=${LINK}&c=${CODIGO}`)).toEqual({ p: null, h: [] }) })
  it('lee el QR entero o el identificador solo, y nada más', () => {
    expect(leerEnlace(URL_QR)).toEqual({ linkId: LINK, codigo: CODIGO }); expect(leerEnlace(' el-ab12-cd34 ')).toEqual({ linkId: LINK, codigo: null })
    for (const t of ['', 'https://example.com', '8411234567890', 'EL-AB12-CD345']) expect(leerEnlace(t)).toBeNull()
  })
  it('el identificador se arma al escribirlo', () => { expect(['e', 'el', 'ela', 'elab12c', 'el-ab12-cd34x', 'ab12cd34'].map(escribirLink)).toEqual(['E', 'EL', 'EL-A', 'EL-AB12-C', LINK, LINK]) })
})

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const FICHA = Api.FichaSistema.parse(lee('naco-ficha')), ID = FICHA.sistema.id, INV = FICHA.sistema.equipos.find((e) => e.tipo === 'inversor')!
const MONI = FICHA.sistema.monitoreo!
type Ficha = Api.FichaSistema
const con = (monitoreo: Ficha['sistema']['monitoreo'], inversores = 1): Ficha => ({ ...FICHA, sistema: { ...FICHA.sistema, monitoreo, equipos: [...FICHA.sistema.equipos.filter((e) => e.tipo !== 'inversor'), ...Array.from({ length: inversores }, (_, i) => ({ ...INV, id: i ? `00000000-0000-4000-8000-00000000010${i}` : INV.id }))] } })
async function prepara(rol: Api.Rol, ficha: Ficha, falla?: [estado: number, codigo: string, mensaje: string], alertas: Partial<Api.Alerta>[] = []) {
  vi.resetModules()
  const T = await import('../src/fuentes/real/tienda.ts'), V = await import('../src/datos/vinculo.ts'), { ErrorDatos } = await import('../src/fuentes/real/fuente.ts'), pidio: [string, unknown][] = []
  T.arrancar({ pedir: (r: string, p: unknown) => { if (r !== 'vincular' && r !== 'desvincular') return new Promise(() => {}); pidio.push([r, p]); return falla ? Promise.reject(new ErrorDatos(...falla)) : Promise.resolve(r === 'vincular' ? MONI : null) }, escuchar: () => () => {} } as never, { id: '00000000-0000-4000-8000-000000000001', nombre: 'Persona', correo: 'p@example.com', rol })
  T.poner('fichaSistema', { id: ID }, ficha); T.poner('alertas', { id: ID }, alertas as Api.Alerta[])
  return { V, pidio }
}
beforeEach(() => tel.clear())

describe('vincular', () => {
  it('el código va solo en el cuerpo y no queda en el aparato', async () => {
    const { V, pidio } = await prepara('tecnico', con(null))
    expect(await V.vincula(ID, { linkId: LINK, codigo: CODIGO, metodo: 'qr' })).toBeNull()
    expect(pidio).toEqual([['vincular', { id: ID, entrada: { linkId: LINK, codigo: CODIGO, metodo: 'qr' } }]]); expect(JSON.stringify([...tel])).not.toContain(CODIGO)
  })
  it('con el inversor elegido, lo dice', async () => { const { V, pidio } = await prepara('tecnico', con(null, 2)); await V.vincula(ID, { linkId: LINK, codigo: CODIGO, metodo: 'manual', inversor: INV.id }); expect((pidio[0]![1] as { entrada: object }).entrada).toMatchObject({ inversorId: INV.id }) })
  it('lo que contesta el servidor se dice tal cual, y sin señal no espera en ninguna cola', async () => {
    const ajeno = await prepara('tecnico', con(null), [409, 'ya_vinculado', 'Ese equipo ya está vinculado a otro sistema.'])
    expect(await ajeno.V.vincula(ID, { linkId: LINK, codigo: CODIGO, metodo: 'manual' })).toBe('Ese equipo ya está vinculado a otro sistema.')
    const sin = await prepara('tecnico', con(null), [0, 'sin_red', 'No llegó.'])
    expect(await sin.V.vincula(ID, { linkId: LINK, codigo: CODIGO, metodo: 'manual' })).toBe('Hace falta señal para esto.'); expect(sin.pidio).toHaveLength(1); expect(JSON.stringify([...tel])).not.toContain(CODIGO)
  })
  it('quitar dice cuál, y el cliente no puede', async () => {
    const t = await prepara('tecnico', con(MONI)); expect(await t.V.desvincula(ID, MONI.linkId)).toBeNull(); expect(t.pidio).toEqual([['desvincular', { id: ID, consulta: { link: MONI.linkId } }]]); expect(t.V.puedeQuitar()).toBe(true)
    expect((await prepara('cliente', con(MONI))).V.puedeQuitar()).toBe(false)
  })
})

describe('qué cabe en cada sistema', () => {
  const uno = { ...MONI, linkId: LINK, links: undefined, inversorId: undefined }
  it('sin Link cabe uno', async () => { expect((await prepara('tecnico', con(null))).V.destinoDe(ID)).toMatchObject({ falta: null, links: [], cabe: true }) })
  it('con un inversor y su Link, ya no', async () => { const d = (await prepara('tecnico', con(uno))).V.destinoDe(ID); expect(d.cabe).toBe(false); expect(d.inversores[0]!.link).toBe(LINK) })
  it('con dos inversores cabe otro, y el ocupado dice cuál lo lee', async () => {
    const d = (await prepara('tecnico', con({ ...uno, inversorId: INV.id }, 2))).V.destinoDe(ID)
    expect(d.cabe).toBe(true); expect(d.inversores.map((i) => [i.nombre, i.link])).toEqual([['Inversor 1', LINK], ['Inversor 2', null]])
  })
  it('con un Link por inversor no cabe ninguno más', async () => {
    const L = [LINK, OTRO].map((linkId, i) => ({ linkId, inversorId: i ? '00000000-0000-4000-8000-000000000101' : INV.id, enLinea: true, ultimaLectura: null, inversorDetectado: null }))
    expect((await prepara('tecnico', con({ ...uno, links: L }, 2))).V.destinoDe(ID).cabe).toBe(false)
  })
  it('sin la ficha no se supone nada', async () => { const { V } = await prepara('tecnico', con(null)); expect(V.destinoDe('00000000-0000-4000-8000-0000000000ff')).toMatchObject({ falta: 'cargando', cabe: false }) })
})

describe('después de vincular', () => {
  const uno = { ...MONI, linkId: LINK, links: undefined }
  it('mientras no llegue nada, ni inversor ni hora', async () => { expect((await prepara('tecnico', con({ ...uno, ultimaLectura: null, inversorDetectado: null }))).V.marchaDe(ID, LINK)).toMatchObject({ detectado: null, lectura: null, distinto: null }) })
  it('la primera lectura trae su hora y el inversor', async () => { const m = (await prepara('tecnico', con({ ...uno, ultimaLectura: '2026-12-26T16:30:00.000Z' }))).V.marchaDe(ID, LINK); expect(m.lectura).toMatch(/12:30/); expect(m.detectado).toBe(MONI.inversorDetectado) })
  it('de noche, con el inversor dormido, no promete un minuto', async () => { const f = con(uno), noche = { ...f, sistema: { ...f.sistema, situacion: { ...f.sistema.situacion, tono: 'descanso' as const } } }; expect((await prepara('tecnico', noche)).V.marchaDe(ID, LINK).duerme).toBe(true); expect((await prepara('tecnico', f)).V.marchaDe(ID, LINK).duerme).toBe(false) })
  it('si no es el de la ficha, se dice con las palabras del servidor', async () => {
    const a = { codigo: 'equipo.distinto', hasta: null, titulo: 'Detectamos un inversor distinto', tecnico: 'Contesta: A. En la ficha: B.' }
    expect((await prepara('tecnico', con(uno), undefined, [a])).V.marchaDe(ID, LINK).distinto).toBe(a.tecnico)
    expect((await prepara('cliente', con(uno), undefined, [{ ...a, tecnico: null }])).V.marchaDe(ID, LINK).distinto).toBe(a.titulo)
    expect((await prepara('tecnico', con(uno), undefined, [{ ...a, hasta: '2026-12-26T00:00:00.000Z' }])).V.marchaDe(ID, LINK).distinto).toBeNull()
  })
})

describe('llegar por el QR', () => {
  it('se conserva al entrar, se olvida al salir y no se escribe en ningún sitio', async () => {
    vi.resetModules()
    const historia: string[] = [], donde = { pathname: '/vincular', search: `?l=${LINK}&c=${CODIGO}`, hash: '' }
    vi.stubGlobal('location', donde); vi.stubGlobal('history', { replaceState: (_e: unknown, _t: string, u: string) => void historia.push(u) })
    vi.stubGlobal('fetch', async () => new Promise(() => {}))
    const E = await import('../src/fuentes/real/entrada.ts'), V = await import('../src/fuentes/real/vinculo.ts')
    expect(historia).toEqual(['/']); expect(V.leePedido()).toMatchObject({ linkId: LINK, codigo: CODIGO })
    await E.salir(); expect(V.leePedido()).toBeNull(); expect(JSON.stringify([...tel])).not.toContain(CODIGO)
    vi.unstubAllGlobals()
  })
})
