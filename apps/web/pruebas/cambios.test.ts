/** Lo que se cambia aquí se ve igual que cuando lo devuelva el servidor: se compara con su propia cuenta, no con una copia. */
import fs from 'node:fs'
import path from 'node:path'
import { Api } from '@electsun/contratos'
import type { Equipo, Pieza, StringPV } from '@electsun/instalacion'
import { describe, expect, it } from 'vitest'
import catalogo from '../../../packages/catalog/data/equipment.json'
import { rehacer, type Como, type Hecho as HechoS, type Partida } from '../../api/src/dominio/instalacion.ts'
import { aplica, conNombres, contrarios, equipoDe, nombre, sella, type Cambio, type Catalogo, type Que } from '../src/fuentes/real/adaptar/cambios.ts'

type R = Api.InstalacionSistema
const CAT = catalogo as unknown as Catalogo, INV = 'eq-inv-deye-sun-8k-sg05lp1-eu-sm2', PAN = 'eq-mod-cs-590', BAT = 'eq-bat-hinaess-hi-5'
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
/** El servidor en pequeño: guarda los hechos y rehace. Los de la ficha cambian la ficha, como hace él. */
class Servidor {
  tipo: Partida['tipo']; E: Equipo[] = []; S: StringPV[] = []; red: Partida['red'] = null; pinzaDe: string | null = null; H: HechoS[] = []; perdio = false
  constructor(tipo: Partida['tipo'] = 'hibrido') { this.tipo = tipo }
  manda(L: Cambio[]) {
    for (const { id, cuando, ...c } of L) {
      this.H.push({ id, cuando: Date.parse(cuando), quien: 'Ana', cambio: c as HechoS['cambio'] })
      if (c.que === 'equipo') { const ya = this.E.find((e) => e.id === c.equipo), es = c.datos.es && equipoDe(c.equipo, c.datos.es, CAT); const e = { cantidad: 1, ...ya, ...es, ...(c.datos.cantidad && { cantidad: c.datos.cantidad }) } as Equipo; this.E = ya ? this.E.map((x) => (x === ya ? e : x)) : [...this.E, e] }
      if (c.que === 'quitar_equipo') { this.E = this.E.filter((e) => e.id !== c.equipo); this.S = this.S.map((s) => (s.inversorId === c.equipo ? { ...s, inversorId: null } : s)) }
      if (c.que === 'string') { const { azimut: _a, inclinacion: _i, ...d } = c.datos, ya = this.S.find((s) => s.id === c.string), s = { inversorId: null, ...ya, id: c.string, ...d } as StringPV; this.S = (ya ? this.S.map((x) => (x === ya ? s : x)) : [...this.S, s]).sort((a, b) => a.mppt - b.mppt || (a.nombre < b.nombre ? -1 : 1)) }
      if (c.que === 'quitar_string') this.S = this.S.filter((s) => s.id !== c.string)
      if (c.que === 'como' && c.datos.tipo) this.tipo = c.datos.tipo
      if (c.que === 'servicio' && 'voltaje' in c.datos) this.red = { voltaje: c.datos.voltaje ?? null, fases: c.datos.fases ?? null }
    }
  }
  lee(): R {
    const varios = this.E.filter((e) => e.tipo === 'inversor').length > 1, r = rehacer({ tipo: this.tipo, equipos: this.E, strings: this.S.map(({ inversorId, ...s }) => (varios ? { ...s, inversorId: inversorId ?? null } : s)), conLink: false, red: this.red, circuito: [], inicioDia: () => 0 }, this.H)
    if (r.sueltos.length) this.perdio = true
    return { version: '', deducida: false, como: { tipo: this.tipo, ...(r.como as Como) }, servicio: r.inst.servicio, servicioAnotado: r.servicioAnotado, piezas: r.inst.piezas as R['piezas'], cables: r.inst.cables as R['cables'], equipos: r.inst.equipos as R['equipos'], strings: r.inst.strings, dibujo: { alta: {}, ancha: {}, propio: { alta: false, ancha: false } }, fotos: [], medidor: { lecturas: [], marca: null, comparaciones: [] }, faltan: null, sueltos: [] }
  }
}
const porId = <T extends { id: string }>(L: readonly T[]) => [...L].sort((a, b) => (a.id < b.id ? -1 : 1)).map((x) => Object.fromEntries(Object.entries(x).filter(([k, v]) => v !== undefined && (v !== null || k === 'anotado')).sort(([a], [b]) => (a < b ? -1 : 1))))
const dice = (r: R) => ({ como: r.como, servicio: r.servicio, piezas: porId(r.piezas), cables: porId(r.cables), equipos: porId(r.equipos), strings: porId(r.strings) })
let T = Date.UTC(2026, 4, 1)
const sellados = (L: Que[]) => L.map((q) => sella(q, (T += 1000)) as Cambio), aqui = (r: R, L: Cambio[]) => aplica(r, L.map((cambio) => ({ cambio })), 'Ana', CAT)
const equipo = (n: number, catalogoId: string, cantidad = 1): Que => ({ que: 'equipo', equipo: uid(n), datos: { es: { catalogoId }, cantidad } }), string = (n: number, mppt: number, panel = 2, mas: object = {}): Que => ({ que: 'string', string: uid(n), datos: { mppt, nombre: `String ${n - 100}`, panelId: uid(panel), enSerie: 8, ...mas } })
const CASA: Que[] = [equipo(1, INV), equipo(2, PAN, 16), equipo(3, BAT, 2), string(101, 1), string(102, 2)]
/** Aplica lo mismo en los dos y comprueba que se ve igual tras cada uno. */
function seguir(s: Servidor, L: Que[]) { let r = s.lee(); for (const c of sellados(L)) { r = aqui(r, [c]); s.manda([c]); expect(dice(r), JSON.stringify(c)).toEqual(dice(s.lee())); r = s.lee() } return r }

describe('lo cambiado aquí es lo que dirá el servidor', () => {
  it('un sistema vacío al que se le van poniendo sus equipos', () => { const r = seguir(new Servidor(), CASA); expect(r.piezas.filter((p) => p.clase === 'panel')).toHaveLength(2) })
  it('lo anotado sigue al cambiar cómo es, añadir y quitar', () => {
    seguir(new Servidor(), [...CASA, { que: 'pieza', pieza: 'salida', datos: { amperios: 63, polos: 2 } }, { que: 'cable', cable: `inversor:${uid(1)}>salida`, datos: { calibre: '6 AWG', material: 'cobre', largoM: 4 } }, { que: 'servicio', datos: { voltaje: '120/240', fases: 1 } }, { que: 'servicio', datos: { amperios: 100 } },
      { que: 'como', datos: { pinza: 'inversor' } }, { que: 'como', datos: { bypass: true } }, { que: 'como', datos: { generador: 'inversor' } }, { que: 'pieza', pieza: 'breaker-generador', datos: { amperios: 40 } }, { que: 'como', datos: { casa: 'respaldo' } }, string(103, 2), equipo(4, PAN, 6), { que: 'quitar_string', string: uid(101) }, { que: 'pieza', pieza: 'salida', datos: { amperios: null } }])
  })
  it('las piezas puestas en un cable, una detrás de otra, siguen en su sitio', () => {
    const p = (id: string, cable: string, nuevo: string): Que => ({ que: 'insertar', cable, nuevo, pieza: { id, clase: 'breaker', nombre: 'Breaker' } })
    seguir(new Servidor(), [...CASA, p('x1', `inversor:${uid(1)}>salida`, 'c1'), p('x2', 'c1', 'c2'), p('x3', `inversor:${uid(1)}>salida`, 'c3'), { que: 'pieza', pieza: 'x2', datos: { amperios: 50 } }, { que: 'cable', cable: 'c2', datos: { calibre: '4 AWG' } }, { que: 'como', datos: { bypass: true } }, equipo(4, BAT, 1), { que: 'quitar', pieza: 'x2' }, { que: 'quitar', pieza: 'protector' }, string(103, 1),
      { que: 'armar', piezas: [{ id: 'aire', clase: 'carga', nombre: 'Aire' }], cables: [{ id: 'ca', de: 'tablero-casa', a: 'aire' }], quita: [] }, { que: 'como', datos: { generador: 'transferencia' } }])
  })
  it('dos inversores: los strings que ya estaban quedan sin dueño hasta decirlo', () => {
    const r = seguir(new Servidor(), [...CASA, equipo(5, INV)]); expect(r.strings.map((s) => s.inversorId)).toEqual([null, null])
    const s = new Servidor(); seguir(s, [...CASA, equipo(5, INV), string(101, 1, 2, { inversorId: uid(1) }), string(102, 1, 2, { inversorId: uid(5) }), { que: 'quitar_equipo', equipo: uid(5) }]); expect(s.S).toHaveLength(2)
  })
  it('sin inversor y de los otros dos tipos', () => { seguir(new Servidor('inyeccion'), [equipo(2, PAN, 9), string(101, 1), equipo(1, INV), { que: 'como', datos: { generador: 'transferencia' } }]); seguir(new Servidor('aislado'), [...CASA, { que: 'como', datos: { generador: 'inversor' } }, { que: 'como', datos: { tipo: 'hibrido' } }]) })
  it('con cambios al azar, igual', () => {
    let s = 7; const az = (n: number) => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s % n), una = <X,>(L: readonly X[]) => L[az(L.length)]!
    let vistos = 0
    for (let casa = 0; casa < 60; casa++) {
      const S = new Servidor(una(['hibrido', 'hibrido', 'inyeccion', 'aislado'] as const)); seguir(S, CASA)
      for (let k = 0; k < 14 && !S.perdio; k++) {
        const r = S.lee(), C = r.cables.filter((c) => c.puerto !== 'datos' && c.de !== 'calle'), P = r.piezas.filter((p) => !p.equipo && !p.string && p.clase !== 'calle'), n = casa * 100 + k
        const q: Que = una<() => Que>([
          () => ({ que: 'pieza', pieza: una(P).id, datos: { amperios: 20 + az(100) } }), () => ({ que: 'cable', cable: una(C).id, datos: { calibre: una(['6 AWG', '2 AWG']), largoM: 1 + az(30) } }),
          () => ({ que: 'insertar', cable: una(C).id, nuevo: `n${n}`, pieza: { id: `p${n}`, clase: una(['breaker', 'seccionador'] as const), nombre: 'Otra' } }), () => ({ que: 'como', datos: una([{ bypass: true }, { bypass: false }, { generador: 'inversor' }, { generador: 'no' }, { pinza: 'entrada' }, { casa: 'respaldo' }, { casa: 'toda' }] as const) }),
          () => string(200 + n, 1 + az(2), 2, { nombre: `Otro ${n}` }), () => equipo(9000 + n, una([BAT, PAN, INV])), () => ({ que: 'servicio', datos: { amperios: 100 + az(100) } }),
        ])()
        const [c] = sellados([q]) as [Cambio], mio = aqui(r, [c]); S.manda([c]); const suyo = S.lee(); if (S.perdio) break
        expect(dice(mio), `casa ${casa}, ${JSON.stringify(c)}`).toEqual(dice(suyo)); vistos++
      }
    }
    expect(vistos).toBeGreaterThan(200)
  })
  it('repetirlo sobre lo que ya lo trae no cambia nada', () => { const S = new Servidor(), L = sellados([...CASA, { que: 'insertar', cable: 'principal>protector', nuevo: 'n', pieza: { id: 'p', clase: 'breaker', nombre: 'B' } }, { que: 'quitar', pieza: 'tierra' }, { que: 'como', datos: { bypass: true } }]); S.manda(L); expect(dice(aqui(S.lee(), L))).toEqual(dice(S.lee())) })
})
describe('deshacer', () => {
  const f = { serie: () => 'AB1', puesto: () => ({ instalado: '2025-03-10', instaladoPor: 'Ana Demo' }), string: () => ({ azimut: 180, inclinacion: 10 }) }
  /** Hace unos cambios juntos y los deshace: tiene que quedar como estaba, aquí y en el servidor. */
  const vuelta = (partida: Que[], L: Que[]) => {
    const S = new Servidor(); S.manda(sellados(partida)); const antes = S.lee(), H = sellados(L), M = new Map<string, string>(); let n = 500; S.manda(H); const luego = S.lee()
    const Q = contrarios(H, antes, luego, f, M, () => uid(n++)), D = Q.map((q) => ({ cambio: sella(q.que, (T += 1000)) as Cambio, repone: q.repone })); for (const d of D) expect(Api.CambioInstalacion.safeParse(d.cambio).error?.issues).toBeUndefined()
    const mio = aplica(luego, D, 'Ana', CAT); S.manda(D.map((d) => d.cambio)); expect(dice(mio)).toEqual(dice(S.lee())); expect(sinQuien(mio)).toEqual(sinQuien(conNombres(antes, M))); return { D, M }
  }
  const sinQuien = (r: R) => { const { servicio: _, ...d } = dice(r); return { ...d, piezas: d.piezas.map(({ anotado: _a, ...p }) => p), cables: d.cables.map(({ anotado: _a, ...p }) => p) } }
  it('lo del dibujo, por su nombre', () => { expect(vuelta([...CASA, { que: 'pieza', pieza: 'salida', datos: { amperios: 40 } }], [{ que: 'pieza', pieza: 'salida', datos: { amperios: 63 } }]).D[0]!.cambio.que).toBe('deshacer'); vuelta(CASA, [{ que: 'insertar', cable: 'salida>tablero-casa', nuevo: 'n', pieza: { id: 'p', clase: 'breaker', nombre: 'B' } }]); vuelta(CASA, [{ que: 'quitar', pieza: 'protector' }]); vuelta(CASA, [{ que: 'como', datos: { bypass: true } }]) })
  it('lo de la ficha, con otro que lo devuelve', () => { vuelta(CASA, [{ que: 'equipo', equipo: uid(2), datos: { cantidad: 20 } }]); vuelta(CASA, [equipo(7, BAT)]); vuelta(CASA, [string(103, 2)]); vuelta(CASA, [{ que: 'string', string: uid(101), datos: { enSerie: 4 } }]) })
  it('la fecha vuelve si se cambió o si el equipo se quitó; si no se tocó, no se manda', () => {
    const datos = (L: Que[]) => { const c = vuelta(CASA, L).D[0]!.cambio; return c.que === 'equipo' ? c.datos : null }
    expect(datos([{ que: 'equipo', equipo: uid(2), datos: { instalado: '2026-01-05' } }])).toMatchObject({ instalado: '2025-03-10' })
    expect(datos([{ que: 'equipo', equipo: uid(2), datos: { instalado: '2026-01-05' } }, { que: 'equipo', equipo: uid(2), datos: { cantidad: 20 } }])).toMatchObject({ instalado: '2025-03-10' })
    expect(datos([{ que: 'quitar_string', string: uid(101) }, { que: 'quitar_string', string: uid(102) }, { que: 'quitar_equipo', equipo: uid(2) }])).toMatchObject({ instalado: '2025-03-10', instaladoPor: 'Ana Demo' })
    expect(datos([{ que: 'equipo', equipo: uid(2), datos: { cantidad: 20 } }])).not.toHaveProperty('instalado')
  })
  it('lo que se quitó vuelve con otro nombre, y sus strings con él', () => {
    const { D, M } = vuelta(CASA, [{ que: 'quitar_string', string: uid(101) }, { que: 'quitar_string', string: uid(102) }, { que: 'quitar_equipo', equipo: uid(2) }]); expect(M.size).toBe(3); expect(D.map((d) => d.cambio.que)).toEqual(['equipo', 'string', 'string'])
    const s = D[1]!.cambio; expect(s.que === 'string' && s.datos).toMatchObject({ azimut: 180, inclinacion: 10, panelId: M.get(uid(2)) })
  })
})
it('los nombres crecen con la hora y son válidos', () => { const a = sella({ que: 'quitar', pieza: 'x' }, 5), b = sella({ que: 'quitar', pieza: 'x' }, 5); expect(a.id < b.id && a.cuando < b.cuando).toBe(true); expect(nombre(Date.now())).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/); expect(Api.CambioInstalacion.safeParse(a).success).toBe(true); void ({} as Pieza) })
