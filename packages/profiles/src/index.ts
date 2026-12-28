import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Perfil, type Registro } from '@electsun/contratos'

export * from './fuentes.ts'

const carpeta = fileURLToPath(new URL('../perfiles/', import.meta.url))

type Variante = NonNullable<Perfil['variantes']>[number]
type Bloque = Perfil['bloques'][number]
export type Crudo = Record<string, unknown> & { hereda?: string; sin?: string[]; registros?: { clave: string }[]; bloques?: Bloque[]; identificacion?: { umbral?: number; pruebas?: unknown[] }; notas?: string[] }

/** Quita unas claves y todo lo que solo servía para ellas: sumandos, sumas vacías y bloques que ya no llevan nada. */
function quitar<T extends Pick<Perfil, 'registros' | 'derivados' | 'bloques'>>(p: T, sin: readonly string[]): T {
  if (!sin.length) return p
  const registros = p.registros.filter((r) => !sin.includes(r.clave))
  const lleva = (b: Perfil['bloques'][number], rs: readonly Registro[]) => rs.some((r) => r.funcion === b.funcion && r.direccion >= b.direccion && r.direccion < b.direccion + b.cantidad)
  return {
    ...p, registros,
    derivados: p.derivados.map((d) => ({ ...d, terminos: d.terminos.filter((t) => !sin.includes(t.clave)) })).filter((d) => d.terminos.length),
    bloques: p.bloques.filter((b) => lleva(b, registros) || !lleva(b, p.registros)),
  }
}

const cubre = (a: Bloque, b: Bloque) => a.funcion === b.funcion && a.direccion <= b.direccion && a.direccion + a.cantidad >= b.direccion + b.cantidad
/** Un bloque propio ocupa el sitio del heredado que cubre; así se alarga una pregunta sin repetir las demás ni cambiar el orden. */
const juntar = (heredados: Bloque[], propios: Bloque[]) => [...new Set([...heredados.map((b) => propios.find((x) => cubre(x, b)) ?? b), ...propios])]

/** Lo de la familia más lo propio: un registro propio con la clave de uno heredado solo cambia lo que dice; pruebas y notas se suman. */
export function heredar(base: Crudo, { sin = [], ...propio }: Crudo): Crudo {
  const heredados = base.registros ?? [], propios = new Map((propio.registros ?? []).map((r) => [r.clave, r]))
  const falta = sin.find((k) => !heredados.some((r) => r.clave === k))
  if (falta) throw new Error(`quita ${falta}, que su familia no tiene`)
  return quitar({
    ...base, ...propio,
    identificacion: { ...base.identificacion, ...propio.identificacion, pruebas: [...(base.identificacion?.pruebas ?? []), ...(propio.identificacion?.pruebas ?? [])] },
    registros: [...heredados.map((r) => ({ ...r, ...propios.get(r.clave) })), ...(propio.registros ?? []).filter((r) => !heredados.some((h) => h.clave === r.clave))],
    bloques: juntar(base.bloques ?? [], propio.bloques ?? []),
    notas: [...(propio.notas ?? []), ...(base.notas ?? [])],
  } as unknown as Perfil, sin) as unknown as Crudo
}

/** Lee y valida todos los perfiles. Un perfil mal escrito detiene el arranque con el nombre del archivo. */
export function cargarPerfiles(): Perfil[] {
  const crudos = new Map(readdirSync(carpeta).filter((f) => f.endsWith('.json')).sort().map((f) => [f, JSON.parse(readFileSync(carpeta + f, 'utf8')) as Crudo]))
  return [...crudos].map(([archivo, crudo]) => {
    let entero = crudo
    if (crudo.hereda) {
      const base = crudos.get(`${crudo.hereda}.json`)
      if (!base || base.hereda) throw new Error(`${archivo}: hereda de ${crudo.hereda}, que no es la base de una familia`)
      try { entero = heredar(base, crudo) } catch (e) { throw new Error(`${archivo}: ${(e as Error).message}`) }
    }
    const r = Perfil.safeParse(entero)
    if (!r.success) throw new Error(`${archivo}: ${r.error.message}`)
    if (r.data.id !== archivo.replace(/\.json$/, '')) throw new Error(`${archivo}: el id del perfil debe ser el nombre del archivo`)
    return r.data
  })
}

type Leidos = Readonly<Record<string, number | string | null | undefined>>
const familiaDe = (p: Perfil) => p.hereda ?? p.id
const llano = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, '')

/** ¿Dice ser de este perfil? Solo cuentan las pruebas propias, no las de su familia. */
function seLlama(p: Perfil, base: Perfil, modelo: unknown): boolean {
  const propias = p.identificacion.pruebas.slice(base.identificacion.pruebas.length)
  return typeof modelo === 'string' && propias.some((x) => x.regla.tipo === 'ascii' && new RegExp(x.regla.patron).test(modelo))
}

/** Lo que dice de sí mismo no contradice al modelo, y al menos el nombre o la potencia lo señalan. */
function encaja(v: Variante, l: Leidos, otros: readonly Variante[]): boolean {
  const nombre = typeof l['identidad.modelo'] === 'string' ? llano(l['identidad.modelo']) : null, w = l['identidad.potenciaNominal']
  const choca = (dicho: unknown, suyo: number | undefined) => typeof dicho === 'number' && suyo !== undefined && dicho !== suyo
  const esSuNombre = nombre === llano(v.modelo), esSuPotencia = typeof w === 'number' && Math.abs(w - v.potenciaW) < 50
  if (typeof w === 'number' && !esSuPotencia) return false
  if (choca(l['identidad.fases'], v.fases) || choca(l['identidad.mppt'], v.mppt)) return false
  if (!esSuNombre && otros.some((o) => o !== v && llano(o.modelo) === nombre)) return false
  return esSuNombre || esSuPotencia
}

export interface Modelo {
  perfil: Perfil
  /** null: es de la familia, pero no se sabe cuál. */
  modelo: string | null
  /** Se reconoció una familia entera, no un equipo suelto: hay que decir cuál es, o que no se sabe. */
  deFamilia: boolean
}

/**
 * Del perfil reconocido al del modelo exacto, con lo que el equipo dice de sí mismo (`identidad.*`).
 * Si no se sabe cuál es, se queda con lo común y nada figura como visto en un equipo real.
 */
export function deModelo(perfiles: readonly Perfil[], reconocido: Perfil, leidos: Leidos): Modelo {
  const base = perfiles.find((p) => p.id === familiaDe(reconocido)) ?? reconocido
  const parientes = perfiles.filter((p) => p.hereda === base.id)
  // Sin parientes a mano o sin familia, el que hay.
  const p = parientes.length && reconocido.id === base.id ? parientes.find((x) => seLlama(x, base, leidos['identidad.modelo'])) ?? base : reconocido
  const posibles = (p.variantes ?? []).filter((v, _, todas) => encaja(v, leidos, todas))
  const v = posibles.length === 1 ? posibles[0]! : null
  const deFamilia = Boolean(p.hereda ?? parientes.length)
  if (!v) return { perfil: p, modelo: null, deFamilia }
  const { variantes: _, ...resto } = quitar(p, v.sin ?? [])
  return {
    modelo: v.modelo, deFamilia,
    perfil: {
      ...resto, modelos: [v.modelo], catalogo: p.catalogo.filter((e) => e.id === v.catalogo),
      registros: resto.registros.map((r) => (v.vistos?.claves.includes(r.clave) ? { ...r, confianza: 'equipo_real', fuentes: [v.vistos.bitacora, ...r.fuentes.filter((f) => f !== v.vistos!.bitacora)] } : r)),
    },
  }
}

/** Cómo se cuenta quién es, sin poner un modelo que no conste. */
export function presentar(m: Modelo, dice?: unknown): string {
  if (m.modelo) return `${m.perfil.marca} ${m.modelo}`
  if (!m.deFamilia) return m.perfil.marca
  return `${m.perfil.hereda ? m.perfil.marca : `familia ${m.perfil.marca}`}, modelo sin confirmar${typeof dice === 'string' && dice ? ` (dice «${dice}»)` : ''}`
}

/**
 * Ids del catálogo que puede ser un inversor, según lo que ha dicho de sí mismo. Vacío: no se sabe.
 * Con uno solo se puede proponer al técnico; con varios, solo comprobar que el instalado está entre ellos.
 */
export function equiposPosibles(p: Perfil, valores: Leidos): string[] {
  const tipo = valores['identidad.tipoEquipo'], potencia = valores['identidad.potenciaNominal']
  return p.catalogo
    .filter((e) => (!e.tipo || typeof tipo !== 'string' || e.tipo === tipo) && (!e.potenciaW || typeof potencia !== 'number' || Math.abs(potencia - e.potenciaW) < 50))
    .map((e) => e.id)
}
