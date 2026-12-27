/**
 * Una casa inventada de la que se sabe todo: lo que pasa de verdad por cada cable, y aparte lo que alguien anotó y lo que el inversor
 * lee. Está hecho sin usar nada de `src` salvo la plantilla, para que un error de allí no se repita aquí.
 */
import { insertar, plantilla, type Cable, type Instalacion, type Modelo, type Pieza, type Puerto, type Servicio, type Supuesto, type Valores } from '../src/index.ts'
import { cadena, DEYE, equipos, LXP, SOLIS, XTS } from './ayuda.ts'

export function azar(semilla: number) {
  let s = semilla >>> 0
  const r = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  return {
    r, si: (p = 0.5) => r() < p, entre: (a: number, b: number) => a + r() * (b - a), entero: (a: number, b: number) => a + Math.floor(r() * (b - a + 1)),
    uno: <T,>(L: readonly T[]): T => L[Math.floor(r() * L.length)]!,
  }
}
export type Azar = ReturnType<typeof azar>
export type Fases = number[]
export const total = (x: Fases): number => x.reduce((a, b) => a + b, 0)

export interface Mundo {
  modelo: Modelo
  /** De qué inversor es de verdad la pinza de la entrada, y a cuál llega cada string que en el dibujo está suelto. */
  dueno: string
  sueltos: Map<string, string>
  /** Paneles que nadie anotó, por inversor. */
  sinAnotar: Map<string, number>
  /** El que cuenta lo de todos, y si todos leen la batería entera en vez de lo suyo. */
  jefe: string | null
  bms: boolean
  /** Sin calle que ponga lo que falta, aquí lo que entra en un inversor no es lo que sale. */
  suelta: boolean
  /** Lo que se sabe: lo anotado y lo leído. */
  inst: Instalacion
  lecturas: Record<string, Valores>
  /** Lo que pasa, por cable, de `de` a `a`. */
  w: Map<string, Fases>
  a: Map<string, Fases>
  /** Voltaje de cada fase a neutro (o el de continua) y entre fases. */
  v: Map<string, { fn: Fases; ff: number }>
  dc: Set<string>
  /** Las suposiciones que en esta casa no se cumplen. */
  falsas: Set<Supuesto>
  puesto: boolean
  /** El bypass no lleva enclavamiento: puesto, la casa toma de los dos lados. */
  juntos: boolean
  toma: string | null
  /** Lo que gasta todo lo que hay, también lo que nadie anotó. */
  gasta: number
  fases: 2 | 3
  polos: Map<string, 1 | 2 | 3>
  pinza: 'inversor' | 'entrada' | 'no'
  /** Cargas que nadie anotó, y en qué pieza cuelgan. */
  ocultas: { en: string; w: Fases }[]
  /** Las piezas en fila desde el medidor, donde puede colgar algo que nadie sabe. */
  fila: string[]
}

const PASO = ['breaker', 'fusible', 'pinza', 'seccionador']
/** Si de ese tablero cuelga «lo demás de la casa», aunque lleve algo en medio: entonces no hay nada sin anotar. */
export function tieneResto(i: Instalacion, tablero: string): boolean {
  const C = i.cables.filter((c) => c.puerto !== 'datos' && !['protector', 'tierra'].includes(i.piezas.find((p) => p.id === c.a)!.clase)), P = (id: string) => i.piezas.find((p) => p.id === id)!
  const sigue = (c: Cable): boolean => { const x = P(c.a), S = C.filter((y) => y.de === c.a); return !!x.resto || (PASO.includes(x.clase) && C.filter((y) => y.a === c.a).length === 1 && S.length === 1 && sigue(S[0]!)) }
  return C.filter((c) => c.de === tablero).some(sigue)
}
const nodo = (P: Map<string, Pieza>, p: string, c: Cable) => (['inversor', 'seccionador'].includes(P.get(p)!.clase) ? `${p}|${c.puerto ?? ''}` : p)
const suma = (a: Fases, b: Fases, s = 1): Fases => a.map((x, k) => x + s * (b[k] ?? 0))

export function mundo(z: Azar): Mundo {
  // ── Cómo es la casa ──
  const tipo = z.uno(['hibrido', 'hibrido', 'hibrido', 'inyeccion', 'aislado'] as const), real = z.uno<Servicio>([
    { voltaje: '120/240', fases: 1, amperios: 200, medicionNeta: true }, { voltaje: '120/240', fases: 1, amperios: 200, medicionNeta: false },
    { voltaje: '120/208', fases: 3, amperios: 200, medicionNeta: true }, { voltaje: '277/480', fases: 3, amperios: 400, medicionNeta: true }, { voltaje: '120/208', fases: 1, amperios: 100, medicionNeta: true }])
  const pinza = tipo === 'inyeccion' ? z.uno(['entrada', 'no'] as const) : z.uno(['inversor', 'inversor', 'entrada'] as const), inversores = z.si(0.25) ? z.uno([2, 2, 2, 3, 3, 4, 5, 8, 13, 20]) : 1, varios = inversores > 1
  /** Como los guarda la ficha: uno por fila. Alguna vez, de antes, varios iguales en una. */
  const enUna = z.si(0.1), idDe = (k: number) => (varios && !enUna ? `inv-${k + 1}` : 'inv'), suDueno = z.entero(0, inversores - 1)
  const catalogo = tipo === 'inyeccion' ? SOLIS : z.uno([DEYE, XTS, LXP]), modelo: Modelo = {
    tipo, casa: z.si(0.3) ? 'respaldo' : 'toda', generador: z.si(0.7) ? null : z.uno(['inversor', 'red', 'transferencia'] as const), bypass: z.si(0.35), monitoreo: z.si(0.95),
    pinza: z.si(0.5) ? pinza : null, servicio: z.si(0.12) ? null : { ...real, amperios: z.si() ? real.amperios : null },
    equipos: equipos(catalogo, tipo === 'inyeccion' ? 0 : z.entero(0, 3), inversores).flatMap((e) => (e.id === 'inv' && varios && !enUna ? Array.from({ length: inversores }, (_, k) => ({ ...e, id: idDe(k), cantidad: 1 })) : [e])),
    strings: Array.from({ length: z.entero(0, varios ? Math.min(30, inversores * 3) : 5) }, (_, k) => ({ ...cadena(k + 1, z.entero(1, 3), z.entero(6, 12)), ...(varios && { inversorId: z.si(0.9) ? idDe(z.entero(0, inversores - 1)) : null }) })),
    ...(varios && { pinzaDe: z.si(0.7) ? idDe(suDueno) : null }),
  }
  let inst = plantilla(modelo)
  const I = inst.piezas.filter((p) => p.clase === 'inversor').map((p) => p.id), dueno = I[suDueno]!
  // A cuál llegan de verdad los que en el dibujo no llegan a ninguno.
  const sueltos = new Map(modelo.strings.filter((s) => varios && !inst.cables.some((c) => c.de === `fusible:${s.id}`)).map((s) => [`string:${s.id}`, `${z.uno(I)}|pv.${s.mppt}`]))
  const conSuyos = new Set([...inst.cables.filter((c) => c.puerto?.startsWith('pv.')).map((c) => c.a), ...[...sueltos.values()].map((u) => u.split('|')[0]!)])
  const sinAnotar = new Map(varios && z.si(0.2) ? I.filter((i) => !conSuyos.has(i)).slice(0, 2).map((i) => [i, z.uno([0, z.entre(100, 5000)])]) : [])
  const bms = varios && z.si(0.25), sinSigno = varios && z.si(0.35), soc = varios && (bms || z.si(0.6)) ? z.entero(20, 99) : null
  const P = () => new Map(inst.piezas.map((p) => [p.id, p])), cambia = (id: string, x: Partial<Pieza>) => { inst = { ...inst, piezas: inst.piezas.map((p) => (p.id === id ? { ...p, ...x } : p)) } }
  const fases = real.fases === 3 ? 3 : 2, polos = new Map<string, 1 | 2 | 3>()

  // ── Lo que alguien fue cambiando ──
  for (let k = z.entero(0, 3); k > 0; k--) {
    const t = z.uno(inst.piezas.filter((p) => p.clase === 'tablero' && ['tablero', 'tablero-casa'].includes(p.id)))
    if (!t) break
    const n = z.uno([1, 2, fases] as const), directa = z.si(0.2)
    const nuevas: Pieza[] = [{ id: `carga-${k}`, clase: 'carga', nombre: `Carga ${k}`, motor: z.uno([true, false, null]) }], cables: Cable[] = [{ id: `a-${k}`, de: directa ? t.id : `b-${k}`, a: `carga-${k}` }]
    if (!directa) { nuevas.push({ id: `b-${k}`, clase: 'breaker', nombre: `Breaker ${k}`, polos: z.si(0.6) ? n : null }); cables.push({ id: `c-${k}`, de: t.id, a: `b-${k}` }) }
    inst = { ...inst, piezas: [...inst.piezas, ...nuevas], cables: [...inst.cables, ...cables] }
    for (const c of cables) polos.set(c.id, n)
  }
  // Un tablero del que se quitó «la casa»: hay cosas que nadie anotó.
  if (z.si(0.12)) { const q = inst.piezas.find((p) => p.resto); if (q) inst = { ...inst, piezas: inst.piezas.filter((p) => p !== q), cables: inst.cables.filter((c) => c.a !== q.id) } }
  for (let k = z.entero(0, 2); k > 0; k--) {
    const c = z.uno(inst.cables.filter((x) => x.puerto !== 'datos' && !['protector', 'tierra'].includes(P().get(x.a)!.clase) && !polos.has(x.id)))
    inst = insertar(inst, c.id, { id: `medio-${k}`, clase: 'breaker', nombre: `En medio ${k}` }, `medio-${k}>`)
  }
  // Lo que hay en fila detrás del medidor: ahí puede colgar algo que nadie sabe.
  const fila = ['medidor']
  for (let p = 'medidor'; ;) { const C = inst.cables.filter((c) => c.de === p && !['protector', 'tierra'].includes(P().get(c.a)!.clase)); const q = C.length === 1 ? P().get(C[0]!.a)! : null; if (!q || !PASO.includes(q.clase)) break; fila.push(q.id); p = q.id }
  const cuelga = P().has('medidor') && z.si(0.25)
  if (P().has('medidor')) cambia('medidor', { directo: z.si(0.4) ? !cuelga : null, registros: null })
  for (const p of inst.piezas) if (p.clase === 'inversor') cambia(p.id, pinza === 'no' && z.si() ? { sinPinza: true } : { sinPinza: false })

  // ── De dónde toma ──
  const puesto = P().has('bypass') && z.si(0.35), juntos = puesto && z.si(0.4), toma = P().has('transferencia') ? z.uno(inst.cables.filter((c) => c.a === 'transferencia')).de : null
  if (P().has('bypass')) cambia('bypass', { puesto: z.si() ? puesto : null })
  if (toma) cambia('transferencia', { posicion: z.si() ? toma : null })

  // ── La corriente de verdad ──
  const M = P(), C = inst.cables.filter((c) => c.puerto !== 'datos' && !['protector', 'tierra', 'monitoreo'].some((x) => [M.get(c.de)!.clase, M.get(c.a)!.clase].includes(x as Pieza['clase'])))
  const u = (p: string, c: Cable) => nodo(M, p, c), en = new Map<string, Cable[]>()
  for (const c of C) for (const x of [u(c.de, c), u(c.a, c)]) en.set(x, [...(en.get(x) ?? []), c])
  const muertos = new Set<string>()
  for (const p of inst.piezas) {
    if (p.clase === 'bypass') for (const c of C.filter((x) => x.a === p.id)) if (!juntos && desde(c.de).has('inversor') === puesto) muertos.add(c.id)
    if (p.clase === 'transferencia') for (const c of C.filter((x) => x.a === p.id)) if (c.de !== toma) muertos.add(c.id)
  }
  /** Las clases que hay yendo contra la corriente desde esa pieza. */
  function desde(p: string, visto = new Set<string>()): Set<string> { const r = new Set<string>([M.get(p)!.clase]); visto.add(p); if (r.has('inversor') || r.has('calle')) return r; for (const c of C) if (c.a === p && !visto.has(c.de)) for (const x of desde(c.de, visto)) r.add(x); return r }

  // Trozos unidos sin pasar por ningún inversor, con las llaves como están.
  const trozo = new Map<string, number>()
  C.forEach((c, k) => {
    if (trozo.has(c.id)) return
    const cola = [c]; trozo.set(c.id, k)
    for (let x = cola.pop(); x; x = cola.pop()) for (const p of [x.de, x.a]) {
      const elige = ['bypass', 'transferencia'].includes(M.get(p)!.clase)
      if (elige && muertos.has(x.id)) continue
      for (const y of en.get(u(p, x))!) if (!trozo.has(y.id) && !(elige && muertos.has(y.id))) { trozo.set(y.id, k); cola.push(y) }
    }
  })
  const delTrozo = (k: number) => { const L = C.filter((c) => trozo.get(c.id) === k); return { clases: new Set(L.flatMap((c) => [M.get(c.de)!.clase, M.get(c.a)!.clase])), puertos: new Set(L.flatMap((c) => [c.de, c.a].filter((p) => M.get(p)!.clase === 'inversor').map((p) => `${p}|${c.puerto}`))) } }
  const dc = new Set(C.filter((c) => { const t = delTrozo(trozo.get(c.id)!); return t.clases.has('panel') || t.clases.has('bateria') || [...t.puertos].some((x) => /\|(pv\.|bateria)/.test(x)) }).map((c) => c.id))

  const apagon = P().has('calle') && z.si(0.12), pareja = z.si(0.35), nominalFn = real.voltaje === '277/480' ? 277 : 120, iguales = z.si(0.5)
  const vRed = Array.from({ length: fases }, () => nominalFn * (iguales ? 1.01 : z.entre(0.95, 1.05))), misma = z.si(), vSale = misma && !apagon ? vRed : Array.from({ length: fases }, () => nominalFn * (iguales ? 0.99 : z.entre(0.95, 1.05)))
  const entreFases = (V: Fases) => (real.voltaje === '120/240' ? total(V) : (total(V) / V.length) * Math.sqrt(3))
  const v = new Map<string, { fn: Fases; ff: number }>()
  const vPv = new Map<string, number>(), vBat = z.entre(48, 55)
  for (const c of C) {
    const k = trozo.get(c.id)!, t = delTrozo(k)
    if (dc.has(c.id)) {
      const pv = [...t.puertos].find((x) => x.includes('|pv.')), V = pv ? vPv.get(pv.split('|')[1]!) ?? vPv.set(pv.split('|')[1]!, z.entre(180, 420)).get(pv.split('|')[1]!)! : t.clases.has('panel') ? vPv.set(`suelto${k}`, vPv.get(`suelto${k}`) ?? 300).get(`suelto${k}`)! : vBat
      v.set(c.id, { fn: [V], ff: V }); continue
    }
    const V = t.clases.has('calle') ? (apagon ? vRed.map(() => 0) : vRed) : [...t.puertos].some((x) => x.endsWith('|respaldo')) ? vSale : t.clases.has('generador') ? vRed : vRed.map(() => 0)
    v.set(c.id, { fn: V, ff: entreFases(V) })
  }

  const N = (c: Cable) => (dc.has(c.id) ? 1 : fases), iny = new Map<string, Fases>(), w = new Map<string, Fases>(), ocultas: Mundo['ocultas'] = []
  /** Repartido con los mismos amperios en cada fase, o al azar. Un circuito de uno o de dos polos solo usa las suyas. */
  const reparte = (W: number, V: Fases, n: number = fases): Fases => {
    const F = pareja && n === fases ? V.map(() => 1) : n === fases ? V.map(() => z.entre(0.3, 1)) : V.map((_, k) => +(k < n)), giro = n === fases ? 0 : z.entero(0, fases - 1), Q = V.map((x, k) => x * F[(k + giro) % fases]!)
    return total(Q) ? Q.map((x) => (W * x) / total(Q)) : V.map(() => 0)
  }
  const vivo = (c: Cable) => v.get(c.id)!.ff > 0
  for (const p of inst.piezas) if (p.clase === 'carga') { const c = C.find((x) => x.a === p.id)!; iny.set(p.id, reparte(vivo(c) ? -z.uno([0, z.entre(20, 400), z.entre(400, 9000)]) : 0, v.get(c.id)!.fn, polos.get(c.id) ?? fases)) }
  const cuelgaEn = (p: string) => { const c = C.find((x) => x.a === p || x.de === p)!; if (!vivo(c)) return; const x = reparte(-z.entre(100, 5000), v.get(c.id)!.fn); ocultas.push({ en: p, w: x.map((y) => -y) }); iny.set(p, x) }
  if (cuelga) cuelgaEn(z.uno(fila.filter((p) => M.get(p)!.clase !== 'pinza')))
  for (const p of inst.piezas) if (p.clase === 'tablero' && !p.completo && !tieneResto(inst, p.id) && z.si(0.8)) cuelgaEn(p.id)
  const reparto = z.si(0.4)
  const cadaBateria = z.entre(-2500, 2500)
  // De noche y cargando la batería, el inversor toma de la calle: ahí se nota el que no da el signo.
  const carga = sinSigno && z.si(0.5)
  for (const p of inst.piezas) if (p.clase === 'panel') iny.set(p.id, [carga ? 0 : z.uno([0, z.entre(50, 5500)])]); else if (p.clase === 'bateria') iny.set(p.id, [reparto ? (carga ? -Math.abs(cadaBateria) : cadaBateria) : carga ? z.entre(-3000, -300) : z.entre(-3000, 3000)])
  for (const c of C) if (muertos.has(c.id)) w.set(c.id, Array(N(c)).fill(0))
  // Lo que la calle, el generador y los bornes del inversor pongan sale de la cuenta.
  const puertos = [...en.keys()].filter((x) => M.get(x.split('|')[0]!)!.clase === 'inversor'), libres = new Set([...puertos, 'calle', 'generador', ...[...sueltos.keys()].map((s) => [...C.filter((c) => c.de === s).map((c) => c.a)].map((p) => { for (let q = p; ;) { const c = C.find((y) => y.de === q); if (!c) return q; q = c.a } })).flat()])
  if (puertos.some((x) => x.endsWith('|generador'))) { iny.set('generador', reparte(z.uno([0, z.entre(500, 6000)]), vRed)); libres.delete('generador') }
  const sinDibujar = (i: string) => (sinAnotar.get(i) ?? 0) + [...sueltos].filter(([, u]) => u.startsWith(`${i}|`)).reduce((s, [p]) => s + total(iny.get(p)!), 0)
  const entra = (x: string) => en.get(x)!.reduce<Fases | null>((s, c) => { const f = w.get(c.id); return !s || !f ? null : suma(s, f, u(c.a, c) === x ? 1 : -1) }, Array(N(en.get(x)![0]!)).fill(0))
  const elimina = () => {
    for (let otra = true; otra;) {
      otra = false
      for (const [x, L] of en) {
        const falta = L.filter((c) => !w.has(c.id))
        if (libres.has(x) || falta.length !== 1) continue
        const c = falta[0]!, s = L.filter((y) => y !== c).reduce((s, y) => suma(s, w.get(y.id)!, u(y.a, y) === x ? 1 : -1), iny.get(x) ?? Array(N(c)).fill(0))
        w.set(c.id, u(c.a, c) === x ? s.map((y) => -y || 0) : s.map((y) => y || 0)); otra = true
      }
    }
  }
  elimina()
  if (juntos) { const sale = w.get(C.find((c) => c.de === 'bypass')!.id)!, parte = z.entre(0, 0.9); w.set(C.find((c) => c.a === 'bypass' && desde(c.de).has('inversor'))!.id, sale.map((x) => x * parte)); elimina() }
  // Varios inversores en paralelo: cada uno pone una parte.
  for (const x of puertos.filter((y) => y.endsWith('|respaldo') || (inversores > 1 && y.endsWith('|bateria')))) if (!entra(x)) {
    const c = en.get(x)![0]!, otra = u(c.a, c) === x ? c.de : c.a, demanda = en.get(otra)!.filter((y) => w.has(y.id)).reduce((s, y) => suma(s, w.get(y.id)!, y.de === otra ? 1 : -1), Array(N(c)).fill(0) as Fases)
    const parte = z.entre(0.2, 0.8); w.set(c.id, demanda.map((y) => (y * parte) * (x.endsWith('|bateria') ? -1 : 1) || 0)); elimina()
  }
  for (const x of puertos.filter((y) => y.endsWith('|red'))) if (!entra(x)) {
    const id = x.split('|')[0]!, de = (q: string) => { const y = `${id}|${q}`; return en.has(y) ? total(entra(y) ?? [0]) : 0 }, c = en.get(x)![0]!
    const dcW = [...puertos].filter((y) => y.startsWith(`${id}|pv.`)).reduce((s, y) => s + total(entra(y) ?? [0]), 0) + de('bateria') + sinDibujar(id)
    const toma = vivo(c) ? -de('respaldo') - (de('generador') + dcW) * 0.95 : 0, F = reparte(toma, v.get(c.id)!.fn)
    w.set(c.id, u(c.a, c) === x ? F : F.map((y) => -y || 0)); elimina()
  }
  for (const c of C) if (!w.has(c.id)) throw new Error(`mundo: no se sabe ${c.id}`)
  for (const [x, L] of en) if (!libres.has(x) && Math.abs(total(entra(x)!) + total(iny.get(x) ?? [0])) > 1e-6) throw new Error(`mundo: no cuadra ${x} (${L.map((c) => c.id)})`)

  const fp = z.si(0.35) ? 1 : z.entre(0.7, 0.98), a = new Map(C.map((c) => {
    const f = w.get(c.id)!, V = v.get(c.id)!, n = polos.get(c.id)
    // Entre dos fases de tres, los amperios son los de esos vatios entre esas dos.
    if (n === 2 && real.voltaje !== '120/240') { const I = total(f) ? Math.abs(total(f)) / V.ff / fp : 0; return [c.id, f.map((x) => (x ? I : 0))] as const }
    return [c.id, f.map((x, k) => (V.fn[k] ? Math.abs(x) / V.fn[k]! / (dc.has(c.id) ? 1 : fp) : 0))] as const
  }))

  // ── Lo que se lee ──
  const pvDe = (i: string) => puertos.filter((y) => y.startsWith(`${i}|pv.`)).reduce((s, y) => s + total(entra(y)!), 0) + sinDibujar(i), porBorne = (x: string) => puertos.filter((y) => y.endsWith(`|${x}`)).reduce((s, y) => s + total(entra(y)!), 0)
  // En paralelo, el principal puede contar lo de todos. Solo si se nota: con poco sol en los demás no hay forma de saberlo.
  const jefe = varios && z.si(0.2) ? I.find((i) => I.reduce((s, x) => s + pvDe(x), 0) > pvDe(i) * 1.25 + 200) ?? null : null
  const FIJAS = (id: string, k: string) => k === 'crudo.inversor.rectificada' || ((sinAnotar.has(id) || id === jefe) && k.startsWith('pv.')) || (id === jefe && /^(inversor|respaldo)\.potencia$/.test(k)) || (bms && k === 'bateria.potencia')
  const lecturas: Record<string, Valores> = {}, completa = z.si(0.35), llega = () => completa || z.si(0.85), signo = z.si() ? 1 : -1, formaRed = z.uno(['fn', 'ff', 'fases', 'fases y ff'] as const), formaSale = z.uno(['fn', 'ff', 'fases', 'cero', 'nada'] as const), ceroConLuz = z.si(0.3)
  const enTension = (o: Record<string, number>, base: string, V: { fn: Fases; ff: number }, forma: string) => {
    if (forma === 'cero') { o[`${base}tension`] = 0; return }
    if (forma === 'fn') o[`${base}tension`] = V.fn[0]!
    if (forma.includes('ff')) o[`${base}tension`] = V.ff
    if (forma.includes('fases')) V.fn.forEach((x, k) => { o[`${base}${k + 1}.tension`] = x })
  }
  const otros = z.uno(['callan', 'repiten', 'suyo'] as const), todosLeen = z.si(0.5)
  const loQueVe = (id: string): { red: Fases | null } => {
    const x = `${id}|red`, k = I.indexOf(id) + 1
    if (pinza === 'no') return { red: null }
    // La pinza anotada mide su cable, esté donde esté. Sin anotar: el borne del inversor o, en la entrada, el que sale del medidor.
    const anotada = pinza === 'entrada' ? C.find((y) => M.get(y.a)!.clase === 'pinza') : C.find((y) => y.a === (varios ? `pinza:${k}` : 'pinza'))
    if (pinza === 'inversor' || tipo === 'aislado') return { red: anotada ? w.get(anotada.id)! : en.has(x) ? entra(x) : null }
    // En la entrada la lleva uno. Los demás callan, repiten lo que dice él, o dan lo que entra por su borne.
    const laDeEl = w.get((anotada ?? C.find((y) => y.de === 'medidor')!).id)!
    return { red: id === dueno || otros === 'repiten' ? laDeEl : otros === 'suyo' && en.has(x) ? entra(x) : null }
  }
  if (z.si(0.97)) for (const p of inst.piezas) if (p.clase === 'inversor') {
    if (varios && !todosLeen && !bms && !sinAnotar.has(p.id) && p.id !== jefe && z.si(0.3)) { if (z.si()) lecturas[p.id] = {}; continue }
    const o: Record<string, number> = {}, puerto = (x: string) => (en.has(`${p.id}|${x}`) ? entra(`${p.id}|${x}`) : null)
    for (const x of puertos.filter((y) => y.startsWith(`${p.id}|`)).map((y) => y.split('|')[1]! as Puerto)) if (x.startsWith('pv.') || x === 'bateria') {
      const W = bms && x === 'bateria' ? porBorne('bateria') : total(puerto(x)!), V = v.get(en.get(`${p.id}|${x}`)![0]!.id)!.ff
      Object.assign(o, { [`${x}.potencia`]: W, [`${x}.tension`]: V, [`${x}.corriente`]: W / V })
    }
    for (const [s, u] of sueltos) if (u.startsWith(`${p.id}|`)) { const x = u.split('|')[1]!, W = total(iny.get(s)!), V = o[`${x}.tension`] ?? 300; Object.assign(o, { [`${x}.potencia`]: (o[`${x}.potencia`] ?? 0) + W, [`${x}.tension`]: V, [`${x}.corriente`]: ((o[`${x}.potencia`] ?? 0) + W) / V }) }
    if (sinAnotar.has(p.id)) { const W = sinAnotar.get(p.id)!; Object.assign(o, { 'pv.1.potencia': W, 'pv.1.tension': 300, 'pv.1.corriente': W / 300 }) }
    if (soc !== null && puerto('bateria')) o['bateria.soc'] = soc
    if (p.id === jefe) o['pv.potencia'] = I.reduce((s, i) => s + pvDe(i), 0)
    else if (varios && z.si(0.3)) o['pv.potencia'] = Object.entries(o).reduce((s, [k, x]) => (/^pv\.\d+\.potencia$/.test(k) ? s + x : s), 0)
    // Una línea que da 0 A aunque lleve vatios: algunos equipos lo hacen.
    const muda = z.si(0.2) ? z.entero(0, fases - 1) : -1
    const { red } = loQueVe(p.id), porRed = puerto('red'), sale = puerto('respaldo')?.map((x) => -x || 0) ?? null, genera = puerto('generador')
    if (red) { o['red.potencia'] = total(red); if (z.si(0.4)) red.forEach((x, k) => { o[`crudo.red.${k + 1}.potencia`] = signo * x }) }
    if (porRed && z.si(0.3)) a.get(en.get(`${p.id}|red`)![0]!.id)!.forEach((x, k) => { o[`crudo.red.${k + 1}.corriente`] = k === muda ? 0 : x })
    if (porRed) enTension(o, 'red.', v.get(en.get(`${p.id}|red`)![0]!.id)!, formaRed)
    if (genera) { o['generador.potencia'] = total(genera); enTension(o, 'generador.', v.get(en.get(`${p.id}|generador`)![0]!.id)!, 'ff') }
    o['inversor.potencia'] = total(sale ?? [0]) - total(porRed ?? [0])
    if (sale) {
      const conLuz = !!porRed && v.get(en.get(`${p.id}|red`)![0]!.id)!.ff > 0, carga = red && porRed ? suma(suma(red, porRed, -1), sale) : sale
      if (red || !porRed || pinza !== 'entrada') { o['carga.potencia'] = total(carga); if (z.si(0.4)) carga.forEach((x, k) => { o[`crudo.carga.${k + 1}.potencia`] = signo * x }) }
      o['respaldo.potencia'] = conLuz && ceroConLuz ? 0 : total(sale)
      if (z.si(0.4) && !(conLuz && ceroConLuz)) sale.forEach((x, k) => { o[`crudo.respaldo.${k + 1}.potencia`] = signo * x; o[`crudo.respaldo.${k + 1}.corriente`] = k === muda ? 0 : a.get(en.get(`${p.id}|respaldo`)![0]!.id)![k]! })
      enTension(o, 'respaldo.', v.get(en.get(`${p.id}|respaldo`)![0]!.id)!, formaSale === 'cero' && !conLuz ? 'ff' : formaSale)
    } else if (red && porRed) { o['carga.potencia'] = total(red) - total(porRed) }
    if (p.id === jefe) { o['inversor.potencia'] = -porBorne('respaldo') - porBorne('red'); if (o['respaldo.potencia']) o['respaldo.potencia'] = -porBorne('respaldo') }
    if (sinSigno) { const W = o['inversor.potencia']; o['inversor.potencia'] = Math.max(0, W); o['crudo.inversor.rectificada'] = Math.max(0, -W) }
    lecturas[p.id] = Object.fromEntries(Object.entries(o).filter(([k]) => llega() || FIJAS(p.id, k)))
  }
  // Aparatos propios: un medidor de energía en un breaker, un monitor en la batería…
  if (z.si(0.35)) for (let k = z.entero(1, 3); k > 0; k--) {
    const p = z.uno(inst.piezas.filter((x) => !['inversor', 'monitoreo', 'tierra', 'protector', 'bypass', 'transferencia'].includes(x.clase))), L = C.filter((c) => c.a === p.id), c = L.length === 1 ? L[0]! : !L.length && C.filter((x) => x.de === p.id).length === 1 ? C.find((x) => x.de === p.id)! : null
    if (!c || lecturas[p.id]) continue
    const o: Record<string, number> = {}, f = w.get(c.id)!, I = a.get(c.id)!, V = v.get(c.id)!, n = dc.has(c.id) ? 0 : polos.get(c.id) ?? fases
    if (z.si(0.7)) o['potencia'] = total(f)
    if (z.si(0.6)) { if (n > 1 && z.si()) f.forEach((_, j) => { o[`${j + 1}.corriente`] = I[j]! }); else o['corriente'] = n ? Math.max(...I) : total(f) / V.ff }
    if (n === fases && z.si(0.3)) f.forEach((x, j) => { o[`${j + 1}.potencia`] = x })
    if (z.si(0.4)) { if (!n) o['tension'] = V.ff; else if (n === 1) { const j = f.findIndex((x) => x); if (j >= 0) o['tension'] = V.fn[j]! } else o['tension'] = V.ff }
    if (Object.keys(o).length) lecturas[p.id] = o
  }

  // Muchos no miden los amperios: dividen los vatios entre el voltaje. Y algunos dan aparte la potencia aparente, casi siempre de hace un momento.
  // Con su propio azar: así las casas de siempre siguen siendo las mismas.
  const y = azar(Math.floor(vBat * 1e8))
  const otrosMotores = y.si(0.3)
  if (y.si(0.6)) for (const i of I) if (lecturas[i]) {
    const o = lecturas[i] as Record<string, number>, divide = y.si(0.7), conVA = y.si(0.7), hace = y.uno([0, y.entero(1, 360)])
    for (const x of ['red', 'respaldo']) for (const c of (en.get(`${i}|${x}`) ?? []).slice(0, 1)) for (let k = 0; k < fases; k++) {
      const q = `crudo.${x}.${k + 1}.`, W = Math.abs(w.get(c.id)![k]!), V = v.get(c.id)!.fn[k]!, VA = a.get(c.id)![k]! * V, signoW = Math.sign(o[`${q}potencia`] ?? 1) || 1
      if (divide && V && o[`${q}corriente`]) o[`${q}corriente`] = W / V
      if (!conVA || x === 'red' || o[`${q}potencia`] === undefined) continue
      const como = y.uno(['bien', 'bien', 'bien', 'sin saber de cuándo', 'de otra carga', 'de hace mucho'] as const), W0 = Math.max(0, W + (hace ? y.entre(-45, 45) : 0)), Q = Math.sqrt(Math.max(0, VA ** 2 - W ** 2)) + (otrosMotores && hace ? y.entre(50, 900) : 0)
      const pon = (va: number, w0: number | null, s: number) => Object.assign(o, { [`${q}potenciaAparente`]: va }, w0 !== null && { [`${q}aparente.potencia`]: w0 * signoW, [`${q}aparente.haceS`]: s })
      if (como === 'bien') pon(Math.hypot(W0, Q), W0, hace); else if (como === 'sin saber de cuándo') pon(VA * 3 + 500, null, 0)
      else if (como === 'de otra carga') pon((W * 1.3 + 900) * 1.3, W * 1.3 + 900, hace); else pon(W * 3 + 500, W, 361 + hace)
    }
  }

  // ── Lo que alguien anotó de cada pieza ──
  for (const p of inst.piezas) {
    if (['breaker', 'fusible', 'tablero', 'medidor', 'transferencia'].includes(p.clase) && z.si(0.4)) cambia(p.id, { amperios: z.uno([15, 20, 40, 60, 100, 200]), cuantos: z.si(0.1) ? 2 : null, al100: z.si(0.1) })
    const c = C.find((x) => x.a === p.id)
    if (p.clase === 'breaker' && c && !dc.has(c.id) && !polos.has(c.id) && z.si(0.4)) cambia(p.id, { polos: fases })
  }
  inst = { ...inst, cables: inst.cables.map((c) => (z.si(0.3) ? { ...c, calibre: z.uno(['10 AWG', '6 AWG', '2/0 AWG', '3/0 AWG', '250 kcmil']), material: z.uno(['cobre', 'aluminio'] as const), va: z.uno(['tubo', 'aire', null] as const), largoM: z.si(0.6) ? z.entero(2, 60) : null } : c)) }

  // ── Qué suposiciones no se cumplen ──
  const falsas = new Set<Supuesto>(), pon = (s: Supuesto, si: boolean) => { if (si) falsas.add(s) }
  // Lo que va entre dos fases de tres pide en cada una más amperios que sus vatios, como un motor.
  pon('factor_potencia', fp < 1 || (real.voltaje !== '120/240' && [...polos.values()].includes(2))); pon('reparto_fases', !pareja || C.some((c) => !dc.has(c.id) && polos.get(c.id) && polos.get(c.id) !== fases) || inst.piezas.some((p) => p.clase === 'inversor') && !pareja)
  pon('vatios_de_amperios', falsas.has('factor_potencia') || falsas.has('reparto_fases'))
  pon('baterias_iguales', !reparto); pon('servicio_120_240', real.voltaje !== '120/240'); pon('fases_iguales', !iguales || apagon); pon('salida_como_calle', vSale !== vRed || puesto)
  pon('transferencia_en_calle', toma !== null && desde(toma).has('generador')); pon('bypass_sin_poner', puesto); pon('como_se_anoto', false); pon('entrada_sola', sueltos.size > 0); pon('misma_bateria', !bms); pon('solo_sus_paneles', jefe !== null); pon('sin_perdidas', true); pon('nada_antes', cuelga)
  pon('potencia_aparente', false); pon('aparente_de_antes', otrosMotores)
  pon('pinza_en_entrada', pinza !== 'entrada'); pon('pinza_en_inversor', pinza !== 'inversor')
  const gasta = -total([...iny].filter(([p]) => M.get(p)?.clase === 'carga' || ocultas.some((o) => o.en === p)).map(([, x]) => total(x)))
  return { modelo, dueno, sueltos, sinAnotar, jefe, bms, suelta: tipo === 'aislado' || apagon || puertos.some((x) => x.endsWith('|red') && !vivo(en.get(x)![0]!)), inst, lecturas, w, a, v, dc, falsas, puesto, juntos, toma, gasta, fases, polos, pinza, ocultas, fila: P().has('medidor') ? fila : [] }
}
