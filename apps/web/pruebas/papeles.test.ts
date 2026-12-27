/** Los papeles del cliente: lo que espera respuesta, lo que se contesta y lo que no se sabe. Todo inventado. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { abierta, confirmar, contacto, cotizacionesDe, documentosDe, facturasDe, garantiasDe, informeCliente, mensajePago, otrosDias, pagadoPorMes, pasar, pesa, queda, responder, visitasDe } from '../src/datos/papeles.ts'
import { cuentasMenu } from '../src/datos/app.ts'
import { hayDe, pendientesDe } from '../src/datos/inicio.ts'
import { SISTEMAS } from '../src/datos/sistemas.ts'
import { arrancar, hora, parar, poner, ponerAhora, publicar } from '../src/fuentes/real/tienda.ts'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lee = (n: string): any => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const FICHA = Api.FichaSistema.parse(lee('cliente-ficha')), ID = FICHA.sistema.id, FL = lee('cliente-flota') as Api.Flota, u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
let mandado: [string, unknown, unknown][] = [], mal: Error | null = null
const NADA = { visita: null, toca: null }
const fuente = { pedir: (n: string, p: { id?: string; entrada?: unknown }) => { if (!p.entrada && n !== 'cotizacionVista') return new Promise(() => {}); mandado.push([n, p.id, p.entrada]); return mal ? Promise.reject(mal) : Promise.resolve(NADA) }, escuchar: () => () => {} } as never
const visita = (o: object): Api.VisitaResumen => ({ id: u(1), sistemaId: ID, sistema: 'Casa', sector: 'Naco', tipo: 'preventiva', estado: 'programada', programada: '2026-12-30T13:00:00.000Z', dia: '2026-12-30', dicho: { desde: 0, hasta: 720 }, confirmada: false, cerrada: null, tecnico: 'Rafael Peña', resumen: null, salud: null, portada: null, contacto: null, motivo: null, alertaId: null, solicitudId: null, hallazgoId: null, avance: 0, ...o }) as Api.VisitaResumen
const cot = (o: object): Api.Cotizacion => ({ id: u(20), numero: 'COT-0020', sistemaId: ID, visitaId: null, moneda: 'DOP', lineas: [{ concepto: 'Protector', cantidad: 1, precio: 9000 }], subtotal: 9000, impuesto: 1620, total: 10620, motivo: 'Protector de sobretensión', estado: 'enviada', vence: '2027-01-15', retornoAnios: null, hallazgoId: null, cubierto: null, ...o }) as Api.Cotizacion
const fac = (o: object): Api.Factura => ({ id: u(30), numero: 'F-0030', sistemaId: ID, visitaId: null, moneda: 'DOP', lineas: [], subtotal: 2000, impuesto: 360, total: 2360, estado: 'pendiente', emitida: '2026-12-02', cotizacionId: null, concepto: 'Plan Cuidado, diciembre 2026', ...o }) as Api.Factura
const s = () => SISTEMAS[0]!
beforeEach(() => { mandado = []; mal = null; arrancar(fuente, { id: 'c', nombre: 'Persona', correo: 'p@example.com', rol: 'cliente' }); ponerAhora(Date.parse(FICHA.ts)); poner('flota', {}, { ...FL, ts: FICHA.ts, alertas: [], sistemas: [{ ...FL.sistemas[0]!, id: ID, ultimaLectura: FICHA.lectura!.ts }] }); poner('fichaSistema', { id: ID }, FICHA); publicar() })
afterEach(parar)

it('los plazos se dicen como se hablan', () => expect([queda(1), queda(45), queda(330), queda(730), queda(3000), pesa(214_000), pesa(6_800_000)]).toEqual(['1 día', '45 días', '11 meses', '2 años', '8 años', '214 kB', '6.8 MB']))
it('mientras no llega no se dice que no hay', () => { for (const q of [visitasDe(s(), 14), cotizacionesDe(s(), 14), facturasDe(s()), documentosDe(s())]) expect(q).toEqual({ L: null, falta: 'cargando' }) })
describe('las visitas', () => {
  const prox = (o: object = {}) => ({ visita: { id: u(1), dia: '2026-12-30', dicho: { desde: 0, hasta: 720 }, estado: 'puesta', tecnico: 'Rafael Peña', con: [], motivos: ['Toca el mantenimiento'], confirmada: false, llega: null, ...o }, toca: null }) as Api.ProximaDelCliente
  const pon = (V: Api.VisitaResumen[], P: Api.ProximaDelCliente = NADA) => { poner('visitas', { id: ID }, V); poner('proximaVisita', { id: ID }, P); publicar(); return visitasDe(s(), 14).L! }
  it('sin confirmar espera respuesta, y en el menú y el inicio cuenta', () => { const v = pon([visita({})], prox()); expect(v.proximas[0]).toMatchObject({ estado: 'confirmar', dicho: 'por la mañana', n: 30, mes: 'dic', motivo: 'Toca el mantenimiento' }); expect(cuentasMenu('cliente', 14).visitas).toBe(1); expect(pendientesDe(s(), hayDe(s())).find((q) => q.que === 'visita')).toMatchObject({ pide: true, d: '¿Te viene bien ese día?' }); pon([visita({ confirmada: true })], prox({ confirmada: true })); expect(cuentasMenu('cliente', 14).visitas).toBe(0) })
  it('cada estado dice lo suyo, y sin día no se inventa uno', () => { expect(pon([visita({ dia: null, dicho: null })]).proximas[0]).toMatchObject({ estado: 'sindia', dicho: null }); expect(pon([visita({ confirmada: true })], prox({ confirmada: true, estado: 'en_camino', llega: 615 })).proximas[0]).toMatchObject({ estado: 'viene', llega: expect.stringMatching(/^10:15/) }); expect(pon([visita({ estado: 'en_curso' })]).proximas[0]!.estado).toBe('trabaja'); expect(pon([visita({ estado: 'pendiente_validacion' })]).proximas[0]!.estado).toBe('informe') })
  it('se confirma lo que se estaba viendo', async () => { const v = pon([visita({})], prox()).proximas[0]!; expect(await confirmar(s(), v)).toBeNull(); expect(mandado).toEqual([['confirmarVisita', u(1), { dia: '2026-12-30', dicho: { desde: 0, hasta: 720 } }]]); mal = new Error('Ya no es ese día.'); expect(await confirmar(s(), v)).toBe('Ya no es ese día.') })
  it('los otros días son los que da el servidor, cada uno con sus ratos', async () => {
    const v = pon([visita({})], prox()).proximas[0]!; poner('otrosDias', { id: u(1) }, [{ dia: '2027-01-04', dicho: { desde: 720, hasta: 1440 } }, { dia: '2027-01-02', dicho: { desde: 0, hasta: 720 } }, { dia: '2027-01-02', dicho: { desde: 720, hasta: 1440 } }])
    const D = otrosDias(v).L!; expect(D.map((d) => [d.t, !!d.manana, !!d.tarde])).toEqual([['Sábado 2 ene', true, true], ['Lunes 4 ene', false, true]]); expect(await pasar(s(), v, D[1]!, true)).toBeNull(); expect(mandado.at(-1)).toEqual(['pedirOtroDia', u(1), { de: { dia: '2026-12-30', dicho: { desde: 0, hasta: 720 } }, a: { dia: '2027-01-04', dicho: { desde: 720, hasta: 1440 } } }]); expect(await pasar(s(), v, D[1]!, false)).toMatch(/ya no cabe/)
  })
  it('una hecha trae su informe, con lo que quedó por hacer', () => {
    const hecha = visita({ id: u(2), estado: 'cerrada', programada: '2026-11-20T13:00:00.000Z', cerrada: '2026-11-21T13:00:00.000Z', resumen: 'Todo limpio.', salud: 90 }), v = pon([hecha]).hechas[0]!; expect(v).toMatchObject({ n: 20, mes: 'nov' }); expect(informeCliente(s(), v).falta).toBe('cargando')
    poner('visita', { id: u(2) }, { ...hecha, plantilla: { id: 'p', version: 1, titulo: 'Mantenimiento', pasos: [] }, respuestas: {}, fotos: [], hallazgos: [{ id: u(3), tipo: 'averia', severidad: 'media', titulo: 'Conector flojo', descripcion: 'Se cambia en la próxima', estado: 'abierto', fotos: [] }], lecturaInversor: null, cambios: [], proxima: '2027-05-20', propuesta: null } as never); poner('campoVisita', { id: u(2) }, { propuestas: { a: { tipo: 'expansion', que: 'Otra batería', n: 1, por: 'Se queda corta' } }, corte: {}, marcas: {}, piezas: {}, firma: null } as never)
    const d = informeCliente(s(), v).L!; expect(d).toMatchObject({ titulo: 'Mantenimiento', resumen: 'Todo limpio.', pendientes: 1, proxima: '20 may 2027' }); expect(d.averias[0]).toMatchObject({ titulo: 'Conector flojo', queda: 'pendiente' }); expect(d.propuestas).toEqual([{ que: 'Otra batería', por: 'Se queda corta' }])
  })
})
describe('las cotizaciones', () => {
  it('primero la que espera; un borrador no sale', () => { poner('visitas', { id: ID }, []); poner('cotizaciones', { id: ID }, [cot({ id: u(21), estado: 'aceptada', enviada: '2026-12-20T13:00:00Z' }), cot({}), cot({ id: u(22), estado: 'borrador' })]); publicar(); const L = cotizacionesDe(s(), 14).L!; expect(L.map((c) => c.id)).toEqual([u(20), u(21)]); expect(L[0]).toMatchObject({ pide: true, enviada: null, dura: null, vence: 20 }); expect(cuentasMenu('cliente', 14).cotizaciones).toBe(1); expect(pendientesDe(s(), hayDe(s()))[0]).toMatchObject({ que: 'cotizacion', de: u(20) }) })
  it('verla se dice una vez, y solo de la que espera', async () => { poner('cotizaciones', { id: ID }, [cot({ id: u(23) }), cot({ id: u(24), estado: 'vencida' })]); const [a, b] = cotizacionesDe(s(), 14).L!; abierta(b!); abierta(a!); abierta(a!); await Promise.resolve(); expect(mandado).toEqual([['cotizacionVista', u(23), undefined]]) })
  it('responder manda lo elegido, y si no se pudo dice por qué', async () => { poner('cotizaciones', { id: ID }, [cot({})]); const q = cotizacionesDe(s(), 14).L![0]!; expect(await responder(s(), q, true)).toBeNull(); expect(mandado).toEqual([['responderCotizacion', u(20), { acepta: true }]]); mal = new Error('Esta cotización ya venció.'); expect(await responder(s(), q, false)).toBe('Esta cotización ya venció.') })
})
describe('las facturas', () => {
  it('pesos y dólares nunca se suman', () => { poner('facturas', { id: ID }, [fac({ id: u(31), estado: 'pagada', pagada: '2026-12-03' }), fac({ id: u(32), estado: 'pagada', pagada: '2026-12-04', moneda: 'USD', total: 100 }), fac({ id: u(33), estado: 'pagada', pagada: null }), fac({})]); publicar(); const L = facturasDe(s()).L!; expect(pagadoPorMes(L).at(-1)).toMatchObject({ mes: 'dic', v: 2360 }); expect(pagadoPorMes(L, 'USD').at(-1)!.v).toBe(100); expect(cuentasMenu('cliente', 14).facturas).toBe(1); const t = mensajePago([L[0]!, { ...L[0]!, moneda: 'USD', total: 100 }], 'Casa', false); expect(t).toContain('RD$ 2,360 y US$ 100') })
  it('pagar pide la cuenta y no pone ninguna; sin número de la empresa, no hay', () => { expect(contacto()).toEqual({ whatsapp: null, telefono: null }); poner('facturas', { id: ID }, [fac({})]); const t = mensajePago(facturasDe(s()).L!, 'Casa', false); expect(t).toMatch(/datos de la cuenta/); expect(t.replace(/[^\d ]/g, '')).not.toMatch(/\d{9,}/) })
})
describe('las garantías y los documentos', () => {
  it('veinte iguales son un renglón, y sin fecha de instalación no se dice cuánto duraba', () => {
    const e = FICHA.sistema.equipos.find((q) => q.tipo === 'inversor')!, g = [{ concepto: 'Fabricante', vence: '2031-12-26', condiciones: null, estado: 'vigente' as const }], n = Array.from({ length: 20 }, (_, i) => ({ ...e, id: u(100 + i), cantidad: 1, instalado: '2021-12-26', garantias: g })); poner('fichaSistema', { id: ID }, { ...FICHA, sistema: { ...FICHA.sistema, equipos: [...n, { ...e, id: u(200), instalado: null, garantias: g }, { ...e, id: u(201), modelo: 'Otro', garantias: [] }] } }); publicar()
    const L = garantiasDe(s()).L!; expect(L.map((q) => q.cantidad)).toEqual([20, 1, 1]); expect(L[0]!.garantias[0]).toMatchObject({ quedan: 1826, entera: 3652, vence: 'dic 2031' }); expect(L[1]!.garantias[0]!.entera).toBeNull(); expect(L[2]!.garantias).toEqual([])
  })
  it('un PDF se abre y se baja con su dirección; una foto, además, se ve', () => { const d = (o: object) => ({ id: u(40), nombre: 'Plano', tipo: 'plano', ve: 'todos', formato: 'pdf', bytes: 1000, subido: '2026-12-01T12:00:00Z', subidoPor: null, editable: false, url: '/api/documentos/x', ...o }) as Api.Documento; poner('documentos', { id: ID }, [d({}), d({ id: u(41), formato: 'imagen' })]); const [a, b] = documentosDe(s()).L!; expect(a).toMatchObject({ abre: '/api/documentos/x?ver=1', baja: '/api/documentos/x', hace: 25 }); expect(a!.vista).toBeUndefined(); expect(b!.vista!.url).toBe('/api/documentos/x?ver=1') })
  it('la hora de la prueba es la de los datos', () => expect(hora.dia).toBe(20813))
})
