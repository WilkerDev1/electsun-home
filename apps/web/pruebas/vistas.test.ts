/**
 * Lo que sube de las vistas personalizadas: sin señal, en dos aparatos, en un aparato compartido y lo que antes solo vivía en él.
 * El servidor es de mentira y lleva versiones como la API.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Api } from '@electsun/contratos'
import { pon, quita, recoge } from '@electsun/vistas'
import * as real from '../src/datos/vistas.ts'
import * as ficticia from '../src/fuentes/ficticia/datos/vistas.ts'
import { ErrorDatos, type Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, mandar, parar, recibir, visto } from '../src/fuentes/real/tienda.ts'
import { capaDe, clave, copiaDe, deAqui, guardaCapa, rechazoDe, recuerda, sinEsperar, subePendientes } from '../src/fuentes/real/vistas.ts'
import { escribe } from '../src/ui/copiaOrden.ts'

const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b', CASA = '00000000-0000-4000-8000-0000000000c1'
const filas = new Map<string, Api.CapaGuardada>()
let senal = true, niega: ErrorDatos | null = null, mandado: string[] = [], quienEs = A, espera: Promise<void> | null = null
/** Lo que tarda en contestar qué hay, una tarjeta que hace que se niegue y un fallo que pasa una sola vez. */
let mirarTarda: Promise<void> | null = null, niegaSolo: string | null = null, niegaUna: ErrorDatos | null = null
const vacia: Api.CapaGuardada = { cambios: {}, version: 0, quien: null, cuando: null }
const fuente = {
  // Contesta a quien preguntó, aunque la respuesta tarde y ya haya entrado otra persona.
  async pedir(n: string, p: { id?: string; entrada?: { cambios: Api.Cambios; version: number } }) {
    const de = quienEs, fila = (k: string) => filas.get(`${de}|${k}`) ?? vacia
    if (n.startsWith('guardar') && espera) await espera
    if (!senal) throw new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.')
    const [sistema, vista] = p.id!.includes('/') ? p.id!.split('/') : [null, p.id!]
    const k = `${vista}:${sistema ?? 'todos'}`
    if (n === 'vistaSistema' && mirarTarda) await mirarTarda
    if (n === 'vistaSistema') return { mio: fila(k), todos: fila(`${vista}:todos`) }
    if (n === 'miVista') return { todos: fila(k), mio: null }
    mandado.push(`${de === A ? 'a' : 'b'} ${k}`)
    if (niegaUna) { const x = niegaUna; niegaUna = null; throw x }
    if (niega && (!niegaSolo || p.entrada!.cambios.puestas?.some((q) => q.id === niegaSolo))) throw niega
    const hay = fila(k)
    if (p.entrada!.version !== hay.version) throw new ErrorDatos(409, 'version_vieja', 'Alguien lo cambió mientras tanto.')
    const nueva = { ...vacia, cambios: p.entrada!.cambios, version: hay.version + 1 }
    filas.set(`${de}|${k}`, nueva)
    return nueva
  },
  escuchar: () => () => {},
} as unknown as Fuente
const entra = (id: string) => { quienEs = id; arrancar(fuente, { id, nombre: 'Persona', correo: 'p@demo.electsun.test', rol: 'cliente' }) }
const reposa = () => vi.waitFor(() => new Promise((ok) => setTimeout(ok, 5)))
const enServidor = (quienSea = A, k = `inicio-cliente:${CASA}`) => filas.get(`${quienSea}|${k}`)?.cambios
const K = () => clave(quienEs, 'inicio-cliente', CASA)

let almacen: Map<string, string>, lleno = false
beforeEach(() => {
  almacen = new Map()
  const falso = new Proxy({ getItem: (k: string) => almacen.get(k) ?? null, setItem: (k: string, v: string) => { if (lleno) throw new Error('QuotaExceededError'); almacen.set(k, v) }, removeItem: (k: string) => { almacen.delete(k) } }, { ownKeys: () => [...almacen.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) })
  vi.stubGlobal('localStorage', falso)
  filas.clear(); mandado = []; senal = true; niega = null; espera = null; mirarTarda = null; niegaSolo = null; niegaUna = null; sinEsperar(); entra(A)
})
afterEach(() => { parar(); vi.unstubAllGlobals() })

describe('lo que se cambia en una vista', () => {
  it('se ve al momento y sube; sin señal espera y sube al volver', async () => {
    senal = false
    guardaCapa(A, 'inicio-cliente', CASA, pon({}, 'huella'), undefined)
    await reposa()
    expect(capaDe(K(), vacia)).toEqual({ puestas: [{ id: 'huella' }] })
    expect(copiaDe(K())!.p).toBe(true)
    senal = true; sinEsperar(); subePendientes(A)
    await reposa()
    expect(enServidor()).toEqual({ puestas: [{ id: 'huella' }] })
    expect(copiaDe(K())).toMatchObject({ p: false, v: 1 })
  })

  it('sin sitio en el aparato también se reintenta al volver la señal', async () => {
    lleno = true; senal = false
    guardaCapa(A, 'inicio-cliente', CASA, pon({}, 'huella'), undefined)
    await reposa()
    expect([...almacen.keys()]).toEqual([]); expect(copiaDe(K())!.p).toBe(true)
    senal = true; sinEsperar(); subePendientes(A)
    await reposa()
    expect(enServidor()).toEqual({ puestas: [{ id: 'huella' }] })
    lleno = false; escribe(K(), null)
  })

  it('cambiado a la vez en otro aparato: se juntan los dos', async () => {
    recuerda(K(), { ...vacia, cambios: { quitadas: ['mes'] }, version: 1 })
    filas.set(`${A}|inicio-cliente:${CASA}`, { ...vacia, cambios: recoge({ quitadas: ['mes'] }, 'dia', true), version: 2 })
    guardaCapa(A, 'inicio-cliente', CASA, quita({ quitadas: ['mes'] }, 'balance'), undefined)
    await reposa()
    expect(enServidor()).toEqual({ quitadas: ['mes', 'balance'], recogidas: ['dia'] })
    expect(copiaDe(K())).toMatchObject({ p: false, v: 3 })
  })

  it('en un aparato compartido, lo de una no se enseña ni se manda con la otra, ni se pierde', async () => {
    senal = false
    guardaCapa(A, 'inicio-cliente', CASA, pon({}, 'huella'), undefined)
    await reposa()
    parar(); entra(B); senal = true; sinEsperar(); mandado = []
    subePendientes(B)
    await reposa()
    expect(mandado).toEqual([])
    expect(capaDe(K(), vacia)).toEqual({})
    // Y con A sin sesión, lo suyo no sale a nombre de B.
    subePendientes(A)
    await reposa()
    expect(mandado).toEqual([])
    parar(); entra(A); subePendientes(A)
    await reposa()
    expect(enServidor(A)).toEqual({ puestas: [{ id: 'huella' }] })
  })

  // A guarda, sale y entra B antes de que conteste el servidor: la respuesta es de A y no toca lo de B.
  describe.each([['guardado', null], ['lo había cambiado otro aparato', 'version_vieja'], ['no lo acepta', 'no_vale']] as const)('la respuesta llega con otra persona dentro (%s)', (_, codigo) => {
    it('ni entra en su pantalla ni mezcla las dos cuentas', async () => {
      const deB: Api.CapaGuardada = { ...vacia, cambios: { quitadas: ['mes'] }, version: 4 }
      filas.set(`${B}|inicio-cliente:${CASA}`, deB); filas.set(`${B}|inicio-cliente:todos`, deB)
      if (codigo === 'version_vieja') filas.set(`${A}|inicio-cliente:${CASA}`, { ...vacia, cambios: { quitadas: ['dia'] }, version: 1 })
      if (codigo === 'no_vale') niega = new ErrorDatos(400, 'no_vale', 'No vale.')
      let suelta = () => {}; espera = new Promise((ok) => { suelta = ok })
      guardaCapa(A, 'inicio-cliente', CASA, pon({}, 'huella'), undefined)
      parar(); entra(B)
      const p = { id: `${CASA}/inicio-cliente` }
      recibir('vistaSistema', p, await mandar('vistaSistema', p))
      suelta(); await reposa()
      expect(visto('vistaSistema', p)!.mio).toEqual(deB)
      const deA = copiaDe(clave(A, 'inicio-cliente', CASA))!
      expect(deA.mio).toEqual({ puestas: [{ id: 'huella' }] })
      expect(deA.p).toBe(codigo !== null)
      // Y al volver A, lo suyo sube y se junta con lo suyo.
      niega = null; espera = null; parar(); entra(A); subePendientes(A); await reposa()
      expect(enServidor(A)).toEqual(codigo === 'version_vieja' ? { puestas: [{ id: 'huella' }], quitadas: ['dia'] } : { puestas: [{ id: 'huella' }] })
      expect(enServidor(B)).toEqual({ quitadas: ['mes'] })
    })
  })

  it('un «no» del servidor no se repite sin fin: vuelve a mandar la cuenta y se dice por qué', async () => {
    niega = new ErrorDatos(400, 'demasiadas_graficas', 'Como mucho 8 gráficas propias en una vista.')
    guardaCapa(A, 'inicio-cliente', CASA, pon({}, 'huella'), undefined)
    await reposa()
    expect(mandado).toHaveLength(1)
    expect(capaDe(K(), vacia)).toEqual({})
    expect(rechazoDe(K())).toBe('Como mucho 8 gráficas propias en una vista.')
  })

  it.each([['mientras el servidor contesta', 'guardar'], ['mientras se mira qué hay en la cuenta', 'vistaSistema']])('lo que se corrige %s un «no» se conserva y se manda', async (_, donde) => {
    const muchas = pon(pon({}, 'huella'), 'records'), bien = quita(muchas, 'records')
    filas.set(`${A}|inicio-cliente:${CASA}`, { ...vacia, cambios: { quitadas: ['dia'] }, version: 1 })
    recuerda(K(), { ...vacia, cambios: { quitadas: ['dia'] }, version: 1 })
    niega = new ErrorDatos(400, 'demasiadas_tarjetas', 'Como mucho 40 tarjetas en una vista.')
    let suelta = () => {}; const cierra = new Promise<void>((ok) => { suelta = ok })
    if (donde === 'guardar') espera = cierra; else mirarTarda = cierra
    guardaCapa(A, 'inicio-cliente', CASA, muchas, undefined)
    await reposa()
    guardaCapa(A, 'inicio-cliente', CASA, bien, undefined)
    // El segundo ya cabe.
    niega = donde === 'guardar' ? niega : null; niegaSolo = 'records'
    espera = null; mirarTarda = null; suelta(); await reposa()
    expect(enServidor()).toEqual(bien)
    expect(copiaDe(K())).toMatchObject({ mio: bien, p: false, v: 2 })
    expect(rechazoDe(K())).toBeNull()
  })

  it('si sale y vuelve a entrar la misma persona antes de la respuesta, lo suyo acaba subiendo', async () => {
    let suelta = () => {}; espera = new Promise((ok) => { suelta = ok })
    guardaCapa(A, 'inicio-cliente', CASA, pon({}, 'huella'), undefined)
    parar(); entra(A); senal = false; subePendientes(A)
    senal = true; niegaUna = new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.'); espera = null; suelta(); await reposa()
    expect(enServidor()).toEqual({ puestas: [{ id: 'huella' }] })
    expect(copiaDe(K())!.p).toBe(false)
  })

  it('de lo que nadie tocó no se deja copia', () => {
    recuerda(K(), vacia)
    expect([...almacen.keys()]).toEqual([])
  })
})

describe('lo que antes solo estaba en el aparato', () => {
  it('lo del teléfono y las secciones primero se leen con los nombres de ahora, una sola vez', () => {
    almacen.set('bloques-cliente', JSON.stringify({ orden: ['pendiente', 'hoy'], fuera: [] }))
    almacen.set('primero-admin', JSON.stringify(['energia']))
    expect(deAqui('inicio-cliente')!.antes.orden!.movil).toEqual(['pendiente', 'dia'])
    expect(deAqui('sistema-admin')!.antes.orden!.ancho!.slice(0, 3).map((q) => q.id)).toEqual(['diagrama', 'diagnostico', 'historico'])
    expect(deAqui('sistema-tecnico')).toBeNull()
    expect(deAqui('energia-cliente')).toBeNull()
    almacen.set('bloques-cliente-subido', A)
    expect(deAqui('inicio-cliente')).toBeNull()
    // Lo viejo no se borra: la pantalla de antes lo sigue leyendo.
    expect(almacen.has('bloques-cliente')).toBe(true)
  })
})

it('la demostración da lo mismo que la app', () => expect(Object.keys(ficticia).sort()).toEqual(Object.keys(real).sort()))
