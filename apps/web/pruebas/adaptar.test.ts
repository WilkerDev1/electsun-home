/** Lo que contesta la API → lo que enseñan las pantallas, sobre respuestas grabadas de la demostración (`herramientas/grabar.mjs`). */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { balance, en, N, num } from '../src/datos/modelo.ts'
import { casoDeFicha, espera, estadoConCaso, principal, puestaDeFicha } from '../src/fuentes/real/adaptar/caso.ts'
import { ahoraDe, aTramos, deHoras, diaDeHistoria, esperadoDe } from '../src/fuentes/real/adaptar/dia.ts'
import { asuntoDe, bateriaDe, citasDe, estadoFlota, jornadaDe, serieHoy, viva } from '../src/fuentes/real/adaptar/flota.ts'
import { fotoDe, hechosDe, rato } from '../src/fuentes/real/adaptar/historial.ts'
import { barras, cortesDeFicha, llegadas } from '../src/fuentes/real/adaptar/monitoreo.ts'
import { entradasDe, juntos, lecturasDeAhora, limitesDeFicha, nominalDe, sistemaDeFicha } from '../src/fuentes/real/adaptar/sistema.ts'
import { conHora, corta, desdeCuando, deTs, diaDe, larga, medianoche, msDe, ZONA } from '../src/fuentes/real/adaptar/tiempo.ts'

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const ficha = (n: string) => Api.FichaSistema.parse(lee(`${n}-ficha`)), historia = (n: string) => Api.Historia.parse(lee(`${n}-historia`))
const FLOTA = Api.Flota.parse(lee('flota')), naco = ficha('naco'), haina = ficha('haina'), maestros = ficha('maestros'), bavaro = ficha('bavaro'), gazcue = ficha('gazcue')
const de = (n: string) => FLOTA.sistemas.find((s) => s.nombre === n)!, MS = Date.parse(FLOTA.ts), AHORA = deTs(FLOTA.ts), HOY = '2026-12-26'
/** Una cifra de una pantalla: o se sabe o es «—». Nunca «NaN», «undefined» ni un cero puesto en su lugar. */
const textos = (x: unknown): string[] => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(textos) : [])

describe('la hora es la del sistema', () => {
  it('las 4:33 pm universales son las 12:33 pm en Santo Domingo, del mismo día', () => { expect(AHORA.dia).toBe(diaDe(HOY)); expect(AHORA.h).toBeCloseTo(12.557, 2) })
  it('a las 11 pm de allí sigue siendo hoy, aunque en universal ya sea mañana', () => expect(deTs('2026-12-27T03:00:00Z')).toMatchObject({ dia: diaDe(HOY), h: 23 }))
  it('la medianoche y la vuelta cuadran también donde cambian la hora', () => { for (const z of [ZONA, 'America/New_York', 'Europe/Madrid']) for (const d of ['2026-03-08', '2026-03-29', '2026-11-01', HOY]) expect(deTs(new Date(medianoche(diaDe(d), z)).toISOString(), z)).toMatchObject({ dia: diaDe(d), h: 0 }); expect(msDe(diaDe(HOY), 12)).toBe(Date.parse('2026-12-26T16:00:00Z')) })
  it('las fechas se leen en español', () => { expect(corta(diaDe(HOY), false)).toBe('26 dic'); expect(larga(diaDe(HOY), true)).toBe('Sábado 26 de diciembre') })
})

describe('un día', () => {
  const h = historia('naco'), ini = medianoche(diaDe(HOY)), d = diaDeHistoria(h, HOY, ZONA, null, ahoraDe(naco.lectura!, AHORA.h))
  it('pasa de W a kW y de tramos de 5 minutos a 10 sin moverlos de sitio', () => {
    const p = h.puntos.find((q) => Date.parse(q.ts) === ini + 8 * 36e5 + 20 * 6e4)!, antes = h.puntos[h.puntos.indexOf(p) - 1]!
    expect(d.pv[50]).toBeCloseTo((p.pv! + antes.pv!) / 2000, 6)
  })
  it('no hay nada medido después de ahora', () => { const j = Math.ceil(AHORA.h * 6); for (const c of [d.pv, d.casa, d.bateria, d.calle, d.soc]) expect(c.slice(j + 1).every((x) => x === null)).toBe(true) })
  it('ahora es la última lectura, no la media del tramo', () => expect(en(d.pv, AHORA.h)).toBe((naco.lectura!.valores['pv.potencia'] as number) / 1000))
  it('un hueco se queda en hueco: ni cero ni una raya que lo cruce', () => {
    const roto = { ...h, puntos: h.puntos.map((p, i) => (i >= 60 && i < 72 ? { ...p, pv: null, carga: null } : p)) }, r = diaDeHistoria(roto, HOY, ZONA, null, null)
    expect(r.pv.slice(31, 36)).toEqual([null, null, null, null, null]); expect(r.pv[20]).not.toBeNull()
  })
  it('sin historia todo es hueco, y las cuentas no se inventan', () => {
    const r = diaDeHistoria(undefined, HOY, ZONA, null, null), b = balance(r)
    expect(r.pv.every((x) => x === null)).toBe(true); expect([b.sol, b.casa, b.comprada, b.solCalle, b.independencia]).toEqual([null, null, null, null, null]); expect(num(b.sol)).toBe('—')
  })
  it('los kWh son los del contador del equipo', () => expect(balance(d)).toMatchObject({ sol: h.totales.pv, casa: h.totales.carga, comprada: h.totales.importada }))
  it('una inyección a red no tiene batería: ni carga ni 0 %', () => { const r = diaDeHistoria(historia('haina'), HOY, ZONA, null, ahoraDe(haina.lectura!, AHORA.h)); expect(r.soc.every((x) => x === null)).toBe(true); expect(r.bateria.every((x) => x === null)).toBe(true) })
  it('la media de un tramo solo cuenta lo leído', () => expect(aTramos([{ ts: new Date(ini + 3e5).toISOString(), v: null }, { ts: new Date(ini + 6e5).toISOString(), v: 8 }], ini, (p) => p.v)[1]).toBe(8))
  it('una serie por horas no rellena la hora que falta', () => { const c = deHoras([{ h: 8.5, w: 1000 }, { h: 9.5, w: null }, { h: 10.5, w: 3000 }], N); expect(c[51]).toBeCloseTo(1); expect(c[57]).toBeNull(); expect(c[63]).toBeCloseTo(3) })
})

describe('lo esperado', () => {
  const horas = Array.from({ length: 24 }, (_, i) => ({ ts: new Date(medianoche(diaDe(HOY)) + i * 36e5).toISOString(), kwh: i > 6 && i < 18 ? 4 : 0, alto: 5, bajo: 3, nubosidad: 0, temperaturaC: 25, lluvia: null })) as unknown as Api.Pronostico['horas']
  const p = { motivo: null, fuente: 'emulador', horas } as unknown as Api.Pronostico
  it('el clima simulado no se pone junto a lecturas de verdad', () => { expect(esperadoDe(HOY, ZONA, 18.5, -69.9, p, null, true).esperado.every((x) => x === null)).toBe(true); expect(esperadoDe(HOY, ZONA, 18.5, -69.9, p, null, false).esperado[72]).toBeCloseTo(4) })
  it('sin pronóstico, un día normal con la forma del sol y su misma energía', () => { const e = esperadoDe(HOY, ZONA, 18.5, -69.9, undefined, 40, true).esperado; expect(e.reduce((a: number, x) => a + (x ?? 0), 0) / 6).toBeCloseTo(40, 3); expect(e[0]).toBe(0); expect(e[74]).toBeGreaterThan(e[50]!) })
  it('sin nada con qué estimarlo, no hay línea', () => expect(esperadoDe(HOY, ZONA, 18.5, -69.9, undefined, null, true).esperado.every((x) => x === null)).toBe(true))
})

describe('la flota', () => {
  it('cada sistema, en su estado', () => expect(Object.fromEntries(FLOTA.sistemas.map((s) => [s.nombre, estadoFlota(s)]))).toMatchObject({ 'Villa Naco': 'bien', 'Nave Industrial Haina': 'falla', 'Villa Coral Bávaro': 'sindatos', 'Casa Los Maestros': 'sindatos' }))
  it('el asunto en pocas palabras, con lo que dice el equipo', () => { expect(asuntoDe(FLOTA, de('Nave Industrial Haina'))).toBe('Resistencia de aislamiento baja'); expect(asuntoDe(FLOTA, de('Villa Coral Bávaro'))).toBe('Sin conexión'); expect(asuntoDe(FLOTA, de('Casa Los Maestros'))).toBe('Aún sin conectar'); expect(asuntoDe(FLOTA, de('Villa Naco'))).toBeUndefined() })
  it('sin luz manda sobre un aviso, pero no sobre una falla', () => { const s = de('Villa Naco'), sin = { ...s, situacion: { ...s.situacion, calle: 'sin_luz' as const } }; expect(estadoFlota({ ...sin, estado: 'aviso' })).toBe('sinluz'); expect(estadoFlota({ ...sin, estado: 'falla' })).toBe('falla') })
  it('sin conexión no hay potencia, ni cero', () => expect(viva(de('Villa Coral Bávaro'))).toMatchObject({ pv: null, casa: null, soc: null }))
  it('«sin batería» y «tiene, no se sabe de cuánto» no son lo mismo', () => { expect(bateriaDe(de('Casa Gazcue'))).toBe(0); expect(bateriaDe(de('Villa Naco'))).toBeGreaterThan(0); expect(num(bateriaDe(de('Villa Naco')))).toBe('—') })
  it('la curva de hoy acaba en la lectura de ahora; la de un sistema callado, donde se calló', () => { const n = serieHoy(de('Villa Naco'), FLOTA.ts, ZONA, AHORA.h); const antes = de('Villa Naco').chispa.at(-2)! / 1000; expect(n[75]).toBeCloseTo(antes + ((1.307 - antes) * (12.5 - 11.5)) / (AHORA.h - 11.5), 6); expect(n.slice(76).every((x) => x === null)).toBe(true); expect(serieHoy(de('Villa Coral Bávaro'), FLOTA.ts, ZONA, AHORA.h).slice(3).every((x) => x === null)).toBe(true) })
})

describe('la agenda', () => {
  const V = FLOTA.agenda, yo = V[0]!.tecnicoId, C = citasDe(V, ZONA, AHORA.dia, yo)
  it('van por fecha, en la hora del sistema', () => { expect(C[0]).toMatchObject({ dia: AHORA.dia, hora: 15, dura: 2, hecha: false }); expect(C.map((c) => c.dia * 24 + c.hora)).toEqual([...C.map((c) => c.dia * 24 + c.hora)].sort((a, b) => a - b)) })
  it('la jornada es la de hoy mientras quede algo; luego, la siguiente', () => { expect(jornadaDe(C, AHORA.dia)).toMatchObject({ dia: AHORA.dia, k: 0 }); expect(jornadaDe(C.map((c) => (c.dia === AHORA.dia ? { ...c, hecha: true } : c)), AHORA.dia)!.dia).toBe(AHORA.dia + 1); expect(jornadaDe([], AHORA.dia)).toBeNull() })
  it('una visita abierta sigue siendo de hoy aunque empezara ayer', () => expect(citasDe([{ ...V[0]!, estado: 'en_curso', programada: '2026-12-25T19:00:00Z' }], ZONA, AHORA.dia, yo)[0]).toMatchObject({ dia: AHORA.dia, enCurso: true }))
  it('las de otra persona no salen, las que no son de nadie sí', () => expect(citasDe([{ ...V[0]!, tecnicoId: '00000000-0000-4000-8000-000000000001' }, { ...V[1]!, tecnicoId: null }], ZONA, AHORA.dia, yo)).toHaveLength(1))
  it('si nadie dijo lo que dura, no se sabe', () => expect(citasDe([{ ...V[0]!, duracionMin: undefined }], ZONA, AHORA.dia, yo)[0]!.dura).toBeNull())
})

describe('la ficha', () => {
  it('una entrada por cada seguimiento del inversor, con sus strings', () => { expect(entradasDe(naco.sistema).map((e) => [e.mppt, e.nombre, e.n])).toEqual([[1, 'String 1', 8], [2, 'String 2', 6], [3, 'String 3', 6]]); const S = naco.sistema.strings, dos = entradasDe({ ...naco.sistema, strings: [S[0]!, { ...S[1]!, mppt: 1 }] }); expect(dos).toHaveLength(1); expect(dos[0]).toMatchObject({ nombre: 'Strings 1 y 2', n: 14, serie: 8 }); expect(juntos(['Norte', 'String 2'])).toBe('Norte y String 2') })
  it('lo que marca el inversor, con su unidad', () => { const l = lecturasDeAhora(entradasDe(naco.sistema), naco.lectura, -1); expect(l.strings[0]!.v).toBe(naco.lectura!.valores['pv.1.tension']); expect(l.strings[0]!.kw!).toBeLessThan(10); expect(l.bateriaV).toBe(naco.lectura!.valores['bateria.tension']) })
  it('sin lectura todo falta y nada es cero', () => { const l = lecturasDeAhora(entradasDe(maestros.sistema), null, -1); expect([l.inversorKw, l.inversorTemp, l.calleV, l.bateriaV, l.strings[0]!.v, l.strings[0]!.kw]).toEqual([null, null, null, null, null, null]) })
  it('lo que nadie anotó se escribe «—»', () => { for (const f of [naco, haina, maestros, bavaro, gazcue]) { const s = sistemaDeFicha(f, AHORA.dia, 1, 0); expect(s.equipos.map((e) => e.id)).toContain('inversor'); expect(textos(s).some((t) => /NaN|undefined|null/.test(t))).toBe(false); expect(num(s.tarifa)).toBe('—') } })
  it('sin batería no aparece una', () => { const s = sistemaDeFicha(gazcue, AHORA.dia, 1, 0); expect(s.planta.bateriaKwh).toBe(0); expect(s.equipos.some((e) => e.id === 'bateria')).toBe(false) })
  it('los límites salen de la ficha del equipo; lo que no trae, falta', () => { const l = limitesDeFicha(naco); expect(l.mppt).toEqual([120, 500]); for (const f of [naco, haina, maestros]) for (const v of Object.values(limitesDeFicha(f))) expect(v === null || Array.isArray(v) || Number.isFinite(v)).toBe(true) })
  it('la calle se compara con lo anotado, y nunca con lo deducido de lo medido', () => {
    const R = { tensionFasesV: 240, tensionNeutroV: 120, fases: 1 as const, frecuenciaHz: 60 as const, origen: 'anotada' as const, anotadaPor: null, fecha: null }
    expect([nominalDe(R, 118), nominalDe(R, 238), nominalDe(R, null), nominalDe(R, 101), nominalDe({ ...R, tensionNeutroV: null }, 118)]).toEqual([120, 240, 240, 120, 240])
    expect([nominalDe({ ...R, origen: 'propuesta' }, 238), nominalDe(null, 238), nominalDe(undefined, 238)]).toEqual([null, null, null])
  })
})

describe('lo que hay que atender', () => {
  const caso = (f: Api.FichaSistema) => casoDeFicha(f, AHORA.dia, MS, ZONA, null)
  it('en un sistema sano no hay caso', () => expect(caso(naco)).toBeNull())
  it('una marca de averiado no tapa la falla que prueba el equipo', () => { expect(haina.casos[0]!.clave).toBe('averiado'); expect(principal(haina.casos)!.clave).toBe('falla_equipo'); expect(caso(haina)).toMatchObject({ titulo: 'Resistencia de aislamiento baja', tono: 'mal' }) })
  it('dice qué medir y cuánto debe dar, pero no los pasos, que nadie ha revisado', () => { const c = caso(haina)!; expect(c.pasos).toEqual([]); expect(c.medir!.length).toBe(haina.casos[1]!.medir!.length); expect(c.medir!.map((m) => m.espera)).toContain('Más de 1 MΩ'); expect(c.lleva.length).toBeGreaterThan(0) })
  it('sin conexión se cuenta desde la última lectura', () => expect(caso(bavaro)).toMatchObject({ titulo: 'Sin conexión', tono: 'cal', prueba: 'mudo', desde: expect.stringMatching(/^24 dic, \d{1,2}:\d\d [ap]m$/) }))
  it('los días que ya pasó, una vez cada uno; la batería, también', () => {
    const base = haina.casos[1]!, luz = { ...base, clave: 'sin_red' as const, alertaId: null, titulo: 'Se fue la luz', antes: ['2026-12-26T09:00:00Z', '2026-12-24T15:00:00Z', '2026-12-24T18:00:00Z', '2026-12-20T18:00:00Z'].map((desde) => ({ desde, hasta: null })), pruebas: [{ clave: 'red.tension', etiqueta: 'Tensión de red', unidad: 'V', valor: { valor: 0, tipo: 'medido' as const }, limite: null, ts: null }, { clave: 'bateria.soc', etiqueta: 'Carga de la batería', unidad: '%', valor: { valor: 100, tipo: 'medido' as const }, limite: null, ts: null }] }
    const c = caso({ ...naco, casos: [luz] })!; expect(c.antes).toBe('También hoy y el 24 dic y 20 dic'); expect(c.datos.map((d) => `${d.v} ${d.u} ${d.t}`)).toEqual(['100 % en la batería', '0 V tensión de red'])
  })
  it('un caso abierto no convive con «Bien», aunque la lista aún no lo sepa', () => { const f = ficha('naco-falla'); expect(estadoConCaso('bien', f)).toEqual({ estado: 'aviso', asunto: 'String 3 sin corriente', avisoDesde: '2026-12-26T16:35:00.000Z' }); expect(estadoConCaso('falla', f)).toBeNull(); expect(estadoConCaso('bien', naco)).toBeNull(); expect(estadoConCaso('bien', undefined)).toBeNull() })
  it('un sistema recién puesto enseña lo que falta para terminar', () => { expect(caso(maestros)).toMatchObject({ prueba: 'puesta' }); const p = puestaDeFicha(maestros, AHORA.dia, MS); expect(p).toHaveLength(maestros.puesta!.pasos.length); expect(p.every((q) => !q.on)).toBe(true) })
  it('ningún texto lleva un hueco dentro', () => { for (const f of [haina, maestros, bavaro]) expect(textos(caso(f)).filter((t) => /NaN|undefined|null/.test(t))).toEqual([]) })
  it('el valor esperado, como se dice', () => { expect(espera({ min: 120, max: 500 }, 'V')).toBe('120 a 500 V'); expect(espera({ min: null, max: 75 }, '°C')).toBe('Hasta 75 °C'); expect(espera({ min: null, max: null }, 'V')).toBe('—') })
  it('un string sin corriente dice cuál y lo que falta es estimado', () => { const f = ficha('naco-falla'), c = casoDeFicha(f, AHORA.dia, Date.parse(f.ts), ZONA, 0.3)!; expect(c.prueba).toBe('strings'); expect(c.titulo).toMatch(/String \d sin corriente/); for (const d of c.datos.filter((q) => q.t === 'sin producir')) expect(d.v).toMatch(/^≈/) })
})

describe('el historial y sus fotos', () => {
  const H = Api.PaginaHistorial.parse(lee('naco-historial')), F = Api.PaginaFotos.parse(lee('naco-fotos')), S = naco.sistema.strings, L = hechosDe(H.filas, F.filas, S, ZONA, AHORA.dia, () => undefined)
  it('lo último va primero y nada se repite', () => { expect(L.map((q) => q.hace)).toEqual([...L.map((q) => q.hace)].sort((a, b) => a - b)); expect(new Set(L.map((q) => q.id)).size).toBe(L.length) })
  it('los hallazgos de una visita van dentro de ella, no sueltos', () => { const dentro = H.filas.filter((q) => q.tipo === 'hallazgo' && H.filas.some((v) => v.tipo === 'visita' && v.visitaId === q.visitaId)); expect(L).toHaveLength(H.filas.length - dentro.length); expect(L.flatMap((q) => q.hallazgos ?? [])).toHaveLength(dentro.length) })
  it('cada foto está en su visita y con un rótulo que cabe', () => { expect(L.flatMap((q) => q.fotos ?? [])).toHaveLength(F.filas.filter((f) => H.filas.some((q) => q.tipo === 'visita' && q.visitaId === f.visitaId)).length); for (const f of F.filas) expect(fotoDe(f).t).not.toMatch(/:| · /) })
  it('las corrientes van en el orden de los strings, y si falta una no se corren de sitio', () => { const v = H.filas.find((q) => q.visita?.medidas.some((m) => m.campo.startsWith('string_corriente#')))!, M = v.visita!.medidas.filter((m) => m.campo.startsWith('string_corriente#')); expect(L.find((q) => q.id === v.id)!.strings).toEqual(S.map((s) => M.find((m) => m.campo.endsWith(s.id))!.valor)) })
  it('un aviso dice a qué hora empezó y cuánto duró, y uno abierto, cuánto lleva', () => {
    const fila = (id: string, ts: string, hasta: string | null) => ({ ...H.filas.find((q) => q.tipo === 'alerta')!, id, tipo: 'alerta' as const, ts, hasta, abierto: !hasta, quien: null, titulo: id }), hoy = diaDe('2026-12-26'), ms = Date.parse('2026-12-27T01:00:00Z')
    const V = hechosDe([fila('uno', '2026-12-26T21:16:46Z', '2026-12-26T21:27:28Z'), fila('corto', '2026-12-26T20:00:00Z', '2026-12-26T20:00:20Z'), fila('sigue', '2026-12-26T23:00:00Z', null), fila('cruza', '2026-12-26T02:00:00Z', '2026-12-26T06:00:00Z')], [], [], ZONA, hoy, () => undefined, ms)
    expect(Object.fromEntries(V.map((q) => [q.titulo, [q.cuando, q.hasta, q.lapso].map((t) => t?.replace(/\u00a0/g, ' '))]))).toEqual({ uno: ['Hoy, 5:16 pm', '5:27 pm', 'duró 11 min'], corto: ['Hoy, 4:00 pm', '4:00 pm', 'duró menos de 1 min'], sigue: ['Hoy, 7:00 pm', undefined, 'sigue abierto, lleva 2 h'], cruza: ['Ayer, 10:00 pm', 'hoy, 2:00 am', 'duró 4 h'] })
  })
  it('todo aviso guardado sale con su hora', () => { const A = L.filter((q) => q.que === 'aviso'); expect(A.length).toBeGreaterThan(0); for (const q of A) expect(q.cuando).toMatch(/, \d{1,2}:\d\d\s[ap]m$/) })
  it('«desde» lleva el artículo que toca', () => { expect(['5:16 pm', '1:05 pm', '12:30 am', '24 dic, 3:00 pm', 'Ayer, 7:20 pm'].map(desdeCuando)).toEqual(['desde las 5:16 pm', 'desde la 1:05 pm', 'desde las 12:30 am', 'desde el 24 dic, 3:00 pm', 'desde ayer, 7:20 pm']); expect(conHora({ dia: 100, h: 15 }, 103)).toMatch(/^\d+ \w{3}, 3:00\spm$/); expect(rato(59_000)).toBe('menos de 1 min') })
  it('sin historial no hay nada que enseñar', () => expect(hechosDe([], [], [], ZONA, AHORA.dia, () => undefined)).toEqual([]))
})

describe('el Link', () => {
  it('sin conexión no hay barras; con cable, todas; con wifi, según la señal', () => expect([barras(-50, false, false), barras(null, true, true), barras(-60, true, false), barras(-90, true, false), barras(null, true, false)]).toEqual([0, 4, 4, 1, 0]))
  it('los cortes van del más nuevo al más viejo, en días y horas de allí', () => { const c = cortesDeFicha(bavaro.monitoreo, ZONA, AHORA.dia, AHORA.h); expect(c).toHaveLength(bavaro.monitoreo.cortes.length); expect(c.map((q) => q.dia)).toEqual([...c.map((q) => q.dia)].sort((a, b) => a - b)); for (const q of c) expect(q.hasta).toBeGreaterThan(q.desde) })
  it('una media hora de la que no se sabe no cuenta como que llegó', () => { const f = llegadas(bavaro.monitoreo, AHORA.dia); expect(f(400, 3)).toBeNull(); expect(f(0, 10)).not.toBe('llego') })
})

describe('sin hora no se escribe «desde»', () => {
  // Recién instalado y sin ninguna lectura, salía «Lee desde el» y «desde el» a secas.
  it('vacío es vacío, y con hora sigue igual', () => { expect(desdeCuando('')).toBe(''); expect(desdeCuando('9:40 am')).toBe('desde las 9:40 am') })
})
