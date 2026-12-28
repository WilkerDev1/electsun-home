/**
 * «Ver como» en la app: lo que se pide lleva la cabecera, nada que cambie algo sale ni se apunta, y lo que llega mirando
 * no se mezcla con lo que hay guardado en el aparato de quien está dentro. Lo que la API deja ver está en sus pruebas.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fuenteApi } from '../src/fuentes/real/api.ts'
import { crearCola, type EnDisco } from '../src/fuentes/real/cola.ts'
import { guardarCopia, leerCopia, leerCopiaFechada } from '../src/fuentes/real/copias.ts'
import { disco } from '../src/fuentes/real/disco.ts'
import { ErrorDatos } from '../src/fuentes/real/fuente.ts'
import { alCargar, prefijo, sinPrefijo } from '../src/fuentes/real/mirar.ts'
import { escribe, lee } from '../src/ui/copiaOrden.ts'
import { alNegar, encierra, mirando, ponMirando, puedeVerComo, SOLO_MIRAS } from '../src/ui/mirar.ts'

const tel = vi.hoisted(() => new Map<string, string>())
vi.stubGlobal('localStorage', {
  getItem: (k: string) => tel.get(k) ?? null, setItem: (k: string, v: string) => { tel.set(k, v) }, removeItem: (k: string) => { tel.delete(k) },
  key: (i: number) => [...tel.keys()][i] ?? null, get length() { return tel.size },
})
const http = vi.hoisted(() => ({ pedidos: [] as { url: string; metodo: string; cabeceras: Record<string, string> }[], contesta: (_url: string): unknown => ({}) }))
vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
  http.pedidos.push({ url, metodo: init.method ?? 'GET', cabeceras: (init.headers ?? {}) as Record<string, string> })
  return new Response(JSON.stringify(http.contesta(url)), { status: 200, headers: { 'content-type': 'application/json' } })
})
const SISTEMA = '00000000-0000-4000-8000-000000000001', PEDIDO = `cliente:${SISTEMA}`
const mira = () => ponMirando({ como: 'cliente', sistema: SISTEMA, sinDinero: false })
beforeEach(() => { tel.clear(); http.pedidos.length = 0; ponMirando(null) })

describe('lo que se pide mirando', () => {
  it('cada lectura lleva la cabecera, y la dirección de fotos y documentos lo lleva en ella', async () => {
    http.contesta = () => [{ id: SISTEMA, nombre: 'Plano', tipo: 'plano', formato: 'pdf', bytes: 10, subido: '2026-12-26T12:00:00Z', subidoPor: null, ve: 'todos', url: `/api/documentos/${SISTEMA}`, editable: false }]
    const f = fuenteApi('/api'), negar = vi.fn()
    await f.pedir('documentos', { id: SISTEMA })
    expect(http.pedidos[0]!.cabeceras['ver-como']).toBeUndefined()
    f.mirar(PEDIDO, negar)
    const [d] = await f.pedir('documentos', { id: SISTEMA })
    expect(http.pedidos[1]!.cabeceras['ver-como']).toBe(PEDIDO)
    expect(d!.url).toBe(`/api/documentos/${SISTEMA}?ver-como=${encodeURIComponent(PEDIDO)}`)
    expect(negar).not.toHaveBeenCalled()
  })

  it('lo que cambiaría algo no llega a salir', async () => {
    const f = fuenteApi('/api'), negar = vi.fn(), foto = { uri: 'blob:x', rotulo: 'Paneles', clienteId: 'c', tomada: '2026-12-26T12:00:00Z' }
    f.mirar(PEDIDO, negar)
    const intentos = [
      () => f.pedir('avisosLeidos', { entrada: { ids: [SISTEMA] } }),
      () => f.pedir('guardarPreferencia', { id: 'inicio-cliente', entrada: { orden: null } }),
      () => f.pedir('cotizacionVista', { id: SISTEMA }),
      () => f.pedir('salir'),
      () => f.subirFoto(SISTEMA, { ...foto, tipo: 'antes' as const, campo: 'antes_paneles' }),
      () => f.subirFotoPieza(SISTEMA, { ...foto, pieza: 'p', que: 'otra' as const }),
      () => f.subirDocumento(SISTEMA, { nombre: 'x', tipo: 'otro', ve: 'todos', clienteId: 'c', archivo: new Blob(), nombreArchivo: 'x.pdf' }),
      () => f.contarProblema({} as never, null),
    ]
    for (const intento of intentos) await expect(intento()).rejects.toMatchObject({ estado: 409, codigo: 'solo_mirar', message: SOLO_MIRAS })
    expect(http.pedidos).toEqual([])
    expect(negar).toHaveBeenCalledTimes(intentos.length)
  })

  it('la oficina ajusta lo que ve el cliente con su propia voz, y con nada más', async () => {
    const f = fuenteApi('/api'), negar = vi.fn(), capa = { cambios: {}, version: 1, quien: null, cuando: null }
    http.contesta = (url) => (url.endsWith('energia-cliente') ? capa : {}); f.mirar(PEDIDO, negar)
    await f.propia('guardarVistaSistema', { id: `${SISTEMA}/energia-cliente`, entrada: { cambios: {}, version: 0 } })
    expect(http.pedidos[0]).toMatchObject({ metodo: 'PUT', url: `/api/sistemas/${SISTEMA}/vistas/energia-cliente` })
    expect(http.pedidos[0]!.cabeceras['ver-como']).toBeUndefined()
    // Después, lo demás sigue yendo como el cliente.
    http.contesta = () => ({ vista: 'energia-cliente', sistemaId: SISTEMA, disponibles: [], plantilla: null, sistema: null, todos: capa, mio: capa, delCliente: null })
    await f.pedir('vistaSistema', { id: `${SISTEMA}/energia-cliente` })
    expect(http.pedidos[1]!.cabeceras['ver-como']).toBe(PEDIDO)
    http.pedidos.length = 0
    for (const n of ['guardarMiVistaSistema', 'avisosLeidos', 'yo', 'salir']) await expect((f.propia as (n: string, p?: object) => Promise<unknown>)(n, { id: SISTEMA })).rejects.toThrow(/voz de la oficina/)
    await expect(f.pedir('guardarVistaSistema', { id: `${SISTEMA}/energia-cliente`, entrada: { cambios: {}, version: 0 } })).rejects.toMatchObject({ codigo: 'solo_mirar' })
    expect(http.pedidos).toEqual([])
  })
  it('un técnico que mira como cliente no ajusta nada', async () => {
    const { guardaAjuste, puedeAjustar } = await import('../src/datos/vistas.ts')
    ponMirando({ como: 'cliente', sistema: SISTEMA, sinDinero: true }); expect(puedeAjustar()).toBe(false)
    expect(await guardaAjuste(SISTEMA, 'energia-cliente', {}, 0)).toMatchObject({ mal: 'Solo estás mirando' })
    ponMirando({ como: 'tecnico', sistema: SISTEMA, sinDinero: false }); expect(puedeAjustar()).toBe(false)
    mira(); expect(puedeAjustar()).toBe(true)
    expect(http.pedidos).toEqual([])
  })
})

describe('lo guardado no se mezcla', () => {
  it('mirando no se lee lo guardado de quien está dentro, ni se escribe nada', async () => {
    await guardarCopia('electsun.copia.sistema.s', { tarifaKwh: 11.5 })
    escribe('panel-cliente', '[]')
    await disco.setItem('electsun.sesion', 't-admin')
    const antes = new Map(tel)
    mira()
    expect(await leerCopia('electsun.copia.sistema.s')).toBeNull()
    expect(await leerCopiaFechada('electsun.copia.sistema.s')).toBeNull()
    expect(lee('panel-cliente')).toBeNull()
    await guardarCopia('electsun.copia.sistema.s', { tarifaKwh: null })
    await guardarCopia('electsun.copia.flota.', { sistemas: [] })
    escribe('panel-cliente', '[1]')
    await disco.removeItem('electsun.sesion')
    expect(tel).toEqual(antes)
    // La sesión sí se lee: se pregunta con la de quien está dentro.
    expect(await disco.getItem('electsun.sesion')).toBe('t-admin')
    ponMirando(null)
    expect(await leerCopia('electsun.copia.sistema.s')).toEqual({ tarifaKwh: 11.5 })
  })

  it('nada entra en la cola de lo hecho sin señal, ni sale de ella', async () => {
    const enviadas: string[] = [], esperando: EnDisco = { pendientes: [{ tipo: 'respuestas', visitaId: 'v', respuestas: { a: 1 }, de: 'ana', n: 'p1' } as never], rechazos: [] }
    let guardado = structuredClone(esperando)
    const nueva = () => crearCola({ enviar: async (p) => { enviadas.push(p.tipo) }, guardar: async (d) => { guardado = structuredClone(d) }, leer: async () => structuredClone(guardado) })
    mira()
    const cola = nueva()
    cola.sesion('ana')
    await expect(cola.agregar({ tipo: 'respuestas', visitaId: 'v', respuestas: { b: 2 } })).rejects.toBeInstanceOf(ErrorDatos)
    await cola.vaciar()
    expect([enviadas, guardado, cola.estado().pendientes]).toEqual([[], esperando, []])
    cola.cerrar()
    // Al salir, lo que esperaba sigue ahí y sale como siempre.
    ponMirando(null)
    const despues = nueva()
    despues.sesion('ana')
    await vi.waitFor(() => expect(enviadas).toEqual(['respuestas']))
    despues.cerrar()
  })

  it('lo que se quiso cambiar se dice', async () => {
    const dicho: string[] = []
    alNegar((t) => dicho.push(t))
    mira()
    const cola = crearCola({ enviar: async () => {}, guardar: async () => {}, leer: async () => ({ pendientes: [], rechazos: [] }) })
    await cola.agregar({ tipo: 'respuestas', visitaId: 'v', respuestas: {} }).catch(() => {})
    await vi.waitFor(() => expect(dicho).toEqual([SOLO_MIRAS]))
    cola.cerrar()
  })
})

describe('quién puede y a dónde', () => {
  it('la opción solo la tiene quien puede, y mirando no se encadena otra', () => {
    expect([puedeVerComo('admin'), puedeVerComo('tecnico'), puedeVerComo('cliente')]).toEqual([['cliente', 'tecnico'], ['cliente'], []])
    mira()
    expect(puedeVerComo('admin')).toEqual([])
  })

  it('como técnico no se sale de la ficha de esa planta', () => {
    ponMirando({ como: 'tecnico', sistema: SISTEMA, sinDinero: false })
    expect(encierra({ id: 'inicio' })).toEqual({ id: 'sistema', de: SISTEMA })
    expect(encierra({ id: 'sistema', de: SISTEMA })).toEqual({ id: 'sistema', de: SISTEMA })
    for (const v of [{ id: 'sistemas' }, { id: 'agenda' }, { id: 'sistema', de: 'otra' }, { id: 'visita', de: 'v' }]) expect(encierra(v)).toBeNull()
  })

  it('la dirección dice que se está mirando, así que al recargar se sigue', () => {
    const historia = { state: null as unknown, pushState(s: unknown) { this.state = s }, replaceState(s: unknown) { this.state = s } }
    vi.stubGlobal('history', historia)
    vi.stubGlobal('location', { pathname: `/como/tecnico/${SISTEMA}/sistemas/${SISTEMA}` })
    alCargar()
    expect(mirando).toEqual({ como: 'tecnico', sistema: SISTEMA, sinDinero: false })
    expect([prefijo(), sinPrefijo(location.pathname), sinPrefijo(prefijo())]).toEqual([`/como/tecnico/${SISTEMA}`, `/sistemas/${SISTEMA}`, '/'])
    // Y se cuenta cuánto hay que deshacer para volver a la ficha de donde se vino.
    history.pushState({}, ''); history.pushState({ encima: 1 }, ''); history.replaceState({ y: 3 }, '')
    expect(history.state).toEqual({ y: 3, mira: 2 })
    vi.unstubAllGlobals()
  })
})
