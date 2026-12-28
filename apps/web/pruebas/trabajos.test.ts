/** Lo que hace el técnico en su visita: se ve al momento, sale por la cola y nada se queda solo en el aparato. Aquí nunca hay señal. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { Api } from '@electsun/contratos'
import { agendaDe, marcarLleva } from '../src/datos/flota.ts'
import { efectos } from '../src/datos/jornada.ts'
import { alAbrir, alCerrar, alProbar, enCero, estadoCorte, planDe, quedaEspera, type PlanCorte } from '../src/datos/corte.ts'
import { abiertaDe, ahora, cambia, cambiaEquipo, diaDe, empieza, envia, guardaFoto, marcaHecho, motivosDe, noPuedo, porQueVa, quitaCambio, quitaFoto, SUMADO, sumadosA, suelta, supon, suponDejada, trabajoDe } from '../src/datos/trabajos.ts'
import { informeDe } from '../src/datos/informe.ts'
import { averiaDe, borradorDe, camposDe, contesta, corteDePlantilla, cuentaDe, faltaHueco, faltaResumen, notaDe, nuevo, plantillaDe, puestosCon, puestosDe, SIN_CORTE, type HallazgoV } from '../src/datos/visita.ts'
import { subidas } from '../src/fuentes/real/entrada.ts'
import { entradaDe, SIN_CAMPO } from '../src/fuentes/real/campo.ts'
import { anota, libretaDe } from '../src/fuentes/real/libreta.ts'
import type { Pendiente } from '../src/fuentes/real/cola.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { ahoraMs, arrancar, parar, poner, ponerAhora, publicar as subidasCambian } from '../src/fuentes/real/tienda.ts'

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const MIA = Api.MiAgenda.parse(lee('mi-agenda')), VISITA = Api.Visita.parse(lee('gazcue-visita')), FICHA = Api.FichaSistema.parse(lee('gazcue-ficha')), FLOTA0 = Api.Flota.parse(lee('tecnico-flota'))
const YO = MIA.agenda.tecnicos[0]!.id, ID = VISITA.id, OTRA = MIA.agenda.visitas.find((v) => v.dia === '2026-12-28' && v.id !== ID)!.id
const muda = { pedir: () => new Promise(() => {}), escuchar: () => () => {} } as unknown as Fuente, un = (ms = 0) => new Promise((ok) => setTimeout(ok, ms))
const cola = () => subidas.cola.estado().pendientes, de = <T extends Pendiente['tipo']>(t: T) => cola().filter((p) => p.tipo === t) as Extract<Pendiente, { tipo: T }>[]
const trabajoAhora = () => ahora().h, abiertaDeMuestra = () => ({ tipo: 'hibrido', inversor: 'Uno cualquiera', planta: { bateriaKwh: 5 } }) as never
/** El lunes 28 a esa hora. */
const son = (h: number) => ponerAhora(Date.parse('2026-12-28T04:00:00Z') + h * 3_600_000)
beforeEach(async () => {
  arrancar(muda, { id: YO, nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' }); poner('flota', {}, FLOTA0); poner('miAgenda', {}, MIA); poner('visita', { id: ID }, VISITA); poner('fichaSistema', { id: FICHA.sistema.id }, FICHA); son(8); subidas.cola.sesion(YO); await un()
})
afterEach(async () => { await un(); await subidas.cola.retirar(() => true); for (const r of subidas.cola.estado().rechazos) await subidas.cola.olvidarRechazo(r); subidas.cola.sesion(null); for (const v of [ID, OTRA]) anota(YO, v, () => ({})); parar() })

describe('su día', () => {
  it('sale de su agenda, en orden y con la hora estimada', () => { const D = diaDe(0); expect(D.map((p) => p.id)).toEqual([ID, OTRA]); expect(D.every((p) => !p.real && p.estado === 'falta')).toBe(true); expect(D[1]!.h).toBeGreaterThan(D[0]!.fin); expect(agendaDe(0)).toMatchObject({ manana: false, enCurso: false, p: { id: ID } }) })
  it('salgo y llegué se ven al momento, con su hora, y se quitan', () => {
    const quita = marcaHecho(ID, 'salgo'); expect(trabajoDe(ID)!.fase).toBe('camino'); quita(); expect(trabajoDe(ID)!.fase).toBe('lista')
    marcaHecho(ID, 'salgo'); son(8.75); marcaHecho(ID, 'llegue'); empieza(ID); const t = trabajoDe(ID)!; expect(t.fase).toBe('sitio'); expect(t.llego).toBeCloseTo(8.75, 2); expect(agendaDe(0)).toMatchObject({ enCurso: true, p: { real: true } })
  })
  it('lo que sale lleva la forma que pide la API', async () => { marcaHecho(ID, 'nadie', { nota: 'No había nadie' }); noPuedo(ID); await un(); for (const p of de('hecho')) expect(Api.EntradaHecho.safeParse(p.hecho).success).toBe(true); for (const p of de('noPuedo')) expect(Api.EntradaNoPuedo.safeParse(p.ausencia).success).toBe(true); expect(cola()).toHaveLength(2) })
  it('sin nadie en casa, la visita se tacha y la siguiente se adelanta', () => { son(8.5); const antes = diaDe(0).find((p) => p.id === OTRA)!.h; marcaHecho(ID, 'llegue'); marcaHecho(ID, 'nadie', { nota: 'No había nadie' }); const D = diaDe(0); expect(D.find((p) => p.id === ID)!.estado).toBe('no'); expect(D.find((p) => p.id === OTRA)!.h).toBeLessThan(antes); expect(agendaDe(0).p!.id).toBe(OTRA) })
  it('no puede seguir: lo que queda vuelve a la oficina, y no sale hasta que pasa el «Deshacer»', async () => { const atras = noPuedo(ID); expect(diaDe(0)).toHaveLength(0); await un(); expect(de('noPuedo')[0]!.desde).toBeGreaterThan(Date.now() + 5000); atras(); await un(5); expect(diaDe(0)).toHaveLength(2) })
  it('por qué no puede seguir llega a la oficina', async () => { noPuedo(ID, 'Se dañó el vehículo'); await un(); expect(de('noPuedo')[0]!.ausencia.nota).toBe('Se dañó el vehículo') })
  it('soltar una deja las demás, dice el día que veía y se puede deshacer', async () => {
    const atras = suelta(OTRA, 'Se alarga la visita a Casa')!; expect(diaDe(0).map((p) => p.id)).toEqual([ID]); await un(); const [p] = de('soltar'); expect(p).toMatchObject({ visitaId: OTRA, soltada: { dia: '2026-12-28', motivo: 'Se alarga la visita a Casa' } }); expect(p!.desde).toBeGreaterThan(Date.now() + 5000); expect(Api.EntradaSoltar.safeParse(p!.soltada).success).toBe(true)
    atras(); await un(5); expect(diaDe(0)).toHaveLength(2); expect(cola()).toHaveLength(0); expect(suelta('00000000-0000-4000-8000-0000000000ff', 'x y z')).toBeNull()
  })
  it('antes de soltarla se ve que vuelve a la oficina', () => { const D = diaDe(0), L = efectos(D, supon(ID, { minutos: 600, sin: [OTRA] })); expect(L).toHaveLength(1); expect(L[0]!.ahora).toBeNull(); expect(cola()).toHaveLength(0) })
  it('alargarla enseña antes a quién mueve', () => { const D = diaDe(0), L = efectos(D, supon(ID, { minutos: D[0]!.dura * 60 + 120 })); expect(L).toHaveLength(1); expect(L[0]).toMatchObject({ p: { id: OTRA } }); expect(L[0]!.ahora! - L[0]!.antes).toBeCloseTo(2, 1); expect(suponDejada(ID, 'nadie').find((p) => p.id === ID)!.estado).toBe('no'); expect(cola()).toHaveLength(0) })
  it('qué llevar se marca sin señal, y también lo ve la visita', async () => { const l = agendaDe(0).p!.lleva[0]!; expect(await marcarLleva(ID, l.id, true)).toBeNull(); expect(agendaDe(0).p!.lleva[0]!.listo).toBe(true); expect(trabajoDe(ID)!.lleva).toContain(l.id) })
})
describe('lo que puso el inversor', () => {
  const con = async (delInversor: string[] | null) => { const H = abiertaDe(ID)!.P.flatMap((p) => p.campos).filter((c) => c.tipo === 'medicion_inversor' && !c.repetirPor).slice(0, 2).map((c) => c.id); poner('visita', { id: ID }, { ...VISITA, respuestas: { [H[0]!]: 41, [H[1]!]: 42 }, delInversor: delInversor && H.slice(0, delInversor.length) }); subidasCambian(); await un(); return H }
  it('lo dice el servidor, aunque la cifra ya no sea la de la última lectura', async () => { const H = await con(['x']); expect(trabajoDe(ID)!.del).toEqual([H[0]]) })
  it('si alguien la corrige, deja de ser suya antes de que suba', async () => { const [a] = await con(['x']); cambia(ID, (t) => contesta(t, abiertaDe(ID)!.P, a!, 50)); await un(); expect(trabajoDe(ID)!.r[a!]).toBe(50); expect(trabajoDe(ID)!.del).toEqual([]) })
})
describe('lo que anota', () => {
  const pon = (k: string, v: Parameters<typeof contesta>[3]) => cambia(ID, (t) => contesta(t, abiertaDe(ID)!.P, k, v))
  it('una respuesta va a la cola, sola, y deshacer no toca lo de después', async () => { const atras = pon('cielo', 'nublado'); pon('sitio_seguro', true); expect(trabajoDe(ID)!.r).toMatchObject({ cielo: 'nublado', sitio_seguro: true }); atras(); expect(trabajoDe(ID)!.r.sitio_seguro).toBe(true); expect(trabajoDe(ID)!.r.cielo ?? null).toBeNull(); await un(); expect(Object.assign({}, ...de('respuestas').map((p) => p.respuestas))).toEqual({ cielo: null, sitio_seguro: true }) })
  it('una nota, una pieza, la letra o la firma van a la cola, juntas y con la forma de la API', async () => {
    const firma = { trazo: 'M1 1L20 20|M5 5h.1', nombre: 'Persona Uno', h: 8 }; cambia(ID, (t) => ({ ...t, notas: { paneles: 'Ojo con el perro' }, piezas: { mc4: 2 } })); cambia(ID, (t) => ({ ...t, manos: { paneles: ['M1 1L9 9', { d: 'M2 2L3 3', fino: true }] }, firma })); await un()
    expect(de('campo')).toHaveLength(1); const p = de('campo')[0]!, e = Api.EntradaCampoVisita.parse(entradaDe(p.datos, p.hecho)); expect(e).toMatchObject({ notas: { paneles: 'Ojo con el perro' }, piezas: { mc4: 2 }, firma: { trazos: ['M1 1L20 20', 'M5 5h.1'], nombre: 'Persona Uno' } })
    const t = trabajoDe(ID)!; expect(t).toMatchObject({ notas: { paneles: 'Ojo con el perro' }, piezas: { mc4: 2 }, firma: { trazo: firma.trazo, nombre: firma.nombre } }); expect(t.firma!.h).toBeCloseTo(8, 1)
    cambia(ID, (q) => ({ ...q, notas: {}, firma: undefined })); await un(); expect(trabajoDe(ID)!.notas).toEqual({}); expect(trabajoDe(ID)!.firma).toBeUndefined(); expect(de('campo')[0]!.datos).toMatchObject({ 'notas.paneles': null, firma: null, 'piezas.mc4': 2 })
  })
  it('de cada dato solo sale lo último, y lo demás conserva su hora', async () => { cambia(ID, (t) => ({ ...t, notas: { paneles: 'a', tablero: 'b' } })); await un(); son(8.5); cambia(ID, (t) => ({ ...t, notas: { ...t.notas, paneles: 'c' } })); await un(); expect(de('campo').map((p) => p.datos)).toEqual([{ 'notas.paneles': 'a', 'notas.tablero': 'b' }, { 'notas.paneles': 'c' }].map((q, i) => (i ? q : { 'notas.tablero': 'b' }))); expect(trabajoDe(ID)!.notas).toEqual({ paneles: 'c', tablero: 'b' }) })
  it('lo de otro aparato se ve, y lo más nuevo gana', () => {
    const en = (h: number) => new Date(Date.parse('2026-12-28T04:00:00Z') + h * 36e5).toISOString(); poner('campoVisita', { id: ID }, { ...SIN_CAMPO, notas: { paneles: 'del teléfono', tablero: 'más nueva' }, cuando: { 'notas.paneles': en(7), 'notas.tablero': en(9) } }); son(8)
    expect(trabajoDe(ID)!.notas).toEqual({ paneles: 'del teléfono', tablero: 'más nueva' }); cambia(ID, (t) => ({ ...t, notas: { paneles: 'mía', tablero: 'vieja' } })); expect(trabajoDe(ID)!.notas).toEqual({ paneles: 'mía', tablero: 'más nueva' })
  })
  it('lo marcado en una foto sale detrás de ella, y se va y vuelve con ella', async () => {
    await guardaFoto(ID, 'antes_paneles', 'Paneles', 'data:image/jpeg;base64,AA'); const f = trabajoDe(ID)!.fotos[0]!.id; cambia(ID, (t) => ({ ...t, fotos: t.fotos.map((q) => ({ ...q, marcas: ['M5 5L9 9'] })) })); await un(); expect(cola().map((p) => p.tipo)).toEqual(['foto', 'campo']); expect(trabajoDe(ID)!.fotos[0]!.marcas).toEqual(['M5 5L9 9'])
    const atras = quitaFoto(ID, f); await un(); expect(cola()).toHaveLength(0); atras(); await un(5); expect(cola().map((p) => p.tipo)).toEqual(['foto', 'campo']); expect(trabajoDe(ID)!.fotos[0]!.marcas).toEqual(['M5 5L9 9'])
  })
  it('lo que no se pudo revisar se contesta con su porqué, y deja de faltar', () => {
    const a = abiertaDe(ID)!, h = a.P.flatMap((p) => camposDe(p, a.c)).find((q) => q.clave === 'antes_paneles')!, falta = () => faltaHueco({ ...h, campo: { ...h.campo, noRevisado: true } }, trabajoDe(ID)!).length; expect(falta()).toBe(1); pon('antes_paneles', { noMedido: 'Sin acceso' }); expect(falta()).toBe(0)
  })
  it('la avería de una pregunta viaja en su nota y vuelve igual', () => {
    const { P, c } = abiertaDe(ID)!, h = P.flatMap((p) => camposDe(p, c)).find((q) => q.clave === 'cables_ok')!, z: HallazgoV = { id: 'x', campo: 'cables_ok', tipo: 'averia', severidad: 'alta', titulo: h.campo.hallazgo!.titulo!, nota: 'Flojo. Quemado', eq: 'paneles', queda: 'aqui' }
    pon('cables_ok', false); cambia(ID, (t) => ({ ...t, hallazgos: [...t.hallazgos, z] })); expect(trabajoDe(ID)!.r['cables_ok:nota']).toBe('Grave. Arreglada. Flojo. Quemado'); expect(trabajoDe(ID)!.hallazgos).toEqual([{ ...z, id: 'h-cables_ok' }])
    for (const s of ['baja', 'media', 'alta'] as const) for (const queda of ['aqui', 'pendiente', null] as const) for (const nota of ['', 'Media vuelta suelta', 'Roto. Falta']) { const q = { ...z, id: 'h-cables_ok', severidad: s, queda, nota }; expect(averiaDe(h, notaDe(q), 'paneles')).toEqual(q) }
  })
  const A = '33333333-3333-4333-8333-333333333333', suelta = (o: Partial<HallazgoV> = {}): HallazgoV => ({ id: A, campo: `+tablero:${A}`, tipo: 'averia', severidad: 'media', titulo: 'Soporte suelto', nota: '', eq: 'tablero', queda: 'pendiente', ...o }), averias = (...L: HallazgoV[]) => cambia(ID, (t) => ({ ...t, hallazgos: L }))
  it('una avería suelta sale al anotarla, con cómo queda; corregida antes de subir, sale una sola vez', async () => {
    averias(suelta()); await un(); expect(de('hallazgo')).toHaveLength(1); expect(trabajoDe(ID)!.hallazgos).toEqual([suelta()])
    averias(suelta({ queda: 'aqui', nota: 'Flojo' })); await un(); expect(cola().map((p) => p.tipo)).toEqual(['hallazgo']); expect(Api.EntradaHallazgo.parse(de('hallazgo')[0]!.hallazgo)).toMatchObject({ clienteId: A, queda: 'aqui', descripcion: 'Flojo' }); expect(trabajoDe(ID)!.hallazgos).toEqual([suelta({ queda: 'aqui', nota: 'Flojo' })])
  })
  it('la que ya está en el servidor se corrige solo en lo que cambió, y se quita con su «Deshacer»', async () => {
    poner('visita', { id: ID }, { ...VISITA, hallazgos: [{ id: A, tipo: 'bateria', severidad: 'media', titulo: 'Borne flojo', descripcion: '', estado: 'abierto', fotos: [], queda: 'pendiente', campo: null, equipoId: null }] }); subidasCambian(); const h = trabajoDe(ID)!.hallazgos[0]!; expect(h).toMatchObject({ eq: 'bateria', campo: `+bateria:${A}` })
    averias({ ...h, queda: 'aqui' }); await un(); expect(de('editarHallazgo')[0]).toMatchObject({ id: A, cambios: { queda: 'aqui' } }); expect(Object.keys(de('editarHallazgo')[0]!.cambios)).toEqual(['queda']); expect(Api.EditarHallazgo.safeParse(de('editarHallazgo')[0]!.cambios).success).toBe(true); expect(trabajoDe(ID)!.hallazgos[0]!.queda).toBe('aqui')
    const atras = averias(); await un(); expect(trabajoDe(ID)!.hallazgos).toEqual([]); expect(de('quitarHallazgo')[0]!.desde).toBeGreaterThan(Date.now() + 5000); atras(); await un(5); expect(de('quitarHallazgo')).toEqual([]); expect(trabajoDe(ID)!.hallazgos).toHaveLength(1); expect(de('hallazgo')).toEqual([])
  })
  it('la foto de una avería sale detrás de ella, y lo marcado encima también', async () => {
    averias(suelta()); await guardaFoto(ID, `+tablero:${A}`, 'Avería', 'data:image/jpeg;base64,AA'); expect(trabajoDe(ID)!.fotos[0]).toMatchObject({ campo: `+tablero:${A}` }); cambia(ID, (t) => ({ ...t, fotos: t.fotos.map((q) => ({ ...q, marcas: ['M5 5L9 9'] })) })); await un()
    expect(cola().map((p) => p.tipo)).toEqual(['hallazgo', 'foto', 'campo']); expect(de('foto')[0]!.foto).toMatchObject({ campo: `hallazgo:@${A}`, tipo: 'danio' }); expect(Date.parse(de('foto')[0]!.foto.tomada!)).not.toBeNaN()
  })
  it('un modelo que no está en el catálogo va con lo que dice su placa, y se quita', async () => {
    cambiaEquipo(ID, { id: A, eq: 'inversor', que: 'Inversor', sale: 'A', entra: 'Marca Rara 5000', serie: '01', h: 9 }); await un(); expect(Api.EntradaCambio.parse(de('cambio')[0]!.cambio)).toMatchObject({ accion: 'reemplazado', catalogoId: null, modelo: 'Marca Rara 5000', serie: '01' })
    expect(trabajoDe(ID)!.cambios).toMatchObject([{ id: A, eq: 'inversor', entra: 'Marca Rara 5000', serie: '01' }]); quitaCambio(ID, A); await un(); expect(cola()).toEqual([])
  })
  it('lo que una versión anterior dejó solo en el aparato sube, y ya no queda aquí', async () => {
    const L = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => L.get(k) ?? null, setItem: (k: string, v: string) => void L.set(k, v), removeItem: (k: string) => void L.delete(k), key: () => null, length: 0 }); onTestFinished(() => { vi.unstubAllGlobals() })
    anota(YO, ID, () => ({ hallazgos: [suelta()], fotos: [{ id: 'f', campo: `+tablero:${A}`, rotulo: 'Avería', tomada: ahoraMs() }], marcas: { f: ['M1 1L2 2'] }, cambios: [{ id: 'c', eq: 'inversor', que: 'Inversor', sale: 'A', entra: 'B 5000', serie: '01', h: 9 }] })); subidasCambian(); await un(20)
    expect(cola().map((p) => p.tipo)).toEqual(['hallazgo', 'cambio', 'foto', 'campo']); expect(libretaDe(YO, ID)).toMatchObject({ hallazgos: undefined, fotos: undefined, cambios: undefined }); subidasCambian(); await un(10); expect(cola()).toHaveLength(4); expect(trabajoDe(ID)!).toMatchObject({ hallazgos: [suelta()], fotos: [{ campo: `+tablero:${A}`, marcas: ['M1 1L2 2'] }] })
  })
  it('una foto se ve ya; quitarla antes de subir la saca de la cola y se recupera', async () => { await guardaFoto(ID, 'antes_paneles', 'Paneles', 'data:image/jpeg;base64,AA'); const f = trabajoDe(ID)!.fotos; expect(f).toHaveLength(1); expect(f[0]).toMatchObject({ campo: 'antes_paneles', n: 0 }); const atras = quitaFoto(ID, f[0]!.id); await un(); expect(trabajoDe(ID)!.fotos).toHaveLength(0); atras(); await un(5); expect(trabajoDe(ID)!.fotos).toHaveLength(1) })
})
describe('al enviar', () => {
  const o = { resumen: 'Todo bien.' }
  it('sube todo en orden, y lo último es el envío con sus motivos', async () => {
    marcaHecho(ID, 'llegue'); empieza(ID); cambia(ID, (t) => ({ ...t, notas: { paneles: 'Ojo' }, piezas: { mc4: 2 }, propuestas: [{ id: '11111111-1111-4111-8111-111111111111', tipo: 'mejora', que: 'Protector', n: 1, por: '' }], hallazgos: [{ id: '22222222-2222-4222-8222-222222222222', campo: '+paneles:a', tipo: 'averia', severidad: 'media', titulo: 'Soporte suelto', nota: '', eq: 'paneles', queda: 'pendiente' }] }))
    await envia(ID, { ...o, resueltos: motivosDe(ID) }); expect(cola().map((p) => p.tipo)).toEqual(['hecho', 'empezar', 'hallazgo', 'campo', 'respuestas', 'hallazgo', 'enviar']); const e = de('enviar')[0]!.termine; expect(Api.EntradaHecho.safeParse(e).success).toBe(true); expect(e.resueltos).toEqual(MIA.agenda.visitas.find((v) => v.id === ID)!.motivos)
    const N = { noMedido: SIN_CORTE }; expect(de('respuestas')[0]!.respuestas).toEqual({ resumen_cliente: 'Todo bien.', terminales_ok: N, reapriete_hecho: N }); for (const h of de('hallazgo')) expect(Api.EntradaHallazgo.safeParse(h.hallazgo).success).toBe(true); expect(trabajoDe(ID)!.fase).toBe('enviada'); expect(diaDe(0).find((p) => p.id === ID)!.estado).toBe('hecha')
  })
  it('lo que no quedó resuelto va dicho, con lo que faltó', async () => { const [m] = porQueVa(ID); expect(m!.texto).toBeTruthy(); marcaHecho(ID, 'llegue'); await envia(ID, { ...o, resueltos: [], nota: `${m!.texto}: Falta una pieza` }); const e = de('enviar')[0]!.termine; expect(Api.EntradaHecho.parse(e)).toMatchObject({ que: 'termine', resueltos: [], nota: `${m!.texto}: Falta una pieza` }) })
})
describe('el corte', () => {
  const K = { ...planDe(['terminales_ok'], abiertaDeMuestra())!, espera: { min: 5 } } as PlanCorte
  const abre = () => { for (const q of K.abre) cambia(ID, (t) => alAbrir(t, K, q.id, true, trabajoAhora(), Date.now())) }
  it('se guarda paso a paso y vuelve igual, con la espera entera', async () => {
    abre(); await un(); const p = de('campo')[0]!; expect(Api.EntradaCampoVisita.safeParse(entradaDe(p.datos, p.hecho)).success).toBe(true); const t = trabajoDe(ID)!; expect(Object.keys(t.abierto).sort()).toEqual(K.abre.map((q) => q.id).sort()); expect(quedaEspera(K, t, Date.now())! / 60e3).toBeCloseTo(5, 1)
    cambia(ID, (q) => alProbar(q, { q: 'vivo', ok: true, h: trabajoAhora(), ms: Date.now() })); await un(); expect(trabajoDe(ID)!.pruebas).toHaveLength(1); for (const q of de('campo')) expect(Api.EntradaCampoVisita.safeParse(entradaDe(q.datos, q.hecho)).success).toBe(true)
    // Mover un breaker borra lo medido, también en el servidor.
    cambia(ID, (q) => alAbrir(q, K, K.abre[0]!.id, false, trabajoAhora(), Date.now())); expect(trabajoDe(ID)!.pruebas).toHaveLength(0); await un(); expect(Object.entries(Object.assign({}, ...de('campo').map((q) => q.datos)) as object).filter(([k]) => k.startsWith('corte.pruebas.')).every(([, v]) => v === null)).toBe(true)
  })
  it('un cero medido en otro aparato no abre nada: hay que medir otra vez', () => {
    const ts = new Date(ahoraMs() - 36e5).toISOString(), si = Object.fromEntries(K.abre.map((q) => [q.id, ts])), en = K.sitios[0]!
    poner('campoVisita', { id: ID }, { ...SIN_CAMPO, corte: { ...SIN_CAMPO.corte, abierto: si, pruebas: { a: { q: 'vivo', ok: true, cuando: ts, sesion: 'x' }, b: { q: 'mide', en, v: 0, cuando: ts, sesion: 'x' }, c: { q: 'vivo', ok: true, cuando: ts, sesion: 'x' } } } }); son(8)
    const t = trabajoDe(ID)!; expect(t.pruebas).toHaveLength(0); expect(t.otraVez).toBe(true); expect(enCero(K, t, en)).toBe(false); expect(estadoCorte(K, t, Date.now())).toBe('mide')
  })
  it('volver a abrir lo que se había cerrado cuenta la espera desde ahora, también en otro aparato', async () => {
    const ts = new Date(ahoraMs() - 36e5).toISOString(), si = Object.fromEntries(K.abre.map((q) => [q.id, ts])), c = K.abre[0]!.id
    poner('campoVisita', { id: ID }, { ...SIN_CAMPO, corte: { ...SIN_CAMPO.corte, abierto: si, cerrado: { [c]: ts } } }); son(8); cambia(ID, (t) => alCerrar(t, c, false, trabajoAhora(), Date.now())); await un()
    const D = Object.assign({}, ...de('campo').map((q) => q.datos)) as Record<string, string>; for (const q of K.abre) expect(Date.parse(D[`corte.abierto.${q.id}`]!)).toBeGreaterThan(Date.parse(ts) + 35e5)
    anota(YO, ID, (l) => ({ ...l, abiertoMs: undefined })); subidasCambian(); expect(quedaEspera(K, trabajoDe(ID)!, Date.now())! / 60e3).toBeCloseTo(5, 1)
  })
  it('sin revisar por un técnico no se corta: ni se pregunta, ni hay orden, y se dice que queda', () => {
    const a = abiertaDe(ID)!, L = puestosCon(a.P, a.c, a.aplazado), claves = a.P.flatMap((p) => p.campos.map((c) => c.id))
    expect(claves).not.toContain('terminales_ok'); expect(claves).not.toContain('reapriete_hecho'); expect(L.flatMap((q) => q.K)).toEqual([]); expect(corteDePlantilla(a.P)).toBeUndefined()
    // El puesto sigue a la vista, vacío: lo que enseña es lo que queda.
    expect(L.find((q) => q.id === 'corte')).toMatchObject({ H: [], V: [], K: [] }); expect(a.aplazado!.flatMap((q) => q.claves)).toEqual(expect.arrayContaining(['terminales_ok', 'reapriete_hecho'])); expect(a.aplazado!.every((q) => q.que.length)).toBe(true); expect(borradorDe(a.c, nuevo('x'), a.aplazado)).toContain('Queda para otra visita')
    const o = { t: nuevo('x'), P: a.P, c: a.c, item: a.x, equipos: [], tipo: 'Preventiva', fecha: '', tecnico: { nombre: '', ini: '' }, resumen: '', piezas: [], proxima: (v: string) => v }, n = a.aplazado!.reduce((k, q) => k + q.que.length, 0)
    expect(informeDe({ ...o, aplazado: a.aplazado }).pendientes - informeDe(o).pendientes).toBe(n); expect(JSON.stringify(informeDe({ ...o, aplazado: a.aplazado }).revisado)).toContain('Pendiente')
  })
  it('sin nada anotado no hay borrador para el cliente: se pide, que sin él el servidor no la acepta', () => {
    const a = abiertaDe(ID)!, t = nuevo('x'); expect(borradorDe(a.c, t)).toBe(''); expect(faltaResumen(borradorDe(a.c, t)).map((f) => f.clave)).toEqual(['resumen_cliente']); expect(faltaResumen('  ')).toHaveLength(1)
    expect(faltaResumen(borradorDe(a.c, contesta(t, a.P, 'queda_operando', true)))).toEqual([])
    const de = (v: number[]) => borradorDe({ ...a.c, string: v.map((_, i) => ({ id: `s${i}`, nombre: '' })) } as typeof a.c, { ...t, r: Object.fromEntries(v.map((x, i) => [`string_corriente#s${i}`, x])) })
    expect(de([8, 7.8])).toContain('rinden igual'); expect(de([8, 3])).toBe('') // otra orientación: no es una avería
  })
  it('con él, lo que toca bornes queda cerrado hasta medir cero', () => { const a = abiertaDe(ID)!, P = plantillaDe(VISITA.plantilla, a.x, true).pasos.filter((p) => p.aplicaA.includes(a.x.tipo)), L = puestosDe(P, a.c), t = nuevo('x'), k = L.find((q) => q.id === 'tablero')!; expect(L.some((q) => q.id === 'corte')).toBe(true); expect(k.K.map((h) => h.clave)).toContain('terminales_ok'); expect(contesta(t, P, 'terminales_ok', true).r).toEqual({}); expect(cuentaDe(k, P, t).F.length).toBeGreaterThan(0) })
})

it('en el informe del cliente, de lo que no se pudo mirar no se dice que se revisó', () => {
  const a = abiertaDe(ID)!, P = plantillaDe(VISITA.plantilla, a.x).pasos.filter((p) => p.aplicaA.includes(a.x.tipo)), q = puestosDe(P, a.c).find((z) => z.id === 'link')!, k = [...q.H, ...q.V][0]!.clave
  const con = (r: Record<string, unknown>) => informeDe({ t: { ...nuevo('x'), r } as never, P, c: a.c, item: a.x, equipos: [], tipo: 'Preventiva', fecha: '', tecnico: { nombre: '', ini: '' }, resumen: '', piezas: [], proxima: (v) => v }).revisado
  const S = P.flatMap((p) => camposDe(p, a.c)).filter((h) => h.campo.id === 'string_corriente').map((h) => h.clave), da = (v: number) => con(Object.fromEntries(S.map((c, i) => [c, i ? 8 : v]))).find((z) => z.id === 'strings')
  expect(S.length).toBeGreaterThan(1); expect(da(3)).toMatchObject({ nota: 'bien', dice: `${S.length} medidos` }); expect(da(0.2)).toMatchObject({ nota: 'mal', dice: 'Uno no produce' }) // otra orientación no es una falla; uno muerto, sí
  expect(con({})).toEqual([]); expect(con({ [k]: true })).toMatchObject([{ id: 'link', nota: 'bien' }]); expect(con({ [k]: { noMedido: 'Sin acceso' } })).toMatchObject([{ id: 'link', nota: 'sin', dice: 'No se pudo revisar' }])
})
describe('lo que se sumó a la visita', () => {
  const QUE = 'cotizacion:00000000-0000-4000-8000-000000000042'
  /** Algo nuevo en la casa de la visita, que no estaba cuando se la pusieron. */
  const sumado = () => poner('miAgenda', {}, { ...MIA, agenda: { ...MIA.agenda, motivos: [...MIA.agenda.motivos, { ...MIA.agenda.motivos[0]!, id: QUE, casa: MIA.agenda.visitas.find((v) => v.id === ID)!.casa, tipo: 'cotizacion', texto: 'Protector', grave: false }] } })
  const pon = () => { sumado(); subidasCambian() }
  it('se dice cuál es, para preguntar si quedó hecho', () => { expect(sumadosA(ID)).toEqual([]); pon(); expect(sumadosA(ID)).toEqual([{ id: QUE, texto: 'Protector' }]) })
  it('la respuesta se guarda sin señal, con una clave que la API acepta', async () => {
    cambia(ID, (t) => ({ ...t, notas: { [SUMADO + QUE]: 'no' } })); await un()
    const p = de('campo')[0]!; expect(Api.EntradaCampoVisita.parse(entradaDe(p.datos, p.hecho)).notas).toEqual({ [SUMADO + QUE]: 'no' })
  })
})
