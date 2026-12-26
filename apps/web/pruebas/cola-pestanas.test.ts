/** Auditoría 3: dos pestañas, conexiones mudas y visitas que cambian de manos. Cada una falló antes de arreglarse. */
import { afterEach, expect, it, vi } from 'vitest'
import type { Api } from '@electsun/contratos'
import { crearCola, type EnDisco, type Pendiente } from '../src/fuentes/real/cola.ts'
import { ErrorDatos } from '../src/fuentes/real/fuente.ts'

const respuesta = (visitaId: string, k: string, v: Api.Respuesta = true) => ({ tipo: 'respuestas' as const, visitaId, respuestas: { [k]: v } })
const foto = { tipo: 'foto' as const, visitaId: 'v1', foto: { uri: 'blob:x', tipo: 'antes' as const, rotulo: '', campo: 'antes_inversor', clienteId: 'f1' } }
/** Un mismo almacén para las dos pestañas, como en el navegador: escribir en una avisa a las demás. */
function telefono(enviar: (p: Pendiente, senal: AbortSignal) => Promise<void>, avisa = true) {
  let d: EnDisco = { pendientes: [], rechazos: [] }, ocupado = false, fila: Promise<unknown> = Promise.resolve(); const oyen: { de: number; f: () => void }[] = [], salieron: Pendiente[][] = []; let n = 0
  const abrir = () => { const yo = n++; return crearCola({
    enviar, guardar: async (x) => { d = JSON.parse(JSON.stringify(x)) as EnDisco; if (avisa) for (const o of oyen) if (o.de !== yo) queueMicrotask(o.f) }, leer: async () => JSON.parse(JSON.stringify(d)) as EnDisco,
    alCambiar: (f) => void oyen.push({ de: yo, f }), salieron: (L) => void salieron.push(L),
    solo: async (que, f) => { if (que === 'enviar') { if (ocupado) return false; ocupado = true; try { await f() } finally { ocupado = false } } else await (fila = fila.then(f)); return true },
  }) }
  return { abrir, disco: () => d, salieron }
}
const pausa = (ms = 10) => new Promise((r) => setTimeout(r, ms)), sinRed = async () => { throw new ErrorDatos(0, 'red', 'Sin señal') }
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it.each([true, false])('I4: dos pestañas sin señal no se borran nada (avisándose: %s)', async (avisa) => {
  const x = telefono(sinRed, avisa), A = x.abrir(), B = x.abrir()
  A.sesion('u'); B.sesion('u'); await pausa()
  await A.agregar(respuesta('v1', 'a')); await A.agregar(respuesta('v2', 'b')); await B.agregar(respuesta('v3', 'c')); await pausa()
  await A.agregar(respuesta('v4', 'd')); await pausa(); A.cerrar(); B.cerrar()
  expect(x.disco().pendientes.map((p) => p.visitaId)).toEqual(['v1', 'v2', 'v3', 'v4'])
})
it('I4: a la vez de verdad, y quitando en una lo que la otra tiene', async () => {
  const x = telefono(sinRed), A = x.abrir(), B = x.abrir(); A.sesion('u'); B.sesion('u'); await pausa()
  await Promise.all([...'abcdef'].map((k, i) => (i % 2 ? A : B).agregar(respuesta(`v${i}`, k)))); await pausa()
  expect(x.disco().pendientes.map((p) => p.visitaId).sort()).toEqual(['v0', 'v1', 'v2', 'v3', 'v4', 'v5']); expect(A.estado().pendientes).toHaveLength(6); expect(B.estado().pendientes).toHaveLength(6)
  await A.retirar((p) => p.visitaId === 'v0'); await B.agregar(respuesta('v9', 'z')); await pausa(); A.cerrar(); B.cerrar()
  expect(x.disco().pendientes.map((p) => p.visitaId).sort()).toEqual(['v1', 'v2', 'v3', 'v4', 'v5', 'v9'])
})
it('I4: con señal, cada cosa sale una vez y la otra pestaña se entera', async () => {
  const llegan: string[] = [], x = telefono(async (p) => { await pausa(2); llegan.push(p.visitaId) }), A = x.abrir(), B = x.abrir(); A.sesion('u'); B.sesion('u'); await pausa()
  await Promise.all([A.agregar(respuesta('v1', 'a')), B.agregar(respuesta('v2', 'b')), A.agregar(respuesta('v3', 'c'))])
  await vi.waitFor(() => expect(x.disco().pendientes).toEqual([]), 5000); expect(llegan.sort()).toEqual(['v1', 'v2', 'v3'])
  await vi.waitFor(() => expect([A.estado().pendientes, B.estado().pendientes]).toEqual([[], []])); expect(x.salieron.flat().length).toBeGreaterThan(0); A.cerrar(); B.cerrar()
})
it('si alguien borra lo guardado, lo que hay en la memoria no se da por enviado', async () => {
  let d: EnDisco = { pendientes: [], rechazos: [] }; const c = crearCola({ enviar: sinRed, guardar: async (x) => { d = x }, leer: async () => d }); c.sesion('u'); await c.agregar(respuesta('v1', 'a')); await pausa()
  d = { pendientes: [], rechazos: [], nada: true }; await c.agregar(respuesta('v2', 'b')); c.cerrar(); expect(d.pendientes.map((p) => p.visitaId)).toEqual(['v1', 'v2'])
})
it('m4: una conexión muda se corta al minuto y se vuelve a probar sola; una foto espera más', async () => {
  vi.useFakeTimers()
  const cortes: AbortSignal[] = [], enviar = vi.fn((_p: Pendiente, s: AbortSignal) => { cortes.push(s); return new Promise<void>(() => {}) }), A = telefono(enviar).abrir()
  A.sesion('u'); await vi.advanceTimersByTimeAsync(10); await A.agregar(respuesta('v1', 'a')); await vi.advanceTimersByTimeAsync(59_000); expect([enviar.mock.calls.length, A.estado().sinInternet]).toEqual([1, false])
  await vi.advanceTimersByTimeAsync(2000); expect(A.estado()).toMatchObject({ enviando: false, sinInternet: true }); expect(cortes[0]!.aborted).toBe(true); await vi.advanceTimersByTimeAsync(2000); expect(enviar.mock.calls.length).toBe(2); expect(A.estado().pendientes).toHaveLength(1)
  await A.retirar(() => true); A.cerrar(); const F = telefono(enviar).abrir(); F.sesion('u'); await vi.advanceTimersByTimeAsync(10); const n = enviar.mock.calls.length; await F.agregar(foto); await vi.advanceTimersByTimeAsync(200_000); expect(enviar.mock.calls.length).toBe(n + 1); F.cerrar()
})

/** Las subidas de verdad sobre un `localStorage` de mentira. */
async function subidas(pedir: (n: string, p: { id?: string; entrada?: unknown }) => Promise<unknown>, L = new Map<string, string>()) {
  const orden: string[] = []
  vi.stubGlobal('localStorage', { getItem: (k: string) => L.get(k) ?? null, setItem: (k: string, v: string) => { orden.push(k); L.set(k, v) }, removeItem: (k: string) => void L.delete(k), key: (i: number) => [...L.keys()][i] ?? null, get length() { return L.size } })
  const { crearSubidas } = await import('../src/fuentes/real/subidas.ts'), s = crearSubidas({ pedir, subirFoto: (id: string, f: unknown) => pedir('subirFoto', { id, entrada: f }) } as never); s.cola.sesion('u'); await pausa()
  return { s, L, orden, lee: (k: string) => JSON.parse(L.get(k) ?? '[]') as { que: Pendiente; n: string }[] }
}
it('C1: lo que no entró se queda hasta que alguien decide, y al reintentarlo sale en su orden', async () => {
  let deja = false; const llegan: string[] = [], x = await subidas(async (n) => { if (!deja) throw new ErrorDatos(404, 'no_existe', 'No existe.'); llegan.push(n); return { id: 'f1', atrasadas: [] } })
  await x.s.cola.agregar(respuesta('v1', 'a')); await x.s.cola.agregar(foto); await x.s.cola.agregar({ tipo: 'campo', visitaId: 'v1', hecho: new Date().toISOString(), datos: { firma: { ausente: true } } as never })
  await vi.waitFor(() => expect(x.s.cola.estado().rechazos).toHaveLength(3)); expect(x.lee('electsun.rechazos')).toHaveLength(3); expect(x.s.cola.estado().rechazos[0]).toMatchObject({ codigo: 'no_existe' }); expect(await x.s.cola.fotosEnEspera()).toEqual(new Set(['f1']))
  await x.s.cola.reintentar(x.s.cola.estado().rechazos); await vi.waitFor(() => expect(x.s.cola.estado().rechazos).toHaveLength(3)); expect(x.lee('electsun.cola')).toEqual([])
  deja = true; await x.s.cola.reintentar(x.s.cola.estado().rechazos); await vi.waitFor(() => expect(x.lee('electsun.cola')).toEqual([])); expect(llegan).toEqual(['responder', 'subirFoto', 'guardarCampo']); expect(x.lee('electsun.rechazos')).toEqual([]); x.s.cola.cerrar()
})
it('m9: lo apartado se escribe antes que la cola, y lo que esté en las dos cuenta como apartado', async () => {
  const x = await subidas(async () => { throw new ErrorDatos(403, 'sin_permiso', 'No.') }); await x.s.cola.agregar(respuesta('v1', 'a')); await vi.waitFor(() => expect(x.s.cola.estado().rechazos).toHaveLength(1)); expect(x.orden.slice(-2)).toEqual(['electsun.rechazos', 'electsun.cola']); x.s.cola.cerrar()
  const L = new Map(x.L); L.set('electsun.cola', JSON.stringify([x.lee('electsun.rechazos')[0]!.que])); const y = await subidas(async () => { throw new Error('no debía salir') }, L); await pausa(); expect(y.s.cola.estado()).toMatchObject({ pendientes: [], rechazos: [{ motivo: 'No.' }] }); y.s.cola.cerrar()
})
it('m1 y m2: quitar lo que ya no está es haberlo quitado, y una visita ya cerrada cuenta como enviada', async () => {
  const llegan: string[] = [], x = await subidas(async (n) => { llegan.push(n); if (n === 'borrarFoto' || n === 'quitarCambio' || n === 'quitarHallazgo') throw new ErrorDatos(404, 'no_existe', 'No existe.'); if (n === 'enviarVisita') throw new ErrorDatos(409, 'bloqueada', 'Ya se cerró.'); return null })
  for (const tipo of ['quitarFoto', 'quitarCambio', 'quitarHallazgo'] as const) await x.s.cola.agregar({ tipo, visitaId: 'v1', id: 'z' })
  await x.s.cola.agregar({ tipo: 'enviar', visitaId: 'v1', termine: { id: 't', visita: 'v1', que: 'termine', cuando: '2026-12-26T14:00:00.000Z', resueltos: [] } })
  await vi.waitFor(() => expect(x.lee('electsun.cola')).toEqual([])); expect(x.s.cola.estado().rechazos).toEqual([]); expect(llegan).toEqual(['borrarFoto', 'quitarCambio', 'quitarHallazgo', 'enviarVisita', 'marcar']); x.s.cola.cerrar()
})
it('la avería de una pregunta recibe en sus campos lo que el técnico dijo de ella', async () => {
  const E: unknown[] = [], x = await subidas(async (n, p) => { if (n === 'editarHallazgo') { E.push(p); return { id: 'h', queda: 'aqui' } } return { hallazgos: [{ id: 'h', campo: 'cables_ok', estado: 'abierto', severidad: 'media', descripcion: 'Visto en paneles.', queda: null }], respuestas: { 'cables_ok:nota': 'Grave. Arreglada. Flojo' } } })
  await x.s.cola.agregar(respuesta('v1', 'cables_ok:nota', 'Grave. Arreglada. Flojo')); await vi.waitFor(() => expect(E).toHaveLength(1)); expect(E[0]).toMatchObject({ id: 'h', entrada: { queda: 'aqui', severidad: 'alta', descripcion: 'Flojo' } }); x.s.cola.cerrar()
})
