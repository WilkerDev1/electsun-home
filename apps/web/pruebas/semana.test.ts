/** La agenda de la oficina: lo que se enseña sale de lo que calcula el servidor, y lo que se decide se manda tal como llegó. */
import { afterEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { acepta, dichoDe, propuestasDe, quitaAusencia, semanaDe, sinDia, tramoDe, visitaEn } from '../src/datos/semana.ts'
import { arrancar, hora, parar, poner, ponerAhora } from '../src/fuentes/real/tienda.ts'

const U = (n: number) => `00000000-0000-4000-8000-0000000000${n}`, HOY = '2026-12-26', T = U(20), CASA = U(30), V = U(40)
const puesta = { id: V, casa: CASA, tecnico: T, dia: '2026-12-28', orden: 1, dicho: { desde: 0, hasta: 720 }, confirmada: { cuando: Date.parse('2026-12-25T15:00:00Z'), quien: 'Marta Demo' }, cancelada: null, motivos: ['m1'], minutos: null, sigue: null }
const vista = { ...puesta, tipo: 'preventiva', informe: 'programada', soltada: null, llego: null }, motivo = { id: 'm1', casa: CASA, tipo: 'mantenimiento', texto: 'Mantenimiento', desde: Date.parse('2026-12-20T12:00:00Z'), grave: false, minutos: 90, techo: true, resuelto: false }
const falta = { id: U(50), tecnico: T, desde: '2026-12-29', hasta: '2026-12-30', nota: 'Curso' }
const parada = { visita: V, casa: CASA, estado: 'puesta', llega: 560, termina: 650, real: { llega: false, termina: false }, km: null, dicho: puesta.dicho, tarde: 0, motivos: [motivo], sumados: [], sobran: [], luego: [] }
const dias = [21, 22, 23, 24, 25, 26, 27, 28, 29, 30].map((d) => `2026-12-${d}`), jornada = (dia: string, paradas: object[] = []) => ({ tecnico: T, dia, turno: { desde: 480, hasta: 1080 }, paradas, km: 0, estimado: true, camino: 30, trabajo: paradas.length ? 90 : 0, avisos: paradas.length ? [{ que: 'lluvia', visita: V, texto: 'Lluvia fuerte' }] : [] })
const SEMANA = { ahora: `${HOY}T14:00:00.000Z`, hoy: HOY, zona: 'America/Santo_Domingo', semana: [], dias: dias.map((dia) => ({ dia, feriado: dia.endsWith('25') ? 'Navidad' : null })), tecnicos: [{ id: T, nombre: 'Rafael Demo', base: null, semana: null, trabaja: true }], jornadas: dias.map((d) => jornada(d, d === puesta.dia ? [parada] : [])),
  porAgendar: [{ casa: U(31), visita: null, motivos: [motivo], grave: true, desde: motivo.desde, minutos: 90, vuelve: { visita: U(41), dia: '2026-12-22', porque: 'nadie' } }], avisos: [], visitas: [vista], casas: [{ id: CASA, nombre: 'Casa Inventada', cliente: 'Ana Demo', telefono: null, sector: 'Naco', provincia: null, lugar: { latitud: 18, longitud: -69 }, instalo: null }], ausencias: [falta], descartes: [] } as unknown as Api.SemanaDeAgenda
const mandado: { n: string; id?: string; entrada: never }[] = []; let contesta: (n: string) => unknown = () => ({ deshacer: { visitas: [], ausencias: [], descartes: [], visto: { x: 'y' }, deshace: true } })
const fuente = { pedir: (n: string, p: { id?: string; entrada?: never }) => { if (p.entrada === undefined) return new Promise(() => {}); mandado.push({ n, id: p.id, entrada: p.entrada }); return Promise.resolve(contesta(n)) }, escuchar: () => () => {} } as unknown as Fuente
const entra = () => { mandado.length = 0; arrancar(fuente, { id: U(10), nombre: 'Persona', correo: 'p@example.com', rol: 'administrador' }); poner('semana', {}, SEMANA); ponerAhora(Date.parse(SEMANA.ahora)) }
afterEach(parar)

describe('lo que se enseña', () => {
  it('cada visita en su técnico y su día, con horas y lo que no se sabe ausente', () => {
    entra(); const S = semanaDe(0)!, v = visitaEn(S, V)!; expect(hora.dia).toBeGreaterThan(0)
    expect(v).toMatchObject({ dia: 2, llega: 560 / 60, km: null, dicho: { desde: 0, hasta: 12 }, mueve: true, avisos: ['Lluvia fuerte'], confirmo: { quien: 'Marta Demo', dia: -1 } })
    expect(S.tecnicos[0]!.celdas.map((c) => c.V.length)).toEqual([0, 0, 0, 0, 0, 0, 0, 1, 0, 0]); expect(S.tecnicos[0]!.celdas[8]!.ausencia).toMatchObject({ de: 3, a: 4, nota: 'Curso' })
    expect(S.filas[0]).toMatchObject({ grave: true, espera: 6 }); expect(S.filas[0]!.vuelve).toMatch(/^No había nadie el 22/)
  })
  it('sin la semana, nada: no una vacía', () => { entra(); expect(semanaDe(1)).toBeNull() })
  it('lo que se le dijo va y vuelve igual', () => { for (const q of ['dia', 'manana', 'tarde', 'hora'] as const) expect(dichoDe(tramoDe(q, 10.2))).toBe(q) })
})
describe('lo que se manda', () => {
  const opcion = (despues: object) => ({ razon: 'Rafael Demo puede el martes', visita: V, llega: 500, decision: { visitas: [{ antes: puesta, despues }], ausencias: [], descartes: [], visto: { 'casa|x': 'v1' } }, consecuencia: { mueve: [], corre: [], avisos: [], km: 0, texto: 'Se mueve 1, 1 confirmada' } })
  it('mover de día a quien confirmó se avisa antes; en su mismo día no hay nada que avisar', async () => {
    entra(); contesta = () => [opcion({ ...puesta, dia: '2026-12-29', confirmada: null, dicho: null }), opcion({ ...puesta, orden: 4 })]
    const O = await propuestasDe(CASA); if (typeof O === 'string') throw new Error(O); expect(O.map((o) => [o.pierden.length, o.limpia])).toEqual([[1, false], [0, true]])
  })
  it('una opción se manda tal como llegó, y se deshace con lo que contestó el servidor', async () => {
    entra(); const cruda = opcion({ ...puesta, orden: 4 }), vuelta = { visitas: [], ausencias: [], descartes: [], visto: { a: 'b' }, deshace: true }; contesta = (n) => (n === 'propuestas' ? [cruda] : { deshacer: vuelta })
    const O = await propuestasDe(CASA); if (typeof O === 'string') throw new Error(O); const r = await acepta(O[0]!); if ('mal' in r) throw new Error(r.mal); await r.deshacer()
    expect(mandado.slice(1).map((m) => [m.n, m.entrada])).toEqual([['decidir', cruda.decision], ['decidir', vuelta]])
  })
  it('dejar sin día manda solo lo que guarda la agenda, sin confirmación ni tramo', async () => {
    entra(); contesta = () => ({ deshacer: {} }); await sinDia(V, 0)
    expect(mandado[0]!.entrada).toEqual({ visitas: [{ antes: puesta, despues: { ...puesta, tecnico: null, dia: null, orden: 0, dicho: null, confirmada: null } }], ausencias: [], descartes: [], visto: {} })
  })
  it('quitar una ausencia es dejarla en nada', async () => { entra(); await quitaAusencia(falta.id, 0); expect(mandado[0]!.entrada).toMatchObject({ ausencias: [{ antes: falta, despues: null }] }) })
})
