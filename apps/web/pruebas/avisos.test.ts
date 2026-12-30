/**
 * Qué me avisa: que la cuenta de la app sea la del servidor, y que lo elegido no se pierda sin señal ni al cambiar de persona.
 * El servidor es de mentira y decide con el código de la API.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Api } from '@electsun/contratos'
import { decidir, GENERAL_DE, MIOS, NIVELES, recoge as recogeApi, type Suyas } from '../../api/src/avisos/decidir.ts'
import { avisosDeSistema, borraGrupo, grupoDe, misAvisos, ponGeneral, ponGrupo, ponSistema, sinSubir, type MisAvisos, type SistemaAvisa } from '../src/datos/avisos.ts'
import { cola, sube } from '../src/fuentes/real/avisos.ts'
import { ErrorDatos, type Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, parar } from '../src/fuentes/real/tienda.ts'
import { apartados, aplica, callaFallas, conModo, conNivel, decide, recoge } from '../src/ui/avisos.ts'

const TEMAS = ['fallas', 'apagones', 'bateria', 'conexion', 'otros', 'visitas', 'cotizaciones', 'solicitudes'] as const, uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const regla = (nivel: Api.NivelAviso, cambios: Api.ReglaAvisos['cambios'] = {}, noche = false): Api.ReglaAvisos => ({ nivel, cambios, noche })
const base = (): MisAvisos => ({ temas: TEMAS.map((tema) => ({ tema, grave: tema === 'fallas' })), niveles: NIVELES, general: GENERAL_DE.administrador, mios: { sistemas: [], regla: MIOS }, grupos: [], sistemas: [], noche: { desde: 1260, hasta: 420 }, pausa: null, aparatos: { n: 0, despierta: false } })

describe('la misma cuenta que el servidor', () => {
  // Al azar, pero siempre el mismo azar.
  let semilla = 7; const azar = (n: number) => { semilla = (semilla * 48271) % 2147483647; return semilla % n }, uno = <T,>(L: readonly T[]) => L[azar(L.length)]!
  const alAzar = () => regla(uno(['todo', 'importante', 'grave', 'nada']), Object.fromEntries(TEMAS.filter(() => azar(4) === 0).map((t) => [t, uno(['suena', 'calla', 'no'])])), azar(2) === 0)
  it('para cualquier mezcla de reglas, grupos y sistemas', () => {
    for (let v = 0; v < 400; v++) {
      const S: SistemaAvisa[] = Array.from({ length: 6 }, (_, i) => ({ id: uuid(i), nombre: `Sistema ${i}`, sub: '', tipo: uno(['hibrido', 'inyeccion', 'aislado']), provincia: uno(['Santiago', 'Azua', null]), tecnico: uno([uuid(90), uuid(91), null]) }))
      let A: MisAvisos = { ...base(), general: alAzar(), noche: azar(4) ? { desde: 1260, hasta: 420 } : null }
      A = aplica(A, { que: 'general', d: { mios: alAzar() } }, S)
      for (const s of S) if (!azar(3)) A = aplica(A, { que: 'sistema', id: s.id, nombre: s.nombre, d: { mio: !azar(2), regla: azar(2) ? alAzar() : null } }, S)
      for (let g = 0; g < 3; g++) A = aplica(A, { que: 'grupo', id: uuid(50 + g), d: { nombre: `G${g}`, regla: alAzar(), criterio: azar(2) ? { de: 'lista', sistemas: S.filter(() => azar(2)).map((s) => s.id) } : { de: 'filtro', ...(azar(2) && { tipo: uno(['hibrido', 'aislado'] as const) }), ...(azar(2) && { provincia: 'Santiago' }), ...(azar(2) && { tecnicoId: uuid(90) }) } } }, S)
      const suyas: Suyas = { general: A.general, mios: A.mios.regla, noche: A.noche, pausa: null, grupos: A.grupos.map((g) => ({ ...g, criterio: g.criterio as Api.CriterioGrupo })), sistemas: new Map(S.map((s) => [s.id, { regla: A.sistemas.find((q) => q.sistemaId === s.id)?.regla ?? null, mio: A.mios.sistemas.some((q) => q.id === s.id) }])) }
      for (const s of S) {
        const api = { id: s.id, tipo: s.tipo, provincia: s.provincia, tecnicos: s.tecnico ? [s.tecnico] : [] }, D = decidir('administrador', suyas, api), d = decide(A, s)
        expect([d.modos, d.de, d.mio, d.grupos, d.noche]).toEqual([D.modos, D.de, D.mio, D.grupos, D.noche.sistema])
        for (const g of A.grupos) expect(recoge(g.criterio, s)).toBe(recogeApi(g.criterio as Api.CriterioGrupo, api))
      }
      for (const g of A.grupos) expect(g.cuantos).toBe(S.filter((s) => recoge(g.criterio, s)).length)
    }
  })
})
describe('cambiar un nivel', () => {
  const A = base()
  it('un tema que vuelve a lo de su nivel deja de estar apartado', () => { const r = conModo(A, regla('grave'), 'apagones', 'calla'); expect(apartados(A, r)).toEqual(['apagones']); expect(conModo(A, r, 'apagones', 'no')).toEqual(regla('grave')) })
  it('otro nivel es ese nivel entero; lo del trabajo se queda, salvo en «Nada»', () => { const r = regla('grave', { apagones: 'suena', visitas: 'calla' }); expect(conNivel(r, 'todo').cambios).toEqual({ visitas: 'calla' }); expect(conNivel(r, 'nada').cambios).toEqual({}) })
  it('pide confirmar cuando las fallas avisan menos, no cuando ya estaban calladas', () => { expect([callaFallas(A, regla('nada'), null), callaFallas(A, regla('todo', { fallas: 'calla' }), regla('grave')), callaFallas(A, regla('nada'), regla('nada')), callaFallas(A, regla('grave'), regla('nada'))]).toEqual([true, true, false, false]) })
  it('lo de funciones apagadas, que no llega, no cuenta como cambiado', () => expect(apartados({ ...A, temas: A.temas.filter((t) => t.tema !== 'cotizaciones') }, regla('todo', { cotizaciones: 'no' }), true)).toEqual([]))
})

// ── La cola ──
const YO = uuid(1), OTRA = uuid(2), CASA = { id: uuid(11), nombre: 'Casa' }
let hay: MisAvisos, senal: boolean, pierde: boolean, mandado: string[], n: number, niega: ErrorDatos | null, frena: Promise<void> | null = null
const fuente = {
  async pedir(q: string, p: { id?: string; entrada?: unknown }) {
    if (!/avisos/i.test(q) || q === 'avisosDeSistema') throw new ErrorDatos(404, 'no_existe', 'No existe.')
    if (!senal) throw new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.')
    if (q === 'ajustesAvisos') { await frena; return structuredClone(hay) }
    mandado.push(q); if (niega) throw niega
    const e = p.entrada as Record<string, unknown>
    if (q === 'guardarAvisosDeSistema') { hay = aplica(hay, { que: 'sistema', id: p.id!, nombre: 'Casa', d: e }, []); return decide(hay, { ...CASA, sub: '', tipo: 'hibrido', provincia: null, tecnico: null }) }
    const { seguro: _, ...d } = (e ?? {}) as { seguro?: boolean }
    hay = aplica(hay, q === 'guardarAvisosGeneral' ? { que: 'general', d } : { que: 'grupo', id: p.id ?? uuid(100 + n++), d: q === 'borrarGrupoAvisos' ? null : d as never }, [])
    // Llegó, pero la respuesta se perdió por el camino.
    if (pierde) { pierde = false; throw new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.') }
    return structuredClone(hay)
  },
  escuchar: () => () => {},
} as unknown as Fuente
const entra = (id = YO) => arrancar(fuente, { id, nombre: 'Persona', correo: 'p@demo.electsun.test', rol: 'administrador' })
const ve = () => misAvisos() as MisAvisos, reposa = () => new Promise((ok) => setTimeout(ok, 30))
/** Vuelve la señal, y con ella la cola deja de esperar. */
const vuelve = async () => { await reposa(); senal = true; vi.setSystemTime(Date.now() + 60_000); void sube(); await vi.waitFor(() => expect(cola()).toEqual([])) }
const G = (nombre: string, nivel: Api.NivelAviso = 'todo') => ({ nombre, criterio: { de: 'lista' as const, sistemas: [CASA.id] }, regla: regla(nivel) })
describe('lo elegido', () => {
  beforeEach(async () => {
    const a = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => a.get(k) ?? null, setItem: (k: string, v: string) => void a.set(k, v), removeItem: (k: string) => void a.delete(k) })
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 86_400_000 }); hay = base(); senal = true; pierde = false; mandado = []; n = 0; niega = null; entra(); ve(); await vi.waitFor(() => expect(ve()).not.toBeNull())
  })
  afterEach(() => { parar(); vi.useRealTimers(); vi.unstubAllGlobals() })
  it('se ve antes de subir, y sube', async () => { ponSistema(CASA, { mio: true }); expect(ve().mios.sistemas).toEqual([CASA]); await vi.waitFor(() => expect(hay.mios.sistemas).toHaveLength(1)); await reposa(); expect([cola(), ve().mios.sistemas]).toEqual([[], [CASA]]) })
  it('sin señal espera, se dice y no se pierde al volver a abrir', async () => {
    senal = false; ponGeneral({ general: regla('importante') }); await reposa(); ponGeneral({ general: regla('nada') }, true); ponGeneral({ noche: null }); await reposa()
    expect([ve().general.nivel, ve().noche, sinSubir(), hay.general.nivel]).toEqual(['nada', null, true, 'grave'])
    parar(); entra(); senal = true; ve(); await vi.waitFor(() => expect(ve()).not.toBeNull()); expect(ve().general.nivel).toBe('nada')
    await vuelve(); expect([hay.general.nivel, hay.noche]).toEqual(['nada', null])
  })
  it('un grupo creado, cambiado y borrado sin señal no queda en ningún lado', async () => { senal = false; ponGrupo(null, G('Norte')); await reposa(); const id = ve().grupos[0]!.id; ponGrupo(id, G('Sur')); expect(ve().grupos.map((g) => g.nombre)).toEqual(['Sur']); borraGrupo(id); expect(ve().grupos).toEqual([]); await vuelve(); expect([ve().grupos, hay.grupos]).toEqual([[], []]) })
  it('si se pierde la respuesta al crear un grupo, no sale dos veces, y lo cambiado después también entra', async () => {
    pierde = true; ponGrupo(null, G('Norte')); await vi.waitFor(() => expect(sinSubir()).toBe(true)); const id = ve().grupos.find((g) => g.id.startsWith('nuevo'))!.id
    ponGrupo(id, G('Norte', 'importante')); await vuelve(); await reposa()
    expect(hay.grupos.map((g) => [g.nombre, g.regla.nivel])).toEqual([['Norte', 'importante']]); expect(grupoDe(ve(), id)?.id).toBe(hay.grupos[0]!.id)
  })
  it('lo que el servidor no acepta se quita y no atasca lo de detrás', async () => { niega = new ErrorDatos(404, 'no_existe', 'No existe.'); ponSistema(CASA, { regla: regla('todo') }); await vi.waitFor(() => expect(cola()).toEqual([])); niega = null; ponGeneral({ general: regla('todo') }); await vi.waitFor(() => expect(hay.general.nivel).toBe('todo')) })
  it('lo de una persona no lo ve ni lo manda otra en el mismo teléfono', async () => {
    senal = false; ponGeneral({ general: regla('todo') }); await reposa(); parar(); senal = true; vi.setSystemTime(Date.now() + 60_000); entra(OTRA); ve(); await vi.waitFor(() => expect(ve()).not.toBeNull()); await reposa()
    expect([ve().general.nivel, mandado]).toEqual(['grave', []]); parar(); entra(YO); await vuelve(); expect(hay.general.nivel).toBe('todo')
  })
  it('un grupo a medio crear cuando se sale sigue pendiente para su dueño', async () => {
    let suelta = () => {}; frena = new Promise<void>((ok) => { suelta = ok })
    ponGrupo(null, G('Norte')); await reposa(); expect(mandado).toEqual([])
    parar(); suelta(); frena = null; entra(OTRA); ve(); await vi.waitFor(() => expect(ve()).not.toBeNull()); await reposa(); expect([mandado, ve().grupos]).toEqual([[], []])
    parar(); entra(YO); ve(); await vuelve(); expect(hay.grupos.map((g) => g.nombre)).toEqual(['Norte'])
  })
  it('de un sistema que aún no ha llegado no se inventa nada', () => expect(avisosDeSistema(CASA.id)).toBeNull())
})
