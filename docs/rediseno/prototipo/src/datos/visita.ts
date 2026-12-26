import preventivo from '../../../../../packages/contracts/plantillas/preventivo.json' with { type: 'json' }
import { casoDe, corteDe, fechaHace, historialDe, horaTecho, type Caso } from './ficha.ts'
import { diaFlota, estadoDe, FLOTA, sistemaDe, type Item } from './flota.ts'
import { balance, num, sol } from './modelo.ts'
import { calleDe, lecturas, PANEL, stringsDe } from './sistemas.ts'

/**
 * La visita, sin nada de pantalla. Los pasos son datos: los de la preventiva salen de `packages/contracts/plantillas/preventivo.json`, y los de la
 * correctiva, de lo que hay que revisar en ese sistema. Las reglas (`visible`, `esMala`, `faltantes`, `avance`) son las de `packages/contracts/src/visita.ts`.
 * Lo que aquí se añade a la plantilla: `toca`, `peligro`, `espera` y los pasos de cortar y volver a encender.
 */
export type TipoCampo = 'si_no' | 'numero' | 'opcion' | 'texto' | 'foto' | 'medicion_inversor'
export type Severidad = 'baja' | 'media' | 'alta'
export type TipoHallazgo = 'averia' | 'suciedad' | 'sombra' | 'aves' | 'danio_fisico' | 'monitoreo' | 'inversor' | 'bateria' | 'mejora' | 'expansion' | 'otro'
export interface Campo {
  id: string; etiqueta: string; tipo: TipoCampo; ayuda?: string; repetirPor?: 'string' | 'bateria'; unidad?: string; min?: number; max?: number; opciones?: { valor: string; etiqueta: string }[]; minimo?: number; metrica?: string; obligatorio?: boolean
  siFalla?: ('hallazgo' | 'foto' | 'nota')[]; hallazgo?: { titulo?: string; tipo: TipoHallazgo; severidad: Severidad }; fallaCon?: string[]; siCampo?: { campo: string; valores: string[] }
  /** Hay que abrir un conector, un fusible o un borne: solo después de cortar y comprobar. */
  toca?: boolean
  /** Lo que se mide puede matar. */
  peligro?: boolean
  /** Lo que debería dar, en palabras. */
  espera?: string
}
/** Un aparato que se abre y se bloquea. */
export interface Corte { id: string; nombre: string; eq: string }
export interface PasoV {
  id: string; titulo: string; ayuda?: string; aplicaA: string[]; campos: Campo[]
  /** `corta`: abrir, bloquear y comprobar el cero. `enciende`: cerrar en orden contrario y ver que vuelve a dar. */
  clase?: 'corta' | 'enciende'; abre?: Corte[]; cero?: { que: string; u: 'A' | 'V' }
}
export interface Plantilla { id: string; titulo: string; pasos: PasoV[] }
export type Respuesta = number | string | boolean | { noMedido: string } | null
export type Respuestas = Record<string, Respuesta>
export interface FotoV { id: string; campo: string; h: number; n: number; /** Lo marcado encima con el dedo, en una caja de 100 × 75. */ marcas?: string[] }
/** Equipo cambiado: sale uno y entra otro, con la serie leída por la cámara o escrita. */
export interface CambioV { id: string; eq: string; que: string; sale: string; entra: string; serie: string; h: number }
export interface HallazgoV { id: string; campo?: string; tipo: TipoHallazgo; severidad: Severidad; titulo: string; nota: string; eq: string; /** `aqui`: se arregló en la visita. */ queda: 'aqui' | 'pendiente' | null; foto?: string }
export interface PropuestaV { id: string; tipo: 'mejora' | 'expansion'; que: string; n: number; por: string }

export interface Instancia { id: string; nombre: string }
export interface Contexto { tipo: string; string: Instancia[]; bateria: Instancia[] }
export interface Hueco { paso: PasoV; campo: Campo; clave: string; etiqueta: string; de?: Instancia }

// ── Reglas (las mismas que el servidor) ──
export const contextoDe = (x: Item): Contexto => { const s = sistemaDe(x), S = stringsDe(s), b = s.equipos.find((e) => e.id === 'bateria')?.cantidad ?? 0; return { tipo: x.tipo, string: S.map((_, i) => ({ id: `s${i}`, nombre: `String ${i + 1}` })), bateria: Array.from({ length: b }, (_, i) => ({ id: `b${i}`, nombre: b > 1 ? `Batería ${i + 1}` : 'Batería' })) } }
export const camposDe = (paso: PasoV, c: Contexto): Hueco[] => paso.campos.flatMap((campo) => (!campo.repetirPor ? [{ paso, campo, clave: campo.id, etiqueta: campo.etiqueta }] : c[campo.repetirPor].map((de) => ({ paso, campo, clave: `${campo.id}#${de.id}`, etiqueta: c[campo.repetirPor!].length > 1 ? `${campo.etiqueta}, ${de.nombre.toLowerCase()}` : campo.etiqueta, de }))))
export const pasosDe = (p: Plantilla, c: Contexto) => p.pasos.filter((q) => q.aplicaA.includes(c.tipo))
const normal = (v: Respuesta) => (v === true ? 'si' : v === false ? 'no' : String(v))
export const vacia = (v: Respuesta | undefined) => v === undefined || v === null || v === ''
export const noMedido = (v: Respuesta | undefined): v is { noMedido: string } => typeof v === 'object' && v !== null
export const visible = (h: Hueco, r: Respuestas) => !h.campo.siCampo || h.campo.siCampo.valores.includes(normal(r[h.campo.siCampo.campo] ?? null))
export function esMala(campo: Campo, v: Respuesta | undefined): boolean {
  if (vacia(v) || noMedido(v) || !campo.siFalla?.length) return false
  if (typeof v === 'number') return (campo.min !== undefined && v < campo.min) || (campo.max !== undefined && v > campo.max)
  return campo.fallaCon?.includes(normal(v!)) ?? false
}
const contestado = (h: Hueco, r: Respuestas, fotos: FotoV[]) => (h.campo.tipo === 'foto' ? fotos.filter((f) => f.campo === h.clave).length >= (h.campo.minimo ?? 1) : !vacia(r[h.clave]))

// ── Lo que se guarda de una visita ──
export interface Lectura { h: number; valores: Record<string, number> }
export interface Trabajo {
  id: string; fase: 'lista' | 'camino' | 'sitio' | 'enviada'; salio?: number; llego?: number; termino?: number; paso: string | null
  r: Respuestas; fotos: FotoV[]; hallazgos: HallazgoV[]; propuestas: PropuestaV[]; lecturas: Lectura[]; /** Respuestas que puso el inversor y nadie ha tocado. */ del: string[]
  lleva: string[]; abierto: Record<string, number>; cero: number | null; ceroH?: number; cerrado: Record<string, number>; /** Se deja apagado a propósito, con su porqué. */ apagado?: string
  piezas: Record<string, number>; cambios: CambioV[]; /** Notas sueltas, por puesto. */ notas: Record<string, string>; /** Antes de abrir: guantes, pinza probada. */ seguro: string[]; /** Dónde se tocó por última vez: se sigue en cualquiera. */ en?: 'tableta' | 'teléfono' | 'computadora'; /** Horas de más que se queda. */ extra?: number; /** Por qué no siguió: la visita vuelve a la oficina con todo lo anotado. */ problema?: { caso: 'nadie' | 'pieza' | 'tiempo' | 'no_puedo'; h: number; detalle: string }; resumen?: string; firma?: { trazo: string; nombre: string; h: number } | { ausente: true; h: number }
}
export const nuevo = (id: string): Trabajo => ({ id, fase: 'lista', paso: null, r: {}, fotos: [], hallazgos: [], propuestas: [], lecturas: [], del: [], lleva: [], abierto: {}, cero: null, cerrado: {}, piezas: {}, cambios: [], notas: {}, seguro: [] })

export type EstadoCorte = 'puesto' | 'cortando' | 'cortado' | 'vivo' | 'encendido'
/** Dónde va el corte de esta visita. `vivo`: se abrió todo, pero la medida no da cero. */
export function corteEn(p: PasoV | undefined, t: Trabajo): EstadoCorte {
  if (!p?.abre) return 'puesto'
  if (p.abre.every((a) => t.cerrado[a.id] !== undefined)) return 'encendido'
  if (!p.abre.every((a) => t.abierto[a.id] !== undefined)) return Object.keys(t.abierto).length ? 'cortando' : 'puesto'
  return t.cero === null ? 'cortando' : Math.abs(t.cero) < 0.05 ? 'cortado' : 'vivo'
}
/** Lo que impide enviar o dar un paso por hecho. `clave` es a dónde llevar a quien lo toque. */
export interface Falta { paso: string; clave: string; texto: string }
export function faltaEn(paso: PasoV, c: Contexto, t: Trabajo, corte?: PasoV): Falta[] {
  if (paso.clase === 'corta') { const e = corteEn(paso, t); return e === 'cortado' || e === 'encendido' || t.apagado ? [] : [...paso.abre!.filter((a) => t.abierto[a.id] === undefined).map((a) => ({ paso: paso.id, clave: a.id, texto: `Abrir: ${a.nombre.toLowerCase()}` })), { paso: paso.id, clave: 'cero', texto: e === 'vivo' ? 'La medida no da cero' : 'Comprobar el cero' }] }
  if (paso.clase === 'enciende') return corteEn(corte, t) === 'encendido' || t.apagado ? [] : [{ paso: paso.id, clave: 'enciende', texto: 'Volver a encender' }]
  return camposDe(paso, c).filter((h) => visible(h, t.r)).flatMap((h) => faltaHueco(h, t))
}
/** El resumen siempre tiene borrador, así que nunca falta. */
export function faltaHueco(h: Hueco, t: Trabajo): Falta[] {
    const F: Falta[] = [], pon = (texto: string, clave = h.clave) => F.push({ paso: h.paso.id, clave, texto })
    if (h.campo.id === 'resumen_cliente') return F
    if (h.campo.obligatorio && !contestado(h, t.r, t.fotos)) pon(h.campo.tipo === 'foto' ? `Foto${/^antes/.test(h.campo.id) ? ' de antes' : /^despues/.test(h.campo.id) ? ' de después' : ''}: ${h.etiqueta.toLowerCase()}` : h.etiqueta)
    if (esMala(h.campo, t.r[h.clave])) {
      const z = t.hallazgos.find((q) => q.campo === h.clave)
      if (h.campo.siFalla!.includes('hallazgo') && !z?.queda) pon(`${h.etiqueta}: qué pasa`)
      if ((h.campo.siFalla!.includes('foto') || h.campo.siFalla!.includes('hallazgo')) && !t.fotos.some((f) => f.campo === h.clave)) pon(`${h.etiqueta}: foto`)
      if (h.campo.siFalla!.includes('nota') && vacia(t.r[`${h.clave}:nota`])) pon(`${h.etiqueta}: por qué`)
    }
    return F
}
export const corteDePlantilla = (P: PasoV[]) => P.find((p) => p.clase === 'corta')
export const faltantes = (P: PasoV[], c: Contexto, t: Trabajo) => P.flatMap((p) => faltaEn(p, c, t, corteDePlantilla(P)))
/** De 0 a 1, contando solo lo obligatorio y los dos pasos del corte. */
export function avance(P: PasoV[], c: Contexto, t: Trabajo) {
  const O = P.flatMap((p) => (p.clase ? [] : camposDe(p, c).filter((h) => h.campo.obligatorio && visible(h, t.r)))), K = P.filter((p) => p.clase)
  return (O.filter((h) => contestado(h, t.r, t.fotos)).length + K.filter((p) => !faltaEn(p, c, t, corteDePlantilla(P)).length).length) / Math.max(1, O.length + K.length)
}
export type NotaPaso = 'vacio' | 'medias' | 'listo' | 'ojo'
export function notaPaso(p: PasoV, c: Contexto, t: Trabajo, corte?: PasoV): NotaPaso {
  const F = faltaEn(p, c, t, corte), H = p.clase ? [] : camposDe(p, c).filter((h) => visible(h, t.r))
  const algo = p.clase === 'corta' ? Object.keys(t.abierto).length > 0 : p.clase === 'enciende' ? Object.keys(t.cerrado).length > 0 : H.some((h) => contestado(h, t.r, t.fotos))
  return !F.length && (algo || t.apagado) ? (H.some((h) => esMala(h.campo, t.r[h.clave])) ? 'ojo' : 'listo') : algo ? 'medias' : 'vacio'
}
/** El paso que toca bornes está cerrado hasta que el corte da cero. No se salta ni entrando desde la lista. */
export const bloqueado = (p: PasoV, P: PasoV[], t: Trabajo) => { const k = corteDePlantilla(P); return !!k && p.campos.some((c) => c.toca) && corteEn(k, t) !== 'cortado' && corteEn(k, t) !== 'encendido' }

// ── Puestos: lo que hay que hacer, junto al equipo donde se hace ──
/** El técnico elige el orden, así que la visita no es una fila de pasos: son equipos con cosas pendientes. */
export type PuestoId = 'llegada' | 'paneles' | 'strings' | 'inversor' | 'link' | 'bateria' | 'tablero' | 'medidor' | 'corte' | 'cierre'
export interface Puesto { id: PuestoId; nombre: string; /** Con el sistema andando. */ H: Hueco[]; /** Solo con todo cortado. */ K: Hueco[] }
const NOMBRE_PUESTO: Record<PuestoId, string> = { llegada: 'Llegada', paneles: 'Paneles', strings: 'Strings', inversor: 'Inversor', link: 'Electsun Link', bateria: 'Batería', tablero: 'Protecciones', medidor: 'La calle', corte: 'Corte', cierre: 'Cierre' }
/** Dónde se hace cada cosa. A la plantilla le falta decirlo: sería un `equipo` en cada campo. Lo que no esté aquí va por su paso. */
const SITIO: Record<string, PuestoId> = { antes_paneles: 'paneles', despues_paneles: 'paneles', limpieza_hecha: 'paneles', suciedad: 'paneles', sombras: 'paneles', antes_inversor: 'inversor', polaridad: 'inversor', limite: 'inversor', monitoreo_en_linea: 'link', luz_link: 'link', dbm: 'link', rs485: 'link', antes_tablero: 'tablero', terminales_ok: 'tablero', reapriete_hecho: 'tablero', bornes_calle: 'tablero', protector: 'tablero', v_respaldo: 'tablero', bornes_ok: 'bateria', rejillas: 'bateria', carga_bat: 'bateria', dif_bornes: 'bateria', apriete: 'bateria', string_voc: 'strings', string_aislamiento: 'strings', voc_3: 'strings', fusible_3: 'strings', mc4_3: 'strings', lavado: 'paneles', v_medidor: 'medidor' }
const POR_PASO: Record<string, PuestoId> = { llegada: 'llegada', inversor_lectura: 'inversor', inversor_estado: 'inversor', paneles: 'paneles', strings: 'strings', protecciones: 'tablero', respaldo: 'tablero', red: 'medidor', bateria: 'bateria', trabajo: 'cierre', cierre: 'cierre' }
/** El puesto del problema, en una correctiva: ahí van la causa, el arreglo y las fotos de antes y después. */
export const puestoDelCaso = (x: Item): PuestoId => (x.estado === 'falla' ? 'strings' : x.estado === 'sinluz' ? 'medidor' : x.estado === 'sindatos' ? 'link' : x.nombre === 'Finca Constanza' ? 'bateria' : 'paneles')
const ORDEN_PUESTOS: PuestoId[] = ['llegada', 'paneles', 'strings', 'inversor', 'link', 'tablero', 'medidor', 'bateria', 'corte', 'cierre']
export function puestosDe(P: PasoV[], c: Contexto, x: Item): Puesto[] {
  const M = new Map<PuestoId, Puesto>(), de = (id: PuestoId) => { let q = M.get(id); if (!q) M.set(id, (q = { id, nombre: NOMBRE_PUESTO[id], H: [], K: [] })); return q }
  for (const p of P) { if (p.clase) { de('corte'); continue } for (const h of camposDe(p, c)) { const k = h.campo.id, id = SITIO[k] ?? (/_falla$/.test(k) || p.id === 'arreglo' ? puestoDelCaso(x) : (POR_PASO[p.id] ?? 'inversor')); (h.campo.toca ? de(id).K : de(id).H).push(h) } }
  // En una correctiva, las fotos de después y el arreglo van al final de su puesto, no entre las de antes.
  const fin = (h: Hueco) => (h.paso.id === 'arreglo' ? 1 : alFinal(h) ? 2 : 0); for (const q of M.values()) q.H.sort((a, b) => fin(a) - fin(b))
  return ORDEN_PUESTOS.flatMap((id) => (M.has(id) ? [M.get(id)!] : []))
}
/** Cierre de un puesto: el arreglo y las fotos de después van al final, detrás de lo que se hace con todo cortado. */
export const alFinal = (h: Hueco) => h.paso.id === 'arreglo' || /^despues|limpieza/.test(h.campo.id)
export interface Cuenta { hecho: number; de: number; /** Algo salió mal ahí. */ ojo: boolean; /** Lo que queda pide cortar. */ candado: boolean; F: Falta[] }
export function cuentaDe(q: Puesto, P: PasoV[], t: Trabajo): Cuenta {
  const k = corteDePlantilla(P), e = corteEn(k, t)
  if (q.id === 'corte') { const F = [...(k ? faltaEn(k, { tipo: '', string: [], bateria: [] }, t, k) : []), ...(e === 'cortado' && !t.apagado ? [{ paso: 'encender', clave: 'enciende', texto: 'Volver a encender' }] : [])], n = (k?.abre?.length ?? 0) * 2 + 1; return { hecho: t.apagado ? n : Object.keys(t.abierto).length + (t.cero !== null && e !== 'vivo' ? 1 : 0) + Object.keys(t.cerrado).length, de: n, ojo: e === 'vivo', candado: false, F: e === 'encendido' || t.apagado ? [] : F } }
  const V = [...q.H, ...q.K].filter((h) => h.campo.obligatorio && h.campo.id !== 'resumen_cliente' && visible(h, t.r)), F = [...q.H, ...q.K].filter((h) => visible(h, t.r)).flatMap((h) => faltaHueco(h, t)), firma = q.id === 'cierre' ? 1 : 0; if (firma && !t.firma) F.push({ paso: 'cierre', clave: 'firma', texto: 'La firma' })
  const mal = new Set(F.map((f) => f.clave.split(':')[0])), libres = q.H.some((h) => mal.has(h.clave))
  return { hecho: V.filter((h) => !mal.has(h.clave)).length + (firma && t.firma ? 1 : 0), de: V.length + firma, ojo: [...q.H, ...q.K].some((h) => h.campo.siFalla?.includes('hallazgo') && esMala(h.campo, t.r[h.clave]) && t.hallazgos.find((z) => z.campo === h.clave)?.queda !== 'aqui') || t.hallazgos.some((z) => (z.campo?.startsWith(`+${q.id}:`) || (z.campo === 'flojo' && q.id === 'strings')) && z.queda !== 'aqui'), candado: F.length > 0 && !libres && q.id !== 'cierre' && e !== 'cortado' && e !== 'encendido', F }
}
/** Lo que ese puesto deja hacer ya. Lo de tocar bornes está cerrado hasta que la medida da cero, y se vuelve a cerrar al encender. */
export const abiertoK = (P: PasoV[], t: Trabajo) => corteEn(corteDePlantilla(P), t) === 'cortado'
/** Qué conviene hacer ahora. Es una sugerencia: se puede ir a cualquiera. */
export function sugiere(L: Puesto[], P: PasoV[], t: Trabajo, menos?: PuestoId): Puesto | null {
  const C = new Map(L.map((q) => [q.id, cuentaDe(q, P, t)])), e = corteEn(corteDePlantilla(P), t), falta = (q: Puesto) => C.get(q.id)!.F.length > 0, otro = L.filter((q) => q.id !== menos)
  if (e === 'cortando' || e === 'vivo') return otro.find((q) => q.id === 'corte') ?? null
  if (e === 'cortado') return otro.find((q) => q.K.length && q.K.some((h) => faltaHueco(h, t).length)) ?? otro.find((q) => q.id === 'corte') ?? null
  return otro.find((q) => q.id !== 'corte' && q.id !== 'cierre' && falta(q) && !C.get(q.id)!.candado) ?? otro.find((q) => q.id === 'corte' && falta(q)) ?? otro.find((q) => q.id === 'cierre') ?? null
}

// ── Plantillas ──
const TODOS = ['hibrido', 'inyeccion', 'aislado']
/** Lo que en la plantilla obliga a abrir algo. Al servidor le falta decirlo: sería un `toca: true` en el propio campo. */
const TOCA = new Set(['terminales_ok', 'bornes_ok', 'reapriete_hecho', 'string_voc', 'string_aislamiento']), PELIGRO = new Set(['string_voltaje', 'string_voc', 'v_l1_l2', 'v_l1_n', 'v_l2_n', 'v_respaldo'])
/** Qué se abre en cada tipo de sistema, en orden: primero lo que lleva carga. */
export const abreDe = (x: Item, que: 'todo' | 'calle' | 'bateria' | 'dc' = 'todo'): Corte[] => {
  const salida: Corte = { id: 'salida', nombre: 'Breaker de salida', eq: 'tablero' }, dc: Corte = { id: 'dc', nombre: 'Seccionador DC', eq: 'inversor' }, bat: Corte = { id: 'bat', nombre: 'Breaker de la batería', eq: 'bateria' }, calle: Corte = { id: 'calle', nombre: 'Breaker de la calle', eq: 'medidor' }
  if (que === 'calle') return [calle]
  if (que === 'bateria') return [bat]
  return [...(x.tipo === 'inyeccion' ? [salida] : x.tipo === 'hibrido' ? [calle, salida] : [salida]), dc, ...(x.planta.bateriaKwh > 0 && que === 'todo' ? [bat] : [])]
}
/** Junta lo que toca bornes en un solo paso, entre cortar y volver a encender: se corta una vez y se enciende una vez. */
export function conCorte(p: Plantilla, x: Item, cero: PasoV['cero'], abre = abreDe(x)): Plantilla {
  const toca = p.pasos.flatMap((q) => (q.aplicaA.includes(x.tipo) ? q.campos.filter((c) => c.toca) : [])); if (!toca.length) return p
  const limpios = p.pasos.map((q) => ({ ...q, campos: q.campos.filter((c) => !c.toca) })).filter((q) => q.campos.length), en = limpios.findIndex((q) => q.id === 'trabajo' || q.id === 'arreglo')
  const medio: PasoV[] = [{ id: 'cortar', titulo: 'Cortar', aplicaA: TODOS, campos: [], clase: 'corta', abre, cero }, { id: 'cortado', titulo: 'Con todo cortado', aplicaA: TODOS, campos: toca }], fin: PasoV = { id: 'encender', titulo: 'Volver a encender', aplicaA: TODOS, campos: [], clase: 'enciende' }
  const arreglo = limpios[en]?.id === 'arreglo'
  return { ...p, pasos: [...limpios.slice(0, en), ...medio, ...(arreglo ? [limpios[en]!] : []), fin, ...limpios.slice(en + (arreglo ? 1 : 0))] }
}
const BASE = preventivo as unknown as Plantilla
const de = (paso: string, ...ids: string[]) => { const p = BASE.pasos.find((q) => q.id === paso)!; return p.campos.filter((c) => !ids.length || ids.includes(c.id)) }
export function preventivaDe(x: Item): Plantilla {
  const marca = (c: Campo): Campo => ({ ...c, toca: TOCA.has(c.id) || undefined, peligro: PELIGRO.has(c.id) || undefined })
  // La plantilla es residencial: en los trifásicos grandes la calle es de 480 V.
  const red = (c: Campo): Campo => (x.kwp <= 25 || x.tipo !== 'inyeccion' ? c : c.id === 'v_l1_l2' ? { ...c, min: 432, max: 508 } : c.id === 'v_l1_n' || c.id === 'v_l2_n' ? { ...c, min: 249, max: 293 } : c)
  return conCorte({ ...BASE, pasos: BASE.pasos.map((p) => ({ ...p, campos: p.campos.map(marca).map(red) })) }, x, { que: 'Corriente en los strings, con pinza', u: 'A' })
}
const si = (id: string, etiqueta: string, extra: Partial<Campo> = {}): Campo => ({ id, etiqueta, tipo: 'si_no', obligatorio: true, siFalla: ['hallazgo'], fallaCon: ['no'], ...extra })
const mide = (id: string, etiqueta: string, unidad: string, min: number, max: number, extra: Partial<Campo> = {}): Campo => ({ id, etiqueta, tipo: 'numero', unidad, min, max, obligatorio: true, siFalla: ['nota'], ...extra })
const clavea = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_')
const op = (id: string, etiqueta: string, O: string[], extra: Partial<Campo> = {}): Campo => ({ id, etiqueta, tipo: 'opcion', obligatorio: true, opciones: O.map((t) => ({ valor: clavea(t), etiqueta: t })), ...extra })
/** Lo que toca el técnico y cómo se le cuenta al cliente. */
type Dicho = [boton: string, cliente: string]
interface Receta { titulo: string; antes: Campo[]; toca: Campo[]; causas: Dicho[]; hecho: Dicho[]; piezas: [string, string][]; abre: Corte[]; cero: PasoV['cero']; foto: string }
function recetaDe(x: Item, ahora: number): Receta {
  const s = sistemaDe(x), S = stringsDe(s)
  if (x.estado === 'falla') { const v = S[2]! * PANEL.voc * 0.99; return { titulo: 'String 3 sin corriente', abre: abreDe(x), cero: { que: `Corriente en los ${S.length} strings, con pinza`, u: 'A' }, foto: 'Conector o fusible',
    antes: [si('polaridad', 'El seccionador DC se ve sin quemaduras', { hallazgo: { titulo: 'El seccionador DC tiene marcas de calor', tipo: 'averia', severidad: 'alta' } })],
    toca: [mide('voc_3', 'Tensión del string 3, en el seccionador', 'V', Math.round(v * 0.93), Math.round(v * 1.05), { peligro: true, toca: true, espera: `${num(v, 0)} V`, siFalla: ['nota'] }), si('fusible_3', 'El fusible da continuidad', { toca: true, hallazgo: { titulo: 'Fusible del string 3 quemado', tipo: 'averia', severidad: 'media' } }), si('mc4_3', 'Los conectores MC4 están sanos', { toca: true, hallazgo: { titulo: 'Conector MC4 quemado en el string 3', tipo: 'averia', severidad: 'alta' } })],
    causas: [['Conector MC4', 'Un conector de los paneles estaba quemado'], ['Fusible', 'Un fusible de los paneles estaba quemado'], ['Panel dañado', 'Había un panel dañado'], ['Cable cortado', 'Había un cable cortado en el techo'], ['Entrada del inversor', 'Una entrada del inversor no responde']], hecho: [['Cambié el conector', 'Se cambió el conector'], ['Cambié el fusible', 'Se cambió el fusible'], ['Cambié el panel', 'Se cambió el panel'], ['Reparé el cable', 'Se reparó el cable'], ['Quedó aislado', 'Ese grupo de paneles queda desconectado, por seguridad']], piezas: [['mc4', 'Conector MC4'], ['fusible', 'Fusible gPV 15 A'], ['panel', 'Panel 590 W']] } }
  if (x.estado === 'sinluz') return { titulo: 'No llega luz de la calle', abre: abreDe(x, 'calle'), cero: { que: 'Tensión en los bornes del breaker', u: 'V' }, foto: 'Medidor y breaker',
    antes: [mide('v_medidor', 'Tensión en el medidor', 'V', 208, 252, { peligro: true, espera: '240 V si hay luz' }), mide('v_respaldo', 'Salida de respaldo', 'V', 220, 250, { peligro: true, espera: '240 V' })],
    toca: [si('bornes_calle', 'Bornes firmes y sin quemaduras', { toca: true, hallazgo: { titulo: 'Bornes de la calle quemados', tipo: 'averia', severidad: 'alta' } }), si('protector', 'El protector de sobretensión está sano', { toca: true, hallazgo: { titulo: 'Protector de sobretensión disparado', tipo: 'averia', severidad: 'media' } })],
    causas: [['Se fue la luz en el sector', 'Se fue la luz en todo el sector'], ['Breaker disparado', 'El breaker de la calle estaba disparado'], ['Bornes quemados', 'Los bornes de la entrada de la calle estaban quemados'], ['Problema en el medidor', 'El medidor de la distribuidora tiene un problema']], hecho: [['Nada, es de la calle', 'Tu sistema está bien y te sostiene mientras vuelve'], ['Repuse el breaker', 'Se repuso el breaker'], ['Rehíce los bornes', 'Se rehicieron los bornes'], ['Llamé a la distribuidora', 'Se reportó a la distribuidora']], piezas: [['protector', 'Protector de sobretensión'], ['breaker', 'Breaker 100 A']] }
  if (x.estado === 'sindatos') return { titulo: 'El Link no responde', abre: abreDe(x, 'dc'), cero: { que: 'Tensión en los bornes junto al puerto RS485', u: 'V' }, foto: 'Link y su cable',
    antes: [op('luz_link', 'Luz del Link', ['Verde fija', 'Celeste girando', 'Roja', 'Apagada'], { siFalla: ['nota'], fallaCon: ['apagada'] }), mide('dbm', 'Señal del Wi-Fi donde está el Link', 'dBm', -75, -30, { espera: 'Mejor que −75 dBm' })],
    toca: [si('rs485', 'El cable RS485 da continuidad', { toca: true, hallazgo: { titulo: 'Cable RS485 cortado', tipo: 'monitoreo', severidad: 'media' } })],
    causas: [['Wi-Fi del cliente', 'El Electsun Link perdió el Wi-Fi'], ['Cable RS485', 'El cable del Electsun Link estaba dañado'], ['Fuente del Link', 'El Electsun Link se quedó sin corriente'], ['Link dañado', 'El Electsun Link se dañó']], hecho: [['Lo pasé a LTE', 'Ahora usa la red del celular y no depende de tu Wi-Fi'], ['Conecté el Wi-Fi nuevo', 'Se conectó a tu Wi-Fi nuevo'], ['Cambié el cable', 'Se cambió el cable'], ['Cambié el Link', 'Se cambió por uno nuevo']], piezas: [['link', 'Electsun Link'], ['cable', 'Cable RS485']] }
  if (x.nombre === 'Finca Constanza') return { titulo: 'Batería a 44 °C', abre: abreDe(x, 'bateria'), cero: { que: 'Corriente en el cable de la batería', u: 'A' }, foto: 'Batería y su ventilación',
    antes: [si('rejillas', 'Rejillas libres, 15 cm por lado', { siFalla: ['foto'] }), mide('carga_bat', 'Corriente de carga, con pinza', 'A', 0, 100, { espera: 'Hasta 100 A' }), mide('dif_bornes', 'Diferencia entre bornes, con cámara térmica', '°C', 0, 5, { espera: 'Menos de 5 °C' })],
    toca: [si('apriete', 'Bornes al par de su etiqueta', { toca: true, hallazgo: { titulo: 'Borne de la batería flojo', tipo: 'bateria', severidad: 'alta' } })],
    causas: [['Poca ventilación', 'La batería tenía poca ventilación'], ['Borne flojo', 'Un borne de la batería estaba flojo'], ['Carga muy alta', 'La batería se cargaba más rápido de lo debido'], ['Celda dañada', 'La batería tiene una celda dañada']], hecho: [['Despejé la ventilación', 'Se despejó el espacio alrededor'], ['Apreté los bornes', 'Se apretaron los bornes'], ['Puse un extractor', 'Se puso un extractor'], ['Avisé al fabricante', 'Se reportó al fabricante, está en garantía']], piezas: [['extractor', 'Extractor con termostato'], ['terminal', 'Terminal de batería']] }
  return { titulo: x.asunto ?? 'Revisión', abre: abreDe(x, 'dc'), cero: { que: 'Corriente en los strings, con pinza', u: 'A' }, foto: 'Paneles de cerca',
    antes: [...de('paneles', 'suciedad', 'sombras'), mide('limite', 'Límite de salida en la pantalla', '%', 100, 100, { espera: '100 %' })], toca: [si('lavado', 'Lavar un string lo hizo subir 5 % o más', { toca: true, siFalla: ['nota'] })],
    causas: [['Suciedad', 'Los paneles tenían polvo acumulado'], ['Sombra', 'Una sombra nueva cae sobre los paneles'], ['Límite de salida', 'El inversor tenía la salida limitada'], ['Conector flojo', 'Había un conector flojo']], hecho: [['Lavé los paneles', 'Se lavaron los paneles'], ['Podé o quité la sombra', 'Se quitó la sombra'], ['Corregí el ajuste', 'Se corrigió el ajuste'], ['Rehíce el conector', 'Se rehízo el conector']], piezas: [['mc4', 'Conector MC4'], ['lavado', 'Lavado de paneles']] }
}
export function correctivaDe(x: Item, ahora: number): Plantilla {
  const R = recetaDe(x, ahora)
  return conCorte({ id: `correctivo-${x.id}`, titulo: R.titulo, pasos: [
    { id: 'llegada', titulo: 'Llegada', aplicaA: TODOS, campos: de('llegada', 'sitio_seguro', 'cielo', 'reporte_cliente') },
    { id: 'fotos_antes', titulo: 'Fotos antes', aplicaA: TODOS, campos: [{ id: 'antes_falla', etiqueta: R.foto, tipo: 'foto', obligatorio: true }, ...de('fotos_antes', 'antes_inversor', 'antes_tablero')] },
    { id: 'revisar', titulo: 'Antes de cortar', aplicaA: TODOS, campos: R.antes }, { id: 'tocar', titulo: 'Con todo cortado', aplicaA: TODOS, campos: R.toca },
    { id: 'arreglo', titulo: 'El arreglo', aplicaA: TODOS, campos: [op('causa', 'Qué era', R.causas.map((q) => q[0])), op('hecho', 'Qué se hizo', R.hecho.map((q) => q[0])), { id: 'piezas', etiqueta: 'Piezas usadas', tipo: 'texto', opciones: R.piezas.map(([valor, etiqueta]) => ({ valor, etiqueta })) }] },
    { id: 'trabajo', titulo: 'Fotos después', aplicaA: TODOS, campos: [{ id: 'despues_falla', etiqueta: R.foto, tipo: 'foto', obligatorio: true }, ...de('trabajo', 'despues_equipos'), ...de('trabajo', 'queda_operando')] },
    { id: 'cierre', titulo: 'Cierre', aplicaA: TODOS, campos: de('cierre') }] }, x, R.cero, R.abre)
}
export const plantillaDe = (x: Item, tipo: string, ahora: number) => (tipo === 'Correctiva' && x.estado !== 'bien' ? correctivaDe(x, ahora) : preventivaDe(x))
export const casoVisita = (x: Item, ahora: number): Caso | null => casoDe(x, ahora)

// ── El inversor ──
/** Lo que el inversor contesta a las métricas de la plantilla. Sin Link no hay lectura. `arreglado`: la falla ya se resolvió en esta visita. */
export function leerInversor(x: Item, h: number, arreglado = false): Lectura | null {
  if (x.estado === 'sindatos' && !arreglado) return null
  const s = sistemaDe(x), d0 = diaFlota(x, h), e = estadoDe(x), L = lecturas(s, d0, h, arreglado ? 'normal' : e), k = Math.round(corteDe(x, h) * 6), b = balance(d0, k), red = calleDe(s, h, x.estado === 'sinluz'), pv = L.strings.reduce((a, q) => a + q.kw, 0), v: Record<string, number> = {}
  const pon = (m: string, y: number | null, dec = 1) => { if (y !== null && Number.isFinite(y)) v[m] = +y.toFixed(dec) }
  // Al arreglar un string, el resto sigue igual y el caído vuelve con lo suyo.
  const falta = arreglado && e === 'falla' ? stringsDe(s).length / (stringsDe(s).length - 1) : 1
  pon('pv.potencia', pv * falta, 2); pon('energia.hoy.pv', b.sol); pon('energia.total.pv', x.kwp * 4.1 * (130 + +x.id.slice(1) * 9), 0); pon('inversor.temperatura', L.inversorTemp, 0); pon('red.frecuencia', red.frecuencia || null, 2)
  if (x.planta.bateriaKwh) { pon('bateria.soc', Math.round((d0.soc[k] ?? 0) as number), 0); pon('bateria.soh', 100 - s.ciclos / 90, 0); pon('bateria.ciclos', s.ciclos, 0); pon('bateria.temperatura', L.bateriaTemp, 0) }
  if (pv > 0.03) L.strings.forEach((q, i) => { pon(`pv.${i + 1}.corriente`, q.a * falta); pon(`pv.${i + 1}.tension`, q.v, 0) })
  return { h, valores: v }
}
/** Lo que una lectura contesta a este hueco; nulo si no lo contesta. Con varias baterías una sola lectura no dice cuál es cuál. */
export function deLaLectura(h: Hueco, c: Contexto, l: Lectura | null | undefined): number | null {
  if (!l || !h.campo.metrica) return null
  if (h.campo.repetirPor === 'string') return l.valores[h.campo.metrica.replace('*', String(+h.de!.id.slice(1) + 1))] ?? null
  if (h.campo.repetirPor === 'bateria' && c.bateria.length > 1) return null
  return l.valores[h.campo.metrica] ?? null
}
/** Volver a leer: escribe lo vacío, lo «no medido» y lo que puso otra lectura y nadie tocó. Lo escrito a mano no se pisa. */
export function conLectura(t: Trabajo, P: PasoV[], c: Contexto, l: Lectura): Trabajo {
  const r = { ...t.r }, del = new Set(t.del)
  for (const p of P) for (const h of camposDe(p, c)) { const v = deLaLectura(h, c, l); if (v === null || (!vacia(r[h.clave]) && !noMedido(r[h.clave]) && !del.has(h.clave))) continue; r[h.clave] = v; del.add(h.clave) }
  return { ...t, r, del: [...del], lecturas: [...t.lecturas, l] }
}

// ── Lo de la vez pasada, los motivos y el texto para el cliente ──
/** Lo que se midió en la visita anterior, para comparar en la misma regla. */
export function anteriorDe(x: Item, clave: string): { v: number; t: string } | null {
  const q = historialDe(x).find((z) => z.que === 'visita' && z.strings); if (!q) return null
  const [id, inst] = clave.split('#'), n = inst ? +inst.slice(1) : 0, t = fechaHace(q.hace, false)
  return id === 'string_corriente' && q.strings![n] !== undefined ? { v: q.strings![n]!, t } : null
}
export const MOTIVOS = ['Sin luz de la calle', 'Sin sol', 'Sin acceso', 'No era seguro', 'Faltó el equipo', 'No aplica'] as const
export const FRASES: Record<string, string[]> = {
  averia: ['Flojo', 'Quemado', 'Oxidado', 'Mojado', 'Roto', 'Mal instalado'], sombra: ['Creció una mata', 'Construyeron al lado', 'Antena o tinaco'], danio_fisico: ['Cristal roto', 'Punto caliente', 'Marco doblado'], inversor: ['Ventilador ruidoso', 'Huele a quemado', 'Muy caliente'], bateria: ['Borne flojo', 'Bornes sulfatados', 'Hinchada', 'Golpeada', 'Muy caliente'], monitoreo: ['Sin Wi-Fi', 'Cambiaron la clave', 'Cable suelto'], suciedad: ['Polvo', 'Hojas', 'Polvo químico'], aves: ['Nidos debajo', 'Excremento'], otro: ['Flojo', 'Roto', 'Falta'],
}
/** Un borrador en palabras de cliente, hecho solo con lo que se anotó. Quien firma el reporte lo corrige. */
export function borradorDe(x: Item, t: Trabajo, correctiva: boolean): string {
  const F: string[] = [], L = t.lecturas
  if (correctiva) {
    const R = recetaDe(x, t.llego ?? 12), dice = (D: Dicho[], v: Respuesta | undefined) => D.find((q) => clavea(q[0]) === v)?.[1]; for (const q of [dice(R.causas, t.r.causa), dice(R.hecho, t.r.hecho)]) if (q) F.push(`${q}.`)
    const a = L[0]?.valores['pv.potencia'], b = L.at(-1)?.valores['pv.potencia']; if (L.length > 1 && a && b && b > a * 1.03) F.push(`Los paneles pasaron de ${num(a)} a ${num(b)} kW.`)
  } else {
    if (t.r.limpieza_hecha === true) F.push('Se lavaron los paneles.'); if (t.r.reapriete_hecho === true) F.push('Se apretaron todas las conexiones.')
    const s = camposDe({ id: '', titulo: '', aplicaA: [], campos: [{ id: 'string_corriente', etiqueta: '', tipo: 'numero', repetirPor: 'string' }] }, contextoDe(x)).map((h) => t.r[h.clave]).filter((v): v is number => typeof v === 'number'); if (s.length > 1) { const m = Math.max(...s), n = Math.min(...s); F.push(n > m * 0.9 ? `Los ${s.length} grupos de paneles dan parejo.` : 'Un grupo de paneles da menos que los demás.') }
  }
  const A = correctiva ? [] : t.hallazgos.filter((h) => h.queda === 'aqui'); if (A.length) F.push(`Encontramos y arreglamos: ${A.map((h) => h.titulo.toLowerCase()).join('; ')}.`)
  const P = t.hallazgos.filter((h) => h.queda === 'pendiente'); if (P.length) F.push(`Queda pendiente: ${P.map((h) => h.titulo.toLowerCase()).join('; ')}.`)
  F.push(t.apagado ? 'El sistema queda apagado hasta la próxima visita.' : t.r.queda_operando === true ? 'Tu sistema queda funcionando.' : ''); return F.filter(Boolean).join(' ')
}
/** Mejoras que los propios datos sugieren. Nada de catálogo a ciegas. */
export function propuestasPara(x: Item, ahora: number): { tipo: 'mejora' | 'expansion'; que: string; por: string }[] {
  const d = diaFlota(x, ahora), L: { tipo: 'mejora' | 'expansion'; que: string; por: string }[] = [], b = balance(d)
  if (x.planta.bateriaKwh && b.solCalle > x.planta.bateriaKwh * 0.25) L.push({ tipo: 'expansion', que: 'Otra batería', por: `Hoy sobran unos ${num(b.solCalle, 0)} kWh que se van a la calle` })
  if (!x.planta.bateriaKwh) L.push({ tipo: 'expansion', que: 'Batería de respaldo', por: 'Sin batería, un apagón lo deja sin nada' })
  if (b.calleCasa > 4) L.push({ tipo: 'expansion', que: 'Más paneles', por: `Hoy compra unos ${num(b.calleCasa, 0)} kWh a la calle` })
  L.push({ tipo: 'mejora', que: 'Lavado cada tres meses', por: 'Con polvo se pierde entre 5 y 15 %' }, { tipo: 'mejora', que: 'Protector de sobretensión', por: 'Cuida el inversor de los picos de la calle' })
  return L.slice(0, 4)
}
/** Irradiancia estimada para el paso de llegada: con el cielo que marcó el técnico. */
export const irradianciaDe = (h: number, cielo: unknown) => Math.round(Math.max(0, Math.sin((sol(h).altura * Math.PI) / 180)) * 1040 * (cielo === 'nublado' ? 0.32 : cielo === 'parcial' ? 0.7 : 0.95) / 10) * 10
export { FLOTA, horaTecho }
