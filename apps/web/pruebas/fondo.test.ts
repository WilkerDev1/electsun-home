/** Lo pendiente con la app de Android cerrada: qué sale, con qué cuenta y qué se le contesta al binario. */
import fs from 'node:fs'
import type { Api } from '@electsun/contratos'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SIN_CAMPO } from '../src/fuentes/real/campo.ts'
import { crearCola, type EnDisco, type Pendiente } from '../src/fuentes/real/cola.ts'
import { subeTodo } from '../src/fuentes/real/fondo.ts'
import { ErrorDatos } from '../src/fuentes/real/fuente.ts'
import { crearAvisos } from '../src/fuentes/real/problemas.ts'
import { crearSubidas } from '../src/fuentes/real/subidas.ts'

const tel = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => tel.get(k) ?? null, setItem: (k: string, v: string) => void tel.set(k, v), removeItem: (k: string) => void tel.delete(k), key: (i: number) => [...tel.keys()][i] ?? null, get length() { return tel.size } })
beforeEach(() => tel.clear()); afterEach(() => { vi.useRealTimers() })

const ana = { id: 'ana', nombre: 'Ana Demo', correo: 'ana@demo.electsun.test', rol: 'tecnico' }
const marca = (n: string, de = 'ana', visitaId = 'v1') => ({ tipo: 'hecho', visitaId, hecho: { id: n, visitaId, que: 'salgo', cuando: '2026-12-28T12:00:00Z' }, de, n })
const cola = () => (JSON.parse(tel.get('electsun.cola') ?? '[]') as Pendiente[]).map((p) => p.n)
const deja = (...L: object[]) => { tel.set('electsun.usuario', JSON.stringify(ana)); tel.set('electsun.cola', JSON.stringify(L)) }
type Contesta = (nombre: string, p: { id?: string; entrada?: { id?: string } }) => unknown
function corre(contesta: Contesta = () => null, token = 'ficha') {
  const pedidos: string[] = []; let usado: string | null = null
  const fuente = { ponerToken: (t: string | null) => { usado = t }, alVencer() {}, pedir: async (n: string, p: { id?: string; entrada?: { id?: string } } = {}) => { pedidos.push([n, p.entrada?.id ?? p.id].filter(Boolean).join(' ')); return contesta(n, p) ?? (n === 'yo' ? ana : {}) } } as never
  return subeTodo({ fuente, subidas: crearSubidas(fuente), avisos: crearAvisos(fuente) }, token).then((quedo) => ({ quedo, pedidos, usado }))
}
const falla = (estado: number, codigo: string) => { throw new ErrorDatos(estado, codigo, 'No.') }

it('manda lo suyo en orden, una vez, y deja la cola vacía', async () => {
  deja(marca('a'), marca('b'), marca('c'))
  const r = await corre(); expect(r.quedo).toBe('listo'); expect(r.usado).toBe('ficha'); expect(r.pedidos).toEqual(['yo', 'marcar a', 'marcar b', 'marcar c']); expect(cola()).toEqual([])
})
it('sin red a mitad: lo que entró ya no está, y lo demás espera en su orden', async () => {
  deja(marca('a'), marca('b'), marca('c'))
  const r = await corre((n, p) => (p.entrada?.id === 'b' ? falla(0, 'sin_internet') : null)); expect(r.quedo).toBe('queda'); expect(cola()).toEqual(['b', 'c'])
  const s = await corre(); expect(s.quedo).toBe('listo'); expect(s.pedidos.slice(1)).toEqual(['marcar b', 'marcar c'])
})
it.each([['sin sesión guardada', '', undefined], ['la sesión ya no vale', 'ficha', (n: string) => (n === 'yo' ? falla(401, 'sin_sesion') : null)], ['es de otra cuenta', 'ficha', (n: string) => (n === 'yo' ? { ...ana, id: 'beto' } : null)], ['le cambiaron el papel', 'ficha', (n: string) => (n === 'yo' ? { ...ana, rol: 'cliente' } : null)]] as [string, string, Contesta | undefined][])('no manda nada y para: %s', async (_, token, contesta) => {
  deja(marca('a')); const r = await corre(contesta, token); expect(r.quedo).toBe('para'); expect(r.pedidos.filter((p) => p !== 'yo')).toEqual([]); expect(cola()).toEqual(['a'])
})
it('la sesión vence a mitad: para, sin apartar nada', async () => {
  deja(marca('a'), marca('b')); const r = await corre((n, p) => (p.entrada?.id === 'b' ? falla(401, 'sin_sesion') : null)); expect(r.quedo).toBe('para'); expect(cola()).toEqual(['b']); expect(JSON.parse(tel.get('electsun.rechazos')!)).toEqual([])
})
it('el servidor caído es volver más tarde', async () => { deja(marca('a')); expect((await corre((n) => (n === 'yo' ? falla(503, 'sin_servicio') : null))).quedo).toBe('queda'); expect(cola()).toEqual(['a']) })
it('lo de otra cuenta se queda para ella, y no pide otro intento', async () => {
  deja(marca('x', 'beto'), marca('a')); const r = await corre(); expect(r.quedo).toBe('listo'); expect(r.pedidos).toEqual(['yo', 'marcar a']); expect(cola()).toEqual(['x'])
})
it('lo que el servidor no quiere se aparta y lo demás sale', async () => {
  deja(marca('a'), marca('b')); const r = await corre((n, p) => (p.entrada?.id === 'a' ? falla(409, 'no_se_puede') : null)); expect(r.quedo).toBe('listo'); expect(cola()).toEqual([])
  expect((JSON.parse(tel.get('electsun.rechazos')!) as { que: Pendiente; codigo: string }[]).map((q) => [q.que.n, q.codigo])).toEqual([['a', 'no_se_puede']])
})
it('trae de nuevo las copias que había de lo que tocó, y ninguna más', async () => {
  deja(marca('a')); tel.set('electsun.copia.visita|v1|', '{"guardada":1,"dato":"vieja"}'); tel.set('electsun.copia.visita|v2|', '{"guardada":1,"dato":"otra"}')
  const r = await corre((n) => (n === 'visita' ? { nueva: true } : null)); expect(r.pedidos).toEqual(['yo', 'marcar a', 'visita v1'])
  expect(JSON.parse(tel.get('electsun.copia.visita|v1|')!).dato).toEqual({ nueva: true }); expect(tel.get('electsun.copia.visita|v2|')).toContain('otra'); expect(tel.has('electsun.copia.campoVisita|v1|')).toBe(false)
})
it('la señal se va justo después de subir: sin red, la app sigue enseñando lo hecho', async () => {
  const ejemplo = (n: string) => JSON.parse(fs.readFileSync(new URL(`./respuestas/${n}.json`, import.meta.url), 'utf8')) as never
  const v = ejemplo('gazcue-visita') as Api.Visita, m = ejemplo('mi-agenda') as Api.MiAgenda, de = { visitaId: v.id, de: 'ana' }, T = '2026-12-28T12:00:00Z', dia = m.agenda.visitas.find((q) => q.dia)!
  const copia = (k: string, dato: unknown) => tel.set(`electsun.copia.${k}`, JSON.stringify({ guardada: 1, dato })), lee = <T2,>(k: string) => (JSON.parse(tel.get(`electsun.copia.${k}`)!) as { dato: T2 }).dato
  copia(`visita|${v.id}|`, v); copia(`campoVisita|${v.id}|`, { ...SIN_CAMPO, notas: { techo: 'La de antes' } }); copia('miAgenda||', m)
  deja({ tipo: 'respuestas', respuestas: { cielo: 'nublado' }, hecho: T, ...de, n: 'r' }, { tipo: 'campo', hecho: T, datos: { 'notas.tablero': 'Una nota', 'notas.techo': 'Vieja' }, ...de, n: 'c' },
    { tipo: 'hallazgo', hallazgo: { clienteId: 'h1', tipo: 'averia', severidad: 'media', titulo: 'Un breaker flojo', descripcion: '' }, ...de, n: 'h' }, { tipo: 'soltar', soltada: { id: 's', dia: dia.dia, motivo: 'x' }, visitaId: dia.id, de: 'ana', n: 's' },
    { tipo: 'enviar', termine: { id: 'fin', visitaId: v.id, visita: v.id, que: 'termine', cuando: T, resueltos: [] }, ...de, n: 'e' })
  // Cada copia se escribe antes de que lo suyo salga de la cola.
  const orden: string[] = [], pon = localStorage.setItem.bind(localStorage); vi.spyOn(localStorage, 'setItem').mockImplementation((k, x) => { orden.push(k.startsWith('electsun.copia.') ? 'copia' : k === 'electsun.cola' ? `cola ${(JSON.parse(x) as unknown[]).length}` : ''); pon(k, x) })
  const r = await corre((n) => {
    if (n === 'responder') return { ...v, respuestas: { ...v.respuestas, cielo: 'nublado' } }
    // Otro aparato cambió la nota del techo después: esa no la acepta.
    if (n === 'guardarCampo') return { atrasadas: ['notas.techo'] }
    if (n === 'anotarHallazgo') return { id: 'h9', titulo: 'Un breaker flojo', estado: 'abierto', fotos: [] }
    // Ya estaba enviada: no contesta la visita. Y a partir de ahí, sin red.
    if (n === 'enviarVisita') return falla(409, 'enviada')
    return ['visita', 'campoVisita', 'miAgenda'].includes(n) ? falla(0, 'sin_internet') : null
  })
  vi.restoreAllMocks(); expect(r.quedo).toBe('listo'); expect(cola()).toEqual([])
  const q = lee<Api.Visita>(`visita|${v.id}|`); expect(q.respuestas.cielo).toBe('nublado'); expect(q.hallazgos.map((h) => h.id)).toContain('h9'); expect(q.estado).toBe('pendiente_validacion')
  expect(lee<Api.CampoVisita>(`campoVisita|${v.id}|`).notas).toEqual({ tablero: 'Una nota', techo: 'La de antes' })
  const g = lee<Api.MiAgenda>('miAgenda||').agenda; expect(g.hechos.map((h) => h.id)).toContain('fin'); expect(g.visitas.find((x) => x.id === dia.id)!.dia).toBeNull()
  for (const queda of [4, 3, 2, 1, 0]) { const i = orden.indexOf(`cola ${queda}`), antes = orden.slice(orden.indexOf(`cola ${queda + 1}`) + 1, i); expect(i).toBeGreaterThan(-1); expect(antes, `antes de quedar ${queda}`).toContain('copia') }
})
it('si sale o entra otra persona mientras las trae, no deja nada suyo', async () => {
  deja(marca('a')); tel.set('electsun.copia.visita|v1|', '{"guardada":1,"dato":"vieja"}')
  await corre((n) => { if (n === 'visita') { tel.delete('electsun.copia.visita|v1|'); tel.set('electsun.usuario', JSON.stringify({ ...ana, id: 'beto' })) } return null }); expect(tel.has('electsun.copia.visita|v1|')).toBe(false)
})
it('una avería que sube sigue colgando de su puesto', async () => {
  deja({ tipo: 'hallazgo', visitaId: 'v1', hallazgo: { clienteId: 'aqui', tipo: 'averia', severidad: 'media', titulo: 'x', descripcion: '' }, de: 'ana', n: 'h' })
  tel.set('electsun.libreta', JSON.stringify({ ana: { v1: { puestos: { aqui: 'tablero' } } } }))
  // La libreta se lee una vez por página: se carga de nuevo, como al abrirse la del trabajo.
  vi.resetModules(); const [{ subeTodo: sube }, { crearSubidas: S }, { crearAvisos: A }] = await Promise.all([import('../src/fuentes/real/fondo.ts'), import('../src/fuentes/real/subidas.ts'), import('../src/fuentes/real/problemas.ts')])
  const fuente = { ponerToken() {}, alVencer() {}, pedir: async (n: string) => (n === 'yo' ? ana : { id: 'alli' }) } as never
  expect(await sube({ fuente, subidas: S(fuente), avisos: A(fuente) }, 'ficha')).toBe('listo')
  expect(JSON.parse(tel.get('electsun.libreta')!).ana.v1.puestos).toEqual({ aqui: 'tablero', alli: 'tablero' })
})
it('la app abierta mientras otra manda ve bajar la cuenta y no repite nada, aunque no le llegue ningún aviso', async () => {
  vi.useFakeTimers()
  let d: EnDisco = { pendientes: ['a', 'b'].map((n) => marca(n) as unknown as Pendiente), rechazos: [] }, ocupado = true; const mandadas: string[] = []
  const app = crearCola({
    enviar: async (p) => { mandadas.push(p.n!) }, guardar: async (x) => { d = x }, leer: async () => d,
    solo: async (que, f) => { if (que === 'enviar' && ocupado) return false; await f(); return true },
  })
  app.sesion('ana'); await vi.advanceTimersByTimeAsync(100); expect(app.estado().pendientes).toHaveLength(2)
  d = { ...d, pendientes: d.pendientes.slice(1) }; await vi.advanceTimersByTimeAsync(2100); expect(app.estado().pendientes.map((p) => p.n)).toEqual(['b'])
  d = { ...d, pendientes: [] }; ocupado = false; await vi.advanceTimersByTimeAsync(2100); expect(app.estado().pendientes).toEqual([]); expect(mandadas).toEqual([]); app.cerrar()
})
it('la app le dice al binario cuándo empieza a quedar algo y cuándo ya no, y nunca antes de haberlo leído', async () => {
  const dicho: boolean[] = []; vi.stubGlobal('electsunNativo', { subida: { pendiente: async (si: boolean) => void dicho.push(si) }, al: () => () => {} }); vi.resetModules()
  const pausa = () => new Promise((r) => setTimeout(r, 20))
  try {
    deja(marca('a')); vi.stubGlobal('fetch', async () => { throw new TypeError('sin red') })
    const { subidas, avisos } = await import('../src/fuentes/real/entrada.ts'), pone = (id: string | null) => { subidas.cola.sesion(id); avisos.cola.sesion(id) }
    await pausa(); expect(dicho).toEqual([])
    pone('ana'); await pausa(); expect(dicho).toEqual([true])
    subidas.cola.vencer(); await pausa(); expect(dicho).toEqual([true, false])
    pone('ana'); await pausa(); expect(dicho).toEqual([true, false, true])
    // Sale: lo suyo sigue guardado, pero ya no hay con qué mandarlo.
    pone(null); await pausa(); expect(dicho).toEqual([true, false, true, false]); expect(cola()).toEqual(['a'])
    pone('beto'); await pausa(); expect(dicho).toHaveLength(4); subidas.cola.cerrar(); avisos.cola.cerrar()
  } finally { vi.stubGlobal('electsunNativo', undefined); vi.resetModules() }
})
