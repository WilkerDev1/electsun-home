import { creceConTamano, ESTADOS_INVERSOR, metricaDe, type MsgEvento, pasaPorLaEntrada, type Perfil, vecesTope } from '@electsun/contratos'

type Registro = Perfil['registros'][number]
export type Valor = number | string
export type Lectura =
  | { ok: true; valor: Valor }
  /** `ausente`: el equipo dice que no hay dato. `invalido`: llegó algo que no puede ser cierto. */
  | { ok: false; motivo: 'ausente' | 'invalido'; detalle: string }

const redondear = (n: number) => Number(n.toFixed(6))
const s16 = (n: number) => (n << 16) >> 16

export function textoAscii(palabras: readonly number[], intercambiado = false): string {
  const b = Buffer.from(palabras.flatMap((p) => (intercambiado ? [p & 0xff, p >> 8] : [p >> 8, p & 0xff])))
  return b.toString('latin1').replace(/[\0\xff\s]+$/g, '').replace(/^[\0\xff\s]+/g, '')
}

/** El número tal como viaja, sin escala. */
export function crudo(r: Registro, w: readonly number[]): number {
  const [a = 0, b = 0] = w
  switch (r.tipo) {
    case 's16': return s16(a)
    case 'u32le': return b * 0x10000 + a
    case 'u32be': return a * 0x10000 + b
    case 's32le': return (b << 16) | a
    case 's32be': return (a << 16) | b
    case 'u8': return r.byte === 'alto' ? a >> 8 : a & 0xff
    case 's8': return ((r.byte === 'alto' ? a >> 8 : a & 0xff) << 24) >> 24
    default: return a
  }
}

/** Desde aquí puede ser uno de varios, y por la entrada del sitio pasa lo de todos. */
const DE_PLANTA_KW = 20, MUCHOS = 10
/**
 * Por cuánto crece el tope de esa clave en un inversor de `kw`. Desde el cable no se ve cuántos hay: en uno grande, lo de la entrada
 * se deja pasar con holgura, y quien sabe cuántos son lo vuelve a mirar al recibirlo.
 */
const crece = (clave: string, kw: number | null): number => (!creceConTamano(clave) ? 1 : vecesTope((kw ?? 0) * ((kw ?? 0) >= DE_PLANTA_KW && pasaPorLaEntrada(clave) ? MUCHOS : 1)))

/** `kw`: el tamaño del inversor. Nulo: no se sabe, y vale el tope de una casa. */
export function fueraDeRango(clave: string, v: number, kw: number | null = null): string | null {
  const m = metricaDe(clave), veces = crece(clave, kw)
  if (!Number.isFinite(v)) return 'no es un número'
  if (!m) return null
  if (m.min !== undefined && v < m.min * veces) return `${v} por debajo de ${m.min * veces}`
  if (m.max !== undefined && v > m.max * veces) return `${v} por encima de ${m.max * veces}`
  return null
}

export function decodificar(r: Registro, w: readonly number[], kw: number | null = null): Lectura {
  if (w.length < r.palabras) return { ok: false, motivo: 'invalido', detalle: 'respuesta corta' }
  if (r.tipo === 'ascii') {
    const t = textoAscii(w, r.byte === 'intercambiado')
    if (!t) return { ok: false, motivo: 'ausente', detalle: 'vacío' }
    return /^[\x20-\x7e]+$/.test(t) ? { ok: true, valor: t } : { ok: false, motivo: 'invalido', detalle: 'no es texto' }
  }
  const n = crudo(r, w)
  // Las hojas de los fabricantes dan el valor «sin dato» unas veces con signo y otras sin él.
  const sinSigno = r.tipo.endsWith('32le') || r.tipo.endsWith('32be') ? n >>> 0 : r.tipo.endsWith('8') ? n & 0xff : n & 0xffff
  if (r.ausente.includes(n) || r.ausente.includes(sinSigno)) return { ok: false, motivo: 'ausente', detalle: 'el equipo no tiene el dato' }
  if (r.tipo === 'bits') return { ok: true, valor: n }
  if (r.enums) {
    const t = r.enums[String(n)]
    // «Sin alarma» es un cero, no un texto: así nadie lo toma por un aviso.
    if (tipoAviso(r.clave) && (t === 'Sin falla' || (n === 0 && !t))) return { ok: true, valor: 0 }
    if (r.clave === 'inversor.estado') {
      return t && (ESTADOS_INVERSOR as readonly string[]).includes(t) ? { ok: true, valor: t } : { ok: false, motivo: 'invalido', detalle: `estado desconocido: ${n}` }
    }
    return { ok: true, valor: t ?? `Código ${n}` }
  }
  const v = redondear(n * r.escala + r.desplazamiento)
  const mal = fueraDeRango(r.clave, v, kw)
  return mal ? { ok: false, motivo: 'invalido', detalle: mal } : { ok: true, valor: v }
}

export interface Aviso {
  codigo: string; texto: string; gravedad: 'info' | 'aviso' | 'critica'; tipo: 'alarma' | 'falla'
  /** De quién es y qué cuenta. Salen del perfil. */
  clase: MsgEvento['clase']; asunto: MsgEvento['asunto']
  /** Registro del que salió: solo si vuelve a leerse se puede dar por terminado. */
  registro: string
}

const tipoAviso = (clave: string): Aviso['tipo'] | null => (clave.startsWith('falla.') ? 'falla' : clave.startsWith('alarma.') ? 'alarma' : null)
/** Lo que el perfil no declara lo dice la clave: `alarma.bms.*` es de la batería; lo demás, del equipo. */
const porClave = (clave: string): Pick<Aviso, 'clase' | 'asunto'> => ({ clase: clave.includes('.bms.') ? 'bateria' : 'equipo', asunto: 'otro' })

/** Alarmas y fallas encendidas en un registro, sean bits sueltos o un único código. */
export function avisosDe(r: Registro, w: readonly number[]): Aviso[] {
  const tipo = tipoAviso(r.clave)
  if (!tipo) return []
  const n = crudo(r, w)
  const registro = r.clave
  if (r.bits) {
    const avisos: Aviso[] = []
    for (let b = 0; b < 16; b++) if (n & (1 << b)) {
      const d = r.bits[b] ?? { codigo: `${r.clave}.b${b}`, texto: `Aviso sin documentar (${r.descripcion}, bit ${b})`, gravedad: 'aviso' as const, ...porClave(r.clave) }
      avisos.push({ ...d, tipo, registro })
    }
    return avisos
  }
  // Algunos equipos ponen el estado normal y las fallas en el mismo registro: esos códigos se marcan «Sin falla».
  if (r.enums && n !== 0 && r.enums[String(n)] !== 'Sin falla') {
    const sentido = r.porCodigo?.[n] ?? porClave(r.clave)
    const gravedad = tipo === 'falla' && sentido.clase !== 'red' ? 'critica' : 'aviso'
    return [{ codigo: `${r.clave}.${n}`, texto: r.enums[String(n)] ?? `Código ${n} sin documentar`, gravedad, ...sentido, tipo, registro }]
  }
  return []
}
