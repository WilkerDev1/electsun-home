import { metricaDe, type Perfil } from '@electsun/contratos'
import { crudo, decodificar, ErrorModbus, type Funcion, type Maestro, planificar, type Rango, type Volcado } from '@electsun/modbus'

/** Todo lo que documenta el perfil, con margen alrededor: ahí suele estar lo que el papel no cuenta. */
export function rangosDe(p: Perfil): Rango[] {
  const rangos: Rango[] = []
  for (const funcion of p.comunicacion.funciones as Funcion[]) {
    const d = p.registros.filter((r) => r.funcion === funcion).map((r) => [r.direccion, r.direccion + r.palabras - 1] as const).sort((a, b) => a[0] - b[0])
    let actual: Rango | null = null
    for (const [a, b] of d) {
      if (actual && a - actual.hasta <= 60) actual.hasta = Math.max(actual.hasta, b)
      else rangos.push((actual = { funcion, desde: a, hasta: b }))
    }
  }
  const n = p.comunicacion.maxRegistros
  for (const r of rangos) {
    r.desde = r.desde < 400 ? 0 : Math.floor(r.desde / 10) * 10
    // Se completa el último bloque: los Luxpower piden lecturas alineadas a 40.
    r.hasta = Math.min(65535, r.desde + Math.ceil((r.hasta - r.desde + 11) / n) * n - 1)
  }
  return rangos.filter((r, i) => !rangos.some((x, j) => j < i && x.funcion === r.funcion && x.hasta >= r.hasta && x.desde <= r.desde))
}

/** Zonas donde suelen vivir los datos de los inversores conocidos, para cuando no se reconoce la marca. */
export const RANGOS_DESCONOCIDO: Rango[] = [
  [4, 0, 319], [3, 0, 399], [3, 500, 699], [4, 1000, 1099], [4, 2999, 3098], [3, 4096, 4175], [3, 4620, 4679], [4, 5000, 5049], [3, 5632, 5663], [3, 8834, 8843],
  [3, 12288, 12297], [3, 12544, 12679], [3, 13312, 13327], [3, 30000, 30079], [4, 30000, 30079], [3, 32000, 32119], [4, 33000, 33179], [4, 35000, 35009], [3, 35100, 35199], [3, 37000, 37049], [3, 40000, 40119],
].map(([funcion, desde, hasta]) => ({ funcion: funcion as Funcion, desde: desde!, hasta: hasta! }))

export function leerRango(t: string): Rango {
  const m = /^([34]):(\d+)(?:-(\d+))?$/.exec(t)
  const r = m && { funcion: Number(m[1]) as Funcion, desde: Number(m[2]), hasta: Number(m[3] ?? m[2]) }
  if (!r || r.hasta < r.desde || r.hasta > 65535) throw new Error(`Rango no válido: «${t}». Ejemplo: 4:0-199`)
  return r
}

type Clave = `${number}:${number}`
export const palabra = (v: Volcado, f: number, d: number): number | undefined => v.registros[f]?.[d]
export function* registrosDe(v: Volcado): Generator<{ funcion: number; direccion: number; valor: number }> {
  for (const [f, regs] of Object.entries(v.registros)) for (const [d, valor] of Object.entries(regs)) yield { funcion: Number(f), direccion: Number(d), valor }
}
/** Cómo llama el perfil a cada palabra. */
export function nombres(p: Perfil | null): Map<Clave, string> {
  const m = new Map<Clave, string>()
  for (const r of p?.registros ?? []) for (let i = 0; i < r.palabras; i++) {
    const k: Clave = `${r.funcion}:${r.direccion + i}`
    m.set(k, [m.get(k), r.clave].filter(Boolean).join(', '))
  }
  return m
}

/** «53.2 V», «53,2», «-1200 W» → número, unidad y con cuántos decimales se escribió. */
export function leerValor(t: string): { valor: number; unidad: string; margen: number } {
  const m = /^\s*([+-]?\d+(?:[.,]\d+)?)\s*([^\d\s]*)\s*$/.exec(t)
  if (!m) throw new Error(`No entiendo «${t}». Ejemplo: "53.2 V"`)
  const n = m[1]!.replace(',', '.')
  return { valor: Number(n), unidad: m[2]!, margen: 10 ** -(n.split('.')[1]?.length ?? 0) }
}

export interface Pista { funcion: number; direccion: number; formato: string; escala: number; desplazamiento: number; crudo: number; valor: number; clave: string | null; documentado: boolean; puntos: number }
const ESCALAS = [0.1, 1, 0.01, 0.001, 10, 100]
const HABITUAL: Record<string, number[]> = { V: [0.1, 0.01, 0.001], A: [0.1, 0.01], W: [1, 10], '%': [1, 0.1], HZ: [0.01, 0.1], 'KWH': [0.1, 0.01, 1, 0.001], '°C': [1, 0.1], C: [1, 0.1] }

/** Qué registros podrían ser el valor que se ve en la pantalla. Primero los que el perfil ya explica así. */
export function adivinar(v: Volcado, texto: string, p: Perfil | null): Pista[] {
  const { valor, unidad, margen } = leerValor(texto)
  const u = unidad.toUpperCase()
  const nombre = nombres(p)
  const pistas: Pista[] = []
  const probar = (funcion: number, direccion: number, formato: string, n: number, penal: number) => {
    for (const desplazamiento of formato === 'u16' && (u === '°C' || u === 'C') ? [0, -100] : [0]) for (const escala of ESCALAS) for (const signo of n && valor < 0 !== n < 0 ? [-1] : [1]) {
      const x = n * escala * signo + desplazamiento
      const error = Math.abs(x - valor)
      if (error > margen * 1.001 || (n === 0 && valor !== 0)) continue
      const h = HABITUAL[u]?.indexOf(escala) ?? 0
      const clave = nombre.get(`${funcion}:${direccion}`) ?? null
      const documentado = p?.registros.some((r) => r.funcion === funcion && r.direccion === direccion && Math.abs(Math.abs(r.escala) - escala) < 1e-9 && (metricaDe(r.clave)?.unidad ?? r.unidad ?? '').toUpperCase() === u) ?? false
      pistas.push({ funcion, direccion, formato: signo < 0 ? `${formato} (signo al revés)` : formato, escala: escala * signo, desplazamiento, crudo: n, valor: Number(x.toFixed(4)), clave, documentado,
        puntos: (documentado ? 10 : 0) + (h < 0 ? -3 : 3 - h) - penal - (error / margen) - (signo < 0 ? 1 : 0) - (desplazamiento ? 0.5 : 0) })
    }
  }
  for (const { funcion, direccion, valor: a } of registrosDe(v)) {
    const b = palabra(v, funcion, direccion + 1)
    if (a > 32767) probar(funcion, direccion, 's16', a - 65536, 0)
    probar(funcion, direccion, 'u16', a, 0)
    if (u === '%' || u === '°C' || u === 'C') { if (a > 255) { probar(funcion, direccion, 'byte alto', a >> 8, 2); probar(funcion, direccion, 'byte bajo', a & 255, 2) } }
    // Un par de palabras solo aporta algo si las dos cuentan; si no, es el mismo u16 de antes.
    if (b !== undefined && a && b) {
      for (const [f, n] of [['32 bits, baja primero', b * 65536 + a], ['32 bits, alta primero', a * 65536 + b]] as const) probar(funcion, direccion, f, n > 2 ** 31 ? n - 2 ** 32 : n, 1.5)
    }
  }
  return pistas.sort((a, b) => b.puntos - a.puntos || a.direccion - b.direccion)
}

/** Con varios momentos («53.2 V» en uno y «52.8 V» en otro) solo sobrevive lo que encaja en todos. */
export function cruzar(rondas: Pista[][]): Pista[] {
  const k = (p: Pista) => `${p.funcion}:${p.direccion}:${p.formato.replace(/^[us]16/, '16')}:${p.escala}:${p.desplazamiento}`
  const [primera = [], ...resto] = rondas
  const otras = resto.map((r) => new Set(r.map(k)))
  return primera.filter((p) => otras.every((s) => s.has(k(p))))
}

export interface Diferencia { funcion: number; direccion: number; antes: number | null; despues: number | null; clave: string | null }
export function comparar(a: Volcado, b: Volcado, p: Perfil | null): Diferencia[] {
  const n = nombres(p), dif: Diferencia[] = []
  const claves = new Set<Clave>([...registrosDe(a), ...registrosDe(b)].map((r): Clave => `${r.funcion}:${r.direccion}`))
  for (const k of claves) {
    const [f, d] = k.split(':').map(Number) as [number, number]
    const antes = palabra(a, f, d) ?? null, despues = palabra(b, f, d) ?? null
    if (antes !== despues) dif.push({ funcion: f, direccion: d, antes, despues, clave: n.get(k) ?? null })
  }
  return dif.sort((x, y) => x.funcion - y.funcion || x.direccion - y.direccion)
}

/** Lee un registro del perfil dentro de un volcado. */
export function valorEn(v: Volcado, r: Perfil['registros'][number]) {
  const w = Array.from({ length: r.palabras }, (_, i) => palabra(v, r.funcion, r.direccion + i))
  return w.includes(undefined) ? null : { lectura: decodificar(r, w as number[]), crudo: r.tipo === 'ascii' ? null : crudo(r, w as number[]) }
}

export interface Tramo { funcion: Funcion; direccion: number; cantidad: number }
/** Tramos que ya se sabe que contestan: los del perfil que salieron en el volcado, o todos los leídos. */
export function tramosVivos(v: Volcado, p: Perfil | null, max: number, tope = 400): Tramo[] {
  if (p) {
    const vivos = p.registros.filter((r) => r.ritmo === 'rapida' || r.ritmo === 'lenta').filter((r) => valorEn(v, r))
    return planificar({ ...p, bloques: [] }, vivos)
  }
  const tramos: Tramo[] = []
  let total = 0
  for (const { funcion, direccion } of [...registrosDe(v)].sort((a, b) => a.funcion - b.funcion || a.direccion - b.direccion)) {
    const u = tramos.at(-1)
    if (total >= tope) break
    if (u && u.funcion === funcion && u.direccion + u.cantidad === direccion && u.cantidad < max) u.cantidad++
    else tramos.push({ funcion: funcion as Funcion, direccion, cantidad: 1 })
    total++
  }
  return tramos
}

export interface Seguimiento { funcion: number; direccion: number; primero: number; ultimo: number; min: number; max: number; cambios: number; lecturas: number }
export interface Cambio { ts: string; funcion: number; direccion: number; de: number; a: number }
export async function vigilar(m: Maestro, id: number, tramos: Tramo[], ms: number, senal: AbortSignal, alCambiar: (c: Cambio) => void, alVuelta?: (n: number, falta: number) => void): Promise<Seguimiento[]> {
  const s = new Map<Clave, Seguimiento>()
  const fin = Date.now() + ms
  let fallos = 0
  for (let n = 1; Date.now() < fin && !senal.aborted; n++) {
    for (const t of tramos) {
      if (senal.aborted) break
      const w = await m.leer({ id, ...t }).catch((e: unknown) => {
        if (!(e instanceof ErrorModbus) || e.fallo === 'cerrado' || ++fallos > 20) throw e
        return null
      })
      if (w) fallos = 0
      w?.forEach((valor, i) => {
        const direccion = t.direccion + i, k: Clave = `${t.funcion}:${direccion}`
        const x = s.get(k)
        if (!x) return void s.set(k, { funcion: t.funcion, direccion, primero: valor, ultimo: valor, min: valor, max: valor, cambios: 0, lecturas: 1 })
        if (x.ultimo !== valor) { alCambiar({ ts: new Date().toISOString(), funcion: t.funcion, direccion, de: x.ultimo, a: valor }); x.cambios++ }
        Object.assign(x, { ultimo: valor, min: Math.min(x.min, valor), max: Math.max(x.max, valor), lecturas: x.lecturas + 1 })
      })
    }
    alVuelta?.(n, Math.max(0, fin - Date.now()))
    if (!tramos.length) break
  }
  return [...s.values()]
}
