/**
 * Con varios inversores, qué parte de lo que dice cada uno es suya. En paralelo pueden contar lo de todos, leer la misma batería o dar una
 * salida que no dice hacia dónde va. Los mismos criterios que `apps/api/src/dominio/planta.ts`.
 */
import type { Grafo } from './grafo.ts'
import type { Con, Id, Lecturas, Porque, Valores } from './tipos.ts'
import { cuenta, medido, num } from './valor.ts'

/** Lo declarado puede pasar en esto de lo que suman sus entradas: medidas y conversión. */
const MARGEN = 1.2, MARGEN_W = 150
/** Los LuxPower dan lo que sacan sin signo, y aquí lo que toman de la calle para cargar. */
const TOMA = 'crudo.inversor.rectificada'

/** Los paneles de este inversor y de nadie más. `grupo`: declara bastante más de lo que suman sus entradas, así que cuenta lo de todos. */
export function panelesDe(v: Valores, entradas: readonly string[]): { w: Con | null; grupo: boolean } {
  const declara = num(v['pv.potencia']), E = [...new Set([...Object.keys(v).flatMap((k) => /^pv\.\d+(?=\.)/.exec(k)?.[0] ?? []), ...entradas])]
  const X = E.map((x) => { const V = num(v[`${x}.tension`]), A = num(v[`${x}.corriente`]); return V !== null && A !== null ? V * A : num(v[`${x}.potencia`]) })
  const leidas = X.filter((x) => x !== null), suman = leidas.reduce((s, x) => s + x, 0), enteras = leidas.length === X.length
  if (declara === null) return { w: X.length && enteras ? cuenta(suman, []) : null, grupo: false }
  if (declara <= (leidas.length ? suman * MARGEN + MARGEN_W : 0)) return { w: medido(declara), grupo: false }
  // Si falta una entrada, que declare de más no dice nada: puede ser justo la que falta.
  return X.length && enteras ? { w: cuenta(suman, []), grupo: true } : { w: cuenta(declara, [], ['solo_sus_paneles']), grupo: false }
}

const bateriaDe = (v: Valores): Con | null => {
  const W = num(v['bateria.potencia']), V = num(v['bateria.tension']), A = num(v['bateria.corriente'])
  return W !== null ? medido(W) : V !== null && A !== null ? cuenta(V * A, []) : null
}
/** Con esto de diferencia es la misma lectura: la última cifra que dan. */
const CASI = { 'bateria.tension': 0.1, 'bateria.soc': 0.5, 'bateria.corriente': 0.1 } as const
const igual = (a: Valores, b: Valores, k: keyof typeof CASI): boolean | null => { const x = num(a[k]), y = num(b[k]); return x === null || y === null ? null : Math.abs(x - y) <= CASI[k] + 1e-9 }
/** Si dicen lo mismo de la batería: voltaje, tanto por ciento y corriente. Nulo: falta algo de eso, y en lo demás coinciden. */
function dicenLoMismo(a: Valores, b: Valores): boolean | null {
  const X = [igual(a, b, 'bateria.tension'), igual(a, b, 'bateria.soc'), igual(a, b, 'bateria.corriente')], p = bateriaDe(a)!.valor, q = bateriaDe(b)!.valor
  return X.includes(false) || Math.abs(p - q) > 10 + 0.02 * Math.abs(p) ? false : X.includes(null) ? null : true
}
/** Los que quedan unidos, directamente o por otro. */
function juntos<T>(L: readonly T[], une: (a: T, b: T) => boolean): T[][] {
  const quedan = new Set(L), R: T[][] = []
  for (const x of quedan) { quedan.delete(x); const G = [x]; for (const y of G) for (const z of quedan) if (une(y, z)) { quedan.delete(z); G.push(z) } R.push(G) }
  return R
}
/**
 * Los que leen la misma batería, por grupos: en vez de su corriente dan la de toda ella. `seguros` falso: podría ser, pero falta con qué
 * saberlo. Con varios en la misma y muy parejos, dos pueden coincidir por azar: si a su lado hay uno que da otra corriente, cada uno
 * está midiendo la suya.
 */
export function repetidas(V: readonly (readonly [Id, Valores])[]): { ids: Id[]; seguros: boolean }[] {
  return juntos(V.filter(([, v]) => bateriaDe(v)), ([, a], [, b]) => igual(a, b, 'bateria.tension') !== false && igual(a, b, 'bateria.soc') !== false).flatMap((G) => {
    // Sin corriente da igual cuántas sean: suman cero.
    if (G.every(([, v]) => !bateriaDe(v)!.valor)) return []
    const T = juntos(G, ([, a], [, b]) => dicenLoMismo(a, b) !== false)
    return T.some((t) => t.length === 1) ? [] : T.map((t) => ({ ids: t.map(([id]) => id), seguros: t.every(([, a], k) => t.slice(k + 1).every(([, b]) => dicenLoMismo(a, b) === true)) }))
  })
}

/** Si no se pudo comprobar que cuente solo sus paneles, tampoco lo que saca. */
export const cuentaSuya = (x: Con, paneles: Con | null): Con => (paneles?.supone?.includes('solo_sus_paneles') ? cuenta(x.valor, [x], ['solo_sus_paneles']) : x)

export interface Suyo {
  /** Tiene strings anotados, o podría ser suyo alguno de los que no tienen inversor. */
  conPaneles: boolean
  paneles: Con | null
  /** Un porqué: no se sabe si otro está leyendo la misma. `repite`: es la de otro, que ya la cuenta. */
  bateria: Con | Porque | null
  repite: boolean
  /** Lo que saca, menos lo que toma. Un porqué: lo da, pero no vale. */
  sale: Con | Porque | null
  /** Vale para sumar la casa. Uno sin signo no, aunque ahora esté claro: igual que en la API. */
  suma: boolean
  /** Cuenta lo de todos, en los paneles o en lo que saca. */
  grupo: boolean
}
export function deCadaUno(g: Grafo, L: Lecturas, sueltos: ReadonlySet<string>): Map<Id, Suyo> {
  const I = g.de('inversor'), R = new Map<Id, Suyo>()
  for (const i of I) {
    const v = L[i.id] ?? {}, entradas = [...g.bornes(i.id).flatMap((u) => /\|(pv\..+)$/.exec(u)?.[1] ?? []), ...sueltos], { w, grupo } = panelesDe(v, entradas)
    const W = num(v['inversor.potencia']), toma = num(v[TOMA]), planta = num(v['generador.potencia'])
    // Lo que pasa de la planta eléctrica a la casa puede ir dentro de su salida o no.
    const conPlanta = planta === null ? g.en(`${i.id}|generador`).length > 0 : planta !== 0
    // De sus paneles y su batería no puede salir mucho más de lo que dan. De noche es lo único que delata al que cuenta lo de todos.
    const bateria = bateriaDe(v), dan = w && (bateria || !g.en(`${i.id}|bateria`).length) ? Math.max(0, w.valor + (bateria?.valor ?? 0)) : null
    const deMas = !conPlanta && W !== null && dan !== null && W > dan * MARGEN + MARGEN_W
    const sale = W === null ? null : grupo || deMas ? 'del_grupo' : TOMA in v && toma !== 0 && W <= 0 ? 'salida_sin_signo' : cuentaSuya(medido(W), w)
    R.set(i.id, { conPaneles: !g.inst.strings.length || entradas.length > 0, paneles: w, bateria, repite: false, sale, suma: sale !== null && typeof sale !== 'string' && !(TOMA in v) && !conPlanta, grupo: grupo || deMas })
  }
  for (const { ids, seguros } of repetidas(I.map((i) => [i.id, L[i.id] ?? {}] as const))) for (const [k, id] of ids.entries()) {
    const x = R.get(id)!, W = x.bateria as Con
    x.bateria = !seguros ? 'bateria_compartida' : k ? cuenta(0, [], ['misma_bateria']) : cuenta(W.valor, [W], ['misma_bateria'])
    x.repite = seguros && k > 0
  }
  return R
}
