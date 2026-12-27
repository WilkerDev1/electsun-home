/** El enlace de un solo uso: el código sale de la dirección, no se escribe en ningún sitio y se dice claro cuando ya no sirve. */
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Api } from '@electsun/contratos'
import { tomaCodigo } from '../src/fuentes/real/acceso.ts'

const tel = vi.hoisted(() => new Map<string, string>())
const CODIGO = 'codigo-inventado-de-un-solo-uso', YO = { id: '00000000-0000-4000-8000-000000000001', nombre: 'Persona', correo: 'p@example.com', rol: 'cliente' as const }
vi.stubGlobal('localStorage', { getItem: (k: string) => tel.get(k) ?? null, setItem: (k: string, v: string) => void tel.set(k, v), removeItem: (k: string) => void tel.delete(k), key: (i: number) => [...tel.keys()][i] ?? null, get length() { return tel.size } })
const servidor = vi.hoisted(() => ({ dice: 200, vale: 200, muda: '' as '' | 'todo' | 'cuerpo', pedidos: [] as { ruta: string; cuerpo: unknown }[] }))
vi.stubGlobal('fetch', async (ruta: string, init: RequestInit = {}) => {
  servidor.pedidos.push({ ruta, cuerpo: init.body ? JSON.parse(init.body as string) : null }); if (servidor.dice === 0) throw new TypeError('sin red')
  if (servidor.muda === 'todo' && ruta !== '/api/soporte') return new Promise<Response>((_, mal) => init.signal?.addEventListener('abort', () => mal(init.signal!.reason)))
  // Llegan las cabeceras y el cuerpo no. Hay navegadores que entonces dicen AbortError.
  if (servidor.muda === 'cuerpo' && ruta !== '/api/soporte') return new Response(new ReadableStream({ start: (c) => init.signal?.addEventListener('abort', () => c.error(new DOMException('', 'AbortError'))) }))
  if (ruta === '/api/soporte') return new Response(JSON.stringify({ whatsapp: null, telefono: null, demo: false }))
  if (ruta === '/api/acceso/mirar') return new Response(JSON.stringify(servidor.vale === 200 ? { nombre: 'Persona' } : { codigo: 'x', mensaje: 'No.' }), { status: servidor.vale })
  if (ruta === '/api/acceso') return servidor.dice === 200 ? new Response(JSON.stringify({ token: 't-nuevo', vence: '2027-01-01T00:00:00Z', usuario: YO })) : new Response(JSON.stringify({ codigo: 'enlace_vencido', mensaje: 'Ese enlace ya no sirve. Pide uno nuevo.' }), { status: servidor.dice })
  return new Promise<Response>(() => {})
})
const donde = { pathname: '/acceso', search: `?c=${CODIGO}` }, historia: string[] = [], history_ = { replaceState: (_e: unknown, _t: string, u?: string | URL | null) => { historia.push(String(u)); [donde.pathname, donde.search] = [String(u), ''] } }
vi.stubGlobal('location', donde); vi.stubGlobal('history', history_)
const abre = async (search = `?c=${CODIGO}`) => { Object.assign(donde, { pathname: '/acceso', search }); vi.resetModules(); return import('../src/fuentes/real/entrada.ts') }
beforeEach(() => { tel.clear(); historia.length = 0; Object.assign(servidor, { dice: 200, vale: 200, muda: '', pedidos: [] }) })

describe('la página del enlace', () => {
  it('el código sale de la dirección al llegar', () => { const h: string[] = [], r = { replaceState: (_: unknown, __: string, u?: string | URL | null) => void h.push(String(u)) }; expect(tomaCodigo({ pathname: '/acceso', search: `?c=${CODIGO}` }, r)).toEqual({ es: true, codigo: CODIGO }); expect(h).toEqual(['/acceso']); expect(tomaCodigo({ pathname: '/acceso/', search: '' }, r)).toEqual({ es: true, codigo: null }); expect(tomaCodigo({ pathname: '/sistemas', search: '?c=x' }, r)).toEqual({ es: false, codigo: null }); expect(h).toHaveLength(1) })
  it('con la clave puesta entra, y del código no queda nada en el aparato', async () => {
    const E = await abre(); expect(E.leeEntrada().acceso).toBe('pone'); expect(historia).toEqual(['/acceso']); expect(await E.ponerClave('una-clave-larga')).toBeNull()
    expect(servidor.pedidos[0]).toEqual({ ruta: '/api/acceso', cuerpo: { codigo: CODIGO, clave: 'una-clave-larga' } }); expect(E.leeEntrada()).toMatchObject({ fase: 'dentro', acceso: null, usuario: { correo: YO.correo } }); expect(historia.at(-1)).toBe('/'); expect(JSON.stringify([...tel])).not.toMatch(/codigo-inventado|una-clave-larga/)
  })
  it('gastado o vencido: se dice y ya no se vuelve a probar con él', async () => { servidor.dice = 410; const E = await abre(); expect(await E.ponerClave('una-clave-larga')).toMatchObject({ gastado: true }); expect(await E.ponerClave('una-clave-larga')).toMatchObject({ gastado: true }); expect(servidor.pedidos.filter((q) => q.ruta === '/api/acceso')).toHaveLength(1); expect(E.leeEntrada().acceso).toBe('pone') })
  it('sin señal el código sigue valiendo para otro intento', async () => { servidor.dice = 0; const E = await abre(); expect(await E.ponerClave('una-clave-larga')).toEqual({ mal: { que: 'internet', t: 'Sin internet' }, gastado: false }); servidor.dice = 200; expect(await E.ponerClave('una-clave-larga')).toBeNull() })
  it('antes de escribir nada se sabe si vale y de quién es, y el código no va en la dirección', async () => {
    const E = await abre(); expect(await E.mirarAcceso()).toEqual({ nombre: 'Persona' }); expect(servidor.pedidos).toEqual([{ ruta: '/api/acceso/mirar', cuerpo: { codigo: CODIGO } }]); expect(await E.ponerClave('una-clave-larga')).toBeNull()
  })
  it('uno que ya no vale no se vuelve a probar; con el servidor caído, el código espera', async () => {
    servidor.vale = 502; const E = await abre(); expect(await E.mirarAcceso()).toEqual({ corte: 'servidor' }); servidor.vale = 429; expect(await E.mirarAcceso()).toEqual({ nombre: null })
    servidor.vale = 410; expect(await E.mirarAcceso()).toEqual({ gastado: true }); expect(await E.ponerClave('una-clave-larga')).toMatchObject({ gastado: true }); expect(servidor.pedidos.some((q) => q.ruta === '/api/acceso')).toBe(false)
  })
  it.each(['todo', 'cuerpo'] as const)('una respuesta que no llega (%s) no deja la página esperando: se dice de quién es y el código sigue valiendo', async (muda) => {
    const espera = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => { const c = new AbortController(); setTimeout(() => c.abort(new DOMException('', 'TimeoutError')), 5); return c.signal })
    servidor.muda = muda; const E = await abre(); expect(await E.mirarAcceso()).toEqual({ corte: 'servidor' }); expect(await E.entrar('p@example.com', 'x')).toMatchObject({ que: 'servidor' })
    servidor.muda = ''; expect(await E.mirarAcceso()).toEqual({ nombre: 'Persona' }); espera.mockRestore()
  })
  it('al recargar ya no hay código: se pide abrir el enlace otra vez', async () => { const E = await abre(''); expect(E.leeEntrada().acceso).toBe('sin'); E.dejarEnlace(); expect(E.leeEntrada().acceso).toBeNull() })
})
describe('dar acceso desde la ficha', () => {
  const FICHA = Api.FichaSistema.parse(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', 'naco-ficha.json'), 'utf8'))), ID = FICHA.sistema.id, x = { id: ID, cliente: 'Persona' } as never
  const prepara = async (rol: Api.Rol, cuenta: object | null, falla?: Error) => {
    vi.resetModules(); const T = await import('../src/fuentes/real/tienda.ts'), A = await import('../src/datos/acceso.ts'), pidio: [string, unknown][] = []
    T.arrancar({ pedir: (r: string, p: unknown) => { if (r !== 'editarSistema' && r !== 'crearAcceso') return new Promise(() => {}); pidio.push([r, p]); return falla ? Promise.reject(falla) : Promise.resolve(r === 'crearAcceso' ? { enlace: `https://app.example.com/acceso?c=${CODIGO}`, vence: '2026-12-29T23:30:00.000Z' } : {}) }, escuchar: () => () => {} } as never, { ...YO, rol }); T.ponerAhora(Date.parse('2026-12-26T23:30:00Z'))
    T.poner('fichaSistema', { id: ID }, { ...FICHA, sistema: { ...FICHA.sistema, cuenta } } as never); return { A, pidio }
  }
  const PUESTA = { correo: 'p@example.com', clavePuesta: true, enlace: null }
  it('con la clave ya puesta, solo la oficina da otro', async () => { expect((await prepara('tecnico', PUESTA)).A.accesoDe(x)).toEqual({ correo: 'p@example.com', entra: true, puede: false }); expect((await prepara('administrador', PUESTA)).A.accesoDe(x)).toMatchObject({ puede: true }); expect((await prepara('tecnico', null)).A.accesoDe(x)).toEqual({ correo: null, entra: false, puede: true }) })
  it('sin correo, lo anota y después pide el enlace, que dice hasta cuándo vale', async () => {
    const { A, pidio } = await prepara('tecnico', null), q = await A.daAcceso(x, ' Nueva@Example.com '); expect(pidio).toEqual([['editarSistema', { id: ID, entrada: { cliente: { correo: 'nueva@example.com' } } }], ['crearAcceso', { id: ID }]]); expect(q).toMatchObject({ url: `https://app.example.com/acceso?c=${CODIGO}` })
    expect((q as { vence: string }).vence).toMatch(/29.* a las 7:30\spm$/); expect(A.mensajeDe(q as never)).toContain(CODIGO); expect(JSON.stringify([...tel])).not.toContain(CODIGO)
  })
  it('lo que dice el servidor se enseña tal cual', async () => { const { A } = await prepara('tecnico', PUESTA, new Error('Este cliente ya puso su clave. Pide el enlace nuevo a la oficina.')); expect(await A.daAcceso(x)).toBe('Este cliente ya puso su clave. Pide el enlace nuevo a la oficina.') })
  it('un correo a medias no vale', async () => { const { A } = await prepara('tecnico', null); expect(['a@b.co', 'a@b', 'a b@c.do', ''].map(A.correoVale)).toEqual([true, false, false, false]) })
})
