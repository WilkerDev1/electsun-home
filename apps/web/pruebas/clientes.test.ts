/** Clientes: lo que se enseña de cada uno y lo que se manda al corregirlo. */
import { marcable, porWhatsApp } from '../src/telefono.ts'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Api, type NombreApi } from '@electsun/contratos'
import { fichaDeCliente, filasClientes, guardaCliente } from '../src/datos/clientes.ts'
import { fecha, lee } from '../src/datos/negocio.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, parar, poner, ponerAhora } from '../src/fuentes/real/tienda.ts'

const J = (n: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const F = Api.Flota.parse(J('admin-flota')), NACO = F.sistemas.find((s) => s.nombre === 'Villa Naco')!, plata = (v: number, m = 'DOP') => `${m} ${v}`, U = (n: number) => `00000000-0000-4000-8000-0000000000${n}`
const mandado: { n: NombreApi; id?: string; entrada: unknown }[] = []
const fuente = { pedir: (n: NombreApi, p: { id?: string; entrada?: unknown }) => { if (p.entrada === undefined) return new Promise(() => {}); mandado.push({ n, id: p.id, entrada: p.entrada }); return Promise.resolve({ id: U(77) }) }, escuchar: () => () => {} } as unknown as Fuente
const fila = (n: number, mas: object = {}) => ({ id: U(n), nombre: `Cliente Inventado ${n}`, correo: null, telefono: null, sistemas: [], provincias: [], potenciaKwp: 0, alertas: 0, proximaVisita: null, cuenta: false, contacto: null, acceso: { estado: 'sin', correo: null, ultimaEntrada: null, enlace: null }, ultimaVisita: null, esperaDesde: null, debe: [], planes: { vigentes: 0, de: 0 }, desde: '2025-01-10', ...mas })
const entra = (filas: object[]) => { mandado.length = 0; arrancar(fuente, { id: U(10), nombre: 'Persona', correo: 'p@example.com', rol: 'administrador' }); poner('flota', {}, F); poner('listaClientes', { consulta: { pagina: 1, porPagina: 200 } } as never, { filas, totalFilas: filas.length, pagina: 1, porPagina: 200, opciones: {} } as never); ponerAhora(Date.parse(F.ts) + 1000) }
afterEach(parar)

describe('la lista', () => {
  it('sin clientes sale vacía, no cargando', () => { entra([]); expect(filasClientes(lee(), plata)).toEqual([]) })
  it('pesos y dólares no se suman, y lo que no se sabe sale ausente', () => {
    entra([fila(11, { sistemas: [{ id: NACO.id, nombre: NACO.nombre }], debe: [{ moneda: 'DOP', total: 1500, facturas: 1, desde: '2026-01-01' }, { moneda: 'USD', total: 200, facturas: 1, desde: '2026-01-01' }] }), fila(12)])
    const [a, b] = filasClientes(lee(), plata)!.sort((x, y) => x.nombre.localeCompare(y.nombre)) as [NonNullable<ReturnType<typeof filasClientes>>[0], NonNullable<ReturnType<typeof filasClientes>>[0]]
    expect(a.debe.map((d) => [d.moneda, d.total])).toEqual([['DOP', 1500], ['USD', 200]]); expect(b).toMatchObject({ debe: [], ultima: null, proxima: null }); expect(b.P.map((p) => p.que)).toEqual(['acceso'])
  })
})
it('la visita que se quedó sin día sale en lo pendiente de su cliente, para agendarla', () => {
  const v = F.agenda.find((q) => q.sistemaId === NACO.id && q.estado === 'programada')!
  entra([fila(11, { sistemas: [{ id: NACO.id, nombre: NACO.nombre }] })]); const de = () => filasClientes(lee(), plata)![0]!.P.filter((p) => p.va?.de === v.id && p.que === 'agendar')
  expect(de()).toEqual([]); poner('flota', {}, { ...F, agenda: F.agenda.map((q) => (q.id === v.id ? { ...q, dia: null } : q)) }); ponerAhora(Date.parse(F.ts) + 2000)
  expect(de()).toMatchObject([{ t: expect.stringMatching(/, falta poner el día$/), haz: 'Agendar', sistema: NACO.id }])
})
it('una fecha lleva el año si es de otro y queda lejos', () => { entra([]); expect([fecha(20), fecha(200), fecha(-20), fecha(-400)].map((t) => /20\d\d$/.test(t))).toEqual([false, true, false, true]) })
it('la ficha no se inventa mientras no llega', () => { entra([fila(11)]); expect(fichaDeCliente(U(11), lee(), plata)).toBeNull() })
it('corregir manda la lista entera de contactos, con el principal primero y lo vacío ausente', async () => {
  entra([fila(11)])
  expect(await guardaCliente(U(11), ' Cliente Inventado ', [{ id: U(31), nombre: 'Cliente Inventado', que: '', telefono: '809-555-0101', correo: '', sistema: null }, { nombre: 'Rosa Inventada', que: 'Pagos', telefono: '', correo: '', sistema: null }])).toEqual({ id: U(77) })
  expect(mandado).toHaveLength(1); const e = mandado[0]!.entrada as { nombre: string; contactos: Record<string, unknown>[] }
  expect(e.nombre).toBe('Cliente Inventado'); expect(e.contactos[0]).toMatchObject({ id: U(31), telefono: '809-555-0101' }); expect(e.contactos[1]!.telefono ?? null).toBeNull(); expect(e.contactos.map((c) => c.correo ?? null)).toEqual([null, null])
})
it('un teléfono de diez cifras se marca con el 1', () => { expect(marcable('809-555-0101')).toBe('18095550101'); expect(marcable(null)).toBeNull(); expect(porWhatsApp(null, 'a b')).toBe('https://wa.me/?text=a%20b') })
