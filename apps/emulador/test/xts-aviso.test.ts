/** Del bit del inversor al aviso que ve el cliente, por el camino de verdad: el lector y las alarmas del Link, y las alertas de la API. */
import { type Perfil } from '@electsun/contratos'
import { LectorPerfil, Maestro, type Transporte, type Vuelta } from '@electsun/modbus'
import { cargarPerfiles } from '@electsun/perfiles'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { deEvento } from '../../api/src/alertas.ts'
import { idDemo } from '../../api/src/datos/sembrar.ts'
import { crearEntorno, type Entorno } from '../../api/test/ayuda.ts'
import { Alarmas, VigiaRed } from '../../link/src/inversor.ts'
import { porCodigo } from '../src/averias.ts'
import { Esclavo, reconocer } from '../src/esclavo.ts'
import { Imagen } from '../src/imagen.ts'
import type { Planta } from '../src/planta.ts'
import { plantaEn, XTS } from './util.ts'

const PERFIL = cargarPerfiles().find((p) => p.id === 'weco-xts')!
const SISTEMA = idDemo('casa-hibrida')

/** Un cable sin tiempos entre el lector y el inversor emulado. */
function lectorDe(perfil: Perfil, planta: Planta): LectorPerfil {
  const esclavo = new Esclavo(1, new Imagen(perfil, planta), XTS.serie), oyen = new Set<(b: Buffer) => void>()
  const cable: Transporte = {
    nombre: 'prueba', ajustes: null, dialectos: ['rtu'], instantaneo: true, abierto: true, cerrar: async () => {}, alCerrar: () => () => {},
    alRecibir: (f) => { oyen.add(f); return () => { oyen.delete(f) } },
    enviar: async (t) => { const r = esclavo.responder(reconocer(Buffer.from(t), false)!.peticion); queueMicrotask(() => { if (r) for (const f of oyen) f(r.trama) }) },
  }
  return new LectorPerfil(new Maestro(cable), perfil, 1)
}

let e: Entorno, cliente: string, tecnico: string
beforeAll(async () => {
  e = await crearEntorno()
  cliente = await e.entrar('cliente'); tecnico = await e.entrar('tecnico')
}, 60_000)
afterAll(() => e.cerrar())

describe('del bit a la app', () => {
  const planta = plantaEn('casa-hibrida', '2026-03-15', 20.5, { ...XTS, apagonesPorDia: 0 })
  const lector = lectorDe(PERFIL, planta), alarmas = new Alarmas(), red = new VigiaRed(true)
  /** Una vuelta como las del Link: lee, cuenta lo que empieza y lo que acaba, y la API lo apunta. */
  async function vuelta(): Promise<Vuelta> {
    const v = await lector.leer('rapida')
    const calle = red.revisar(v.valores['red.tension'])
    for (const x of [...alarmas.revisar(v, PERFIL), ...(calle ? [calle] : [])]) { e.reloj.t += 1000; await deEvento(e.ctx, SISTEMA, { v: 1, ts: new Date(e.reloj.t).toISOString(), ...x }) }
    return v
  }
  const avisos = async (token: string) => (await e.ok<{ codigo: string; titulo: string; tecnico: string | null }[]>('GET', `/sistemas/${SISTEMA}/alertas?activas=true`, { token }))
  const provocar = (x: Record<string, boolean>) => {
    const a = porCodigo(PERFIL, planta, x)
    planta.control.fallas = new Set(a.fallas)
    for (const [k, y] of a.codigos!) if (y) planta.control.codigos.set(k, y); else planta.control.codigos.delete(k)
    if (a.redPresente !== undefined) planta.control.redCortada = !a.redPresente
    planta.paso(1); planta.avanzar(planta.estado.t + 300)
  }

  it('sin nada provocado no hay ningún aviso del inversor', async () => {
    expect((await vuelta()).avisos).toEqual([])
    expect((await avisos(tecnico)).filter((a) => /^(red|falla|alarma)\./.test(a.codigo))).toEqual([])
  })

  it('un apagón llega como «Sin red eléctrica», una sola vez aunque lo digan el A2 y la tensión, y se va al volver', async () => {
    provocar({ A2: true })
    const v = await vuelta()
    await vuelta(); await vuelta()
    expect(v.avisos.map((a) => a.codigo)).toEqual(['A2'])
    expect(v.valores).toMatchObject({ 'inversor.estado': 'respaldo', 'red.potencia': 0, 'red.tension': 0 })
    expect(v.valores['bateria.potencia']).toBeGreaterThan(200)
    expect((await avisos(cliente)).filter((a) => a.codigo.startsWith('red.')).map((a) => a.titulo)).toEqual(['Sin red eléctrica'])
    provocar({ A2: false })
    await vuelta(); await vuelta(); await vuelta()
    expect((await avisos(cliente)).filter((a) => a.codigo.startsWith('red.'))).toEqual([])
  })

  it.each([
    ['A0', 'Tensión de red fuera de rango'], ['A1', 'Tensión de red fuera de rango'], ['D8', 'Sin lectura de la batería'], ['C5', 'Temperatura alta en el inversor'], ['D5', 'Temperatura alta en la batería'],
    ['B1', 'El inversor reporta una falla'], ['C8', 'El inversor reporta un aviso'], ['D2', 'La batería reporta un aviso'], ['CL', 'Aviso del inversor'],
  ])('%s llega al cliente como «%s», al técnico con su código, y se apaga', async (codigo, titulo) => {
    const antes = new Set((await avisos(cliente)).map((a) => a.codigo))
    provocar({ [codigo]: true })
    expect((await vuelta()).avisos.map((a) => a.codigo)).toEqual([codigo])
    expect((await avisos(cliente)).filter((a) => !antes.has(a.codigo)).map((a) => a.titulo.replace(/ \d+ veces.*/, ''))).toEqual([titulo])
    // De la calle hay un solo aviso al día, con el código del primero.
    if (codigo !== 'A1') expect((await avisos(tecnico)).some((a) => a.tecnico?.startsWith(`${codigo}: `))).toBe(true)
    provocar({ [codigo]: false })
    planta.avanzar(planta.estado.t + 1800, 10)
    await vuelta()
    expect((await avisos(cliente)).filter((a) => !antes.has(a.codigo))).toEqual([])
  })
})
