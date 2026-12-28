import { Funcion, tarjetaApagada } from '@electsun/contratos'
/** Casos al azar, con semilla: capas con basura, internas metidas a mano, ocultas, fijas y funciones apagadas. */
import { describe, expect, it } from 'vitest'
import {
  CATALOGO, compone, conserva, deInicio, ANTES, disponiblesDe, funde, poda, pon, quita, recoge, recorta, tarjetaDe, tipoDe, VISTAS_CLIENTE,
  type Cambios, type Forma, type Hay, type Papel, type Pedido, type Vista,
} from '../src/index.ts'

const VISTAS: Vista[] = [...VISTAS_CLIENTE, 'inicio-tecnico', 'inicio-admin', 'sistema-tecnico', 'sistema-admin']
function azar(semilla: number) {
  let a = semilla
  const n = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const si = (p = 0.5) => n() < p, uno = <T>(L: readonly T[]) => L[Math.floor(n() * L.length)]!
  const varios = <T>(L: readonly T[], max: number) => Array.from({ length: Math.floor(n() * max) }, () => uno(L))
  return { si, uno, varios }
}
type Azar = ReturnType<typeof azar>
const IDS = [...CATALOGO.filter((x) => !x.repetible).map((x) => x.id), 'grafica:a', 'grafica:b', 'no-existe', 'grafica', 'mes:2']
const G = { medidas: ['pv.potencia'], periodo: 'dia', forma: 'linea' } as const
function cambios(r: Azar, vista: Vista): Cambios {
  // Casi todo de esta vista, para que las reglas tengan con qué chocar.
  const de = IDS.filter((id) => tarjetaDe(id)?.vistas.includes(vista))
  const L = (max = 6) => (r.si(0.6) ? [...new Set(r.varios(r.si(0.8) && de.length ? de : IDS, max))] : undefined)
  const puestas = () => L()?.map((id) => ({ id, ...(id.startsWith('grafica') && r.si(0.9) && { config: { ...G, medidas: [...G.medidas] } }) }))
  return poda({
    puestas: puestas(), quitadas: L(), recogidas: L(4), abiertas: L(3), orden: { movil: r.si(0.4) ? L(20) : undefined, ancho: r.si(0.4) ? L(20)?.map((id) => ({ id, t: r.uno([0, 1, 2]) })) : undefined },
    en: r.si(0.2) ? { ancho: { puestas: puestas(), quitadas: L() }, movil: { quitadas: L() } } : undefined,
    fijas: r.si(0.3) ? L(3) : undefined, ocultas: r.si(0.3) ? L(3) : undefined, ofrecidas: r.si(0.3) ? L(4) : undefined, conocidas: r.si(0.4) ? L(10) : undefined,
  } as Cambios)
}
function pedido(semilla: number): Pedido & { r: Azar } {
  const r = azar(semilla), vista = r.uno(VISTAS)
  const hay: Hay = { dias: r.uno([0, 3, 345]), clima: r.si(), bateria: r.si(), calle: r.si(0.8), link: r.si(0.8), tarifa: r.si(), plan: r.si(), visita: r.si(), papeles: r.uno([0, 5]) }
  const papel: Papel = vista.endsWith('-cliente') ? 'cliente' : vista.endsWith('-admin') ? 'admin' : 'tecnico'
  const capa = () => (r.si(0.7) ? cambios(r, vista) : undefined)
  return { r, vista, forma: r.uno<Forma>(['movil', 'ancho']), papel, hay, capas: { plantilla: capa(), sistema: capa(), todos: capa(), mio: capa() }, ...(r.si(0.3) && { apagadas: [...new Set(r.varios(Funcion.options, 4))] }) }
}
const CASOS = Array.from({ length: 4000 }, (_, i) => i + 1)

describe('al azar', () => {
  it('nunca repite, al cliente no le sale una interna, lo imprescindible está y componer dos veces da lo mismo', () => {
    for (const s of CASOS) {
      const p = pedido(s), x = compone(p), L = x.cartas.map((q) => q.id)
      expect(new Set(L).size, `repetidas, semilla ${s}`).toBe(L.length)
      for (const q of x.cartas) {
        const t = tarjetaDe(q.id)
        expect(t?.vistas, `semilla ${s}: ${q.id}`).toContain(p.vista)
        if (p.papel === 'cliente') expect(t!.nivel, `semilla ${s}: ${q.id}`).not.toBe('interna')
        expect(tarjetaApagada(t!.id, p.apagadas ?? []), `semilla ${s}`).toBe(false)
      }
      if (p.papel === 'cliente') for (const id of x.libres) expect(CATALOGO.find((c) => c.id === id)!.nivel, `semilla ${s}`).not.toBe('interna')
      if (p.vista.startsWith('sistema-')) expect(L, `semilla ${s}`).toEqual(expect.arrayContaining(['diagrama', 'diagnostico']))
      expect(compone(p)).toEqual(x)
    }
  })

  it('lo que fijó la oficina no se va haga lo que haga cada quien', () => {
    let probadas = 0
    for (const s of CASOS) {
      const p = pedido(s), sin = compone({ ...p, capas: { plantilla: p.capas!.plantilla, sistema: p.capas!.sistema } })
      const con = compone(p).cartas.map((q) => q.id)
      for (const q of sin.cartas) if (q.fija) { probadas++; expect(con, `semilla ${s}`).toContain(q.id) }
    }
    expect(probadas).toBeGreaterThan(100)
  })

  it('con lo que el servidor le recorta al cliente sale lo mismo que con todo', () => {
    for (const s of CASOS) {
      const p = pedido(s)
      if (p.papel !== 'cliente') continue
      const c = p.capas!, D = disponiblesDe(p.vista, 'cliente', [c.plantilla, c.sistema]), corta = (x?: Cambios | null) => x && recorta(x, D)
      expect(compone({ ...p, disponibles: [...D], capas: { plantilla: corta(c.plantilla), sistema: corta(c.sistema), todos: corta(c.todos), mio: corta(c.mio) } }), `semilla ${s}`).toEqual(compone(p))
    }
  })

  it('repetir una capa no cambia nada, y una función apagada solo quita las suyas', () => {
    for (const s of CASOS.slice(0, 1500)) {
      const p = pedido(s), x = compone({ ...p, apagadas: [] })
      expect(compone({ ...p, apagadas: [], capas: { ...p.capas, sistema: undefined, plantilla: undefined, todos: p.capas!.mio, mio: p.capas!.mio } }).cartas.map((q) => q.id), `semilla ${s}`)
        .toEqual(compone({ ...p, apagadas: [], capas: { mio: p.capas!.mio } }).cartas.map((q) => q.id))
      expect(compone({ ...p, apagadas: Funcion.options }).cartas.map((q) => q.id), `semilla ${s}`).toEqual(x.cartas.filter((q) => !tarjetaApagada(q.tarjeta, Funcion.options)).map((q) => q.id))
    }
  })

  it('juntar lo de dos aparatos: sin cambios míos queda lo suyo, sin cambios suyos queda lo mío', () => {
    for (const s of CASOS.slice(0, 800)) {
      const r = azar(s), vista = r.uno(VISTAS), base = cambios(r, vista), otro = cambios(r, vista)
      const orden = (c: Cambios) => compone({ vista, forma: 'ancho', papel: 'admin', hay: pedido(s).hay, capas: { mio: c } }).cartas.map((q) => q.id).sort()
      expect(orden(funde(base, base, otro)), `semilla ${s}`).toEqual(orden(otro))
      expect(orden(funde(base, otro, base)), `semilla ${s}`).toEqual(orden(otro))
    }
  })

  it('dos aparatos hacen lo contrario con la misma tarjeta: manda mi gesto y no quedan órdenes que se contradigan', () => {
    let chocan = 0
    for (const s of CASOS) {
      const r = azar(s), DE = ['mes', 'dia', 'huella', 'grafica:a'], tocadas = new Map<string, Set<string>>()
      const gesto = (c: Cambios, mio?: boolean): Cambios => {
        const id = r.uno(DE), que = r.uno(['pon', 'quita', 'recoge', 'abre'] as const)
        if (mio) tocadas.set(id, (tocadas.get(id) ?? new Set()).add(que === 'pon' || que === 'quita' ? 'puesta' : 'recogida'))
        return que === 'pon' ? pon(c, id, id.startsWith('grafica') ? { ...G, medidas: [...G.medidas], periodo: r.uno(['dia', 'semana', 'mes'] as const) } : undefined) : que === 'quita' ? quita(c, id) : recoge(c, id, que === 'recoge')
      }
      const varios = (c: Cambios, mio?: boolean) => { for (let n = r.uno([1, 2, 3]); n--;) c = gesto(c, mio); return c }
      // Algo de lo de antes, que era de un solo aparato.
      const base = varios(r.si(0.3) ? { en: { ancho: { quitadas: ['mes'] }, movil: { puestas: [{ id: 'huella' }] } } } : {}), mio = varios(base, true), suyo = varios(base), F = funde(base, mio, suyo)
      const esta = (c: Cambios, id: string) => ({ puesta: `${!!c.puestas?.some((q) => q.id === id)} ${!!c.quitadas?.includes(id)}`, mide: c.puestas?.find((q) => q.id === id)?.config?.periodo, recogida: `${!!c.recogidas?.includes(id)} ${!!c.abiertas?.includes(id)}` })
      for (const id of DE) {
        expect(esta(F, id).puesta, `semilla ${s}: ${id}`).not.toBe('true true'); expect(esta(F, id).recogida, `semilla ${s}: ${id}`).not.toBe('true true')
        for (const q of tocadas.get(id) ?? []) {
          const [b, m, h, f] = [base, mio, suyo, F].map((c) => esta(c, id)[q as 'puesta'])
          if (q === 'puesta' && esta(mio, id).mide !== esta(base, id).mide) expect(esta(F, id), `semilla ${s}: ${id}`).toMatchObject({ puesta: m, mide: esta(mio, id).mide })
          if (m !== b) { expect(f, `semilla ${s}: ${id}, ${q}`).toBe(m); if (h !== b && h !== m) chocan++ }
        }
      }
      for (const f of ['movil', 'ancho'] as const) for (const id of DE) {
        if (mio.quitadas?.includes(id) && !base.quitadas?.includes(id)) expect(F.en?.[f]?.puestas?.map((q) => q.id) ?? [], `semilla ${s}`).not.toContain(id)
        if (mio.puestas?.some((q) => q.id === id) && !base.puestas?.some((q) => q.id === id)) expect(F.en?.[f]?.quitadas ?? [], `semilla ${s}`).not.toContain(id)
      }
    }
    expect(chocan).toBeGreaterThan(200)
  })

  it('guardar lo que se ve no pierde lo que se le oculta', () => {
    for (const s of CASOS.slice(0, 800)) {
      const r = azar(s), vista = r.uno(VISTAS_CLIENTE), habia = cambios(r, vista), D = disponiblesDe(vista, 'cliente')
      const visto = recorta(habia, D)
      if (!Object.keys(visto).length) continue
      const queda = conserva(visto, habia, D)
      for (const id of habia.quitadas ?? []) if (tarjetaDe(id)) expect(queda.quitadas ?? [], `semilla ${s}`).toContain(id)
      for (const id of habia.orden?.movil ?? []) expect(queda.orden?.movil, `semilla ${s}`).toContain(id)
      // Y lo que se ve no cambia.
      expect(recorta(queda, D), `semilla ${s}`).toEqual(visto)
    }
  })

  it('el inicio ordenado de antes sale exactamente igual', () => {
    for (const s of CASOS) {
      const r = azar(s), papel = r.uno<Papel>(['cliente', 'tecnico', 'admin']), vista = `inicio-${papel}` as Vista
      const hay: Hay = { dias: r.uno([0, 3, 345]), clima: r.si(), bateria: r.si(), calle: r.si(0.8), link: r.si(0.8), tarifa: r.si(), plan: r.si(), visita: r.si(), papeles: 5 }
      // Lo que esa pantalla podía enseñar ese día, en cualquier orden y sin algunas.
      const G = compone({ vista, forma: 'ancho', papel, hay }), puede = [...new Set([...G.cartas.map((q) => q.tarjeta), ...G.libres])].filter((id) => ANTES[papel].ancho.includes(id))
      const viejo = puede.map((id) => ({ id, k: r.si(), o: r.uno([1, 2, 3, 4, 5, 6, 7, 8]) })).filter((x) => x.k).sort((a, b) => a.o - b.o).map((x) => ({ id: x.id, t: r.uno([0, 1]) }))
      expect(compone({ vista, forma: 'ancho', papel, hay, capas: { todos: deInicio(papel, viejo) } }).cartas.map((q) => ({ id: q.id, t: q.t })), `semilla ${s} ${vista}`).toEqual(viejo)
    }
  })
  it('las ids del azar incluyen de todo', () => expect(IDS.map(tipoDe)).toContain('grafica'))
})
