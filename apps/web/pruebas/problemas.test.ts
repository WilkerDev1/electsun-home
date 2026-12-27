/** «Algo va mal»: lo que va solo no lleva códigos, claves ni cuerpos; sin señal se guarda, y lo manda solo su dueño y una vez. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Api } from '@electsun/contratos'
import { ErrorDatos, type Fuente } from '../src/fuentes/real/fuente.ts'
import { anotaError, anotaPeticion, limpia, olvidaErrores, ultimosErrores } from '../src/ui/errores.ts'

const tel = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => tel.get(k) ?? null, setItem: (k: string, v: string) => void tel.set(k, v), removeItem: (k: string) => void tel.delete(k), key: (i: number) => [...tel.keys()][i] ?? null, get length() { return tel.size } })
// La dirección de ahora trae un código y algo tras la almohadilla: ninguno de los dos puede salir.
const SISTEMA = '00000000-0000-4000-8000-00000000000a'
vi.stubGlobal('location', { pathname: `/sistemas/${SISTEMA}`, search: '?c=codigo-en-la-direccion', hash: '#clave-tras-la-almohadilla' })
vi.stubGlobal('history', { replaceState: () => {} })
vi.stubGlobal('navigator', { userAgent: 'Navegador de prueba', onLine: true })
vi.stubGlobal('document', { documentElement: { dataset: { tema: 'noche' } } })
vi.stubGlobal('innerWidth', 390); vi.stubGlobal('innerHeight', 844)

const { avisos, fuente } = await import('../src/fuentes/real/entrada.ts')
const { contar } = await import('../src/datos/problemas.ts')
const { crearAvisos } = await import('../src/fuentes/real/problemas.ts')

const YO = '00000000-0000-4000-8000-000000000001', OTRO = '00000000-0000-4000-8000-000000000002'
const SECRETOS = ['codigo-en-la-direccion', 'clave-tras-la-almohadilla', 'clave-super-secreta', 'correo-de-alguien@demo.electsun.test', 'dato-en-la-consulta', 'lo-que-contesto-el-servidor', 'tok_9f8a7b6c5d4e3f2a1b0c', 'Bearer', '?c=', '809-555-0123']
const un = () => new Promise((ok) => setTimeout(ok, 10))
afterEach(async () => {
  const c = avisos.cola
  c.sesion(YO); await un(); await c.retirar(() => true); for (const r of c.estado().rechazos) await c.olvidarRechazo(r); c.sesion(null); c.cerrar()
  tel.clear(); olvidaErrores()
})

describe('lo que va solo', () => {
  it.each([
    ['un código en una dirección', 'Failed to fetch https://demo.electsun.test/acceso?c=codigo-en-la-direccion', 'codigo-en-la-direccion'],
    ['una clave con su nombre', 'No vale: clave=clave-super-secreta', 'clave-super-secreta'],
    ['un token largo', 'token tok_9f8a7b6c5d4e3f2a1b0c caducado', 'tok_9f8a'],
    ['una cabecera', 'Bearer abc123def456', 'abc123'],
    ['un correo', 'No existe correo-de-alguien@demo.electsun.test', 'correo-de-alguien'],
    ['un teléfono', 'Falta 809-555-0123', '0123'],
    ['un cuerpo entero', 'Respuesta rara {"clave":"clave-super-secreta"}', 'clave-super-secreta'],
    ['algo citado que no es un nombre del programa', 'Unexpected value "lo que contesto el servidor"', 'contesto'],
  ])('quita %s', (_que, dicho, secreto) => expect(limpia(dicho)).not.toContain(secreto))

  it('de un error del programa queda qué pasó y dónde, y de uno de JSON solo su clase', () => {
    expect(limpia("Cannot read properties of undefined (reading 'planta')")).toBe("Cannot read properties of undefined (reading 'planta')")
    const e = new TypeError('x is not a function'); e.stack = 'TypeError: x\n    at f (https://demo.electsun.test/assets/index-abc.js:12:34)'
    anotaError(e); anotaError(new SyntaxError('Unexpected token, "lo-que-contesto-el-servidor" is not valid JSON')); anotaError(new ErrorDatos(403, 'sin_permiso', 'Persona Ficticia no puede.')); anotaError('lo-que-contesto-el-servidor')
    expect(ultimosErrores().map((x) => x.que.replace(/ \(.*\)$/, ''))).toEqual(['TypeError: x is not a function', 'SyntaxError', 'Promesa rechazada sin un error'])
    expect(ultimosErrores()[0]!.que).toContain('index-abc.js:12:34')
  })

  it('lo repetido se cuenta y la lista tiene tope', () => {
    for (let i = 0; i < 30; i++) anotaPeticion('GET', `/ruta-${i}`, 500)
    anotaPeticion('GET', '/ruta-29', 500)
    expect(ultimosErrores()).toHaveLength(10)
    expect(ultimosErrores().at(-1)).toMatchObject({ que: 'GET /ruta-29', codigo: 500, veces: 2 })
  })

  it('de punta a punta: nada de ?c=, tokens, claves ni cuerpos llega al servidor', async () => {
    const mandado: string[] = [], direcciones: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, o: RequestInit = {}) => {
      if (url === '/api/problemas') { direcciones.push(url); mandado.push(String((o.body as FormData).get('datos'))); return Response.json({ id: JSON.parse(mandado.at(-1)!).clienteId }) }
      if (url.startsWith('/api/listas')) throw new TypeError('lo-que-contesto-el-servidor')
      return Response.json({ codigo: 'mal', mensaje: 'lo-que-contesto-el-servidor' }, { status: url.includes('sesion') ? 401 : 500 })
    }))
    fuente.ponerToken('tok_9f8a7b6c5d4e3f2a1b0c')
    await fuente.pedir('entrar', { entrada: { correo: 'correo-de-alguien@demo.electsun.test', clave: 'clave-super-secreta' } }).catch(() => {})
    await fuente.pedir('listaVisitas', { consulta: { q: 'dato-en-la-consulta' } as never }).catch(() => {})
    await fuente.pedir('fichaSistema', { id: SISTEMA }).catch(() => {})
    anotaError(new Error('falló https://demo.electsun.test/acceso?c=codigo-en-la-direccion'))
    avisos.cola.sesion(YO)
    expect(await contar('No guarda la foto', null)).toBe('enviado')
    expect(mandado).toHaveLength(1)
    for (const s of SECRETOS) expect(mandado[0]! + direcciones[0]!, s).not.toContain(s)
    const n = Api.NuevoProblema.parse(JSON.parse(mandado[0]!))
    expect(n).toMatchObject({ texto: 'No guarda la foto', pantalla: `/sistemas/${SISTEMA}`, sistemaId: SISTEMA, visitaId: null, aparato: { agente: 'Navegador de prueba', ancho: 390, alto: 844, tema: 'noche', conSenal: true, version: 'sin versión' } })
    expect(n.errores.map((e) => [e.que.replace(/ \(.*\)$/, ''), e.codigo])).toEqual([['POST /sesion', 401], ['GET /listas/visitas', 0], ['GET /sistemas/:id/ficha', 500], ['Error: falló /acceso', null]])
  })

  it('con foto va por el mismo camino que las demás, y sin ella si ya no está', async () => {
    const llevan: boolean[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, o: RequestInit = {}) => {
      if (url !== '/api/problemas') throw new TypeError('no está')
      const d = o.body as FormData; llevan.push(d.has('archivo')); return Response.json({ id: JSON.parse(String(d.get('datos'))).clienteId })
    }))
    await fuente.contarProblema({ clienteId: SISTEMA } as never, async () => new Blob(['x']))
    await fuente.contarProblema({ clienteId: SISTEMA } as never, async () => { throw new Error('ya no está') })
    expect(llevan).toEqual([true, false])
  })
})

describe('sin señal', () => {
  /** Un servidor que apunta por id: repetir no duplica. `quien`: con la sesión de quién llega. */
  function montar() {
    const s = { red: false, quien: YO, pierde: false, llegados: new Map<string, string>(), envios: 0 }
    const f = { contarProblema: async (d: Api.NuevoProblema) => { if (!s.red) throw new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.'); s.envios++; if (!s.llegados.has(d.clienteId)) s.llegados.set(d.clienteId, s.quien); if (s.pierde) { s.pierde = false; throw new ErrorDatos(0, 'sin_internet', 'Se perdió la respuesta.') } return { id: d.clienteId } } } as unknown as Fuente
    return { s, f }
  }
  const aviso = (id: string) => ({ tipo: 'problema' as const, visitaId: id, datos: { clienteId: id, texto: 'Prueba' } as Api.NuevoProblema })

  it('se guarda en el aparato, otra persona no lo manda, y al volver su dueño sale una sola vez', async () => {
    const { s, f } = montar(), a = crearAvisos(f).cola
    a.sesion(YO); await a.agregar(aviso('p1')); await un()
    expect([a.estado().pendientes.length, a.estado().sinInternet, s.llegados.size]).toEqual([1, true, 0])
    expect(tel.get('electsun.problemas')).toContain('p1')
    // No va en la cola de las visitas: ni la frena ni cuenta como trabajo por subir.
    expect(tel.get('electsun.cola') ?? '').not.toContain('p1')
    a.cerrar()
    // Se cierra la app y entra otra persona, ya con señal.
    s.red = true; s.quien = OTRO
    const b = crearAvisos(f).cola
    b.sesion(OTRO); await b.vaciar(); await un()
    expect([s.envios, b.estado().pendientes.length, await b.porSubirDe(YO)]).toEqual([0, 0, 1])
    b.sesion(null); s.quien = YO; s.pierde = true; b.sesion(YO); await un()
    // La respuesta se perdió: se repite con el mismo nombre.
    await b.vaciar(); await un()
    expect([s.envios, [...s.llegados]]).toEqual([2, [['p1', YO]]])
    expect([b.estado().pendientes.length, tel.get('electsun.problemas')]).toEqual([0, '[]'])
    b.cerrar()
  })

  it('«Enviar» sin señal dice que queda guardado, sin esperar', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('sin red') }))
    avisos.cola.sesion(YO)
    expect(await contar('Sin señal en la azotea', null)).toBe('guardado')
    expect(avisos.cola.estado().pendientes).toHaveLength(1)
  })

  it('con el aparato lleno no dice que quedó guardado', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('sin red') }))
    avisos.cola.sesion(YO); const pon = localStorage.setItem
    localStorage.setItem = () => { throw new DOMException('Lleno', 'QuotaExceededError') }
    try { expect(await contar('Sin sitio en el teléfono', null)).toBe('memoria') } finally { localStorage.setItem = pon }
    expect(avisos.cola.estado().pendientes).toHaveLength(1)
  })

  it('lo que el servidor no quiere vuelve a la hoja con su motivo, y no se queda esperando', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ codigo: 'datos_invalidos', mensaje: 'No vale.' }, { status: 400 })))
    avisos.cola.sesion(YO)
    expect(await contar('Prueba', null)).toEqual({ mal: 'No vale.' })
    expect([avisos.cola.estado().pendientes.length, avisos.cola.estado().rechazos.length]).toEqual([0, 0])
  })
})
