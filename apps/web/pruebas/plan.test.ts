/** La cuota del plan: lo que se enseña y lo que se le manda al servidor al cambiarla, apuntar un cobro o pararla. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Api, type NombreApi } from '@electsun/contratos'
import { apuntaCuota, apuntadosDe, condicionesDe, cuotaDe, guardaCondiciones, guardaCuota, miCuotaDe, paraCobros, porApuntar } from '../src/datos/plan.ts'
import { ErrorDatos, type Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, parar, poner, ponerAhora, publicar } from '../src/fuentes/real/tienda.ts'

const J = (n: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const F0 = Api.Flota.parse(J('admin-flota')), NACO = F0.sistemas.find((s) => s.nombre === 'Villa Naco')!, FICHA = Api.FichaSistema.parse(J('gazcue-ficha'))
const CUOTA: Api.Cuota = { moneda: 'DOP', total: 1500, cada: 'mes', desde: '2026-09-01', automatica: false }
const periodo = (desde: string, concepto: string) => ({ desde, hasta: desde.replace(/01$/, '28'), concepto, moneda: 'DOP' as const, total: 1500 })
const contrato = { nombre: 'Plan de cuidado', desde: '2026-08-01', vence: '2027-08-01', cubreMantenimiento: true, visitas: { incluidas: 2, usadas: 1 }, cuota: CUOTA }
const cobro: Api.CobroDelPlan = { automatico: false, proximo: null, cancelable: 'sin_anotar', puedeParar: false, parado: null, sinCobro: [periodo('2026-10-01', 'octubre'), periodo('2026-09-01', 'septiembre')] }

let pedidos: { n: NombreApi; id?: string; entrada?: unknown }[] = [], falla: ErrorDatos | null = null
const fuente = { pedir: (n: NombreApi, p: { id?: string; entrada?: unknown }) => {
  if (n === 'flota' || n === 'fichaSistema') return new Promise(() => {})
  pedidos.push({ n, id: p.id, entrada: p.entrada }); if (falla) return Promise.reject(falla)
  const x = p.entrada as { contrato?: { cuota: Api.Cuota | null } } | undefined
  return Promise.resolve({ id: p.id, contrato: { ...contrato, cuota: x?.contrato ? x.contrato.cuota : CUOTA }, cobroDelPlan: x?.contrato?.cuota === null ? undefined : { ...cobro, automatico: !!x?.contrato?.cuota?.automatica } })
}, escuchar: () => () => {} } as unknown as Fuente
function entra(cuota: Partial<Api.Cuota> = {}, mas: Partial<Api.CobroDelPlan> = {}) {
  pedidos = []; falla = null; arrancar(fuente, { id: '00000000-0000-4000-8000-000000000001', nombre: 'P', correo: 'p@example.com', rol: 'administrador' })
  poner('flota', {}, { ...F0, sistemas: F0.sistemas.map((s) => (s.id === NACO.id ? { ...s, contrato: { ...contrato, cuota: { ...CUOTA, ...cuota } }, cobroDelPlan: { ...cobro, ...mas } } : { ...s, cobroDelPlan: undefined })) })
  ponerAhora(Date.parse('2026-12-27T14:00:00Z'))
}
afterEach(parar)

describe('anotar y cambiar la cuota', () => {
  const enviado = () => (pedidos[0]!.entrada as { contrato: { cuota: unknown; nombre: string; visitasIncluidas?: number } }).contrato
  const otra = { total: 2000, moneda: 'USD' as const, cada: 'trimestre' as const }
  it('sin fecha nueva no se manda ninguna, ni si se apunta sola o se puede parar', async () => {
    entra({ cancelable: false, motivoCompromiso: 'Equipo entregado', automatica: true }); expect(condicionesDe(NACO.id)).toEqual({ total: 1500, moneda: 'DOP', cada: 'mes', desde: '2026-09-01' })
    expect(await guardaCondiciones(NACO.id, { ...otra, desde: '2026-09-01' })).toBeNull()
    expect(enviado()).toMatchObject({ nombre: 'Plan de cuidado', visitasIncluidas: 2 }); expect(enviado().cuota).toStrictEqual(otra)
    publicar(); expect(cuotaDe(NACO.id)).toMatchObject({ total: 2000, moneda: 'USD', cada: 'cada tres meses' })
  })
  it('con una fecha nueva, va con ella', async () => { entra(); await guardaCondiciones(NACO.id, { ...otra, desde: '2027-01-01' }); expect(enviado().cuota).toStrictEqual({ ...otra, desde: '2027-01-01' }) })
  it('quitarla manda nulo y ya no se ve', async () => { entra(); expect(await guardaCondiciones(NACO.id, null)).toBeNull(); expect(enviado().cuota).toBeNull(); publicar(); expect([condicionesDe(NACO.id), cuotaDe(NACO.id)]).toEqual([null, null]) })
  it('lo que conteste el servidor se dice tal cual', async () => { entra(); falla = new ErrorDatos(400, 'desde_lejano', 'Solo se apunta hacia atrás hasta un año.'); expect(await guardaCondiciones(NACO.id, { ...otra, desde: '2024-01-01' })).toBe('Solo se apunta hacia atrás hasta un año.') })
  it('cuenta los cobros del plan ya apuntados; sin haberlos leído, no dice cero', () => {
    entra(); expect(apuntadosDe(NACO.id)).toBeNull()
    poner('facturas', { id: NACO.id }, [{ periodo: { desde: '2026-09-01', hasta: '2026-09-30' } }, { periodo: null }, {}] as never); publicar(); expect(apuntadosDe(NACO.id)).toBe(1)
  })
})

describe('la oficina', () => {
  it('ve la cuota de cada plan y lo que falta por apuntar, lo más viejo primero', () => {
    entra(); expect(cuotaDe(NACO.id)).toMatchObject({ total: 1500, cada: 'al mes', automatica: false, proximo: null, cancelable: null, parado: null })
    expect(porApuntar().map((p) => [p.sistema, p.concepto])).toEqual([[NACO.id, 'septiembre'], [NACO.id, 'octubre']])
    expect(cuotaDe(F0.sistemas.find((s) => s.id !== NACO.id)!.id)).toBeNull()
  })
  it('encenderla manda el contrato entero, con la misma fecha de cobro, y se ve al momento', async () => {
    entra(); expect(await guardaCuota(NACO.id, { automatica: true })).toBeNull()
    const [p] = pedidos; expect(p!.n).toBe('editarContrato')
    expect(Api.EditarContrato.parse(p!.entrada)).toEqual({ contrato: { nombre: 'Plan de cuidado', desde: '2026-08-01', vence: '2027-08-01', cubreMantenimiento: true, visitasIncluidas: 2, cuota: { ...CUOTA, automatica: true } } })
    publicar(); expect(cuotaDe(NACO.id)!.automatica).toBe(true)
  })
  it('que no puede pararlo va con hasta cuándo o por qué; que sí puede, sin ellos', async () => {
    entra(); await guardaCuota(NACO.id, { cancelable: false, hasta: '', motivo: ' Equipo entregado ' })
    expect((pedidos[0]!.entrada as { contrato: { cuota: Api.Cuota } }).contrato.cuota).toMatchObject({ cancelable: false, comprometidoHasta: null, motivoCompromiso: 'Equipo entregado' })
    entra({ cancelable: false, motivoCompromiso: 'Antes' }); await guardaCuota(NACO.id, { cancelable: true })
    expect((pedidos[0]!.entrada as { contrato: { cuota: Api.Cuota } }).contrato.cuota).toMatchObject({ cancelable: true })
  })
  it('lo que paró el cliente solo se vuelve a encender diciéndolo', async () => {
    entra({}, { parado: { cuando: '2026-12-20T15:00:00Z', quien: 'Persona' } }); expect(cuotaDe(NACO.id)!.parado).toEqual({ dia: -7, quien: 'Persona' })
    await guardaCuota(NACO.id, { automatica: true, reactivar: true }); expect(pedidos[0]!.entrada).toMatchObject({ reactivar: true })
  })
  it('apuntar manda el período y lo quita de la lista; si no entra, dice por qué y sigue ahí', async () => {
    entra(); const [p] = porApuntar(); falla = new ErrorDatos(409, 'anulado', 'Ese período tiene su cobro anulado.')
    expect(await apuntaCuota(p!)).toBe('Ese período tiene su cobro anulado.'); expect(porApuntar()).toHaveLength(2)
    falla = null; expect(await apuntaCuota(p!)).toBeNull(); publicar(); expect(porApuntar().map((q) => q.concepto)).toEqual(['octubre']); expect(pedidos.at(-1)).toEqual({ n: 'apuntarCuota', id: NACO.id, entrada: { desde: '2026-09-01' } })
    falla = new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.'); expect(await apuntaCuota(porApuntar()[0]!)).toBe('Hace falta señal para esto.')
  })
})

describe('el cliente', () => {
  const id = FICHA.sistema.id
  const con = (p: Partial<Api.CobroDelPlan>, q: Partial<Api.Cuota> = {}) => {
    pedidos = []; falla = null; arrancar(fuente, { id: '00000000-0000-4000-8000-000000000001', nombre: 'P', correo: 'p@example.com', rol: 'cliente' })
    poner('fichaSistema', { id }, { ...FICHA, sistema: { ...FICHA.sistema, contrato: { ...contrato, cuota: { ...CUOTA, ...q } }, cobroDelPlan: { ...cobro, sinCobro: undefined, ...p } } }); ponerAhora(Date.parse('2026-12-27T14:00:00Z'))
  }
  it('sabe cuándo toca la próxima, y si no puede pararlo, hasta cuándo y por qué', () => {
    con({ automatico: true, proximo: '2027-01-01', cancelable: 'no' }, { cancelable: false, comprometidoHasta: '2027-06-30', motivoCompromiso: 'Equipo entregado' })
    expect(miCuotaDe(id)).toEqual({ automatica: true, proximo: 5, puedeParar: false, cancelable: 'no', hasta: 185, motivo: 'Equipo entregado', parado: null })
  })
  it('pararlo no lleva nada más que su sistema, y la ficha queda al día', async () => {
    con({ automatico: true, proximo: '2027-01-01', cancelable: 'si', puedeParar: true }); expect(await paraCobros(id)).toBeNull()
    expect(pedidos).toEqual([{ n: 'pararCuota', id, entrada: undefined }]); publicar(); expect(miCuotaDe(id)!.automatica).toBe(false)
  })
  it('sin cuota no hay nada que enseñar', () => { con({}); poner('fichaSistema', { id }, FICHA); publicar(); expect(miCuotaDe(id)).toBeNull() })
})
