/**
 * Lo que se pinta en cada tarjeta y en cada cable. Puro: la instalación y lo leído adentro; cifras, colores y avisos afuera.
 * Una cifra por pieza, la del lente elegido. Lo que no se sabe va nulo, con su porqué; nunca en cero.
 */
import type { Ahora, Clase, Id, Instalacion, Pieza, Porque, Supuesto, Valor } from './motor.ts'
import { dondeEsta, type Esquema, type Grupo, type Hilo } from './grupos.ts'
import { MUCHOS } from './orden.ts'
import { num, roza, type Van } from '../datos/modelo.ts'
import { deCuantos } from '../ui/van.ts'
import { limites } from './motor.ts'
import type { Falta } from './motor.ts'
import { FLOJO, NADA, type Nota } from '../datos/plantas.ts'
import { suyosDe } from './planta.ts'

export type Lente = 'kw' | 'v' | 'a' | 'c'
export interface Cifra { v: number | null; dec: number; u: string; /** De la red: lo que no llega a 0.1 kW no es un cero. */ roza?: boolean; /** Hubo que suponer algo. */ aprox?: boolean; supone?: Supuesto[]; porque?: Porque; /** En vez de un número: «Sin luz», «En línea». */ texto?: string; /** Lo que aguanta, cuando no hay nada que lea. */ tope?: boolean; mal?: boolean; /** Lo que suman los que se leen, cuando falta alguno: «4 de 5». */ van?: string }
export interface Fila extends Cifra { id: Id; n: number; /** Cómo se le llama: «3», o «2.3» en una planta. */ nom: string; paneles: number; /** Voltios, amperios y vatios, para cuando se mira de cerca. */ todo?: Cifra[]; /** Contra sus iguales. Solo cuando hay bastantes para comparar. */ nota?: Nota; f?: number | null }
/** Un inversor con sus strings, en un sistema de varios. */
export interface Parte { id: Id; k: number; nombre: string; cifra: Cifra; /** No se está leyendo. */ sin: boolean; /** Cuántos strings suyos no van bien. */ mal: number; filas: Fila[] }
interface PinturaT { nombre: string; cifra: Cifra | null; /** Lo que va junto al nombre: el 51 % de la batería. */ junto?: string; flecha?: 'sube' | 'baja'; filas?: Fila[]; /** Inversor por inversor, si se sabe qué string es de cuál. */ partes?: Parte[]; /** Sin sol: los ceros de los strings no se repiten. */ noche?: boolean; mal?: boolean; falta?: boolean; /** No está puesto: se enseña dónde iría. */ noEsta?: boolean; /** Lo que el inversor dice que está haciendo. */ modo?: string }
export interface PinturaH { kw: number | null; color: 'sol' | 'bateria' | 'calle' | 'nada'; alReves: boolean; cortado?: boolean; /** Con tensión y abierto en el inversor. */ abierto?: boolean; calla?: boolean; falta?: boolean; noEsta?: boolean; /** Nadie ha dicho que esa protección esté: la pone la plantilla. */ duda?: boolean; /** Parte de lo que aguanta la pieza más cargada. */ uso: number | null; mal?: boolean; clase: Clase | null; cuantas: number; /** Lo que pasa por él, en la lente elegida. */ cifra: Cifra | null; /** Con qué cable y qué breaker. */ conductor?: string }
export interface Pintura { t: Record<Id, PinturaT>; h: Record<Id, PinturaH> }
/** Lo que se sabe del sistema y no pasa por un cable. */
export interface Aparte { soc: number | null; tempInversor: number | null; tempBateria: number | null; sinLuz: boolean; /** Hay luz en la calle y el inversor está suelto de ella: lo que marca. */ suelto?: { v: number | null; hz: number | null } | null; parado: boolean; /** Lo que el equipo dice de sí mismo. */ modo?: string | null; /** Nombres de los strings que no dan. */ caidos: Id[]; link: { enLinea: boolean; hace: string } | null; /** Lo que debería marcar el medidor. */ marca: Valor | null; /** kW que dicen dar los inversores, por si no se puede sacar de sus cables. */ dan: number | null; /** Otra hora, con varios inversores, sin lo de cada uno. */ pasado?: boolean; /** Con varios inversores, lo que dicen dar los paneles de cada uno, en kW. Manda donde sus strings no salen todos. */ totales?: Record<Id, number>; /** Con varios inversores, lo de toda la planta: a una hora pasada no se guarda aquí lo de cada uno. En kW. */ planta?: Record<'panel' | 'inversor' | 'calle' | 'carga', { v: number | null; van?: Van | null }> | null }

const CORTO: Record<string, string> = { 'Tablero de respaldo': 'Respaldo', 'Tablero principal': 'Principal', 'Resto del consumo': 'Lo demás', 'Lo de respaldo': 'Consumo', 'Red eléctrica': 'Red', Monitoreo: 'Link' }
export const nombreDe = (g: Grupo) => { const n = g.piezas.length, p = g.piezas[0]!; return g.clase === 'panel' ? (n > 1 ? `${n} strings` : p.nombre) : g.clase === 'inversor' ? (n > 1 ? `${n} inversores` : 'Inversor') : g.clase === 'bateria' ? (n > 1 ? `${n} baterías` : 'Batería') : n > 1 ? `${n} ${p.nombre.toLowerCase()}` : CORTO[p.nombre] ?? p.nombre }
/** Que el inversor y el medidor cuenten igual no hace dudosa la potencia que entra: solo la cifra del contador. */
const dudas = (S?: Supuesto[]) => (S ?? []).filter((x) => x !== 'cuentan_igual')
/** Unos amperios que son un mínimo llevan «≈» y su porqué: con motores pasa algo más. */
const minimo = (v: Valor | undefined, menos?: true): Valor | undefined => (menos && v && v.valor !== null && !v.supone?.includes('factor_potencia') ? { ...v, supone: [...(v.supone ?? []), 'factor_potencia'] } : v)
/** El número escrito. */
export const escrita = (c: Cifra) => (c.roza && roza(c.v) ? `<${num(0.1)}` : num(c.v, c.dec))
/** Falta algún inversor: lo que suman los demás, siempre con cuántos son. */
const faltaUno = (v: Valor | undefined, k = 1) => (v && v.valor === null && v.van ? { v: v.van.valor * k, van: deCuantos({ v: 0, ...v.van })!, porque: undefined } : {})
const de = (v: Valor | undefined, u: string, dec: number, k = 1): Cifra => (!v || v.valor === null ? { v: null, dec, u, porque: v?.porque, ...(k !== 1 && faltaUno(v, k)) } : { v: v.valor * k, dec, u, aprox: dudas(v.supone).length > 0, supone: dudas(v.supone) })
const suma = (X: Cifra[]): Cifra => (X.length === 1 || !X.length ? X[0] ?? { v: null, dec: 1, u: '' } : X.some((x) => x.v === null) ? { ...X[0]!, v: null, texto: X.every((x) => x.texto === X[0]!.texto) ? X[0]!.texto : undefined } : { ...X[0]!, v: X.reduce((a, x) => a + x.v!, 0), aprox: X.some((x) => x.aprox), supone: [...new Set(X.flatMap((x) => x.supone ?? []))], van: X.find((x) => x.van)?.van })
/** Lo que dan los que se leen. El que falta no es un cero: se dice cuántos van en la cuenta. */
const leidos = (X: Cifra[]): Cifra => { const L = X.filter((x) => x.v !== null); return !L.length || L.length === X.length ? suma(X) : { ...suma(L), van: `${L.length} de ${X.length}` } }
/** Entre todas las baterías ya no se supone que se reparten igual. */
const entera = (c: Cifra): Cifra => { const S = (c.supone ?? []).filter((x) => x !== 'baterias_iguales'); return { ...c, supone: S, aprox: S.length > 0 } }
const LENTE = { kw: ['potencia', 'kW', 0.001], v: ['tension', 'V', 1], a: ['corriente', 'A', 1] } as const

export function pinta(inst: Instalacion, e: Esquema, a: Ahora, x: Aparte, l: Lente, F: Falta[] = []): Pintura {
  const T: Pintura['t'] = {}, H: Pintura['h'] = {}, faltan = new Set(F.map((f) => (f.donde === 'servicio' ? 'calle' : dondeEsta(e, f.donde))).filter((q) => q !== null)), lee = !!x.link, tope = lee ? {} : limites(inst)
  const dec = (v: number | null, c: Lente) => (c === 'kw' ? (Math.abs(v ?? 0) >= 100 ? 0 : 1) : c === 'v' ? (Math.abs(v ?? 200) < 100 ? 1 : 0) : Math.abs(v ?? 0) >= 100 ? 0 : 1)
  const cifra = (p: Pieza): Cifra => { if (l === 'c') return { v: null, dec: 0, u: '°C' }; const [k, u, f] = LENTE[l], q = a.piezas[p.id], c = de(minimo(q?.[k], l === 'a' ? q?.alMenos : undefined), u, 1, f); return { ...c, v: c.v === null ? null : Math.abs(c.v), dec: dec(c.v, l) } }
  const deTope = (g: Grupo): Cifra | null => { const q = { kw: 'potencia', v: 'voltaje', a: 'corriente', c: '' }[l], X = g.piezas.map((p) => (tope[p.id] ?? []).find((z) => z.que === q)); if (!q || !X.length || X.some((z) => !z)) return null; const v = (l === 'v' ? X[0]!.valor : X.reduce((s, z) => s + z!.valor, 0)) * (l === 'kw' ? 0.001 : 1); return { v, dec: dec(v, l), u: LENTE[l as 'kw'][1], tope: true } }
  const flujo = (h: Hilo): Valor | null => { const g = e.grupos.find((q) => q.id === h.de)!, C = h.cables.filter((c) => g.piezas.some((p) => p.id === c.de)); const V = C.map((c) => a.cables[c.id]?.potencia); return V.length && (['panel', 'inversor'].includes(g.clase) ? V.some((v) => v && v.valor !== null) : V.every((v) => v && v.valor !== null)) ? { valor: V.reduce((s, v) => s + (v?.valor ?? 0), 0), tipo: 'calculado' } : null }

  /** Lo que pasa por un cable. Los que van en paralelo se suman; la tensión es la misma en todos. */
  const pasa = (h: Hilo): Cifra => { const [k, u, f] = LENTE[l as 'kw'], g = e.grupos.find((q) => q.id === h.de)!, C = h.cables.filter((c) => g.piezas.some((p) => p.id === c.de)).map((c) => de(minimo(a.cables[c.id]?.[k], l === 'a' ? a.cables[c.id]?.alMenos : undefined), u, 1, f)), c = l === 'v' ? C.find((q) => q.v !== null) ?? C[0]! : g.clase === 'bateria' ? entera(suma(C)) : g.clase === 'inversor' ? leidos(C) : suma(C), v = c.v === null ? null : Math.abs(c.v); return { ...c, u, v, dec: dec(v, l) } }

  /** De los strings que nadie ha dicho a qué inversor llegan no se sabe cuánto da cada uno, pero sí el total: lo suma cada inversor. */
  const total = (): Cifra => { const v = a.planta?.paneles; if (!v) return { v: null, dec: 1, u: 'kW' }; if (v.valor !== null) return { ...de(v, 'kW', 1, 0.001), dec: dec(v.valor / 1000, 'kw') }; return v.van ? { v: v.van.valor / 1000, dec: dec(v.van.valor / 1000, 'kw'), u: 'kW', van: `${v.van.leidos} de ${v.van.de}` } : { v: null, dec: 1, u: 'kW', porque: v.porque } }
  const suyos = suyosDe(inst), sinSaber = !suyos && !!a.planta, varios = (suyos?.length ?? 0) > 1, invs = inst.piezas.filter((p) => p.clase === 'inversor'), techo = inst.piezas.filter((p) => p.clase === 'panel'), serie = new Map(inst.strings.map((s) => [s.id, s.enSerie]))
  /** Lo normal ahora, en vatios por panel: la mitad da más y la mitad da menos. */
  const porPanel = new Map(techo.map((p) => [p.id, lee && typeof a.piezas[p.id]?.potencia.valor === 'number' ? Math.abs(a.piezas[p.id]!.potencia.valor!) / Math.max(1, serie.get(p.string ?? '') ?? 1) : null])), orden = [...porPanel.values()].filter((v): v is number => v !== null).sort((q, z) => q - z), medio = orden.length ? orden[orden.length >> 1]! : 0, noche = lee && orden.length > 0 && medio < 20
  /** Dos strings en la misma entrada se leen juntos, y a una hora pasada tardan en llegar: sumando los que salen faltaría casi la mitad. */
  const porSuInversor = (): Cifra | null => { const L = invs.flatMap((p) => x.totales?.[p.id] ?? []), v = L.reduce((s, q) => s + q, 0); return L.length ? { v, dec: dec(v, 'kw'), u: 'kW', ...(L.length < invs.length && { van: `${L.length} de ${invs.length}` }) } : null }
  const notaDe = (p: Pieza): { nota?: Nota; f?: number | null } => { if (!lee || x.pasado || techo.length < 5) return {}; const v = porPanel.get(p.id) ?? null; if (v === null) return { nota: 'sin', f: null }; if (noche) return { nota: 'bien', f: null }; const f = v / medio; return { f, nota: f < NADA ? 'nada' : f < FLOJO ? 'bajo' : 'bien' } }

  const nomDe = (p: Pieza, i: number) => inst.strings.find((s) => s.id === p.string)?.nombre.match(/[\d.]+$/)?.[0] ?? String(i + 1)
  for (const g of e.grupos) {
    if (g.union) continue
    const p = g.piezas[0]!, t: PinturaT = { nombre: nombreDe(g), cifra: null, falta: faltan.has(g.id) }, bruto = a.piezas[p.id]?.potencia.valor ?? (lee && g.clase === 'calle' && x.planta ? (x.planta.calle.v ?? 0) * 1000 : 0)
    if (l === 'c') { const v = !lee ? null : g.clase === 'inversor' ? x.tempInversor : g.clase === 'bateria' ? x.tempBateria : null; if (g.clase === 'inversor' || g.clase === 'bateria') t.cifra = { v, dec: 0, u: '°C' } }
    else if (g.clase === 'inversor') {
      // Lo que sale de él hacia la casa o hacia la calle: es su trabajo, lo mismo que dice su ficha.
      if (x.parado) t.cifra = { v: null, dec: 0, u: '', texto: 'Parado', mal: true }
      else { const s = salida(inst, a, g, l); t.cifra = !lee ? deTope(g) : s.v === null && g.piezas.length > 1 && l === 'kw' && g.piezas.some((q) => salida(inst, a, { ...g, piezas: [q] }, l).v !== null) ? losQueDan(g.piezas.map((q) => salida(inst, a, { ...g, piezas: [q] }, l))) : s.v === null && l === 'kw' && x.dan !== null ? { v: x.dan, dec: dec(x.dan, l), u: 'kW' } : s }
    }
    else if (!lee && g.clase !== 'monitoreo' && g.clase !== 'bypass') t.cifra = deTope(g)
    else if (g.clase === 'panel' && sinSaber && l === 'kw') t.cifra = total()
    else if (g.clase === 'panel' && l === 'kw' && !x.pasado && g.piezas.length === techo.length && g.piezas.some((q) => cifra(q).v === null) && porSuInversor()) t.cifra = porSuInversor()
    else if (g.clase === 'panel') t.cifra = l === 'v' ? { ...(g.piezas.map(cifra).find((c) => c.v !== null) ?? cifra(p)), dec: 0 } : leidos(g.piezas.map(cifra))
    else if (g.clase === 'bateria') t.cifra = l === 'v' ? cifra(p) : entera(suma(g.piezas.map(cifra)))
    else if (g.clase === 'medidor' && l === 'kw') t.cifra = x.marca ? { ...de(x.marca, 'kWh', 0), ...(x.marca.valor !== null && { aprox: true, supone: x.marca.supone }) } : { v: null, dec: 0, u: 'kWh', porque: 'falta_lectura' }
    else if (g.clase === 'monitoreo') t.cifra = null
    else if (g.clase === 'generador' && lee && bruto === 0) t.cifra = { v: null, dec: 0, u: '', texto: 'Parado' }
    else if (g.clase === 'carga') t.cifra = l === 'v' ? cifra(p) : suma(g.piezas.map(cifra))
    else if (g.clase !== 'bypass') t.cifra = cifra(p)

    // Con un inversor callado no hay suma: se dice de cuántos se sabe.
    const todos = l !== 'kw' || !lee || t.cifra?.v !== null || (g.clase !== 'panel' && g.clase !== 'bateria') || g.piezas.length < inst.piezas.filter((q) => q.clase === g.clase).length ? undefined : a.planta?.[g.clase === 'panel' ? 'paneles' : 'bateria']
    if (todos) Object.assign(t.cifra!, faltaUno(todos, 0.001))
    // Lo que no sale pieza por pieza, de la planta entera.
    const de1 = lee && l === 'kw' && x.planta && t.cifra?.v === null && !t.cifra.texto && (g.clase === 'panel' || g.clase === 'inversor' || g.clase === 'calle' || (g.clase === 'carga' && inst.piezas.filter((q) => q.clase === 'carga').length === g.piezas.length)) ? x.planta[g.clase] : null
    if (de1 && de1.v !== null) t.cifra = { v: Math.abs(de1.v), dec: 1, u: 'kW', ...(de1.van && { van: deCuantos(de1.van)! }) }
    else if (de1?.van) t.cifra!.texto = deCuantos(de1.van)!
    // Lo que pasa por un tablero no se sabe si no se sabe lo que gasta la casa.
    if (g.clase === 'tablero' && lee && l === 'kw' && t.cifra?.v === null && !t.cifra.texto && x.planta?.carga.v === null && x.planta.carga.van) t.cifra.texto = deCuantos(x.planta.carga.van)!
    if (t.cifra && l === 'kw' && t.cifra.u === 'kW' && t.cifra.v !== null) t.cifra.dec = dec(t.cifra.v, l)

    if (g.clase === 'panel') t.filas = g.piezas.map((q, i): Fila => { const n = notaDe(q), mal = x.caidos.includes(q.string ?? '') || n.nota === 'nada'; return { ...n, ...(l === 'c' ? { v: null, dec: 0, u: '' } : lee ? cifra(q) : deTope({ ...g, piezas: [q] }) ?? { v: null, dec: 1, u: '' }), id: q.id, n: i + 1, nom: nomDe(q, i), paneles: inst.strings.find((s) => s.id === q.string)?.enSerie ?? 0, mal, ...(lee && { todo: (['v', 'a', 'kw'] as const).map((k) => { const c = de(a.piezas[q.id]?.[LENTE[k][0]], LENTE[k][1], 1, LENTE[k][2]), v = c.v === null ? null : Math.abs(c.v); return { ...c, v, dec: dec(v, k) } }) }) } })
    if (g.clase === 'panel' && t.filas!.some((f) => f.mal)) { t.mal = true; if (g.piezas.length > 1) t.junto = t.filas!.filter((f) => f.mal).length > 1 ? `${t.filas!.filter((f) => f.mal).length} no dan` : '1 no da' }
    // Sin sol, el cero de los paneles ya lo dice: el inversor no lo repite.
    if (g.clase === 'inversor' && noche && l === 'kw' && t.cifra?.v !== null && Math.abs(t.cifra?.v ?? 1) < 0.05) t.cifra = null
    if (g.clase === 'panel') { t.noche = noche; if (t.cifra?.van && varios && !x.totales) { const L = suyos!.filter((q) => q.strings.some((s) => porPanel.get(s) !== null)).length; t.cifra.van = L < suyos!.length ? `${L} de ${suyos!.length}` : t.cifra.van } }
    if (g.clase === 'inversor' && varios) t.partes = suyos!.map((q): Parte => { const filas = q.strings.map((id, i): Fila => { const s = techo.find((z) => z.id === id)!, n = notaDe(s), c = l === 'c' ? { v: null, dec: 0, u: '' } : lee ? cifra(s) : { v: null, dec: 1, u: '' }; return { ...c, ...n, id, n: i + 1, nom: nomDe(s, i), paneles: serie.get(s.string ?? '') ?? 0, mal: x.caidos.includes(s.string ?? '') || n.nota === 'nada' } }), C = filas.map((z): Cifra => ({ v: z.v, dec: z.dec, u: z.u })), vacio = !filas.some((z) => porPanel.get(z.id) !== null), solo = l === 'kw' && !x.pasado && C.some((c) => c.v === null) ? x.totales?.[q.inv] : undefined, sin = lee && !x.pasado && vacio && x.totales?.[q.inv] === undefined; return { id: q.inv, k: q.k, nombre: `Inversor ${q.k + 1}`, sin, mal: filas.filter((z) => z.mal || z.nota === 'bajo').length, filas, cifra: l === 'v' ? C.find((c) => c.v !== null) ?? { v: null, dec: 0, u: 'V' } : solo !== undefined ? { v: solo, dec: Math.abs(solo) >= 100 ? 0 : 1, u: 'kW' } : { ...suma(C), dec: Math.abs(suma(C).v ?? 0) >= 100 ? 0 : 1 } } })
    if (g.clase === 'bateria' && lee && x.soc !== null) { t.junto = `${Math.round(x.soc)} %`; if (Math.abs(bruto) > 40) t.flecha = bruto < 0 ? 'sube' : 'baja' }
    if (g.clase === 'calle' && lee && l !== 'c') { if (x.sinLuz) { t.cifra = { v: null, dec: 0, u: '', texto: 'Sin red', mal: true }; t.mal = true } else if (x.suelto) { if (l === 'kw') t.cifra = { v: x.suelto.v, dec: 0, u: 'V' }; t.nombre = 'Red'; t.junto = x.suelto.hz === null ? undefined : `${Math.round(x.suelto.hz)} Hz` } else if (l === 'kw' && t.cifra && roza(t.cifra.v)) t.cifra = { ...t.cifra, roza: true }; else if (Math.abs(bruto) > 40 && l === 'kw') t.nombre = bruto < 0 ? 'Exporta' : 'Importa' }
    if (g.clase === 'monitoreo') t.cifra = x.link ? { v: null, dec: 0, u: '', texto: x.link.enLinea ? 'En línea' : `hace ${x.link.hace}`, mal: !x.link.enLinea } : { v: null, dec: 0, u: '', texto: 'Conectar' }
    if (g.clase === 'monitoreo' && !x.link) t.noEsta = true
    if (g.clase === 'bypass') t.cifra = { v: null, dec: 0, u: '', texto: p.puesto === true ? 'Puesto' : p.puesto === false ? 'Sin poner' : undefined, mal: p.puesto === true }
    if (g.clase === 'inversor' && x.parado) t.mal = true
    if (g.clase === 'inversor' && lee && x.modo) t.modo = x.modo
    T[g.id] = t
  }

  const w = (id: Id) => a.piezas[id]?.potencia.valor ?? 0, tipoDe = (id: Id) => e.grupos.find((g) => g.id === id)!.clase, pv = e.grupos.find((g) => g.clase === 'panel')?.piezas.reduce((s, p) => s + w(p.id), 0) ?? 0, bat = e.grupos.find((g) => g.clase === 'bateria')?.piezas.reduce((s, p) => s + w(p.id), 0) ?? 0, calle = w('calle')
  /** Lo que alimenta la casa ahora: manda lo que más pone. */
  const fuente = bat > Math.max(pv, calle, 0) ? 'bateria' : calle > Math.max(pv, 0) ? 'calle' : 'sol'
  const deCalle = new Set<Id>(); { const cola = e.grupos.filter((g) => g.clase === 'calle' || g.clase === 'generador').map((g) => g.id); for (let q = cola.pop(); q; q = cola.pop()) { deCalle.add(q); for (const h of e.hilos) if (h.de === q && !deCalle.has(h.a) && tipoDe(h.a) !== 'inversor' && (tipoDe(h.a) !== 'bypass' || inst.piezas.some((p) => p.id === h.a && p.puesto))) cola.push(h.a) } }
  for (const h of e.hilos) {
    const d0 = tipoDe(h.de), v: Valor | null = !lee ? null : d0 === 'panel' && sinSaber ? (total().v === null ? null : { valor: total().v! * 1000, tipo: 'calculado' }) : flujo(h), kw = v === null || v.valor === null ? null : v.valor / 1000, d = tipoDe(h.de), S = h.pasa.filter((g) => !g.union), U = [...S.flatMap((g) => g.piezas), ...h.cables].map((q) => (a.piezas[q.id] ?? a.cables[q.id])?.uso.valor).filter((q): q is number => typeof q === 'number'), uso = U.length ? Math.max(...U) : null
    const datos = d === 'monitoreo', color = datos ? 'nada' : d === 'panel' ? 'sol' : d === 'bateria' ? 'bateria' : (kw ?? 0) < 0 ? 'sol' : deCalle.has(h.de) && !(d === 'tablero' && tipoDe(h.a) === 'carga' && fuente !== 'calle' && !(lee && calle > 0.05 * 1000)) ? 'calle' : d === 'inversor' && tipoDe(h.a) === 'tablero' && deCalle.has(h.a) ? 'sol' : fuente
    const M: Clase[] = ['breaker', 'fusible', 'seccionador', 'pinza'], clase = S.length ? M.find((c) => S.some((g) => g.clase === c)) ?? S[0]!.clase : h.ramas[0]?.clase ?? null
    const cable = h.cables.find((c) => c.calibre), amp = S.find((q) => q.clase === 'breaker')?.piezas[0]?.amperios
    H[h.id] = { cifra: datos || l === 'c' || !lee ? null : pasa(h), conductor: [cable && `${(cable.porPolo ?? 1) > 1 ? `${cable.porPolo} × ` : ''}${cable.calibre}`, amp && `${amp} A`].filter(Boolean).join(', ') || undefined, kw: datos ? null : kw, color, alReves: (kw ?? 0) < 0, uso, clase, cuantas: S.length + h.ramas.length, falta: faltan.has(h.id), ...(datos && !x.link && { noEsta: true }), duda: S.length + h.ramas.length > 0 && [...S.flatMap((g) => g.piezas), ...h.ramas].every((p) => !p.anotado && !p.amperios), mal: uso !== null && uso > 1, ...(x.sinLuz && lee && ['calle', 'medidor'].includes(d) && { cortado: true }), ...(x.suelto && lee && (d === 'inversor' || tipoDe(h.a) === 'inversor') && deCalle.has(d === 'inversor' ? h.a : h.de) && { abierto: true }), ...(datos && x.link && !x.link.enLinea && { calla: true }) }
  }
  return { t: T, h: H }
}
/** Varios inversores con alguno callado: lo que sacan los demás. */
const losQueDan = (X: Cifra[]): Cifra => { const S = X.filter((x) => x.v !== null); return { ...suma(S), porque: undefined, van: `${S.length} de ${X.length}` } }
/** Lo que sale de los inversores en alterna. */
function salida(inst: Instalacion, a: Ahora, g: Grupo, l: Lente): Cifra {
  const [k, u, f] = LENTE[l as 'kw'], C = inst.cables.filter((c) => g.piezas.some((p) => p.id === c.de || p.id === c.a) && (c.puerto === 'respaldo' || c.puerto === 'red'))
  if (l === 'v') { const V = C.map((c) => a.cables[c.id]?.tension).filter((v) => v && v.valor !== null && v.valor > 50); return de(V.find((v) => v!.valor !== null && v!.tipo !== 'estimado') ?? V[0], u, 0, f) }
  // Con signo: lo que va hacia fuera suma y lo que entra de la calle resta.
  const V = C.map((c) => { const v = de(a.cables[c.id]?.[k], u, 1, f), W = a.cables[c.id]?.potencia.valor ?? 0; return { ...v, v: v.v === null ? null : (l === 'a' ? Math.abs(v.v) * Math.sign(W || 1) : v.v) * (g.piezas.some((p) => p.id === c.de) ? 1 : -1) } }), s = leidos(V)
  return { ...s, u, v: s.v === null ? null : Math.max(0, s.v), dec: Math.abs(s.v ?? 0) >= 100 ? 0 : 1 }
}

/** Lo que los strings tienen en común y no hace falta repetir en cada uno: de noche, el cero de todos; y a cuántos les falta la lectura. */
export function juntaStrings(filas: readonly Fila[], l: Lente, todos?: Cifra | null): { dice: Cifra[]; calla: (q: Fila) => boolean } {
  const V = filas.filter((q) => !q.mal && q.u && !q.tope), con = V.filter((q) => q.v !== null), sin = V.filter((q) => q.v === null).length, cero = (q: Fila) => q.v !== null && +q.v.toFixed(q.dec) === 0, nada = con.length > 1 && con.every(cero), dice: Cifra[] = []
  if (nada) dice.push({ v: 0, dec: con[0]!.dec, u: con[0]!.u })
  // Con muchos, cada uno no lleva su cifra: va la de todos, si se han leído todos. Las tensiones no se suman.
  else if (filas.length > MUCHOS && l !== 'v' && l !== 'c' && con.length === filas.length) { const v = con.reduce((s, q) => s + q.v!, 0); dice.push({ v, dec: v >= 100 ? 0 : 1, u: con[0]!.u, aprox: con.some((q) => q.aprox) }) }
  if (sin > 1) dice.push({ v: null, dec: 0, u: '', texto: sin === filas.length ? 'Sin lectura' : `${sin} sin lectura` })
  // Falta algún inversor, o de cada string no se guardó nada: vale lo de todos.
  if (l === 'kw' && todos && todos.v !== null && (todos.van || (sin > 1 && !con.length))) dice.splice(0, 9, todos)
  return { dice, /** El que no da se ve siempre. */ calla: (q) => !q.mal && ((nada && cero(q)) || (sin > 1 && q.v === null)) }
}
