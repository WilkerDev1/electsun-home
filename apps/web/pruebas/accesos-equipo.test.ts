/** La oficina no da ni quita accesos: qué botones ve cada quien, cómo se llama y qué se manda al elegir la clase de una cuenta. */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { cuentaDe } from '../src/datos/app.ts'
import { cuentas, daAccesos, guardaCuenta } from '../src/datos/cuentas.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, parar, poner } from '../src/fuentes/real/tienda.ts'
import { FichaCuenta, FilaCuenta } from '../src/pantallas/admin/Cuentas.tsx'

const YO = '00000000-0000-4000-8000-000000000001', TEC = '00000000-0000-4000-8000-000000000002', OTRA = '00000000-0000-4000-8000-000000000003'
const fila = (id: string, rol: Api.RolEquipo, daAccesos: boolean, mas: Partial<Api.CuentaEquipo> = {}): Api.CuentaEquipo => ({ id, nombre: 'Persona Ficticia', correo: `${id.slice(-2)}@demo.electsun.test`, telefono: null, rol, daAccesos, provincias: [], sinAccesoDesde: null, clavePuesta: '2026-01-02T12:00:00Z', ultimaEntrada: null, enlaceVence: null, sistemas: 0, ...mas })
let mandado: [string, unknown][] = []
const fuente = { pedir: (n: string, p: unknown) => { mandado.push([n, p]); return n === 'crearCuenta' ? Promise.resolve(fila(OTRA, 'administrador', false)) : new Promise(() => {}) }, escuchar: () => () => {} } as unknown as Fuente
function entra(soyAdministrador: boolean) {
  mandado = []; arrancar(fuente, { id: YO, nombre: 'Persona', correo: 'p@example.com', rol: 'administrador' })
  poner('cuentas', {}, [fila(YO, 'administrador', soyAdministrador), fila(TEC, 'tecnico', false), fila(OTRA, 'administrador', !soyAdministrador)])
}
afterEach(parar)
const de = (id: string) => cuentas()!.find((c) => c.id === id)!
const botones = (id: string) => [...renderToStaticMarkup(createElement(FichaCuenta, { c: de(id) })).matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1])

describe('las tres clases de cuenta', () => {
  it('se sacan del rol y de los accesos, y se dicen en la ficha y en la línea', () => {
    entra(true)
    expect([de(YO).clase, de(TEC).clase, de(OTRA).clase]).toEqual(['administrador', 'tecnico', 'oficina'])
    for (const [id, t] of [[YO, 'Administrador'], [TEC, 'Técnico'], [OTRA, 'Oficina']] as const) expect(renderToStaticMarkup(createElement(FichaCuenta, { c: de(id) }))).toContain(`${t} · `)
    expect(renderToStaticMarkup(createElement(FilaCuenta, { c: de(OTRA), sel: false, abrir: () => {} }))).toContain('Oficina · ')
    expect(cuentaDe('admin').de).toBe('Administrador')
    entra(false); expect(cuentaDe('admin').de).toBe('Oficina')
  })
  it('un administrador tiene todos los botones', () => {
    entra(true)
    expect(daAccesos()).toBe(true)
    expect(botones(TEC)).toEqual(['Enviar enlace', 'Corregir', 'Quitar acceso'])
    expect(botones(YO)).toEqual(['Enviar enlace', 'Corregir'])
  })
  it('la oficina, solo la zona de un técnico; en lo demás no queda ni el hueco', () => {
    entra(false)
    expect(daAccesos()).toBe(false)
    expect(botones(TEC)).toEqual(['Zona y teléfono'])
    for (const id of [YO, OTRA]) { expect(botones(id)).toEqual([]); expect(renderToStaticMarkup(createElement(FichaCuenta, { c: de(id) }))).not.toContain('cu-a') }
    poner('cuentas', {}, [fila(YO, 'administrador', false), fila(TEC, 'tecnico', false, { sinAccesoDesde: '2026-01-03T12:00:00Z' })])
    expect(botones(TEC)).toEqual([])
  })
  it('lo elegido se manda como rol y accesos', async () => {
    entra(true)
    for (const clase of ['tecnico', 'oficina', 'administrador'] as const) await guardaCuenta(null, { nombre: 'Persona Ficticia', correo: 'x@demo.electsun.test', telefono: '', clase, provincias: ['Santiago'] })
    expect(mandado.filter(([n]) => n === 'crearCuenta').map(([, p]) => { const e = (p as { entrada: Api.NuevaCuenta }).entrada; return [e.rol, e.daAccesos, e.provincias] })).toEqual([['tecnico', false, ['Santiago']], ['administrador', false, []], ['administrador', true, []]])
  })
})
