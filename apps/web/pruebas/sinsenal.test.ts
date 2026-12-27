/** Cambiar de día y poner una visita sin señal: se ve al momento en su agenda y espera en la cola. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { agendar, huecosPara, lee as negocio } from '../src/datos/negocio.ts'
import { abiertaDe, apuntaVisita, diaDe, diaVisita, diasPara, pasaA, porBajar } from '../src/datos/trabajos.ts'
import { subidas } from '../src/fuentes/real/entrada.ts'
import type { Pendiente } from '../src/fuentes/real/cola.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, parar, poner, ponerAhora, publicar, red } from '../src/fuentes/real/tienda.ts'

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const MIA = Api.MiAgenda.parse(lee('mi-agenda')), VISITA = Api.Visita.parse(lee('gazcue-visita')), FICHA = Api.FichaSistema.parse(lee('gazcue-ficha')), FLOTA0 = Api.Flota.parse(lee('tecnico-flota'))
const YO = MIA.agenda.tecnicos[0]!.id, ID = VISITA.id, NUEVA = '00000000-0000-4000-8000-0000000000aa', VILLA = FLOTA0.sistemas.find((s) => s.nombre === 'Villa Naco')!.id
let pedidos: { ruta: string; p: unknown }[] = []
const muda = { pedir: (ruta: string, p: unknown) => { pedidos.push({ ruta, p }); return new Promise(() => {}) }, escuchar: () => () => {} } as unknown as Fuente, un = (ms = 0) => new Promise((ok) => setTimeout(ok, ms))
const cola = () => subidas.cola.estado().pendientes, de = <T extends Pendiente['tipo']>(t: T) => cola().filter((p) => p.tipo === t) as Extract<Pendiente, { tipo: T }>[]
const ids = (d: number) => diaDe(d).map((p) => p.id)
const nueva = (programada = '2026-12-29T13:00:00.000Z') => apuntaVisita(NUEVA, VILLA, { tipo: 'correctiva', programada, motivo: 'Sin producción', duracionMin: 90 }, [])

// El lunes 28 a las 8.
beforeEach(async () => {
  pedidos = []; arrancar(muda, { id: YO, nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' }); poner('flota', {}, FLOTA0); poner('miAgenda', {}, MIA); poner('visita', { id: ID }, VISITA); poner('fichaSistema', { id: FICHA.sistema.id }, FICHA)
  ponerAhora(Date.parse('2026-12-28T12:00:00Z')); subidas.cola.sesion(YO); await un()
})
afterEach(async () => { await un(); await subidas.cola.retirar(() => true); subidas.cola.sesion(null); parar() })

describe('cambiar de día', () => {
  it('ofrece los próximos días de trabajo, sin domingos, con lo que ya tienen', () => {
    const L = diasPara(ID); expect(L).toHaveLength(6); expect(L[0]).toMatchObject({ dia: 1, nombre: 'Mañana' })
    // El 3 de enero es domingo.
    expect(L.map((q) => q.dia)).not.toContain(6)
    for (const q of L) { expect(q.h).not.toBeNull(); expect(q.hay).toBe(diaDe(q.dia).length) }
    expect(cola()).toHaveLength(0)
  })
  it('se ve al momento, deja de estar confirmada y lo que sale lo admite la API', async () => {
    const hay = ids(1); pasaA(ID, 1); expect(ids(0)).not.toContain(ID); expect(ids(1)).toEqual([...hay, ID]); expect(diaVisita(ID)).toBe(1)
    expect(diaDe(1).find((p) => p.id === ID)).toMatchObject({ confirmada: false, dicho: null })
    await un(); const [p] = de('mover'); expect(p).toMatchObject({ visitaId: ID, dia: '2026-12-29', era: { dia: '2026-12-28', tecnico: YO, dicho: null, confirmada: false } })
    expect(Api.EntradaMoverVisita.safeParse({ programada: p!.programada }).success).toBe(true); expect(p!.programada.slice(0, 10)).toBe('2026-12-29')
    // Con tiempo de arrepentirse.
    expect(p!.desde).toBeGreaterThan(Date.now() + 5000)
  })
  it('dos cambios seguidos son uno, comparado con donde estaba al principio', async () => {
    pasaA(ID, 1); await un(); pasaA(ID, 2); await un()
    expect(de('mover')).toHaveLength(1); expect(de('mover')[0]).toMatchObject({ dia: '2026-12-30', era: { dia: '2026-12-28' } }); expect(ids(2)).toContain(ID)
  })
  it('deshacer la deja donde estaba y no sale nada', async () => {
    const antes = ids(0), atras = pasaA(ID, 1)!; await un(); atras(); await un(5)
    expect(cola()).toHaveLength(0); expect(ids(0)).toEqual(antes); expect(ids(1)).not.toContain(ID)
  })
})

describe('una visita nueva', () => {
  it('sale en su día con el nombre de la casa, y no se le pide al servidor lo que aún no tiene', async () => {
    nueva(); expect(diaDe(1).find((p) => p.id === NUEVA)).toMatchObject({ item: { nombre: 'Villa Naco' }, estado: 'falta', tipo: 'Correctiva' })
    await un(); expect(porBajar(NUEVA)).toMatchObject({ nueva: true, cuando: 'Mañana' }); expect(abiertaDe(NUEVA)).toBeNull()
    expect(JSON.stringify(pedidos)).not.toContain(NUEVA)
    expect(de('agendar')[0]).toMatchObject({ visitaId: NUEVA, sistema: VILLA, dia: '2026-12-29', habia: [] }); expect(Api.EntradaVisita.safeParse(de('agendar')[0]!.entrada).success).toBe(true)
  })
  it('cambiada de día antes de subir, se crea ya en ese día', async () => {
    nueva(); await un(); pasaA(NUEVA, 2); await un()
    expect(de('mover')).toHaveLength(0); expect(de('agendar')[0]).toMatchObject({ dia: '2026-12-30' }); expect(de('agendar')[0]!.entrada.programada.slice(0, 10)).toBe('2026-12-30'); expect(ids(2)).toContain(NUEVA)
  })
  it('deshacer la quita antes de que salga', async () => { const atras = nueva(); await un(); atras(); await un(5); expect(cola()).toHaveLength(0); expect(ids(1)).not.toContain(NUEVA) })
  it('la que el técnico agenda desde la ficha espera en la cola, con las visitas que ya le conocía a la casa', async () => {
    const r = agendar(VILLA, { tecnico: YO, dia: 2, hora: 9 }, 8)!; await un()
    const [p] = de('agendar'); expect(p).toMatchObject({ visitaId: r.visita, sistema: VILLA, dia: '2026-12-30' }); expect(p!.habia).toEqual(FLOTA0.agenda.filter((v) => v.sistemaId === VILLA && v.estado !== 'cancelada').map((v) => v.id))
    expect(p!.entrada.tecnicoId).toBeUndefined(); expect(pedidos.map((q) => q.ruta)).not.toContain('crearVisita')
    r.deshacer(); await un(5); expect(cola()).toHaveLength(0)
  })
})

describe('la hora que se ofrece', () => {
  const casa = MIA.agenda.visitas.find((v) => v.id === ID)!
  const libre = (dia: string, llega: number): Api.HuecoLibre => ({ tecnico: YO, dia, llega, termina: llega + 90, km: 3 })
  it('con señal es la del servidor: al pasarla de día sale a esa hora, y donde no dio hueco no cabe', async () => {
    poner('huecos', { id: casa.casa, consulta: casa.minutos ? { minutos: casa.minutos } : {} }, [libre('2026-12-29', 613)]); publicar()
    const L = diasPara(ID); expect([L[0]!.h, L[0]!.noCabe]).toEqual([613 / 60, false]); expect([L[1]!.h, L[1]!.noCabe]).toEqual([null, true])
    pasaA(ID, 1); await un(); expect(de('mover')[0]!.programada).toBe('2026-12-29T14:13:00.000Z')
  })
  it('sin señal, la ficha ofrece los días que este aparato conoce, calculados con las reglas de la agenda', () => {
    red.sinDesde = Date.now()
    const H = huecosPara(negocio().visitas, VILLA, 1.5, 8, 3, undefined, YO)!; expect(H).toHaveLength(3)
    for (const q of H) { expect(q).toMatchObject({ tecnico: YO, km: null, firme: true }); expect(q.hora).toBeGreaterThanOrEqual(8); expect(q.dia).toBeGreaterThan(0) }
    expect(pedidos.map((q) => q.ruta)).not.toContain('huecos'); red.sinDesde = null
  })
})
