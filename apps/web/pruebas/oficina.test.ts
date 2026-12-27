/** La oficina: lo que ve el administrador, lo que se manda al servidor y lo que nadie más recibe. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Api, type NombreApi } from '@electsun/contratos'
import { elegidoDe, kmTexto, seDeshace, suyosDe, tecnicoDeItem } from '../src/datos/app.ts'
import { FLOTA, linkDeItem, totalFlota, vivoDe } from '../src/datos/flota.ts'
import { abre, mediaRinde, esNuevo, huecoDe, agendar, alFallar, anotarRespuesta, atender, borrar, cancelar, caminoDe, confirmar, corregir, cotizacionDe, cosaDe, cotizar, cuantasPorAgendar, cubre, deQuien, deshacerRespuesta, sePuedeBorrar, sePuedeDesdecir, huecosPara, enviar, pasarASistema, horasDe, idSuelta, lee, llego, lunes, mesesDinero, mover, pagar, porAgendar, porCobrar, renovar, rindeDe, rindeHoy, sinRinde, tecnico, TECNICOS } from '../src/datos/negocio.ts'
import { diaDeSistema, momentoDe } from '../src/datos/sistemas.ts'
import { enMoneda, mixta, monedaDe } from '../src/pantallas/admin/comun.tsx'
import { cifraEscrita, saludEscrita } from '../src/ui/cifraEscrita.ts'
import { deTs, diaDe, fechaDe } from '../src/fuentes/real/adaptar/tiempo.ts'
import { ErrorDatos, type Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, hora, parar, poner, ponerAhora, publicar, red } from '../src/fuentes/real/tienda.ts'

const J = (n: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const CLIENTE = '00000000-0000-4000-8000-0000000000c1', GRABADAS = J('admin-cotizaciones') as Api.PaginaCotizaciones, COT: Api.PaginaCotizacionesTodas = { ...GRABADAS, filas: GRABADAS.filas.map((c) => ({ ...c, clienteId: CLIENTE })) }, F0 = Api.Flota.parse(J('admin-flota')), LISTA = { consulta: { pagina: 1, porPagina: 200 } } as const, NACO = F0.sistemas.find((s) => s.nombre === 'Villa Naco')!.id, S0 = Api.Sistema.parse(J('admin-naco-sistema'))
type Pedido = { n: NombreApi; id?: string; entrada?: unknown; consulta?: unknown }
const HASTA = '2026-12-27T15:36:00.000Z', pedidos: Pedido[] = []; let falla: ErrorDatos | null = null
/** Lo que contesta el servidor al escribir. Al cotizar, la cotización: lo mandado, salvo que la prueba diga otra cosa. */
let guardada: Record<string, unknown> | null = null
const contesta = (n: NombreApi, e: unknown) => ({ id: '00000000-0000-4000-8000-0000000000aa', ...(/^(cotizar|editarCotizacion)/.test(n) && { duracionMin: null, moneda: 'DOP', ...(e as object), estado: (e as { borrador?: boolean }).borrador ? 'borrador' : 'enviada', ...guardada }), ...(/^(pagarFactura|atenderSolicitud)$/.test(n) && guardada) })
const fuente = { pedir: (n: NombreApi, p: Pedido) => { pedidos.push({ n, id: p.id, entrada: p.entrada, ...(/^deshacer(Pago|Atender)/.test(n) && { consulta: p.consulta }) }); return p.entrada === undefined && !/^(borrar|deshacerRespuesta)/.test(n) ? new Promise(() => {}) : falla ? Promise.reject(falla) : Promise.resolve(contesta(n, p.entrada)) }, escuchar: () => () => {} } as unknown as Fuente
const manda = () => pedidos.filter((p) => p.entrada !== undefined), un = () => new Promise((ok) => setTimeout(ok, 0))
const ROL = { administrador: 'admin', tecnico: 'tecnico', cliente: 'cliente' } as const
function entra(rol: keyof typeof ROL, cambia: (f: Api.Flota) => Api.Flota = (f) => f) {
  pedidos.length = 0; falla = null; guardada = null; const f = cambia(Api.Flota.parse(J(`${ROL[rol]}-flota`))), yo = rol === 'tecnico' ? F0.tecnicos!.find((t) => t.sistemas === 8)!.id : '00000000-0000-4000-8000-000000000001'
  arrancar(fuente, { id: yo, nombre: 'Persona', correo: 'p@example.com', rol }); poner('flota', {}, f)
  if (rol === 'administrador') { poner('listaCotizacionesTodas', LISTA, COT); poner('listaFacturas', LISTA, J('admin-facturas')); poner('tecnicos', {}, J('admin-tecnicos')); for (const s of f.sistemas) poner('sistema', { id: s.id }, { ...S0, id: s.id, contrato: s.id === NACO ? S0.contrato : null }) }
  ponerAhora(Date.parse(f.ts) + 1000)
}
afterEach(parar)

describe('cada papel, lo suyo', () => {
  it('el administrador tiene su dinero, sus contratos y su gente', () => { entra('administrador'); const E = lee(); expect([E.solicitudes.length, E.cotizaciones.length, E.facturas.length, E.contratos.length]).toEqual([2, 4, 2, 1]); expect(TECNICOS.map((t) => t.nombre).sort()).toEqual(['Daniela Demo', 'Rafael Demo']) })
  it.each(['tecnico', 'cliente'] as const)('%s: ni se le enseña ni se pide nada de la oficina', async (rol) => {
    entra(rol); await un(); const E = lee(); expect([E.solicitudes, E.cotizaciones, E.facturas, E.contratos]).toEqual([[], [], [], []])
    for (const x of FLOTA) { abre(x.id); vivoDe(x, 0) } ponerAhora(hora.ms + 1000); await un()
    expect(pedidos.map((p) => p.n).filter((n) => /cotizacion|factura|cliente|tecnicos|contrato|dinero/i.test(n))).toEqual([])
  })
  it('lo que se le manda al técnico no trae ningún importe, ni al cliente la gente de Electsun', () => {
    const busca = (x: unknown, k: RegExp, r: string[] = [], en = ''): string[] => { if (Array.isArray(x)) x.forEach((v) => busca(v, k, r, en)); else if (x && typeof x === 'object') for (const [q, v] of Object.entries(x)) { if (k.test(q) && v !== null && !(Array.isArray(v) && !v.length)) r.push(`${en}.${q}`); busca(v, k, r, `${en}.${q}`) } return [...new Set(r)] }
    const t = J('tecnico-flota'), c = J('cliente-flota'); expect(busca(t, /^(total|subtotal|precio|importe|cuota|costo.*|tarifa.*|moneda|facturas)$/)).toEqual([]); expect(c.tecnicos).toBeNull(); expect(c.sistemas).toHaveLength(1); expect(c.facturas?.every((f: { sistemaId: string }) => f.sistemaId === c.sistemas[0].id) ?? true).toBe(true)
  })
  it('al salir uno y entrar otro no queda nada del primero', () => { entra('administrador'); expect(lee().facturas.length).toBeGreaterThan(0); entra('tecnico'); expect(lee().facturas).toEqual([]); expect(TECNICOS.map((t) => t.id)).not.toContain(F0.tecnicos!.find((t) => t.sistemas === 4)!.id) })
})

describe('lo que aún no ha llegado no es cero', () => {
  it('sin las listas, no se sabe', () => { pedidos.length = 0; arrancar(fuente, { id: '00000000-0000-4000-8000-000000000001', nombre: 'P', correo: 'p@example.com', rol: 'administrador' }); expect(['facturas', 'cotizaciones', 'contratos', 'solicitudes'].map((q) => llego(q as 'facturas'))).toEqual([false, false, false, false]); expect(elegidoDe('cotizacion')).toBeNull() })
  it('un mes sin cobros sí es cero, y la cuota que nadie ha dicho no', () => { entra('administrador'); expect(mesesDinero(lee().facturas).at(-1)!.cobrado).toBe(0); expect(lee().contratos[0]!.cuota).toBeNaN() })
  it('la factura que cubre el contrato no es dinero: ni se debe ni se cobró', () => { entra('administrador'); expect(lee().facturas.map((f) => f.numero)).not.toContain('FAC-DEMO-0001'); expect(porCobrar(lee().facturas).map((f) => f.total)).toEqual([10030]) })
  it('el rendimiento de cada día es el del servidor: sin pedir, «cargando»; sin medir, un hueco con su porqué', () => {
    entra('administrador'); const x = FLOTA.find((q) => q.id === NACO)!; expect(rindeDe(x, 0).slice(0, 14).every((v) => Number.isNaN(v))).toBe(true)
    // El 20 el Link empezó a media tarde: llegó algo, pero no dice cómo rinde.
    const dias = Array.from({ length: 14 }, (_, i) => `2026-12-${12 + i}`), M: Record<string, Api.SinMedir> = { '2026-12-19': 'sin_datos', '2026-12-20': 'sin_datos', '2026-12-21': 'bateria_llena' }
    poner('rendimientoFlota', { consulta: { dias: 14 } }, { dias, sistemas: [{ sistemaId: NACO, desde: '2026-12-01', kwh: dias.map((d) => (d === '2026-12-19' ? null : d === '2026-12-20' ? 9 : 40)), esperadoKwh: dias.map(() => 42), rinde: dias.map((d) => (M[d] ? null : 0.952)), sinMedir: dias.map((d) => M[d] ?? null), supuesto: [] }] }); ponerAhora(hora.ms + 1000)
    const r = rindeDe(x, 0), k = (d: number) => 14 - (26 - d); expect(r).toHaveLength(15); expect(r[k(23)]).toBe(0.952); expect(r[14]).toBe(rindeHoy(x)); expect([19, 20, 21].map((d) => [r[k(d)], sinRinde(x, k(d), r[k(d)])])).toEqual([[null, 'sin lecturas'], [null, '9 kWh, faltan lecturas'], [null, 'batería llena']]); expect([19, 20, 21].map((d) => huecoDe(x, k(d)))).toEqual(['sin', 'medias', 'sin']); expect(esNuevo(x)).toBe(false)
  })
  it('a un sistema recién conectado no le faltan los días de antes', () => {
    entra('administrador'); const x = FLOTA.find((q) => q.id === NACO)!, dias = Array.from({ length: 14 }, (_, i) => `2026-12-${12 + i}`), pon = (desde: string | null) => { poner('rendimientoFlota', { consulta: { dias: 14 } }, { dias, sistemas: [{ sistemaId: NACO, desde, kwh: dias.map((d) => (d === '2026-12-25' && desde ? 19 : null)), esperadoKwh: dias.map(() => 42), rinde: dias.map(() => null), sinMedir: dias.map(() => 'sin_datos' as const), supuesto: [] }] }); ponerAhora(hora.ms + 1000) }
    pon('2026-12-25'); const r = rindeDe(x, 0); expect([huecoDe(x, 0), huecoDe(x, 12), huecoDe(x, 13)]).toEqual(['antes', 'antes', 'medias']); expect(sinRinde(x, 12, r[12])).toBe('aún sin conectar'); expect(sinRinde(x, 13, r[13])).toBe('19 kWh, faltan lecturas'); expect(mediaRinde(r)).toBeNull(); expect(esNuevo(x)).toBe(true)
    // Quien nunca ha leído tampoco tiene días perdidos, y no es nuevo: está sin conectar.
    pon(null); expect(huecoDe(x, 13)).toBe('antes'); expect(esNuevo(x)).toBe(false)
  })
  it('lo de hoy solo cuenta las medias horas leídas, y un aislado con la batería llena no rinde menos', () => {
    entra('administrador', (f) => ({ ...f, sistemas: f.sistemas.map((s) => (s.id === NACO ? { ...s, dia: { esperadoKw: Array<number>(48).fill(1), pvKw: Array.from({ length: 48 }, (_, i) => (i < 20 ? 0.5 : null)) } } : s)) })); expect(rindeHoy(FLOTA.find((q) => q.id === NACO)!)).toBe(0.5); const a = FLOTA.find((q) => q.tipo === 'aislado')!; expect(rindeHoy(a)).toBeNaN(); expect(sinRinde(a, 14, NaN)).toBe('batería llena'); expect(sinRinde(a, 3, NaN)).toBe('cargando')
  })
  it('temprano no es «sin lecturas»: eso es no haber leído nada hoy', () => {
    const con = (pvKw: (number | null)[]) => { entra('administrador', (f) => ({ ...f, sistemas: f.sistemas.map((s) => (s.id === NACO ? { ...s, dia: { esperadoKw: Array<number>(48).fill(1), pvKw } } : s)) })); const x = FLOTA.find((q) => q.id === NACO)!, v = rindeHoy(x); return [v, sinRinde(x, 14, v)] }
    expect(con(Array.from({ length: 48 }, (_, i) => (i < 3 ? 0 : null)))).toEqual([NaN, 'aún es temprano']); expect(con(Array(48).fill(null))).toEqual([null, 'sin lecturas'])
  })
  it('mientras llega la ficha, las cifras son las de la lista; si son viejas o el Link calló, no', () => {
    const mira = (cambia: (s: Api.SistemaFlota) => Api.SistemaFlota) => { entra('administrador', (f) => ({ ...f, sistemas: f.sistemas.map((s) => (s.id === NACO ? cambia({ ...s, ultimaLectura: f.ts }) : s)) })); const x = FLOTA.find((q) => q.id === NACO)!, d = diaDeSistema(x.id); return { x, d, v: vivoDe(x, 0), m: momentoDe(d, hora.h, hora.h, 'normal') } }
    const a = mira((s) => s); expect(a.v.pv).toBeGreaterThan(0); expect(a.m).toMatchObject({ pv: a.v.pv, casa: a.v.casa, soc: a.v.soc, bateria: null, calle: null }); expect(a.d.contador?.sol).toBe(a.v.hoy)
    for (const b of [mira((s) => ({ ...s, ultimaLectura: '2026-12-01T12:00:00.000Z' })), mira((s) => ({ ...s, estado: 'sin_conexion' })), mira((s) => ({ ...s, monitoreo: { ...s.monitoreo!, enLinea: false } }))]) expect(b.m).toMatchObject({ pv: null, casa: null, soc: null })
  })
  it('«aún sin conectar» es de quien nunca ha leído, no de quien calló hoy', () => {
    const dice = (ultimaLectura: string | null) => { entra('administrador', (f) => ({ ...f, alertas: f.alertas.filter((q) => q.sistemaId !== NACO), sistemas: f.sistemas.map((s) => (s.id === NACO ? { ...s, estado: 'sin_datos', ultimaLectura } : s)) })); return FLOTA.find((q) => q.id === NACO)!.asunto }
    expect(dice(null)).toBe('Aún sin conectar'); expect(dice(F0.ts)).toBe('Sin conexión')
  })
  it('el Link por la red del teléfono se dice', () => { entra('administrador', (f) => ({ ...f, sistemas: f.sistemas.map((s) => (s.id === NACO ? { ...s, monitoreo: { ...s.monitoreo!, enLinea: true, salida: 'movil' } } : s)) })); expect(linkDeItem(FLOTA.find((q) => q.id === NACO)!).via).toBe('LTE') })
  it('sin saber de dónde sale un técnico no se inventa la distancia', () => { entra('administrador'); const L = lee().visitas, v = L.find((q) => q.dia === 0)!; expect(horasDe(L, v.tecnico)).toBeGreaterThan(0); expect(caminoDe(L, v.tecnico)).toBeNaN(); expect(caminoDe([], v.tecnico)).toBe(0); expect(kmTexto(null)).toBe('') })
})

describe('la flota entera', () => {
  it('se compara con lo esperado de los que hablan', () => { entra('administrador'); const T = totalFlota(hora.h), k = Math.floor(hora.h * 2) - 2, D = F0.dia!; expect(T.ahora).toBeCloseTo(F0.resumen.produccionW.valor! / 1000); expect(T.gasta).toBeCloseTo(F0.resumen.consumoW!.valor! / 1000); expect(T.capacidad).toBe(F0.resumen.capacidadLeidaKwh); expect(T.esperado[Math.round((k + 0.5) * 3)]!).toBeLessThan(D.esperadoKw[k]!); expect(T.pv.slice(Math.ceil(hora.h * 6) + 1).every((v) => v === null)).toBe(true); expect(T.esperado[140]).toBe(0) })
  it('la señal y la vía de cada Link salen de la lista, sin abrir ninguna ficha', async () => { entra('administrador'); await un(); for (const x of FLOTA) { const q = F0.sistemas.find((s) => s.id === x.id)!, k = linkDeItem(x); expect(k.enLinea).toBe(q.monitoreo?.enLinea ?? false); expect(k.dbm).toBe(q.monitoreo?.senalDbm ?? null) } await un(); expect(pedidos.filter((p) => p.n === 'fichaSistema')).toEqual([]) })
  it('cada sistema es de quien lo lleva, no de quien cubre la provincia', () => { entra('administrador'); for (const s of F0.sistemas) expect(tecnicoDeItem(FLOTA.find((x) => x.id === s.id)!)).toBe(s.tecnico?.id ?? null); expect(TECNICOS.map((t) => suyosDe(t.id).length).sort()).toEqual([4, 8]); for (const t of TECNICOS) expect(new Set(t.provincias)).toEqual(new Set(suyosDe(t.id).map((x) => x.provincia))) })
  it('las visitas ya cerradas hoy siguen en el día de quien fue', () => { const v = F0.agenda.find((q) => q.tecnicoId)!, hecha = { ...v, id: '00000000-0000-4000-8000-0000000000bb', estado: 'cerrada' as const, programada: '2026-12-26T13:00:00Z', cerrada: '2026-12-26T14:20:00Z' }; entra('administrador', (f) => ({ ...f, hechas: [hecha] })); expect(lee().visitas.find((q) => q.id === hecha.id)).toMatchObject({ dia: 0, hora: 9, estado: 'cerrada', tecnico: v.tecnicoId }) })
})

describe('pesos y dólares no se suman', () => {
  const L = [{ total: 100, moneda: 'DOP' as const }, { total: 7, moneda: 'USD' as const }]
  it('cada moneda va aparte', () => { expect(monedaDe(L)).toBe('DOP'); expect(enMoneda(L)).toEqual([L[0]]); expect(mixta(L)).toBe(true); expect(mixta([L[0]!])).toBe(false); expect(monedaDe([L[1]!])).toBe('USD'); expect(monedaDe([])).toBe('DOP') })
})

describe('lo que se manda', () => {
  it('cobrar: se ve al momento y lleva el día y la forma', async () => { entra('administrador'); const f = porCobrar(lee().facturas)[0]!; expect(pagar(f.id, 1, 'efectivo')).toBeNull(); expect(pagar(f.id, f.emitida - 1, 'efectivo')).toBeNull(); const d = pagar(f.id, -1, 'cheque')!; expect(seDeshace(d)).toBe(d); expect(lee().facturas.find((q) => q.id === f.id)).toMatchObject({ pagada: -1, forma: 'cheque' }); expect(manda()).toEqual([{ n: 'pagarFactura', id: f.id, entrada: { fecha: '2026-12-25', forma: 'cheque' } }]); expect(pagar(f.id, 0, 'cheque')).toBeNull(); await un() })
  it('cobrar y deshacer: lo segundo espera a que lo primero haya entrado', async () => { entra('administrador'); guardada = { deshacerHasta: HASTA }; const f = porCobrar(lee().facturas)[0]!; pagar(f.id, 0, 'efectivo')!(); const van = () => pedidos.map((p) => p.n).filter((n) => /^(pagar|deshacer)/.test(n)); expect(van()).toEqual(['pagarFactura']); await un(); await un(); expect(van()).toEqual(['pagarFactura', 'deshacerPago']); expect(pedidos.at(-1)!.consulta).toEqual({ hasta: HASTA }) })
  it('si ya la había atendido otro, se dice y no se deshace lo suyo', async () => {
    entra('administrador'); guardada = {}; const dicho: string[] = [], q = lee().solicitudes[0]!; alFallar((t) => dicho.push(t)); atender(q.id, 'La mía')(); await un(); await un(); expect(dicho).toEqual(['Ya estaba atendida: tu nota no se guardó.']); expect(pedidos.map((p) => p.n)).not.toContain('deshacerAtender')
    entra('administrador'); guardada = { deshacerHasta: HASTA }; dicho.length = 0; atender(lee().solicitudes[0]!.id, '')(); await un(); await un(); expect(dicho).toEqual([]); expect(pedidos.find((p) => p.n === 'deshacerAtender')).toMatchObject({ consulta: { hasta: HASTA } })
  })
  it('si el servidor no lo acepta, vuelve a deberse y se dice', async () => { entra('administrador'); falla = new ErrorDatos(409, 'ya', 'Esa factura ya no está pendiente.'); const dicho: string[] = []; alFallar((t) => dicho.push(t)); const f = porCobrar(lee().facturas)[0]!; pagar(f.id, 0, 'efectivo'); await un(); await un(); expect(lee().facturas.find((q) => q.id === f.id)!.pagada).toBeNull(); expect(dicho).toEqual(['Esa factura ya no está pendiente.']) })
  it('mover: al hueco que cabe, con quien se elija, y se puede deshacer', async () => {
    entra('administrador'); const v = lee().visitas.filter((q) => q.dia > 0 && q.dia < 9).at(-1)!, otro = TECNICOS.find((t) => t.id !== v.tecnico)!.id, d = v.dia + 1, r = mover(v.id, { tecnico: otro, dia: d, hora: 9 }, hora.h)!
    expect(lee().visitas.find((q) => q.id === v.id)).toMatchObject({ dia: d, hora: r.hora, tecnico: otro }); r.deshacer(); expect(lee().visitas.find((q) => q.id === v.id)).toMatchObject({ dia: v.dia, hora: v.hora, tecnico: v.tecnico }); await un()
    expect(manda().map((p) => [p.n, (p.entrada as { tecnicoId?: string }).tecnicoId])).toEqual([['moverVisita', otro], ['moverVisita', v.tecnico]])
  })
  it('mover solo la hora no toca a quién le toca', () => { entra('administrador'); const v = lee().visitas.find((q) => q.dia === 2)!; mover(v.id, { tecnico: v.tecnico, dia: v.dia, hora: 15 }, hora.h); expect(manda()[0]!.entrada).toEqual({ programada: expect.stringMatching(/^2026-12-28T/) }) })
  it('no se mueve a un domingo, ni una ya empezada', () => { entra('administrador', (f) => ({ ...f, agenda: f.agenda.map((v, i) => (i === 1 ? { ...v, estado: 'en_curso' as const } : v)) })); const [a, b] = [lee().visitas.find((v) => v.estado === 'programada')!, lee().visitas.find((v) => v.estado === 'en_curso')!]; expect(mover(a.id, { tecnico: a.tecnico, dia: 1, hora: 9 }, hora.h)).toBeNull(); expect(mover(b.id, { tecnico: b.tecnico, dia: 3, hora: 9 }, hora.h)).toBeNull(); expect(manda()).toEqual([]) })
  it('cancelar pide un motivo de verdad', async () => { entra('administrador'); const v = lee().visitas.find((q) => q.dia > 0)!; expect(cancelar(v.id, ' a ', hora.h)).toBeNull(); expect(cancelar(v.id, 'Mal tiempo', hora.h)).not.toBeNull(); expect(lee().visitas.some((q) => q.id === v.id)).toBe(false); expect(manda()).toEqual([{ n: 'cancelarVisita', id: v.id, entrada: { motivo: 'Mal tiempo' } }]); await un() })
  it('atender una solicitud la quita de las que esperan', async () => { entra('administrador'); const q = lee().solicitudes[0]!; atender(q.id, '  Se explicó  '); expect(lee().solicitudes.map((s) => s.id)).not.toContain(q.id); expect(manda()).toEqual([{ n: 'atenderSolicitud', id: q.id, entrada: { nota: 'Se explicó' } }]); await un() })
  it('la que se quedó sin día se ve aparte, con quién la soltó, y al ponerle día se mueve esa misma', () => {
    entra('administrador', (f) => ({ ...f, agenda: f.agenda.map((v, i) => (i ? v : { ...v, estado: 'programada' as const, dia: null, tecnicoId: null, tecnico: null, soltada: { quien: 'Daniela Demo', motivo: 'Se alarga la anterior', dia: '2026-12-25', fecha: f.ts } })) }))
    const [q] = lee().sinDia, t = TECNICOS[0]!.id; expect(lee().sinDia).toHaveLength(1); expect(q!.nota).toBe('Daniela Demo: Se alarga la anterior'); expect(lee().visitas.some((v) => v.id === q!.id)).toBe(false)
    const r = agendar(q!.id, { tecnico: t, dia: 3, hora: 10 }, hora.h)!; expect(r.visita).toBe(q!.id); expect(seDeshace(r.deshacer)).toBeUndefined(); expect(manda()).toMatchObject([{ n: 'moverVisita', id: q!.id, entrada: { tecnicoId: t } }]); expect(lee().sinDia).toHaveLength(0); expect(lee().visitas.find((v) => v.id === q!.id)).toMatchObject({ tecnico: t, dia: 3 })
  })
  it('la pedida desde la ficha lleva el tipo que se eligió, también en la hoja de la fecha y aunque haya una avería', async () => {
    entra('administrador'); const x = FLOTA.find((y) => y.estado !== 'bien' && y.asunto)!, t = TECNICOS[0]!.id
    for (const [que, tipo, dura] of [['Preventiva', 'preventiva', 2], ['Correctiva', 'correctiva', 1.5], ['Puesta en marcha', 'puesta_en_marcha', 3]] as const) {
      const id = idSuelta(que, x.id); expect(cosaDe(lee(), id)).toMatchObject({ sistema: x.id, tipo: que, dura })
      expect(cosaDe(lee(), id)!.motivo).toBe(que === 'Preventiva' ? 'Mantenimiento periódico' : que === 'Correctiva' ? x.asunto : que)
      agendar(id, { tecnico: t, dia: 3, hora: 9, firme: true }, hora.h); expect(manda().at(-1)).toMatchObject({ n: 'crearVisita', id: x.id, entrada: { tipo, duracionMin: dura * 60 } }); await un()
    }
  })
  it('una sin día solo la ve la oficina', () => { entra('tecnico', (f) => ({ ...f, agenda: f.agenda.map((v) => ({ ...v, estado: 'programada' as const, dia: null })) })); expect(lee().sinDia).toEqual([]) })
  it('agendar una solicitud la manda enlazada, con la persona elegida', async () => { entra('administrador'); const q = lee().solicitudes.find((s) => s.tipo === 'expansion')!, t = TECNICOS[0]!.id, r = agendar(q.id, { tecnico: t, dia: 3, hora: 10 }, hora.h)!; expect(r.hora).toBe(10); expect(manda()[0]).toMatchObject({ n: 'crearVisita', id: q.sistema, entrada: { solicitudId: q.id, tecnicoId: t, tipo: 'correctiva', duracionMin: 90 } }); expect(porAgendar(lee()).map((p) => p.id)).not.toContain(q.id); await un() })
  it('renovar: un año más desde que vence, y deshacer lo deja como estaba', async () => { entra('administrador'); const antes = S0.contrato!, d = renovar(NACO); expect(lee().contratos[0]!.vence).toBe(diaDe('2028-02-28') - hora.dia); expect(seDeshace(d)).toBeDefined(); d(); expect(lee().contratos[0]!.vence).toBe(diaDe(antes.vence) - hora.dia); await un(); const { visitas: _v, ...c } = antes; expect(manda().map((p) => p.entrada)).toEqual([{ contrato: { ...c, vence: '2028-02-28' } }, { contrato: c }]); expect(manda().every((p) => Api.EditarContrato.safeParse(p.entrada).success)).toBe(true) })
  it('de una cotización se dice si le llegó y si la abrió, sin confundir las dos', () => {
    entra('administrador'); const con = (seguimiento: Api.Seguimiento | null) => { poner('listaCotizacionesTodas', LISTA, { ...COT, filas: COT.filas.map((c, i) => (i ? c : { ...c, estado: 'enviada' as const, seguimiento })) }); ponerAhora(hora.ms); return lee().cotizaciones.find((c) => c.id === COT.filas[0]!.id)!.seguida }, ts = new Date(hora.ms - 60_000).toISOString()
    expect(con(null)).toBe('Sin dato de entrega'); expect(con({ entregada: null, vista: null })).toBe('Aún no le ha llegado'); expect(con({ entregada: ts, vista: null })).toMatch(/^Entregada a la/); expect(con({ entregada: ts, vista: ts })).toMatch(/^Vista a la/)
  })
})
it('la semana empieza el lunes de verdad', () => { entra('administrador'); expect(lunes()).toBe(-5); ponerAhora(Date.parse('2026-12-28T14:00:00Z')); expect(lunes()).toBe(0); ponerAhora(Date.parse('2027-01-03T14:00:00Z')); expect(lunes()).toBe(-6); expect(tecnico('nadie').nombre).toBe('Sin asignar') })
describe('la agenda decide el día', () => {
  const con = (e: Record<string, unknown>) => (f: Api.Flota) => ({ ...f, agenda: f.agenda.map((v, i) => (i ? v : { ...v, estado: 'programada' as const, ...e })) }), ID = F0.agenda[0]!.id, v = () => lee().visitas.find((q) => q.id === ID)
  it('una visita sin día no está en la agenda', () => { entra('administrador', con({ dia: null })); expect(v()).toBeUndefined() })
  it('dice lo que se le dijo al cliente, y nada si solo se le dio el día', () => { entra('administrador', con({ dicho: { desde: 540, hasta: 660 } })); expect(v()!.dicho).toEqual({ desde: 9, hasta: 11 }); entra('administrador', con({ dicho: null })); expect(v()!.dicho).toBeUndefined() })
  it('sin confirmar hasta que alguien lo anota, y se deshace', async () => {
    entra('administrador', con({ confirmada: false })); expect(v()!.porConfirmar).toBe(true); const atras = confirmar(ID); expect(v()!.porConfirmar).toBeUndefined(); await un(); atras(); await un()
    expect(manda().map((p) => [p.n, p.id, p.entrada])).toEqual([['detallarVisita', ID, { confirmada: true }], ['detallarVisita', ID, { confirmada: false }]])
  })
})
describe('lo que la oficina ya recibe entero', () => {
  const LI = { consulta: { pagina: 1, porPagina: 200 } }, lista = (filas: unknown[]) => ({ filas, totalFilas: filas.length, pagina: 1, porPagina: 200, opciones: {} }), TS = '2026-12-20T13:00:00.000Z', U = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`
  const sol = (n: number, estado: string, mas = {}) => ({ id: U(n), sistemaId: NACO, sistema: 'Villa Naco', sector: 'Naco', cliente: null, tipo: 'problema', detalle: 'Algo', creada: TS, estado, alertaId: null, equipoId: null, nota: null, visita: null, cerrada: null, ...mas })
  it('la cuota va al mes, se cobre cada cuanto se cobre', () => { entra('administrador'); poner('sistema', { id: NACO }, { ...S0, contrato: { ...S0.contrato!, cuota: { moneda: 'USD', total: 135, cada: 'trimestre' } } } as Api.Sistema); ponerAhora(hora.ms + 1000); expect(lee().contratos.find((c) => c.sistema === NACO)).toMatchObject({ cuota: 45, moneda: 'USD' }) })
  it('las solicitudes atendidas y las que tienen visita salen, y las que esperan no se repiten', () => {
    entra('administrador'); const espera = lee().solicitudes.length, ya = F0.solicitudes![0]!.solicitud.id
    poner('listaSolicitudes', LI, lista([sol(1, 'cerrada', { nota: 'Se explicó' }), sol(2, 'en_proceso', { visita: { id: F0.agenda[0]!.id, programada: TS, tecnico: null } }), sol(3, 'enviada'), { ...sol(4, 'enviada'), id: ya }]) as unknown as Api.PaginaSolicitudes); ponerAhora(hora.ms + 1000)
    const S = lee().solicitudes; expect(S).toHaveLength(espera + 2); expect(S.find((q) => q.id === U(1))).toMatchObject({ estado: 'cerrada', nota: 'Se explicó' }); expect(S.find((q) => q.id === U(2))!.visita).toBe(F0.agenda[0]!.id)
  })
  it('al atenderla pasa a atendidas con su nota, y si el servidor no la acepta vuelve', async () => {
    entra('administrador'); const q = lee().solicitudes[0]!; poner('listaSolicitudes', LI, lista([{ ...sol(1, 'enviada'), id: q.id }]) as unknown as Api.PaginaSolicitudes); ponerAhora(hora.ms + 1000)
    falla = new ErrorDatos(409, 'cambio', 'Ya no.'); atender(q.id, 'Listo'); expect(lee().solicitudes.find((s) => s.id === q.id)).toMatchObject({ estado: 'cerrada', nota: 'Listo' }); await un(); await un(); expect(lee().solicitudes.find((s) => s.id === q.id)!.estado).toBe('enviada')
  })
})

describe('las facturas anuladas', () => {
  it('vienen aparte, con su día, y no son dinero por cobrar', () => {
    entra('administrador'); const antes = porCobrar(lee().facturas), L = J('admin-facturas') as { filas: { id: string; estado: string; pagada: string | null }[]; totalFilas: number }, f = L.filas.find((q) => q.estado !== 'cubierta')!, ts = new Date(hora.ms - 60_000).toISOString()
    poner('listaFacturas', { consulta: { pagina: 1, porPagina: 200, anuladas: 'true' } }, { ...L, filas: [{ ...f, id: '00000000-0000-4000-8000-0000000000ff', pagada: null, anulada: { ts, motivo: 'Duplicada' } }], totalFilas: 1 } as never); publicar()
    expect(lee().facturas.filter((q) => q.anulada).map((q) => q.anulada)).toEqual([{ dia: 0, motivo: 'Duplicada' }]); expect(porCobrar(lee().facturas)).toEqual(antes)
  })
})

describe('cotizar desde la oficina', () => {
  const LINEAS = [{ concepto: 'Protector', cantidad: 2, precio: 4500 }], SUELTA = { ...COT.filas[0]!, id: '00000000-0000-4000-8000-0000000000d1', numero: 'COT-SUELTA', sistemaId: null, sistema: null, cliente: 'Cliente sin sistema', clienteId: CLIENTE, estado: 'aceptada' as const, hallazgoId: null, visita: null }
  const conSuelta = (mas: Partial<typeof SUELTA> = {}) => { entra('administrador'); poner('listaCotizacionesTodas', LISTA, { ...COT, filas: [...COT.filas, { ...SUELTA, ...mas }] as Api.PaginaCotizacionesTodas['filas'] }); ponerAhora(hora.ms + 1000); return lee().cotizaciones.find((c) => c.id === SUELTA.id)! }
  it('la de quien aún no tiene sistema sale con su nombre, y no va a la agenda', () => { const c = conSuelta(); expect([c.sistema, deQuien(c), c.clienteId]).toEqual(['', 'Cliente sin sistema', CLIENTE]); expect(porAgendar(lee()).map((p) => p.id)).not.toContain(c.id) })
  const INTENTO = '00000000-0000-4000-8000-0000000000e1', NUEVA = { cliente: CLIENTE, sistema: '', motivo: 'Cambio de protector', moneda: 'DOP' as const, lineas: LINEAS, vence: '2027-01-30', duracionMin: null, nota: '', borrador: false, intento: INTENTO }
  it('se manda con sus líneas; sin sistema, con `sistemaId` nulo, y el envío se puede retirar', async () => {
    entra('administrador'); const r = await cotizar({ ...NUEVA, motivo: '  Cambio de protector ', moneda: 'USD', nota: ' Incluye la mano de obra ' })
    expect('mal' in r).toBe(false); expect(manda()).toEqual([{ n: 'cotizarCliente', id: CLIENTE, entrada: { sistemaId: null, motivo: 'Cambio de protector', moneda: 'USD', lineas: LINEAS, vence: '2027-01-30', borrador: false, clienteId: INTENTO, nota: 'Incluye la mano de obra' } }]); expect(Api.EntradaCotizacionCliente.safeParse(manda()[0]!.entrada).success).toBe(true)
    if ('deshacer' in r) r.deshacer!(); await un(); expect(pedidos.some((p) => p.n === 'deshacerEnvio')).toBe(true)
  })
  it('guardar sin enviar no manda nada al cliente, y no hay envío que retirar', async () => {
    entra('administrador'); const r = await cotizar({ ...NUEVA, borrador: true }); expect(r).toEqual({ id: expect.any(String) })
    expect(manda().map((p) => p.n)).toEqual(['cotizarCliente']); expect(manda()[0]!.entrada).toMatchObject({ borrador: true, clienteId: INTENTO })
  })
  it('al repetir un envío que se cortó, la que ya llegó se pone al día si sigue sin enviar', async () => {
    entra('administrador'); guardada = { estado: 'borrador', lineas: [{ concepto: 'Otra cosa', cantidad: 1, precio: 1 }] }
    expect('mal' in (await cotizar(NUEVA))).toBe(false); expect(manda().map((p) => p.n)).toEqual(['cotizarCliente', 'editarCotizacion', 'enviarCotizacion'])
    expect(Api.EditarCotizacion.safeParse(manda()[1]!.entrada).success).toBe(true); expect(manda()[1]!.entrada).toMatchObject({ lineas: LINEAS, nota: null, duracionMin: null, vence: '2027-01-30' })
  })
  it('y si ya se había enviado como estaba antes, se dice en vez de darla por buena', async () => {
    entra('administrador'); guardada = { estado: 'enviada', lineas: [{ concepto: 'Otra cosa', cantidad: 1, precio: 1 }] }
    expect(await cotizar(NUEVA)).toMatchObject({ mal: expect.stringContaining('ya está enviada') }); expect(manda().map((p) => p.n)).toEqual(['cotizarCliente'])
  })
  it('la de una avería va por ella y sale de una vez con su plazo', async () => {
    entra('administrador'); const H = '00000000-0000-4000-8000-0000000000f1'
    expect('mal' in (await cotizar({ ...NUEVA, sistema: NACO, hallazgo: H, vence: '2027-02-15' }))).toBe(false)
    expect(manda().map((p) => [p.n, p.id])).toEqual([['cotizarHallazgo', H]]); expect(Api.EntradaCotizacion.safeParse(manda()[0]!.entrada).success).toBe(true); expect(manda()[0]!.entrada).toMatchObject({ vence: '2027-02-15', borrador: false }); expect(manda()[0]!.entrada).not.toHaveProperty('motivo')
  })
  it('un borrador se corrige y se borra; y se sabe de qué avería es', async () => {
    const c = conSuelta({ estado: 'borrador' as never, enviada: null, hallazgoId: '00000000-0000-4000-8000-0000000000f1' as never, nota: 'Ojo' } as never); expect([c.nota, cotizacionDe(lee(), c.hallazgo!)?.id, cotizacionDe(lee(), 'otra')]).toEqual(['Ojo', c.id, null])
    expect(await corregir(c, { motivo: 'Otro', moneda: 'DOP', lineas: LINEAS, vence: '2027-01-30', duracionMin: 60, nota: '' })).toBeNull(); expect(Api.EditarCotizacion.safeParse(manda()[0]!.entrada).success).toBe(true)
    expect(await borrar(c)).toBeNull(); expect(pedidos.filter((p) => /Cotizacion$/.test(p.n)).map((p) => [p.n, p.id])).toEqual([['editarCotizacion', c.id], ['borrarCotizacion', c.id]]); ponerAhora(hora.ms + 1000); expect(lee().cotizaciones.map((q) => q.id)).not.toContain(c.id)
  })
  it('antes de poner precio a una avería se pregunta quién paga', async () => { entra('administrador'); guardada = null; void cubre({ id: 'h1', sistema: NACO }); await un(); expect(pedidos.map((p) => [p.n, p.id])).toContainEqual(['coberturaHallazgo', 'h1']) })
  it('lo que no entra se dice; sin señal, que hace falta', async () => {
    entra('administrador'); falla = new ErrorDatos(400, 'fecha_pasada', 'Esa fecha ya pasó.'); expect(await enviar(lee().cotizaciones[0]!, '2020-01-01')).toEqual({ mal: 'Esa fecha ya pasó.' })
    falla = new ErrorDatos(0, 'sin_red', 'Sin red'); expect(await cotizar({ cliente: CLIENTE, sistema: NACO, motivo: 'Algo', moneda: 'DOP', lineas: LINEAS, vence: '2027-01-30', duracionMin: 60, nota: '', borrador: false, intento: '00000000-0000-4000-8000-0000000000e2' })).toEqual({ mal: 'Hace falta señal para esto.' })
  })
  it('reenviar manda la fecha nueva', async () => { entra('administrador'); const c = lee().cotizaciones[0]!; await enviar(c, '2027-02-01'); expect(manda()).toEqual([{ n: 'enviarCotizacion', id: c.id, entrada: { vence: '2027-02-01' } }]) })
  it('lo que contestó y por dónde, también en las de un sistema, y pasarla a su sistema cuando lo tiene', async () => {
    const c = conSuelta({ estado: 'enviada' as never }), suya = lee().cotizaciones.find((q) => q.sistema)!; expect(await anotarRespuesta(c.id, false, 'telefono')).toHaveProperty('deshacer'); expect(await anotarRespuesta(suya.id, true, 'whatsapp')).toHaveProperty('deshacer'); expect(await pasarASistema(c.id, NACO)).toBeNull()
    expect(manda().map((p) => [p.n, p.id, p.entrada])).toEqual([['anotarRespuesta', c.id, { acepta: false, via: 'telefono' }], ['anotarRespuesta', suya.id, { acepta: true, via: 'whatsapp' }], ['asignarCotizacion', c.id, { sistemaId: NACO }]])
  })
  it('quién la anotó llega a la oficina, y se puede deshacer un día', () => {
    const c = conSuelta({ anotada: { quien: 'Persona', cuando: F0.ts, via: 'persona' } } as never); expect(c.anotada).toEqual({ quien: 'Persona', dia: expect.any(Number), via: 'persona', ms: Date.parse(F0.ts) })
    expect(sePuedeDesdecir(c)).toBe(true); ponerAhora(Date.parse(F0.ts) + 25 * 3600_000); expect(sePuedeDesdecir(c)).toBe(false)
  })
  it('si no deja deshacerla, dice por qué', async () => {
    const c = conSuelta({ anotada: { quien: 'Persona', cuando: F0.ts, via: null } } as never)
    expect(await deshacerRespuesta(c.id)).toBeNull(); expect(pedidos.at(-1)).toMatchObject({ n: 'deshacerRespuesta', id: c.id })
    falla = new ErrorDatos(409, 'ya_cobrado', 'Su cobro ya está pagado: la respuesta no se deshace.'); expect(await deshacerRespuesta(c.id)).toBe('Su cobro ya está pagado: la respuesta no se deshace.')
  })
  it('un borrador que ya salió no se ofrece borrar', async () => {
    const c = conSuelta({ estado: 'borrador' as never }); expect(sePuedeBorrar(c)).toBe(true)
    falla = new ErrorDatos(409, 'ya_salio', 'Ya se llegó a enviar: se queda guardada con su rastro.');
    expect(await borrar(c)).toContain('se queda guardada'); expect(sePuedeBorrar(c)).toBe(false)
  })
  it('una salud escrita: de 0 a 100 sin decimales, y lo que se pasa no es 100', () => { expect(['', '0', '100', ' 85 ', '850', '101', '-5', '8.5', '1e2'].map(saludEscrita)).toEqual([null, 0, 100, 85, undefined, undefined, undefined, undefined, undefined]) })
  it('una cifra escrita: vacío no es cero, y la coma solo separa miles', () => { expect([cifraEscrita(''), cifraEscrita('0'), cifraEscrita('1,500.50'), cifraEscrita(' 12 500 '), cifraEscrita('1,5'), cifraEscrita('-2'), cifraEscrita('abc')]).toEqual([null, 0, 1500.5, 12500, null, null, null]) })
})

describe('los huecos y lo que espera día', () => {
  const huecos = (sistema: string, minutos: number, L: Api.HuecoLibre[]) => { poner('huecos', { id: sistema, consulta: { minutos } }, L); publicar() }
  it('son los del servidor: la hora que se ofrece es la que sale, y va con el nombre que se le puso', async () => {
    entra('administrador'); const q = lee().solicitudes.find((s) => s.tipo === 'expansion')!, [a, b] = TECNICOS.map((t) => t.id)
    expect(huecosPara(lee().visitas, q.sistema, 1.5, hora.h)).toBeNull()
    huecos(q.sistema, 90, [{ tecnico: a!, dia: fechaDe(hora.dia + 8), llega: 480, termina: 570, km: 2 }, { tecnico: b!, dia: fechaDe(hora.dia + 1), llega: 677, termina: 767, km: 12.4 }])
    const [g] = huecosPara(lee().visitas, q.sistema, 1.5, hora.h)!; expect(g).toEqual({ tecnico: b, dia: 1, hora: 677 / 60, km: 12.4, firme: true })
    const r = agendar(q.id, g!, hora.h)!; expect(r.hora).toBe(677 / 60)
    const e = manda()[0]!.entrada as { clienteId: string; programada: string }; expect(e.clienteId).toBe(r.visita); expect(deTs(e.programada, 'America/Santo_Domingo').h).toBeCloseTo(677 / 60, 5); await un()
  })
  it('sin señal la oficina no inventa ninguno', () => { entra('administrador'); red.sinDesde = Date.now(); expect(huecosPara(lee().visitas, NACO, 1.5, hora.h)).toEqual([]) })
  it('el número del menú es el que cuenta el servidor; sin él, falta', () => {
    entra('administrador', (f) => ({ ...f, porAgendar: 7 })); expect(cuantasPorAgendar(lee())).toBe(7)
    entra('administrador', ({ porAgendar: _, ...f }) => f); expect(cuantasPorAgendar(lee())).toBeUndefined()
  })
})
