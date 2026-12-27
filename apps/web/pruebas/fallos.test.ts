import { afterEach, describe, expect, it, vi } from 'vitest'
import { atasco, servidorMal } from '../src/datos/app.ts'
import { publicaVisita } from '../src/datos/validar.ts'
import { ErrorDatos, type Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, fallos, leer, parar, poner, reintentar } from '../src/fuentes/real/tienda.ts'

/** Un servidor que contesta lo que se le diga a las facturas y a las solicitudes. */
let responde: (ruta: string) => Promise<unknown>
const fuente = { pedir: (n: string) => responde(n), escuchar: () => () => {} } as unknown as Fuente
const pasa = () => new Promise((ok) => setTimeout(ok, 20))
const facturas = { consulta: { pagina: 1, porPagina: 200 } }, caido = () => Promise.reject(new ErrorDatos(500, 'interno', 'Error interno')), vacia = () => Promise.resolve({ filas: [], totalFilas: 0 })

describe('lo que no llegó se dice', () => {
  afterEach(() => { parar(); vi.useRealTimers() })

  it('con el servidor mal, una lista sin nada deja de «cargar», y reintentar la pide ya', async () => {
    responde = caido; arrancar(fuente)
    expect(leer('listaFacturas', facturas)).toBeUndefined()
    expect(atasco()).toBeNull() // va en camino
    await pasa()
    expect(atasco()).toBe('fallo'); expect(servidorMal()).toBe('No se pudo cargar')
    responde = vacia; reintentar(); leer('listaFacturas', facturas)
    expect(atasco()).toBeNull()
    await pasa()
    expect(leer('listaFacturas', facturas)).toEqual({ filas: [], totalFilas: 0 }); expect(servidorMal()).toBeNull()
  })

  it('mientras otra cosa está por llegar, todavía es cargar', async () => {
    responde = (n) => (n === 'listaFacturas' ? caido() : new Promise(() => {})); arrancar(fuente)
    leer('listaFacturas', facturas); leer('listaSolicitudes', facturas); await pasa()
    expect(atasco()).toBeNull(); expect(fallos().caido).toBe(true)
  })

  it('lo que ya se tenía se sigue viendo, con su hora', async () => {
    responde = vacia; arrancar(fuente); leer('listaFacturas', facturas); await pasa()
    responde = caido; leer('listaFacturas', facturas, 0); await pasa()
    expect(leer('listaFacturas', facturas)).toBeDefined()
    expect(atasco()).toBeNull(); expect(servidorMal()).toMatch(/^Sin actualizar, datos de las /)
  })

  it('sin señal dice que hace falta, y no culpa al servidor', async () => {
    responde = () => Promise.reject(new ErrorDatos(0, 'sin_conexion', 'No hay conexión.')); arrancar(fuente)
    leer('listaFacturas', facturas); await pasa()
    expect(atasco()).toBe('senal'); expect(servidorMal()).toBeNull()
  })

  it('un «no» del servidor no es una caída', async () => {
    responde = () => Promise.reject(new ErrorDatos(404, 'no_encontrado', 'No está.')); arrancar(fuente)
    leer('listaFacturas', facturas); await pasa()
    expect(atasco()).toBe('fallo'); expect(servidorMal()).toBeNull()
  })
})

describe('lo que la oficina acaba de publicar', () => {
  afterEach(() => parar())
  // La avería recién publicada no salía en la ficha del sistema (ni se podía cotizar) hasta un minuto después.
  it('hace que la ficha del sistema se vuelva a pedir', async () => {
    const pedidas: string[] = [], de = { id: '00000000-0000-4000-8000-000000000001' }
    responde = (n) => (pedidas.push(n), Promise.resolve({})); arrancar(fuente); poner('fichaSistema', de, {} as never)
    await publicaVisita('v1', { resumen: 'Listo', salud: 90 }); leer('fichaSistema', de); await pasa()
    expect(pedidas).toContain('fichaSistema')
  })
})
