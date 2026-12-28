/** La tarjeta de cada sistema en la lista: qué cifra manda a cada hora, qué se calla y desde cuándo va mal. */
import fs from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { avisoHace, FLOTA, vivoDe, type Vivo } from '../src/datos/flota.ts'
import { titulosDia } from '../src/datos/app.ts'
import { Faltan } from '../src/ui/base.tsx'
import { arrancar, parar, poner, ponerAhora } from '../src/fuentes/real/tienda.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { cuantoHace, decimales, mandaCasa, queEnsena } from '../src/ui/tarjeta.ts'

const F0 = Api.Flota.parse(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas/admin-flota.json'), 'utf8')))
const DIA = 40, NOCHE = -30, SIS = { estado: 'bien', bateria: true }
const V = (c: Partial<Vivo> = {}): Vivo => ({ pv: 4.2, soc: 90, casa: 1.1, hoy: 24.3, rinde: null, serie: [], esperado: [], kwhKwp: null, fuente: 'sol', dura: null, ...c })

describe('qué enseña la tarjeta', () => {
  it('de día manda el sol, con la casa, la batería y lo del día', () => expect(queEnsena(SIS, V(), DIA)).toEqual({ manda: { que: 'sol', v: 4.2, van: undefined }, casa: { v: 1.1, van: null }, bateria: { soc: 90, usa: false, dura: null }, hoy: { v: 24.3, van: undefined } }))
  it('de noche manda la casa: con la batería y para cuánto alcanza, o con la red', () => {
    expect(queEnsena(SIS, V({ pv: 0, casa: 0.8, fuente: 'bateria', dura: 6 }), NOCHE)).toMatchObject({ manda: { que: 'casa', v: 0.8 }, red: false, bateria: { soc: 90, usa: true, dura: 6 }, hoy: { v: 24.3 } })
    const r = queEnsena(SIS, V({ pv: 0, casa: 0.8, fuente: 'calle', dura: null }), NOCHE); expect(r).toMatchObject({ manda: { que: 'casa' }, red: true, bateria: { usa: false, dura: null } }); expect(r).not.toHaveProperty('casa')
  })
  it('al caer el sol cambia cuando ya no da nada; un cero con el sol alto se enseña', () => { expect([mandaCasa(0.4, 4), mandaCasa(0, 4), mandaCasa(null, 4), mandaCasa(0, 40), mandaCasa(null, -5)]).toEqual([false, true, false, false, true]); expect(queEnsena(SIS, V({ pv: 0 }), DIA)!.manda).toMatchObject({ que: 'sol', v: 0 }) })
  it('de noche, si no se sabe lo que gasta, lo del día; y la casa, sin leer', () => expect(queEnsena({ ...SIS, bateria: false }, V({ pv: null, casa: null, soc: null, fuente: 'calle' }), NOCHE)).toEqual({ manda: { que: 'dia', v: 24.3, van: undefined }, casa: { v: null, van: undefined }, red: true }))
  it('sin batería no hay hueco; con ella y sin leer, nulo', () => { expect(queEnsena({ ...SIS, bateria: false }, V({ soc: null }), DIA)).not.toHaveProperty('bateria'); expect(queEnsena(SIS, V({ soc: null }), DIA)!.bateria!.soc).toBeNull() })
  it('callado o con la lista vieja, ni una cifra; sin Link, nada', () => {
    expect(queEnsena({ ...SIS, estado: 'sindatos' }, V(), DIA)).toEqual({ manda: { que: 'sol', v: null } }); expect(queEnsena(SIS, V({ pv: null, soc: null, casa: null, fuente: null }), NOCHE)).toEqual({ manda: { que: 'casa', v: null } }); expect(queEnsena({ ...SIS, sinLink: true, estado: 'sindatos' }, V(), DIA)).toBeNull()
  })
  it('lo de parte de los inversores va siempre marcado', () => { const van = { v: 12, leidos: 4, de: 5 }, q = queEnsena(SIS, V({ pv: 12, van, casa: null, vanCasa: { v: null, leidos: 4, de: 5 }, vanHoy: { ...van, v: 70 }, hoy: 70 }), DIA)!; expect([q.manda.van, q.casa, q.hoy!.van]).toEqual([van, { v: null, van: { v: null, leidos: 4, de: 5 } }, { ...van, v: 70 }]); expect(renderToStaticMarkup(createElement(Faltan, { van }))).toContain('4 de 5') })
  it('un consumo deducido lleva su marca, de día y de noche; el medido, no', () => {
    expect(queEnsena(SIS, V({ casaCalculada: true }), DIA)!.casa).toMatchObject({ v: 1.1, aprox: true }); expect(queEnsena(SIS, V({ pv: 0, casaCalculada: true }), NOCHE)!.manda).toMatchObject({ que: 'casa', v: 1.1, aprox: true })
    expect(queEnsena(SIS, V(), DIA)!.casa).not.toHaveProperty('aprox'); expect(queEnsena(SIS, V({ casa: null, casaCalculada: true }), DIA)!.casa).not.toHaveProperty('aprox')
  })
  it('las cifras y los ratos', () => { expect([decimales(118), decimales(4.2), decimales(0.03), decimales(0)]).toEqual([0, 1, 2, 1]); expect([0.001, 0.75, 1.07, 1.93, 3.1, 50].map(cuantoHace)).toEqual(['1 min', '45 min', '1 h', '2 h', '3 h', '2 días']) })
})

describe('de dónde sale', () => {
  afterEach(parar)
  const ms = Date.parse(F0.ts), S0 = F0.sistemas.find((s) => s.nombre === 'Villa Naco')!, hace = (h: number) => new Date(ms - h * 36e5).toISOString()
  type S = Api.SistemaFlota
  const con = (c: (s: S) => Partial<S>, alertas: object[] = [], mas = 0) => {
    const f = { ...F0, alertas: alertas.map((a, i) => ({ sistemaId: S0.id, sistema: S0.nombre, leido: false, alerta: { ...F0.alertas[0]!.alerta, id: `00000000-0000-4000-8000-00000000000${i}`, tecnico: null, hasta: null, ...a } })), sistemas: [{ ...S0, estado: 'bien', averiado: null, ultimaLectura: F0.ts, ...c(S0) }] } as unknown as Api.Flota
    arrancar({ pedir: () => new Promise(() => {}), escuchar: () => () => {} } as unknown as Fuente, { id: '00000000-0000-4000-8000-000000000001', nombre: 'P', correo: 'p@demo.electsun.test', rol: 'administrador' }); poner('flota', {}, f); ponerAhora(ms + 1000 + mas); const x = FLOTA[0]!; return { x, v: vivoDe(x, 0), h: avisoHace(x, 0) }
  }
  const sit = (c: Partial<S['situacion']>) => ({ situacion: { ...S0.situacion, alertaId: null, ...c } })
  it('la fuente y para cuánto alcanza vienen en la lista', () => { const { v, h } = con(() => sit({ calle: 'no_tiene', fuentes: ['bateria'], autonomiaMin: 372 })); expect([v.fuente, v.dura, h]).toEqual(['bateria', 6.2, null]) })
  it('si el servidor dice que el consumo sale de una cuenta, así llega', () => {
    expect(con(() => ({ consumoW: { valor: 900, tipo: 'calculado' } })).v).toMatchObject({ casa: 0.9, casaCalculada: true }); expect(con(() => ({ consumoW: { valor: 900, tipo: 'medido' } })).v.casaCalculada).toBe(false)
  })
  it('cada aviso, con su propia hora', () => {
    expect(con((s) => ({ estado: 'sin_conexion', ...sit({}), ultimaLectura: hace(3) }), [{ asunto: 'sin_conexion', titulo: 'x', desde: hace(3) }])).toMatchObject({ x: { asunto: 'Sin conexión' }, h: expect.closeTo(3, 1), v: { fuente: null, dura: null, pv: null, casa: null, soc: null } })
    expect(con(() => ({ estado: 'sin_conexion', ultimaLectura: hace(5) })).h).toBeCloseTo(5, 1)
    expect(con(() => ({ estado: 'aviso' }), [{ asunto: 'suelto_de_calle', titulo: 'Inversor desconectado de la red', desde: hace(2) }])).toMatchObject({ x: { asunto: 'Desconectado de la red' }, h: expect.closeTo(2, 1) })
    expect(con(() => ({ estado: 'falla', averiado: { motivo: 'x', desde: hace(30) } }))).toMatchObject({ x: { asunto: 'Marcado como averiado' }, h: expect.closeTo(30, 1) })
  })
  it('sin red, la hora es la del apagón y no la de otro aviso', () => {
    const otro = { asunto: 'bateria_baja', titulo: 'Batería baja', gravedad: 'critica', desde: hace(9) }, cae = () => ({ ...sit({ calle: 'sin_luz' }), estado: 'aviso' as const })
    expect(con(cae, [otro])).toMatchObject({ x: { asunto: 'Sin red eléctrica' }, h: null }); expect(con(cae, [otro, { asunto: 'apagon', titulo: 'x', gravedad: 'info', desde: hace(1) }]).h).toBeCloseTo(1, 1)
  })
  it('con la lista vieja no queda nada de «ahora»', () => { const { v } = con(() => sit({ fuentes: ['bateria'], autonomiaMin: 300 }), [], 20 * 60_000); expect([v.pv, v.casa, v.soc, v.fuente, v.dura]).toEqual([null, null, null, null, null]) })
  it('sin Link no hay desde cuándo', () => expect(con(() => ({ estado: 'sin_datos', monitoreo: null, ultimaLectura: null }))).toMatchObject({ x: { sinLink: true, asunto: 'Sin Electsun Link' }, h: null }))
  it('el día, entero y en corto', () => { con(() => ({})); expect(titulosDia()).toEqual(['Sábado 26 de diciembre', 'Sábado 26 dic', 'Sáb 26 dic']) })
})
