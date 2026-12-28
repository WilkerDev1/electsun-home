/** Lo que hace cada gesto sobre una capa (la mía o, en la oficina, la del sistema), lo que se acepta guardar y cómo se juntan dos. */
import { veMetrica, type Api } from '@electsun/contratos'
import { esDeCliente, tarjetaDe, tipoDe, type Forma, type Papel, type Vista } from './catalogo.ts'
import { disponiblesDe, intercala, type Cambios, type ConfigGrafica } from './compone.ts'

export const TOPE_TARJETAS = 40, TOPE_GRAFICAS = 8

const sin = (L: string[] | undefined, id: string) => (L ?? []).filter((q) => q !== id)
const con = (L: string[] | undefined, id: string) => [...sin(L, id), id]
/** Sin listas ni huecos vacíos: una capa que no cambia nada es `{}`. */
export function poda(c: Cambios): Cambios {
  const hueco = (x: unknown): boolean => x === undefined || (Array.isArray(x) ? !x.length : typeof x === 'object' && x !== null && Object.values(x).every(hueco))
  const r = Object.fromEntries(Object.entries(c).flatMap(([k, v]) => {
    if (hueco(v)) return []
    if (k !== 'en' && k !== 'orden') return [[k, v]]
    const dentro = Object.fromEntries(Object.entries(v as object).flatMap(([f, w]) => (hueco(w) ? [] : [[f, k === 'en' ? Object.fromEntries(Object.entries(w as object).filter(([, z]) => !hueco(z))) : w]])))
    return [[k, dentro]]
  }))
  return r as Cambios
}
const sinEnForma = (c: Cambios, que: 'puestas' | 'quitadas', id: string): Cambios['en'] =>
  c.en && Object.fromEntries(Object.entries(c.en).map(([f, v]) => [f, que === 'puestas' ? { ...v, puestas: v?.puestas?.filter((p) => p.id !== id) } : { ...v, quitadas: v?.quitadas?.filter((q) => q !== id) }]))

/** Añadirla, devolverla o cambiar lo que mide. Vale en el teléfono y en la computadora; donde ya había un orden propio, al final. */
export function pon(c: Cambios, id: string, config?: ConfigGrafica): Cambios {
  const al = <T>(L: T[] | undefined, de: (x: T) => string, x: T) => (!L || L.some((q) => de(q) === id) ? L : [...L, x])
  const orden = c.orden && { movil: al(c.orden.movil, (q) => q, id), ancho: al(c.orden.ancho, (q) => q.id, { id, t: 0 }) }
  return poda({ ...c, ...(orden && { orden }), quitadas: sin(c.quitadas, id), en: sinEnForma(c, 'quitadas', id), puestas: [...(c.puestas ?? []).filter((p) => p.id !== id), { id, ...(config && { config }) }] })
}
/** De las gráficas quitadas, cuántas se recuerdan: cada una nueva estrena id, y sin tope se irían juntando. */
const GRAFICAS_QUITADAS = 40
/**
 * Quitarla en los dos aparatos. También la que se puso aquí: más abajo puede estar la misma (la de todas mis casas, la de la
 * oficina) y sin decirlo volvería a salir.
 */
export function quita(c: Cambios, id: string): Cambios {
  const todas = con(c.quitadas, id), sobran = new Set(todas.filter((q) => tipoDe(q) === 'grafica').slice(0, -GRAFICAS_QUITADAS))
  return poda({ ...c, puestas: (c.puestas ?? []).filter((p) => p.id !== id), en: sinEnForma(c, 'puestas', id), quitadas: todas.filter((q) => !sobran.has(q)) })
}
export const recoge = (c: Cambios, id: string, si: boolean): Cambios => poda({ ...c, recogidas: si ? con(c.recogidas, id) : sin(c.recogidas, id), abiertas: si ? sin(c.abiertas, id) : con(c.abiertas, id) })
/**
 * El orden de un aparato, sin tocar el del otro. Lo que hoy no se ve (sin batería, función apagada) no se pierde: se queda
 * junto a la vecina que tenía.
 */
export function ordena(c: Cambios, forma: Forma, lista: { id: string; t?: number }[]): Cambios {
  const antes = forma === 'ancho' ? (c.orden?.ancho ?? []) : (c.orden?.movil ?? []).map((id) => ({ id, t: 0 }))
  const t = new Map([...antes, ...lista].map((q) => [q.id, q.t ?? 0])), ids = lista.map((q) => q.id)
  const base = antes.map((q) => q.id), todos = intercala([...base, ...ids.filter((id) => !base.includes(id))], ids)
  return poda({ ...c, orden: { ...c.orden, ...(forma === 'ancho' ? { ancho: todos.map((id) => ({ id, t: t.get(id)! })) } : { movil: todos }) } })
}
/** Lo que ya se ha visto: solo crece. */
export const conoce = (c: Cambios, ids: readonly string[]): Cambios => poda({ ...c, conocidas: [...new Set([...(c.conocidas ?? []), ...ids])].slice(-300) })

/** La oficina: fijar, ocultar u ofrecer un tipo, o devolverlo a como venga. */
export function marca(c: Cambios, id: string, que: 'fijas' | 'ocultas' | 'ofrecidas', si: boolean): Cambios {
  const limpio = que === 'ocultas' && si ? { ...c, fijas: sin(c.fijas, id), ofrecidas: sin(c.ofrecidas, id), puestas: c.puestas?.filter((p) => tipoDe(p.id) !== id) } : si ? { ...c, ocultas: sin(c.ocultas, tipoDe(id)) } : c
  return poda({ ...limpio, [que]: si ? con(limpio[que], id) : sin(limpio[que], id) })
}

/** La oficina deja o no que el cliente la añada en este sistema. Dice lo contrario que la plantilla solo si hace falta. */
export function abre(c: Cambios, plantilla: Cambios | null | undefined, vista: Vista, tipo: string, si: boolean): Cambios {
  const n = marca(c, tipo, si ? 'ocultas' : 'ofrecidas', false)
  return disponiblesDe(vista, 'cliente', [plantilla, n]).has(tipo) === si ? n : marca(n, tipo, si ? 'ofrecidas' : 'ocultas', true)
}

export interface Para { vista: Vista; /** Quién escribe la capa. */ papel: Papel; /** Es de la plantilla o del sistema, no de una persona. */ oficina?: boolean; /** Lo que a un cliente se le deja ver. */ disponibles?: ReadonlySet<string> }
export interface Limpia { cambios: Cambios; /** Intentó algo que no puede ver. */ prohibidas: string[]; /** Una gráfica mide algo que no le toca o viene sin qué medir. */ medidas: string[] }
const ROL = { cliente: 'cliente', tecnico: 'tecnico', admin: 'administrador' } as const satisfies Record<Papel, Api.Rol>

/**
 * Lo que se guarda de una capa que llega. Lo que no existe o no cabe en esa vista se cae en silencio: puede ser de una versión
 * anterior. Lo de oficina (fijar, ocultar, ofrecer) solo en las suyas. Un cliente no añade lo que no se le deja ver.
 */
export function limpia(c: Cambios, { vista, papel, oficina = false, disponibles }: Para): Limpia {
  const cliente = esDeCliente(vista), suyo = !oficina && papel === 'cliente', D = disponibles ?? disponiblesDe(vista, papel)
  const prohibidas: string[] = [], medidas: string[] = []
  const vale = (id: string) => { const x = tarjetaDe(id); return !!x && x.vistas.includes(vista) && !(cliente && x.nivel === 'interna') }
  const nombres = (L: string[] | undefined) => L && [...new Set(L.filter(vale))]
  const puestas = (L: Api.Cambios['puestas']) => L && [...new Map(L.flatMap((p) => {
    const x = tarjetaDe(p.id)
    if (!x || !x.vistas.includes(vista)) return []
    if (cliente && x.nivel === 'interna') { prohibidas.push(p.id); return [] }
    // La oficina puede añadir a un cliente una de oficina: es ofrecérsela.
    if (suyo && !D.has(x.id)) return []
    if (!x.config) return [[p.id, { id: p.id }] as const]
    const mal = !p.config || p.config.medidas.some((m) => !veMetrica(m, cliente ? 'cliente' : ROL[papel]))
    if (mal) { medidas.push(p.id); return [] }
    return [[p.id, { id: p.id, config: { ...p.config!, medidas: [...new Set(p.config!.medidas)] } }] as const]
  })).values()]
  // Aquí «el tipo» basta: ocultar u ofrecer es de la tarjeta, no de una copia.
  const tipos = (L: string[] | undefined, si: (x: NonNullable<ReturnType<typeof tarjetaDe>>) => boolean) => L && [...new Set(L.map(tipoDe).filter((id) => { const x = tarjetaDe(tarjetaDe(id) ? id : `${id}:x`); return !!x && x.vistas.includes(vista) && si(x) }))]
  const enUna = (v: NonNullable<Cambios['en']>['movil']) => v && { puestas: puestas(v.puestas), quitadas: nombres(v.quitadas) }
  return {
    cambios: poda({
      puestas: puestas(c.puestas), quitadas: nombres(c.quitadas), recogidas: nombres(c.recogidas), abiertas: nombres(c.abiertas),
      orden: c.orden && { movil: nombres(c.orden.movil), ancho: c.orden.ancho?.filter((q) => vale(q.id)) },
      en: oficina ? undefined : c.en && { movil: enUna(c.en.movil), ancho: enUna(c.en.ancho) },
      fijas: oficina ? nombres(c.fijas) : undefined,
      ocultas: oficina ? tipos(c.ocultas, (x) => !x.imprescindible && !(cliente && x.nivel === 'interna')) : undefined,
      // Una libre también: su plantilla la oculta y en este sistema se devuelve.
      ofrecidas: oficina ? tipos(c.ofrecidas, (x) => cliente && x.nivel !== 'interna') : undefined,
      conocidas: oficina ? undefined : nombres(c.conocidas),
    } as Cambios),
    prohibidas, medidas,
  }
}
/** La capa tal como se le manda a un cliente: sin nada de lo que no se le deja ver, ni qué se le ocultó. */
export function recorta(c: Cambios, disponibles: ReadonlySet<string>): Cambios {
  const vale = (id: string) => disponibles.has(tipoDe(id))
  const nombres = (L: string[] | undefined) => L?.filter(vale)
  const enUna = (v: NonNullable<Cambios['en']>['movil']) => v && { puestas: v.puestas?.filter((p) => vale(p.id)), quitadas: nombres(v.quitadas) }
  return poda({
    puestas: c.puestas?.filter((p) => vale(p.id)), quitadas: nombres(c.quitadas), recogidas: nombres(c.recogidas), abiertas: nombres(c.abiertas),
    orden: c.orden && { movil: nombres(c.orden.movil), ancho: c.orden.ancho?.filter((q) => vale(q.id)) },
    en: c.en && { movil: enUna(c.en.movil), ancho: enUna(c.en.ancho) }, fijas: nombres(c.fijas), conocidas: nombres(c.conocidas),
  } as Cambios)
}

/**
 * A un cliente no le llega lo que hoy no puede ver, así que al guardar no lo manda: se conserva de lo que había, en su sitio.
 * `nuevo` vacío es «Original»: entonces no queda nada.
 */
export function conserva(nuevo: Cambios, habia: Cambios, D: ReadonlySet<string>): Cambios {
  if (!Object.keys(nuevo).length) return nuevo
  const oculta = (id: string) => !D.has(tipoDe(id))
  const nombres = (a: string[] | undefined, b: string[] | undefined) => [...new Set([...(a ?? []), ...(b ?? []).filter(oculta)])]
  const puestas = (a: Cambios['puestas'], b: Cambios['puestas']) => [...(a ?? []), ...(b ?? []).filter((p) => oculta(p.id) && !a?.some((q) => q.id === p.id))]
  const en = (f: 'movil' | 'ancho') => ({ puestas: puestas(nuevo.en?.[f]?.puestas, habia.en?.[f]?.puestas), quitadas: nombres(nuevo.en?.[f]?.quitadas, habia.en?.[f]?.quitadas) })
  const orden = <T>(a: T[] | undefined, b: T[] | undefined, id: (x: T) => string): T[] | undefined => {
    if (!a) return b?.filter((x) => oculta(id(x)))
    const antes = (b ?? []).map(id), todos = new Map([...(b ?? []), ...a].map((x) => [id(x), x]))
    const base = [...antes.filter((q) => oculta(q) || a.some((x) => id(x) === q)), ...a.map(id).filter((q) => !antes.includes(q))]
    return intercala(base, a.map(id)).map((q) => todos.get(q)!)
  }
  return poda({
    ...nuevo, puestas: puestas(nuevo.puestas, habia.puestas), quitadas: nombres(nuevo.quitadas, habia.quitadas), recogidas: nombres(nuevo.recogidas, habia.recogidas), abiertas: nombres(nuevo.abiertas, habia.abiertas),
    orden: { movil: orden(nuevo.orden?.movil, habia.orden?.movil, (x) => x), ancho: orden(nuevo.orden?.ancho, habia.orden?.ancho, (x) => x.id) }, en: { movil: en('movil'), ancho: en('ancho') },
    conocidas: nombres(nuevo.conocidas, habia.conocidas),
  } as Cambios)
}

/** El mensaje si una capa pasa de lo que se guarda; nulo si cabe. Se cuenta lo que saldría en el teléfono y en la computadora, cada uno con lo suyo. */
export function excede(c: Cambios): { codigo: 'demasiadas_tarjetas' | 'demasiadas_graficas'; mensaje: string } | null {
  const cada = (['movil', 'ancho'] as const).map((f) => [...new Set([...(c.puestas ?? []), ...(c.en?.[f]?.puestas ?? [])].map((p) => p.id))])
  if (cada.some((L) => L.filter((id) => tipoDe(id) === 'grafica').length > TOPE_GRAFICAS)) return { codigo: 'demasiadas_graficas', mensaje: `Como mucho ${TOPE_GRAFICAS} gráficas propias en una vista.` }
  if (cada.some((L) => L.length > TOPE_TARJETAS)) return { codigo: 'demasiadas_tarjetas', mensaje: `Como mucho ${TOPE_TARJETAS} tarjetas en una vista.` }
  return null
}

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
/** Tres vías sobre una lista: lo que yo añadí y lo que yo quité desde `base`, aplicado a lo que hay. */
function lista<T>(base: readonly T[] = [], mio: readonly T[] = [], suyo: readonly T[] = [], clave: (x: T) => string): T[] {
  const B = new Map(base.map((x) => [clave(x), x])), M = new Map(mio.map((x) => [clave(x), x])), R = new Map(suyo.map((x) => [clave(x), x]))
  for (const k of B.keys()) if (!M.has(k)) R.delete(k)
  for (const [k, v] of M) if (!igual(B.get(k), v)) R.set(k, v)
  return [...R.values()]
}
const ids = (L: readonly (string | { id: string })[] | undefined) => (L ?? []).map((x) => (typeof x === 'string' ? x : x.id))
type Lista = 'puestas' | 'quitadas' | 'recogidas' | 'abiertas' | 'fijas' | 'ocultas' | 'ofrecidas'
/** Gestos que se deshacen uno a otro. */
const CONTRARIA = { puestas: ['quitadas'], quitadas: ['puestas', 'fijas'], recogidas: ['abiertas'], abiertas: ['recogidas'], fijas: ['ocultas', 'quitadas'], ofrecidas: ['ocultas'], ocultas: ['fijas', 'ofrecidas'] } as const satisfies Record<Lista, readonly Lista[]>
/**
 * Dos aparatos cambiaron lo mismo: `base` es lo que tenía este antes, `mio` lo que hizo sin señal y `suyo` lo que hay ahora.
 * Cada gesto mío se aplica sobre lo suyo; lo que yo no toqué queda como él lo dejó. Si yo hice lo contrario que él con la misma
 * tarjeta (recogerla y abrirla, ponerla y quitarla), manda lo mío y lo suyo se borra: juntas se contradirían.
 */
export function funde(base: Cambios, mio: Cambios, suyo: Cambios): Cambios {
  type Parte = { [K in Lista]?: Cambios[K] | undefined }
  /** Lo que yo hice con `k` desde `base`. Cambiar lo que mide una gráfica también es un gesto. */
  const hice = (k: Lista, b: Parte | undefined, m: Parte | undefined) => { const antes: unknown[] = b?.[k] ?? []; return ids((m?.[k] ?? []).filter((x) => !antes.some((y) => igual(x, y)))) }
  const de = <K extends Lista>(k: K, b: Parte | undefined, m: Parte | undefined, s: Parte | undefined, ademas: readonly string[] = []) => {
    const contra = new Set([...CONTRARIA[k].flatMap((q) => hice(q, b, m)), ...ademas]), propias = new Set(ids(m?.[k]))
    return lista<string | { id: string }>(b?.[k], m?.[k], s?.[k], (x) => ids([x])[0]!).filter((x) => { const [q] = ids([x]); return !contra.has(q!) || propias.has(q!) })
  }
  const todas = (k: Lista) => de(k, base, mio, suyo)
  const orden = <K extends 'movil' | 'ancho'>(k: K) => (igual(base.orden?.[k], mio.orden?.[k]) ? suyo.orden?.[k] : mio.orden?.[k])
  // Ponerla o quitarla vale en los dos aparatos: también borra lo contrario de lo que era solo de uno.
  const en = (f: 'movil' | 'ancho') => ({ puestas: de('puestas', base.en?.[f], mio.en?.[f], suyo.en?.[f], hice('quitadas', base, mio)), quitadas: de('quitadas', base.en?.[f], mio.en?.[f], suyo.en?.[f], hice('puestas', base, mio)) })
  return poda({
    puestas: todas('puestas'), quitadas: todas('quitadas'), recogidas: todas('recogidas'), abiertas: todas('abiertas'),
    orden: { movil: orden('movil'), ancho: orden('ancho') }, en: { movil: en('movil'), ancho: en('ancho') },
    fijas: todas('fijas'), ocultas: todas('ocultas'), ofrecidas: todas('ofrecidas'), conocidas: lista(base.conocidas, mio.conocidas, suyo.conocidas, (x) => x),
  } as Cambios)
}
