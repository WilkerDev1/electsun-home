/** Las alertas en la app: su color es el de su gravedad, se quitan de lo que se ve de un vistazo y vuelven, y llevan a su momento a la hora del sistema. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { claveMomento, diasConEventos, diasMarcados, eventosDe, tramoDe, fichaDeAlerta, horaEnFila, inicioHace, marcasDe, momentoDeClave, ocultarAlerta, relojS, type EventoL } from '../src/datos/alerta.ts'
import { casoDe, sabeSucesos, sucesosDe } from '../src/datos/ficha.ts'
import { fuenteFina } from '../src/datos/finas.ts'
import { FLOTA } from '../src/datos/flota.ts'
import { ErrorDatos, type Fuente } from '../src/fuentes/real/fuente.ts'
import { fechaDe, msDe } from '../src/fuentes/real/adaptar/tiempo.ts'
import { arrancar, hora, leer, parar, poner, ponerAhora, publicar } from '../src/fuentes/real/tienda.ts'
import { trozoDias } from '../src/graficas/ventana.ts'
import { claveDe, vecinos } from '../src/pantallas/alerta/vecinos.ts'

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const FLOTA0 = Api.Flota.parse(lee('flota')), FICHA = Api.FichaSistema.parse(lee('naco-ficha')), ID = FICHA.sistema.id, Z = 'America/Santo_Domingo'
let responde: (ruta: string, p: { entrada?: unknown }) => Promise<unknown>, pedidos: { ruta: string; p: { entrada?: unknown } }[] = []
const fuente = { pedir: (ruta: string, p: { entrada?: unknown }) => { pedidos.push({ ruta, p }); return responde(ruta, p) }, escuchar: () => () => {} } as unknown as Fuente
const nunca = () => new Promise(() => {}), id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const a = (h: number) => new Date(msDe(hora.dia, h, Z)).toISOString()
const alerta = (n: number, q: object = {}) => ({ id: id(n), codigo: 'golpe_red', asunto: 'voltaje_calle', gravedad: 'info', titulo: 'Inestabilidad en la red', detalle: '', accion: 'ninguna', tecnico: null, desde: a(1), hasta: a(1.01), ...q }) as unknown as Api.Alerta
const evento = (n: number, desde: string, q: object = {}) => ({ id: `alerta:${n}`, carril: 'red', titulo: 'Inestabilidad en la red', desde, hasta: desde, abierto: false, gravedad: 'info', alertaId: id(n), visitaId: null, ...q }) as unknown as Api.Evento
const x = () => FLOTA.find((q) => q.id === ID)!
const pon = (L: Api.Alerta[]) => { poner('alertas', { id: ID }, L); publicar() }
beforeEach(() => { pedidos = []; responde = nunca; arrancar(fuente, { id: id(9), nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' }); poner('flota', {}, FLOTA0); poner('fichaSistema', { id: ID }, FICHA); ponerAhora(Date.parse(FICHA.lectura!.ts) + 1000); publicar() })
afterEach(parar)

// La primera: las que dejan peticiones sin contestar ocupan el turno de las demás.
it('la que ya no está, o no es suya, lo dice', async () => { responde = () => Promise.reject(new ErrorDatos(404, 'no_existe', 'No')); fichaDeAlerta(ID, id(7)); await new Promise((ok) => setTimeout(ok, 20)); expect(fichaDeAlerta(ID, id(7))).toBe('Esta alerta ya no está') })

const conCaso = () => ({ ...FICHA, casos: [{ clave: 'voltaje_calle', gravedad: 'aviso', titulo: 'Tensión de red', desde: a(1), alertaId: id(1) }] }) as unknown as Api.FichaSistema
it('si no se puede saber cuáles ocultó, las de hoy salen', async () => {
  responde = () => Promise.reject(new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.')); poner('fichaSistema', { id: ID }, conCaso()); publicar()
  sucesosDe(x(), hora.h); await new Promise((ok) => setTimeout(ok, 20)); expect(sucesosDe(x(), hora.h).map((q) => q.id)).toContain(id(1)); expect(sabeSucesos(x())).toBe(false)
})

describe('lo que se ve de un vistazo', () => {
  it('una informativa no sale en rojo, y cada una sabe cuál es para abrirla', () => {
    pon([alerta(1), alerta(2, { desde: a(2), hasta: a(2.5), gravedad: 'critica', asunto: 'falla_equipo', titulo: 'Falla' })])
    const S = sucesosDe(x(), hora.h).filter((q) => q.id === id(1) || q.id === id(2)); expect(S.map((q) => [q.id, q.g])).toEqual([[id(1), 'info'], [id(2), 'critica']])
  })
  it('la oculta sigue en la gráfica, marcada como oculta', () => { pon([alerta(1, { oculta: true })]); expect(sucesosDe(x(), hora.h).find((q) => q.id === id(1))).toMatchObject({ oculta: true, g: 'info' }) })
  it('al recargar no sale ninguna hasta saber cuáles ocultó', () => {
    poner('fichaSistema', { id: ID }, conCaso()); publicar(); expect(sucesosDe(x(), hora.h)).toEqual([])
    // Y mientras no se sepa, no se dice que no hay nada.
    expect(sabeSucesos(x())).toBeNull()
    pon([alerta(1, { oculta: true })]); expect(sucesosDe(x(), hora.h).filter((q) => q.id === id(1)).map((q) => q.oculta)).toContain(true)
  })
  it('treinta en un día salen las treinta: recortar es cosa de la pantalla, que dice cuántas faltan', () => { pon(Array.from({ length: 30 }, (_, i) => alerta(i + 1, { desde: a(i * 0.02), hasta: a(i * 0.02 + 0.005) }))); expect(sucesosDe(x(), hora.h).filter((q) => q.id && q.g === 'info')).toHaveLength(30) })
  it('ocultar se ve ya, se manda y no cambia el estado del sistema', async () => {
    pon([alerta(1)]); const antes = casoDe(x(), hora.h)?.titulo; responde = (r) => (r === 'ocultarAvisos' ? Promise.resolve(null) : nunca())
    const va = ocultarAlerta(ID, id(1), true); expect(leer('alertas', { id: ID })![0]).toHaveProperty('oculta', true); expect(await va).toBeNull()
    expect(pedidos.find((q) => q.ruta === 'ocultarAvisos')!.p.entrada).toEqual({ ids: [id(1)], ocultas: true }); expect(casoDe(x(), hora.h)?.titulo).toBe(antes)
  })
  it('si el servidor no lo acepta, vuelve y dice por qué', async () => {
    pon([alerta(1)]); responde = (r) => (r === 'ocultarAvisos' ? Promise.reject(new ErrorDatos(500, 'interno', 'No se pudo')) : nunca())
    expect(await ocultarAlerta(ID, id(1), true)).toBe('No se pudo'); expect(leer('alertas', { id: ID })![0]).not.toHaveProperty('oculta')
  })
  it('si falla una de dos, solo vuelve esa; y si fallan la orden y su «Deshacer», queda como la tiene el servidor', async () => {
    const oculta = (n: number) => !!leer('alertas', { id: ID })!.find((q) => q.id === id(n))!.oculta, falla = new Set([id(1)]); pon([alerta(1), alerta(2), alerta(3, { oculta: true })])
    responde = (r, p) => (r !== 'ocultarAvisos' ? nunca() : falla.has((p.entrada as { ids: string[] }).ids[0]!) ? Promise.reject(new ErrorDatos(500, 'interno', 'No se pudo')) : Promise.resolve(null))
    const [uno, dos] = [ocultarAlerta(ID, id(1), true), ocultarAlerta(ID, id(2), true)]; expect([oculta(1), oculta(2)]).toEqual([true, true])
    expect([await uno, await dos]).toEqual(['No se pudo', null]); expect([1, 2, 3].map(oculta)).toEqual([false, true, true])
    await Promise.all([ocultarAlerta(ID, id(1), true), ocultarAlerta(ID, id(1), false)]); expect(oculta(1)).toBe(false)
    falla.add(id(3)); await Promise.all([ocultarAlerta(ID, id(3), false), ocultarAlerta(ID, id(3), true), ocultarAlerta(ID, id(3), false)]); expect([1, 2, 3].map(oculta)).toEqual([false, true, true])
  })
  it('lo que esperaba turno al salir una persona no se manda con la siguiente', async () => {
    pon([alerta(1), alerta(2)]); let falla!: () => void; responde = (r) => (r === 'ocultarAvisos' ? new Promise((_, no) => { falla = () => no(new ErrorDatos(500, 'interno', 'No se pudo')) }) : nunca())
    const uno = ocultarAlerta(ID, id(1), true), dos = ocultarAlerta(ID, id(2), true); await new Promise((ok) => setTimeout(ok, 5))
    parar(); arrancar(fuente, { id: id(8), nombre: 'Otra', correo: 'o@example.com', rol: 'tecnico' }); pon([alerta(1, { oculta: true }), alerta(2)]); falla(); expect([await uno, await dos]).toEqual([null, null])
    expect(pedidos.filter((q) => q.ruta === 'ocultarAvisos')).toHaveLength(1); expect(leer('alertas', { id: ID })!.map((q) => !!q.oculta)).toEqual([true, false])
    // Y la suya sale sin esperar a las de antes.
    responde = (r) => (r === 'ocultarAvisos' ? Promise.resolve(null) : nunca()); expect(await ocultarAlerta(ID, id(2), true)).toBeNull(); expect(pedidos.filter((q) => q.ruta === 'ocultarAvisos')).toHaveLength(2)
  })
  it('«Deshacer» espera a lo que deshace: no llega antes', async () => {
    pon([alerta(1)]); let suelta!: () => void; responde = (r, p) => (r === 'ocultarAvisos' ? ((p.entrada as { ocultas: boolean }).ocultas ? new Promise<null>((ok) => { suelta = () => ok(null) }) : Promise.resolve(null)) : nunca())
    const uno = ocultarAlerta(ID, id(1), true), dos = ocultarAlerta(ID, id(1), false), mandados = () => pedidos.filter((q) => q.ruta === 'ocultarAvisos').map((q) => (q.p.entrada as { ocultas: boolean }).ocultas)
    await new Promise((ok) => setTimeout(ok, 5)); expect(mandados()).toEqual([true]); suelta(); await uno; await dos; expect(mandados()).toEqual([true, false]); expect(leer('alertas', { id: ID })![0]).not.toHaveProperty('oculta')
  })
})

describe('ir a ese momento', () => {
  it('la dirección lleva la hora del sistema, no la del servidor, y vuelve al mismo segundo', () => {
    const ms = Date.parse('2026-12-24T03:30:20.400Z'), k = claveMomento(ms, ID, id(1)); expect(k).toBe(`2026-12-23-233020-${id(1).slice(-8)}`); expect(claveMomento(ms, ID)).toBe('2026-12-23-233020')
    const m = momentoDeClave(k, ID)!; expect(m.ms).toBe(Date.parse('2026-12-24T03:30:20Z')); expect(m.h).toBeCloseTo(23.5 + 20 / 3600)
  })
  it('de una a la siguiente se pasa por todas, también las del mismo minuto y las del mismo segundo', () => {
    const e = (n: number, hora_: string, q: Partial<EventoL> = {}): EventoL => ({ id: `e${n}`, carril: 'red', t: `Alerta ${n}`, desde: Date.parse(`2026-12-23T${hora_}Z`), hasta: 0, abierto: false, g: 'info', alerta: `${n}`.repeat(8), visita: null, cuando: '', lapso: '', hora: '', k: 0, dato: '', ...q })
    const visita = { g: null, alerta: null, visita: 'a'.repeat(8) }, L = [e(1, '16:34:40'), e(2, '16:35:10.2'), e(3, '16:35:10.7'), e(4, '16:35:10.7'), e(5, '17:00:00', { ...visita, carril: 'cambios' }), e(6, '17:00:00', { ...visita, carril: 'visitas' }), e(7, '18:00:00')]
    const en = (k: string) => vecinos(L, ID, k, momentoDeClave(k, ID)!.ms), anda = (de: EventoL, a: 'antes' | 'luego') => { const r = [de.t]; for (let q = en(claveDe(de, ID))[a]; q && r.length < 20; q = en(claveDe(q, ID))[a]) { expect(en(claveDe(q, ID)).este).toBe(q); r.push(q.t) } return r }
    expect(anda(L[0]!, 'luego')).toEqual([1, 2, 3, 4, 6, 7].map((n) => `Alerta ${n}`)); expect(anda(L[6]!, 'antes')).toEqual([7, 6, 4, 3, 2, 1].map((n) => `Alerta ${n}`))
    // Un rato en el que no pasó nada: lo de antes y lo de después.
    expect(en('2026-12-23-133000')).toEqual({ antes: L[5], luego: L[6] })
  })
  it('una dirección mal escrita, o de mañana, no es ningún momento', () => { for (const k of [undefined, '', 'ayer', '2026-13-40-100000', '2026-12-23-256000', '2026-12-23-1000', '2026-12-23-100000-x', `${fechaDe(hora.dia + 1)}-100000`]) expect(momentoDeClave(k, ID)).toBeNull() })
  it('la hora con segundos y las marcas del eje, en la zona del sistema', () => {
    const ms = Date.parse('2026-12-23T23:33:05Z'); expect(relojS(ms, Z).replace(/\s/g, ' ')).toMatch(/^7:33:05 p/)
    const M = marcasDe(ms - 9e5, ms + 9e5, 4, Z); expect(M.length).toBeGreaterThan(1); expect(M.length).toBeLessThanOrEqual(4); expect(M.every((m) => m.ms % 6e5 === 0)).toBe(true)
    expect(marcasDe(ms - 365 * 864e5, ms, 5, Z).length).toBeLessThanOrEqual(6)
  })
  it('de cerca pide las lecturas del rato, no las del día entero', () => { expect(trozoDias([19, 19.6], 24)).toEqual({ de: [18, 20], lecturas: true }); expect(trozoDias([0, 24], 24)).toBeNull(); expect(trozoDias([30, 50], 168)).toMatchObject({ lecturas: false }) })
})

describe('la línea de tiempo', () => {
  const consulta = (k0: number, dias: number) => ({ id: ID, consulta: { desde: new Date(msDe(hora.dia - k0, 0, Z)).toISOString(), hasta: new Date(msDe(hora.dia - k0 + dias, 0, Z)).toISOString() } })
  const llega = (k0: number, dias: number, L: Api.Evento[], faltan = 0) => poner('eventos', consulta(k0, dias), { eventos: L, faltan } as never)
  it('mientras no llega no dice que no pasó nada', () => expect(eventosDe(ID, 6, 7)).toBeNull())
  it('una que dura tres semanas ocupa las tres, y una que sigue llega hasta ahora', () => {
    const de = new Date(hora.ms - 21 * 864e5).toISOString(); llega(29, 30, [evento(1, de, { hasta: null, abierto: true })])
    const r = eventosDe(ID, 29, 30) as { L: { desde: number; hasta: number; abierto: boolean }[] }; expect(r.L[0]).toMatchObject({ abierto: true, hasta: hora.ms }); expect(r.L[0]!.hasta - r.L[0]!.desde).toBe(21 * 864e5)
  })
  it('cada día se marca con lo más grave que tuvo, y las visitas no lo marcan', () => {
    const d = (k: number, h: number) => new Date(msDe(hora.dia - k, h, Z)).toISOString()
    llega(6, 7, [evento(1, d(3, 23.8)), evento(2, d(3, 9), { gravedad: 'critica' }), evento(3, d(1, 0.1), { gravedad: 'aviso' }), evento(4, d(2, 9), { gravedad: null, alertaId: null, carril: 'visitas' })])
    expect([...diasConEventos(ID, 6, 7)].sort()).toEqual([[1, { g: 'aviso', n: 1 }], [3, { g: 'critica', n: 2 }]])
    expect(diasMarcados(ID, [6, 5, 4, 3, 2, 1, 0].map((k) => d(k, 0)))).toEqual([undefined, undefined, undefined, { g: 'critica', n: 2 }, undefined, { g: 'aviso', n: 1 }, undefined])
    expect(horaEnFila(Date.parse(d(5, 6)), 6, ID)).toBeCloseTo(30); expect(inicioHace(6, ID)).toBe(Date.parse(d(6, 0)))
  })
  it('la que ya terminó no sigue abierta porque el bloque viejo aún no lo sepa', () => {
    const i = Math.floor(hora.dia / 28), dia = (n: number) => msDe(n, 0, Z), pon = (k: number, L: Api.Evento[]) => poner('eventos', { id: ID, consulta: { desde: new Date(dia(k * 28)).toISOString(), hasta: new Date(dia((k + 1) * 28)).toISOString() } }, { eventos: L, faltan: 0 } as never)
    const de = new Date(dia(i * 28) - 864e5).toISOString(), fin = new Date(dia(i * 28) + 36e5).toISOString()
    pon(i - 1, [evento(1, de, { hasta: null, abierto: true })]); pon(i, [evento(1, de, { hasta: fin })])
    expect(tramoDe(ID, dia(i * 28) - 2 * 864e5, hora.ms).L).toMatchObject([{ abierto: false, hasta: Date.parse(fin) }])
  })
  it('un día con más de lo que cabe en una respuesta se parte por horas: no se pierde ni se calla nada', () => {
    const da = (de: number, a: number, L: Api.Evento[], faltan = 0) => poner('eventos', { id: ID, consulta: { desde: new Date(de).toISOString(), hasta: new Date(a).toISOString() } }, { eventos: L, faltan } as never), dia = (n: number) => msDe(n, 0, Z)
    // El bloque de cuatro semanas, sus mitades hasta llegar al día, y ese día: siempre hay más de lo que vino.
    let de = Math.floor(hora.dia / 28) * 28, n = 28; const lleno = de; da(dia(de), dia(de + n), [], 9); while (n > 1) { const m = n >> 1; da(dia(de), dia(de + m), [], 9); da(dia(de + m), dia(de + n), []); n = m }
    const x = dia(lleno), media = x + 12 * 36e5, ve = () => tramoDe(ID, x, x + 864e5 - 1)
    da(x, media, [evento(1, new Date(x + 36e5).toISOString())])
    // La tarde aún no llega: se sabe que falta, y hasta dónde.
    expect(ve().falta).toEqual([[media, x + 864e5]]); expect(ve().L).toHaveLength(1)
    da(media, x + 864e5, [evento(2, new Date(media + 36e5).toISOString()), evento(1, new Date(x + 36e5).toISOString())])
    expect(ve().falta).toEqual([]); expect(ve().L.map((e) => e.id)).toEqual([evento(1, '').id, evento(2, '').id])
  })
})

describe('la ficha y su prueba', () => {
  const ficha = (q: object = {}) => ({ alerta: alerta(1, { desde: '2026-12-23T23:33:00.000Z', hasta: '2026-12-23T23:33:20.000Z' }), sistema: { id: ID, nombre: 'Villa Naco', zona: Z }, episodios: [], significa: 'La tensión saltó.', hacer: { texto: 'No hay que hacer nada.', quien: 'nadie' }, prueba: null, tecnico: null, otras: { cuantas: 0, lista: [] }, ...q })
  const prueba = (q: object = {}) => ({ desde: '2026-12-23T23:23:00.000Z', hasta: '2026-12-23T23:43:00.000Z', fuente: 'lecturas', cadaMin: null, inversor: null, malas: [], banda: { min: 108, max: 132, estimada: true }, limite: null, puntos: [{ clave: 'red.tension', ts: '2026-12-23T23:33:05.000Z', valor: 131 }], series: [{ clave: 'red.tension', etiqueta: 'Red', unidad: 'V', agrupada: false, t: [0, 600, 1200], valores: [120, null, 121], minimos: null, maximos: null }], ...q })
  const da = (f: object) => { poner('fichaAlerta', { id: `${ID}/${id(1)}` }, f as never); const r = fichaDeAlerta(ID, id(1)); if (!r || typeof r === 'string') throw new Error(String(r)); return r }
  it('un hueco es un hueco, y lo que se estimó lo dice', () => { const f = da(ficha({ prueba: prueba() })); expect(f.prueba!.series[0]!.v).toEqual([120, null, 121]); expect(f.prueba!.banda).toEqual({ min: 108, max: 132, aprox: true }); expect(f.prueba!.hay!.entero).toBe(true) })
  it('si solo queda una parte, dice de cuándo a cuándo hay puntos', () => { const f = da(ficha({ prueba: prueba({ series: [{ clave: 'red.tension', etiqueta: 'Red', unidad: 'V', agrupada: false, t: [900, 1200], valores: [120, 121], minimos: null, maximos: null }] }) })); expect(f.prueba!.hay).toMatchObject({ entero: false, de: Date.parse('2026-12-23T23:38:00Z') }) })
  it('si no queda nada, no hay curva', () => expect(da(ficha({ prueba: prueba({ fuente: null, series: [], puntos: [] }) })).prueba!.hay).toBeNull())
})

it('alrededor de una alerta vieja se cosen sus lecturas sobre las medias, y nada más', async () => {
  const d0 = msDe(hora.dia - 40, 9, Z), pide: { desde: string; hasta: string }[] = [], ts = (ms: number) => new Date(ms).toISOString()
  responde = (r, p) => { if (r !== 'detalleSeries') return nunca(); const q = (p as unknown as { consulta: { desde: string; hasta: string } }).consulta; pide.push(q); const crudo = pide.length > 1, n = crudo ? 5 : 720, L = (Date.parse(q.hasta) - Date.parse(q.desde)) / 1000, t = Array.from({ length: crudo ? Math.floor(L / 5) : 12 }, (_, i) => i * (crudo ? 5 : 300)); void n
    return Promise.resolve({ desde: q.desde, hasta: q.hasta, origen: 'emulado', fuente: crudo ? 'lecturas' : 'tramos', guardado: { lecturas: { dias: 3, desde: ts(hora.ms - 3 * 864e5), ratos: [{ desde: ts(d0 + 20 * 6e4), hasta: ts(d0 + 30 * 6e4) }] }, tramos: { dias: 400, desde: null } }, series: [{ clave: 'red.tension', etiqueta: 'Red', unidad: 'V', motivo: null, pasoS: crudo ? 5 : 300, agrupada: false, t, valores: t.map(() => (crudo ? 131 : 120)), min: null, max: null }] }) }
  const f = (await fuenteFina.pide({ sistema: ID, ids: ['vca'], desde: 9, hasta: 10, paso: 5 / 3600, dia: { vca: Array(144).fill(1) }, ahora: 24, otroDia: hora.dia - 40 })).vca!
  expect(pide).toHaveLength(2); expect(pide[1]).toMatchObject({ desde: ts(d0 + 20 * 6e4), hasta: ts(d0 + 30 * 6e4) })
  const dentro = f.t!.map((t, i) => [t, f.v[i]] as const).filter(([, v]) => v === 131); expect(dentro).toHaveLength(120); expect(dentro[0]![0]).toBeCloseTo(9 + 1 / 3); expect(f.t).toEqual([...f.t!].sort((p, q) => p - q)); expect(f.v.filter((v) => v === 120).length).toBeGreaterThan(8)
})
