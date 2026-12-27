import { sistemaDe, type Item } from './flota.ts'
import { num, sol } from './modelo.ts'
import { bateriaDeFicha } from '../fuentes/real/adaptar/sistema.ts'
import { entradasDeSistema, fichaDe } from './sistemas.ts'

/**
 * Cortar antes de tocar. Todo lo que decide si un borne se puede tocar está en este archivo, y casi todo es tabla:
 * lo que corrija un técnico de Electsun se cambia aquí arriba y en ningún otro sitio.
 * Mientras `REVISADO` sea nulo, al compilar entra `src/cerrado/corte.ts` en su lugar: ninguna de estas tablas viaja en lo publicado.
 * Es una propuesta con fuentes (`docs/investigacion/corte-seguro.md`). Mientras `REVISADO` sea nulo, no es un procedimiento de la empresa.
 */
export const REVISADO: { quien: string; cuando: string } | null = null

// ── Las tablas ──
/** Un sitio es lo que queda detrás de su breaker: `dc`, la entrada de paneles del inversor. En los aislados, `calle` es el generador, que puede arrancar solo. */
export type SitioId = 'calle' | 'salida' | 'dc' | 'bat'
const SITIOS_TODOS: SitioId[] = ['calle', 'salida', 'dc', 'bat']
/** Cómo se apaga y se enciende un inversor. No es igual en todas las marcas: cada manual, su fila. */
export interface Maniobra {
  modelo: RegExp; fuente: string
  /** Lo que se hace antes de abrir el primer breaker. */
  previos?: Previo[]
  apaga: SitioId[]; enciende: SitioId[]
  /** Minutos con todo abierto antes de medir y tocar. Si el manual y la etiqueta no dicen lo mismo, el número más largo y el corte más completo. */
  min: number
}
export interface Previo { id: string; texto: string; porque: string }
/** Lo general, para lo que no tiene manual leído: el orden de Luxpower, que apaga primero lo que lleva carga. La espera no se supone: se pide mirar la etiqueta. */
const GENERAL: Pick<Maniobra, 'apaga' | 'enciende'> = { apaga: ['calle', 'salida', 'dc', 'bat'], enciende: ['bat', 'dc', 'salida', 'calle'] }
export const MANIOBRAS: Maniobra[] = [
  { modelo: /^LXP-LB-US 12K$/, fuente: 'Manual LXP-LB-US 12K, 4.4 y 5.4', ...GENERAL, min: 5 },
  // El de Deye pide cortar por separado alterna y continua, sin decir más del orden.
  { modelo: /^SUN-(7\.6|8|10|12)K-SG02LP1/, fuente: 'Manual SUN-7.6-12K-SG02LP1, página 3', ...GENERAL, min: 5 },
  // La etiqueta de un XTS-8K pide 5 minutos y deja la batería puesta; su manual, 15 y abrirla. Vale el manual.
  // Ese manual no nombra el breaker de salida: aquí se abre detrás de la red y se cierra el último. Que lo diga el técnico.
  { modelo: /^XTS (8|10|12)K/, fuente: 'Manual XTS-8K/10K/12K, 6.1 a 6.3', previos: [{ id: 'app', texto: 'Apagarlo desde su app', porque: 'Si no, al quitar la red sigue dando corriente a la casa' }], apaga: ['calle', 'salida', 'dc', 'bat'], enciende: ['bat', 'calle', 'dc', 'salida'], min: 15 },
]
interface Sitio { corte: string; /** El equipo donde está su breaker. */ eq: string; nombre: string; /** «Hay 52 V en…». */ en: string; /** Dónde van las puntas del multímetro. */ puntas: string; /** Alterna o continua: en la escala equivocada, un cable vivo marca cero. */ u: 'CA' | 'CC'; /** Depende de lo que el inversor guarda por dentro: hay que esperar. */ espera: boolean }
const SITIOS: Record<SitioId, Sitio> = {
  calle: { corte: 'Breaker de la calle', eq: 'medidor', nombre: 'La calle', en: 'el breaker de la calle', puntas: 'Breaker de la calle, lado de la casa', u: 'CA', espera: false },
  salida: { corte: 'Breaker de salida', eq: 'tablero', nombre: 'La salida', en: 'el breaker de salida', puntas: 'Breaker de salida, los dos lados', u: 'CA', espera: true },
  dc: { corte: 'Seccionador DC', eq: 'inversor', nombre: 'La entrada de paneles', en: 'la entrada de paneles', puntas: 'Entrada de paneles del inversor', u: 'CC', espera: true },
  bat: { corte: 'Breaker de la batería', eq: 'bateria', nombre: 'La batería', en: 'los bornes de la batería', puntas: 'Bornes de la batería, después de su breaker', u: 'CC', espera: true },
}
const GENERADOR: Partial<Sitio> = { corte: 'Breaker del generador', eq: 'inversor', nombre: 'El generador', en: 'el breaker del generador', puntas: 'Breaker del generador, lado del inversor' }
/** Qué sitios toca cada campo. `inversor`: se abre su tapa y quedan todos sus bornes a la vista. `todo`: se pasa la llave por cada borne del sistema. Al servidor le falta decirlo: sería un `sitios` en el propio campo. */
const TOCA: Record<string, SitioId[] | 'inversor' | 'todo'> = { terminales_ok: ['calle', 'salida'], bornes_ok: ['bat'], reapriete_hecho: 'todo', bornes_calle: ['calle'], protector: ['calle'], rs485: 'inversor', apriete: ['bat'], fusible_3: ['dc'], mc4_3: ['dc'] }
/** Antes de separar un conector de paneles o abrir un portafusibles: que por ese string no pase corriente. Es lo único para lo que se mide. Su cable sigue con tensión. */
const SEPARA: Record<string, number> = { fusible_3: 2, mc4_3: 2 }
/** Medidas que solo existen con tensión: nunca van «con el corte hecho». */
export const EN_VIVO = new Set(['string_voc', 'string_aislamiento', 'voc_3'])
/** Qué lectura se da por cero. Provisional: lo dice el técnico que lo revise. */
export const CERO = { V: 1, A: 0.1 }
/** Lo que se confirma antes de abrir nada. */
export const ANTES: [id: string, texto: string, dibujo: 'guantes'][] = [['guantes', 'Guantes puestos', 'guantes']]

// ── Lo que sale de ellas para un sistema ──
/** Un aparato que se abre y se bloquea. */
export interface Corte { id: string; nombre: string; eq: string }
/** Dónde se mide: un sitio, en voltios, o un string, en amperios. */
export type Donde = SitioId | `s${number}`
export interface PlanCorte { /** Antes del primer breaker, según la marca. */ previos: Previo[]; /** En el orden de ese modelo. */ abre: Corte[]; enciende: Corte[]; /** El manual de donde sale la maniobra; nulo si es la general. */ fuente: string | null; /** Donde hay algo que tocar: en ninguno más se pide medir. */ sitios: SitioId[]; strings: number[]; /** Nulo si no hace falta esperar; `min` nulo si no se sabe el de ese modelo. */ espera: { min: number | null } | null; tipo: string }
const hay = (x: Item): SitioId[] => SITIOS_TODOS.filter((k) => k !== 'bat' || x.planta.bateriaKwh > 0)
/** Las preguntas de la plantilla que tocan bornes. La lista va también en `src/cerrado/corte.ts`. */
export const TOCAN: ReadonlySet<string> = new Set(Object.keys(TOCA))
export const tocaAlgo = (campo: string) => TOCAN.has(campo)
export const sitiosDe = (campo: string, x: Item): SitioId[] => { const q = TOCA[campo] ?? [], H = hay(x); return q === 'todo' ? H : q === 'inversor' ? H.filter((k) => k !== 'calle' || x.tipo !== 'inyeccion') : H.filter((k) => q.includes(k)) }
export const stringDe = (campo: string): number | null => SEPARA[campo] ?? null
/** Qué se abre. Si solo se toca el breaker de la calle, solo ese. Para lo demás se apaga el inversor entero: ni la batería ni los paneles se desconectan con carga. */
export function planDe(campos: string[], x: Item): PlanCorte | null {
  const S = new Set(campos.flatMap((c) => sitiosDe(c, x))), m = MANIOBRAS.find((q) => q.modelo.test(x.inversor)), M = m ?? GENERAL, sitios = M.apaga.filter((k) => S.has(k)); if (!sitios.length) return null
  const poco = sitios.every((k) => k === 'calle'), abre = new Set(poco ? sitios : hay(x).filter((k) => k !== 'calle' || x.tipo !== 'inyeccion' || S.has('calle'))), aparatos = (L: SitioId[]): Corte[] => L.filter((id) => abre.has(id)).map((id) => ({ id, nombre: sitioDe(id, x.tipo).corte, eq: sitioDe(id, x.tipo).eq }))
  return { tipo: x.tipo, sitios, previos: poco ? [] : (m?.previos ?? []), abre: aparatos(M.apaga), enciende: aparatos(M.enciende), fuente: m?.fuente ?? null, strings: [...new Set(campos.map(stringDe).filter((n): n is number => n !== null))], espera: sitios.some((k) => SITIOS[k].espera) ? { min: m?.min ?? null } : null }
}
/** `solo`: en los de red con la calle puesta, la salida solo se apaga por el lado del inversor. */
export const sitioDe = (id: SitioId, tipo: string, solo = false): Sitio => ({ ...SITIOS[id], ...(id === 'calle' && tipo === 'aislado' ? GENERADOR : null), ...(id === 'salida' && solo ? { puntas: 'Breaker de salida, lado del inversor' } : null) })
export const esString = (d: Donde): d is `s${number}` => /^s\d/.test(d)
export const nombreDe = (d: Donde, k: PlanCorte) => (esString(d) ? `Corriente del string ${+d.slice(1) + 1}, con pinza` : sitioDe(d, k.tipo, k.tipo === 'inyeccion' && !k.abre.some((a) => a.id === 'calle')).puntas)
export const unidadDe = (d: Donde) => (esString(d) ? 'A' : 'V')
export const dondes = (k: PlanCorte): Donde[] => [...k.sitios, ...k.strings.map((n) => `s${n}` as const)]
/** Algo vivo a mano para probar el multímetro, en alterna y en continua según lo que se vaya a medir. */
export function vivoCerca(x: Item, k: PlanCorte, ahora: number): { u: 'CA' | 'CC'; donde: string; /** Nulo: no se sabe cuánto debería marcar. */ v: number | null }[] {
  const U = new Set(k.sitios.map((q) => SITIOS[q].u)), abierta = k.abre.some((a) => a.id === 'calle'), va = voltios(x)
  return [...(U.has('CA') && x.tipo !== 'aislado' ? [x.estado === 'sinluz' ? { u: 'CA' as const, donde: 'La salida del inversor', v: va.calle } : { u: 'CA' as const, donde: abierta ? 'La calle, antes de su breaker' : 'El tablero, lado de la calle', v: va.calle }] : []),
    ...(U.has('CC') ? (x.planta.bateriaKwh > 0 ? [{ u: 'CC' as const, donde: 'La batería, antes de su breaker', v: va.bat }] : sol(ahora).altura > 0 ? [{ u: 'CC' as const, donde: 'Un string, antes del seccionador', v: va.strings[0] ?? null }] : []) : [])]
}
/** Lo que hay en cada fuente aunque se abra todo, estimado con el sistema. */
export const voltios = (x: Item): { calle: number | null; bat: number | null; strings: (number | null)[] } => { const f = fichaDe(x.id), r = f?.red?.origen === 'anotada' ? f.red : null; return { calle: r?.tensionFasesV ?? r?.tensionNeutroV ?? null, bat: (f && bateriaDeFicha(f)?.tensionV) ?? null, strings: entradasDeSistema(sistemaDe(x)).map((e) => { const V = e.grupos.map((g) => (g.panel?.voc ? g.serie * g.panel.voc : null)); return V.length && V.every((v) => v !== null) ? Math.round((Math.max(...(V as number[])) * 0.985) / 10) * 10 : null }) } }

/** Dónde se señala cada sitio en el diagrama de la ficha: su breaker y, al lado, donde van las puntas. */
const EN: Record<SitioId, { abre: { en: string; k: number; j?: number }; mide: { en: string; k: number; j?: number } }> = {
  calle: { abre: { en: 'calle', k: 0.82 }, mide: { en: 'calle', k: 0.6 } }, salida: { abre: { en: 'tablero!', k: 0.5, j: 0.72 }, mide: { en: 'tablero!', k: 0.5, j: 0.3 } },
  dc: { abre: { en: 'inversor!', k: 0.1, j: 0.36 }, mide: { en: 'inversor!', k: 0.5, j: 0.9 } }, bat: { abre: { en: 'bateria', k: 0.2 }, mide: { en: 'bateria', k: 0.55 } },
}
/** El corte, contado en «Qué revisar» de la ficha: los mismos sitios y el mismo orden que en la visita. `entra`: donde el string llega al inversor. */
export function pasosFicha(campos: string[], x: Item, entra: number): { tipo: 'corta' | 'cero'; en: string; k?: number; j?: number; que: string; espera: string }[] {
  const k = planDe(campos, x); if (!k) return []
  const en = (s: SitioId, q: 'abre' | 'mide') => { const p = EN[s][q]; return s === 'calle' && x.tipo === 'aislado' ? { ...p, en: 'generador' } : p }
  return [...k.previos.map((q) => ({ tipo: 'corta' as const, en: 'inversor!', k: 0.5, j: 0.3, que: q.texto, espera: 'Apagado' })), ...k.abre.map((a) => ({ tipo: 'corta' as const, ...en(a.id as SitioId, 'abre'), que: a.nombre, espera: 'Abierto, con candado' })),
    ...k.sitios.map((s, i) => ({ tipo: 'cero' as const, ...en(s, 'mide'), que: nombreDe(s, k), espera: i === 0 && k.espera ? `0 V, tras ${k.espera.min === null ? 'la espera de su etiqueta' : `${k.espera.min} min`}` : '0 V' })), ...k.strings.map((n) => ({ tipo: 'cero' as const, en: `s${n}`, k: entra, que: nombreDe(`s${n}`, k), espera: '0 A' }))]
}

// ── Lo que se anota ──
export type Prueba = { q: 'vivo'; ok: boolean; h: number; ms: number } | { q: 'mide'; en: Donde; v: number; h: number; ms: number }
export interface Hecho { /** Pasos previos ya hechos, con su hora. */ previo?: Record<string, number>; abierto: Record<string, number>; cerrado: Record<string, number>; /** Cuándo se abrió el último, en milisegundos de verdad: la espera sigue aunque se apague la pantalla. */ abiertoMs?: number; /** Los minutos que dice la etiqueta del inversor. */ esperaMin?: number; pruebas: Prueba[]; /** Desde qué entrada a la visita se midió. */ sesion?: string; /** Se salió con el corte hecho: hay que volver a medir. */ otraVez?: boolean }
const ultimo = <T,>(L: T[], f: (q: T) => boolean) => { for (let i = L.length - 1; i >= 0; i--) if (f(L[i]!)) return i; return -1 }
/** Lo que vale de lo medido. Si el multímetro falla una prueba, nada de lo anterior cuenta. */
export const serie = (L: Prueba[]) => L.slice(ultimo(L, (q) => q.q === 'vivo' && !q.ok) + 1)
export const esCero = (v: number, d: Donde) => Math.abs(v) <= CERO[unidadDe(d)]
/** Lo último que marcó un sitio, si todavía vale. */
export function marca(t: Hecho, d: Donde): number | null { const S = serie(t.pruebas), i = ultimo(S, (q) => q.q === 'mide' && q.en === d), z = S[i]; return z?.q === 'mide' ? z.v : null }
export const probado = (t: Hecho) => serie(t.pruebas).some((q) => q.q === 'vivo')
/** Falta la prueba de después: hay tensiones medidas y nadie ha comprobado que el multímetro siga bien. */
export const faltaDespues = (t: Hecho) => { const S = serie(t.pruebas), i = ultimo(S, (q) => q.q === 'mide' && !esString(q.en)); return i >= 0 && !S.slice(i + 1).some((q) => q.q === 'vivo') }
/** Si la etiqueta y el manual no coinciden vale la espera más larga: lo que se lea en la etiqueta solo puede alargarla. */
export const minutosDe = (k: PlanCorte, t: Hecho): number | null => (!k.espera ? 0 : k.espera.min === null ? (t.esperaMin ?? null) : Math.max(k.espera.min, t.esperaMin ?? 0))
/** Milisegundos que faltan de espera; nulo si no se sabe cuánto hay que esperar. */
export const quedaEspera = (k: PlanCorte, t: Hecho, ms: number): number | null => { const m = minutosDe(k, t); return m === null ? null : m === 0 ? 0 : t.abiertoMs === undefined ? m * 60e3 : Math.max(0, t.abiertoMs + m * 60e3 - ms) }
/** Los sitios donde la última medida da tensión, o el string por el que pasa corriente. Con uno solo no se toca nada en ninguno. */
export const conTension = (k: PlanCorte, t: Hecho) => dondes(k).flatMap((d) => { const v = marca(t, d); return v !== null && !esCero(v, d) ? [{ d, v }] : [] })
export const previosHechos = (k: PlanCorte, t: Hecho) => k.previos.every((q) => t.previo?.[q.id] !== undefined)
const todoAbierto = (k: PlanCorte, t: Hecho) => previosHechos(k, t) && k.abre.every((a) => t.abierto[a.id] !== undefined) && !Object.keys(t.cerrado).length
/**
 * La única puerta: ese sitio está en cero y se puede tocar.
 * Los pasos previos, hechos; todo abierto y nada vuelto a cerrar; la espera, cumplida antes de medir; su última medida, en cero; el multímetro, probado antes y después; y ningún otro sitio con tensión.
 */
export function enCero(k: PlanCorte, t: Hecho, d: Donde): boolean {
  if (!todoAbierto(k, t) || conTension(k, t).length) return false
  const S = serie(t.pruebas), i = ultimo(S, (q) => q.q === 'mide' && q.en === d), z = S[i], m = minutosDe(k, t); if (!z || m === null || (m > 0 && (t.abiertoMs === undefined || z.ms < t.abiertoMs + m * 60e3))) return false
  return esString(d) || (S.slice(0, i).some((q) => q.q === 'vivo') && S.slice(i + 1).some((q) => q.q === 'vivo'))
}
/** Lo que un campo necesita en cero: sus sitios y, si se separa un conector, su string. */
export const pide = (campo: string, k: PlanCorte): Donde[] => { const q = TOCA[campo] ?? [], n = stringDe(campo); return [...k.sitios.filter((s) => q === 'todo' || (q === 'inversor' ? s !== 'calle' || k.tipo !== 'inyeccion' : q.includes(s))), ...(n === null ? [] : [`s${n}` as const])] }
export const impide = (campo: string, k: PlanCorte, t: Hecho): Donde[] => pide(campo, k).filter((d) => !enCero(k, t, d))

export type EstadoCorte = 'puesto' | 'abriendo' | 'espera' | 'mide' | 'vivo' | 'cortado' | 'encendiendo' | 'encendido'
/** Dónde va el corte. `vivo`: una medida no da cero. `cortado`: en cero donde se va a tocar, y solo ahí. */
export function estadoCorte(k: PlanCorte | undefined, t: Hecho, ms: number): EstadoCorte {
  if (!k || (!Object.keys(t.abierto).length && !Object.keys(t.previo ?? {}).length)) return 'puesto'
  if (k.abre.every((a) => t.cerrado[a.id] !== undefined)) return 'encendido'
  if (Object.keys(t.cerrado).length) return 'encendiendo'
  if (!todoAbierto(k, t)) return 'abriendo'
  if (quedaEspera(k, t, ms) !== 0) return 'espera'
  return conTension(k, t).length ? 'vivo' : dondes(k).every((d) => enCero(k, t, d)) ? 'cortado' : 'mide'
}
/** El sistema está apagado, en todo o en parte. */
export const hayCorte = (e: EstadoCorte) => e !== 'puesto' && e !== 'encendido'
// Lo que cambia al tocar. Mover un breaker, en cualquier sentido, borra lo medido y vuelve a contar la espera.
export function alAbrir<T extends Hecho>(t: T, k: PlanCorte, id: string, si: boolean, h: number, ms: number): T { const a = { ...t.abierto }; si ? (a[id] = h) : delete a[id]; return { ...t, abierto: a, cerrado: {}, pruebas: [], otraVez: undefined, abiertoMs: k.abre.every((q) => a[q.id] !== undefined) ? ms : undefined } }
export function alPrevio<T extends Hecho>(t: T, id: string, si: boolean, h: number): T { const p = { ...t.previo }; si ? (p[id] = h) : delete p[id]; return { ...t, previo: p, pruebas: [], cerrado: {} } }
export function alCerrar<T extends Hecho>(t: T, id: string, si: boolean, h: number, ms: number): T { const c = { ...t.cerrado }; si ? (c[id] = h) : delete c[id]; return { ...t, cerrado: c, pruebas: [], otraVez: undefined, abiertoMs: Object.keys(c).length ? undefined : ms } }
export const alProbar = <T extends Hecho>(t: T, q: Prueba): T => ({ ...t, pruebas: [...t.pruebas, q] })
/** Todo el corte de una vez, bien hecho y ya medido. Solo para la demo y las pruebas. */
export function corteHecho<T extends Hecho>(t: T, k: PlanCorte, h: number, ms: number): T {
  const m = minutosDe(k, t) ?? 5, e = { h, ms }, D = dondes(k), mide = (en: Donde): Prueba => ({ q: 'mide', en, v: 0, ...e }), vivo: Prueba = { q: 'vivo', ok: true, ...e }
  return { ...t, previo: Object.fromEntries(k.previos.map((q) => [q.id, h - 0.17])), abierto: Object.fromEntries(k.abre.map((a, i) => [a.id, t.abierto[a.id] ?? h - 0.15 + i * 0.01])), cerrado: {}, otraVez: undefined, abiertoMs: ms - (m + 1) * 60e3, esperaMin: k.espera && k.espera.min === null ? m : t.esperaMin, pruebas: [vivo, ...D.filter((d) => !esString(d)).map(mide), vivo, ...D.filter(esString).map(mide)] }
}
/** Se entró de nuevo a la visita: lo abierto sigue abierto, pero lo medido ya no vale. */
export const alVolver = <T extends Hecho>(t: T, sesion: string): T => (t.sesion === sesion || !t.pruebas.length ? t : { ...t, pruebas: [], otraVez: !Object.keys(t.cerrado).length || undefined })
export const mayus = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
export const lista = (N: string[]) => (N.length < 2 ? (N[0] ?? '') : `${N.slice(0, -1).join(', ')} y ${N.at(-1)}`)
/** Lo que se puede afirmar, y nada más: «0 V en la entrada de paneles, 0 A en el string 3». */
export const diceCero = (D: Donde[], k: PlanCorte) => { const S = D.filter((d): d is SitioId => !esString(d)), A = D.filter(esString); return [S.length && `0 V en ${S.length > 2 ? `${S.length} sitios` : lista(S.map((d) => sitioDe(d, k.tipo).en))}`, A.length && `0 A en el string ${lista(A.map((d) => String(+d.slice(1) + 1)))}`].filter(Boolean).join(', ') }
export const diceTension = (q: { d: Donde; v: number }, k: PlanCorte) => (esString(q.d) ? `Pasan ${num(q.v, 1)} A por el string ${+q.d.slice(1) + 1}: no lo separes` : `Hay ${num(q.v, Math.abs(q.v) < 10 ? 1 : 0)} V en ${sitioDe(q.d, k.tipo).en}: no toques`)

/** Los pasos del corte, en orden: abrir, esperar, probar el multímetro, medir en cada sitio y volver a probarlo. `clave` es a dónde llevar. */
export interface PasoC { q: 'abre' | 'espera' | 'antes' | 'mide' | 'despues'; clave: string; texto: string; hecho: boolean; en?: Donde }
export function pasosDelCorte(k: PlanCorte, t: Hecho, ms = Date.now()): PasoC[] {
  const D = dondes(k), mide = (d: Donde): PasoC => { const v = marca(t, d); return { q: 'mide', clave: `mide:${d}`, en: d, texto: `${v !== null && !esCero(v, d) ? 'No da cero' : 'Medir'}: ${esString(d) ? `string ${+d.slice(1) + 1}` : sitioDe(d, k.tipo).nombre.toLowerCase()}`, hecho: v !== null && esCero(v, d) } }, V = D.filter((d) => !esString(d))
  return [
    ...k.previos.map((a): PasoC => ({ q: 'abre', clave: a.id, texto: a.texto, hecho: t.previo?.[a.id] !== undefined })),
    ...k.abre.map((a): PasoC => ({ q: 'abre', clave: a.id, texto: `Abrir: ${a.nombre.toLowerCase()}`, hecho: t.abierto[a.id] !== undefined })),
    ...(k.espera ? [{ q: 'espera', clave: 'espera', texto: minutosDe(k, t) === null ? 'Cuánto hay que esperar' : `Esperar ${minutosDe(k, t)} min`, hecho: k.abre.every((a) => t.abierto[a.id] !== undefined) && quedaEspera(k, t, ms) === 0 } satisfies PasoC] : []),
    { q: 'antes', clave: 'antes', texto: 'Probar el multímetro', hecho: probado(t) }, ...V.map(mide), { q: 'despues', clave: 'despues', texto: 'Probar el multímetro otra vez', hecho: V.every((d) => marca(t, d) !== null) && !faltaDespues(t) }, ...D.filter(esString).map(mide)]
}

// ── Lo que sigue vivo ──
/** Un cable con tensión. `fuente`: solo desde donde viene hasta su breaker. */
export interface Vivo { cable: string; parte: 'todo' | 'fuente'; v: number | null; /** De dónde viene, para nombrarlo una vez. */ de?: 'paneles' | 'batería' | 'calle' | 'generador' }
/** Los cables del diagrama que tienen tensión con lo que haya abierto en ese momento. Los de los paneles, mientras haya luz; la batería y la calle, siempre hasta su breaker: la calle puede volver sin avisar. */
export function vivosDe(x: Item, abierto: Record<string, number>, cerrado: Record<string, number>, ahora: number): Vivo[] {
  const ab = (k: SitioId) => abierto[k] !== undefined && cerrado[k] === undefined, luz = sol(ahora).altura > 0, V = voltios(x), iny = x.tipo === 'inyeccion', ais = x.tipo === 'aislado', bat = x.planta.bateriaKwh > 0, S = V.strings
  const inversor = (luz && !ab('dc')) || (bat && !ab('bat')) || (!ab('calle') && (iny ? !ab('salida') : !ais)), calle = !ab('calle'), lejos = ais ? 'generador' : 'calle'
  return [
    ...(luz ? S.map((v, i) => ({ cable: `s${i}`, parte: 'todo' as const, v, de: 'paneles' as const })) : []),
    ...(bat ? ['bateria', 'bateria1'].map((cable) => ({ cable, parte: inversor || !ab('bat') ? 'todo' as const : 'fuente' as const, v: V.bat, de: 'batería' as const })) : []),
    ...(ais ? [] : [{ cable: 'acometida', parte: 'todo' as const, v: null }]), { cable: lejos, parte: calle ? 'todo' : 'fuente', v: V.calle, de: ais ? 'generador' : 'calle' },
    ...(iny ? [...(inversor || (calle && !ab('salida')) ? [{ cable: 'salida', parte: 'todo' as const, v: null }] : []), ...(calle ? [{ cable: 'casa2', parte: 'todo' as const, v: null }] : [])]
      : [...(inversor ? [{ cable: 'casa', parte: 'todo' as const, v: null }] : []), ...(inversor && !ab('salida') ? [{ cable: 'casa2', parte: 'todo' as const, v: null }] : [])]),
  ]
}
/** «los paneles, la batería y la calle». */
export const nombraVivos = (V: Vivo[]) => lista([...new Set(V.map((q) => q.de).filter((q): q is NonNullable<Vivo['de']> => !!q))].map((q) => ({ paneles: 'los paneles', batería: 'la batería', calle: 'la calle', generador: 'el generador' })[q]))
