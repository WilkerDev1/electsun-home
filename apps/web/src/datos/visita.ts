import type { Api } from '@electsun/contratos'
import { delInversor, delString } from '../fuentes/real/lectura.ts'
import { dondes, estadoCorte, EN_VIVO, esCero, esString, faltaDespues, impide, marca, minutosDe, planDe, probado, quedaEspera, REVISADO, sitioDe, tocaAlgo, type Donde, type EstadoCorte, type Hecho, type PlanCorte } from './corte.ts'
import type { Trazo } from '../lapiz.ts'
import type { Item } from './flota.ts'
import { num } from './modelo.ts'

/**
 * La visita, sin nada de pantalla. Los pasos son datos y vienen con la visita: la plantilla con la que se abrió, aunque después cambie.
 * Las reglas (`visible`, `esMala`, `faltaHueco`) piden y perdonan lo mismo que `packages/contracts/src/visita.ts`, que es lo que comprueba el servidor al enviar.
 * El corte, con sus sitios, su orden y su espera, está en `corte.ts` y no sale mientras un técnico no lo haya revisado (`REVISADO`).
 */
export type TipoCampo = 'si_no' | 'numero' | 'opcion' | 'texto' | 'foto' | 'medicion_inversor'
export type Severidad = 'baja' | 'media' | 'alta'
export type TipoHallazgo = 'averia' | 'suciedad' | 'sombra' | 'aves' | 'danio_fisico' | 'monitoreo' | 'inversor' | 'bateria' | 'mejora' | 'expansion' | 'otro'
export interface Campo {
  id: string; etiqueta: string; tipo: TipoCampo; ayuda?: string; repetirPor?: 'string' | 'bateria'; unidad?: string; min?: number; max?: number; opciones?: { valor: string; etiqueta: string }[]; minimo?: number; metrica?: string; obligatorio?: boolean
  siFalla?: ('hallazgo' | 'foto' | 'nota')[]; hallazgo?: { titulo?: string; tipo: TipoHallazgo; severidad: Severidad }; fallaCon?: string[]; siCampo?: { campo: string; valores: string[] }
  /** Hay que abrir un conector, un fusible o un borne: solo con sus sitios en cero (`corte.ts`). */
  toca?: boolean
  /** Solo se puede medir con tensión: nunca va con lo del corte. */
  vivo?: boolean
  /** Lo que se mide puede matar. */
  peligro?: boolean
  /** Hay casos en que no se puede mirar: admite `{ noMedido: motivo }`, como los números. */
  noRevisado?: boolean
  /** Lo que debería dar, en palabras. */
  espera?: string
}
export interface PasoV {
  id: string; titulo: string; ayuda?: string; aplicaA: string[]; campos: Campo[]
  /** `corta`: abrir, esperar y medir donde se va a tocar. `enciende`: cerrar en orden contrario y ver que vuelve a dar. */
  clase?: 'corta' | 'enciende'; plan?: PlanCorte
}
export interface Plantilla { id: string; titulo: string; pasos: PasoV[] }
export type Respuesta = number | string | boolean | { noMedido: string } | null
export type Respuestas = Record<string, Respuesta>
export interface FotoV { id: string; campo: string; h: number; n: number; /** Lo marcado encima, en puntos de la foto: 100 de ancho y, de alto, lo que mida en proporción. */ marcas?: Trazo[]; /** La imagen. */ url?: string }
/** Equipo cambiado: sale uno y entra otro, con la serie leída por la cámara o escrita. */
export interface CambioV { id: string; eq: string; que: string; sale: string; entra: string; serie: string; h: number }
export interface HallazgoV { id: string; campo?: string; tipo: TipoHallazgo; severidad: Severidad; titulo: string; nota: string; eq: string; /** `aqui`: se arregló en la visita. */ queda: 'aqui' | 'pendiente' | null; foto?: string }
export interface PropuestaV { id: string; tipo: 'mejora' | 'expansion'; que: string; n: number; por: string }

export interface Instancia { id: string; nombre: string; /** Su número en la lista, desde 1: el identificador es el de la API y no dice nada. */ n: number }
export interface Contexto { tipo: string; string: Instancia[]; bateria: Instancia[] }
export interface Hueco { paso: PasoV; campo: Campo; clave: string; etiqueta: string; de?: Instancia }

// ── Reglas (las mismas que el servidor) ──
/** Los strings y las baterías de los que habla esta visita: los que había al empezarla o, si no ha empezado, los de hoy. Una fila por equipo, como en el servidor. */
export const contextoDe = (tipo: Api.TipoSistema, s: { strings: readonly Api.StringPV[]; equipos: readonly Api.EquipoInstalado[] }): Contexto => { const B = s.equipos.filter((e) => e.tipo === 'bateria'); return { tipo, string: s.strings.map((x, i) => ({ id: x.id, nombre: x.nombre, n: i + 1 })), bateria: B.map((e, i) => ({ id: e.id, nombre: B.length > 1 ? `Batería ${i + 1}` : 'Batería', n: i + 1 })) } }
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
const contestado = (h: Hueco, r: Respuestas, fotos: FotoV[]) => (h.campo.tipo === 'foto' ? noMedido(r[h.clave]) || fotos.filter((f) => f.campo === h.clave).length >= (h.campo.minimo ?? 1) : !vacia(r[h.clave]))

// ── Lo que se guarda de una visita ──
export interface Lectura { h: number; valores: Record<string, number> }
export interface Trabajo extends Hecho {
  id: string; fase: 'lista' | 'camino' | 'sitio' | 'enviada'; salio?: number; llego?: number; termino?: number; paso: string | null
  r: Respuestas; fotos: FotoV[]; hallazgos: HallazgoV[]; propuestas: PropuestaV[]; lecturas: Lectura[]; /** Respuestas que puso el inversor y nadie ha tocado. */ del: string[]
  lleva: string[]; /** Se deja apagado a propósito, con su porqué. */ apagado?: string
  piezas: Record<string, number>; cambios: CambioV[]; /** Notas sueltas, por puesto. */ notas: Record<string, string>; /** Lo mismo, escrito a mano: en una caja de 160 × 100. */ manos?: Record<string, Trazo[]>; /** Lo confirmado antes de abrir. */ seguro: string[]; /** Dónde se tocó por última vez: se sigue en cualquiera. */ en?: 'tableta' | 'teléfono' | 'computadora'; /** Horas de más que se queda. */ extra?: number; /** Por qué no siguió: la visita vuelve a la oficina con todo lo anotado. */ problema?: { caso: 'nadie' | 'pieza' | 'tiempo' | 'no_puedo'; h: number; detalle: string }; resumen?: string; firma?: { trazo: string; nombre: string; h: number } | { ausente: true; h: number }
}
export const nuevo = (id: string): Trabajo => ({ id, fase: 'lista', paso: null, r: {}, fotos: [], hallazgos: [], propuestas: [], lecturas: [], del: [], lleva: [], abierto: {}, cerrado: {}, pruebas: [], piezas: {}, cambios: [], notas: {}, seguro: [] })

export type { EstadoCorte }
/** Dónde va el corte de esta visita. `ms` es la hora de verdad: la espera se cuenta con ella. */
export const corteEn = (p: PasoV | undefined, t: Trabajo, ms = Date.now()): EstadoCorte => estadoCorte(p?.plan, t, ms)
/** Los pasos del corte, en orden: abrir, esperar, probar el multímetro, medir en cada sitio y volver a probarlo. `clave` es a dónde llevar. */
export interface PasoC { q: 'abre' | 'espera' | 'antes' | 'mide' | 'despues'; clave: string; texto: string; hecho: boolean; en?: Donde }
export function pasosDelCorte(k: PlanCorte, t: Trabajo, ms = Date.now()): PasoC[] {
  const D = dondes(k), mide = (d: Donde): PasoC => { const v = marca(t, d); return { q: 'mide', clave: `mide:${d}`, en: d, texto: `${v !== null && !esCero(v, d) ? 'No da cero' : 'Medir'}: ${esString(d) ? `string ${+d.slice(1) + 1}` : sitioDe(d, k.tipo).nombre.toLowerCase()}`, hecho: v !== null && esCero(v, d) } }, V = D.filter((d) => !esString(d))
  return [
    ...k.previos.map((a): PasoC => ({ q: 'abre', clave: a.id, texto: a.texto, hecho: t.previo?.[a.id] !== undefined })),
    ...k.abre.map((a): PasoC => ({ q: 'abre', clave: a.id, texto: `Abrir: ${a.nombre.toLowerCase()}`, hecho: t.abierto[a.id] !== undefined })),
    ...(k.espera ? [{ q: 'espera', clave: 'espera', texto: minutosDe(k, t) === null ? 'Cuánto hay que esperar' : `Esperar ${minutosDe(k, t)} min`, hecho: k.abre.every((a) => t.abierto[a.id] !== undefined) && quedaEspera(k, t, ms) === 0 } satisfies PasoC] : []),
    { q: 'antes', clave: 'antes', texto: 'Probar el multímetro', hecho: probado(t) }, ...V.map(mide), { q: 'despues', clave: 'despues', texto: 'Probar el multímetro otra vez', hecho: V.every((d) => marca(t, d) !== null) && !faltaDespues(t) }, ...D.filter(esString).map(mide)]
}
/** Lo que impide enviar o dar un paso por hecho. `clave` es a dónde llevar a quien lo toque. */
export interface Falta { paso: string; clave: string; texto: string }
export function faltaEn(paso: PasoV, c: Contexto, t: Trabajo, corte?: PasoV, ms = Date.now()): Falta[] {
  if (paso.clase === 'corta') { const e = corteEn(paso, t, ms); return e === 'cortado' || e === 'encendiendo' || e === 'encendido' || t.apagado ? [] : pasosDelCorte(paso.plan!, t, ms).filter((q) => !q.hecho).map((q) => ({ paso: paso.id, clave: q.clave, texto: q.texto })) }
  if (paso.clase === 'enciende') return corteEn(corte, t, ms) === 'encendido' || t.apagado ? [] : [{ paso: paso.id, clave: 'enciende', texto: 'Volver a encender' }]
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
/** Los sitios que un campo espera en cero; vacío si ya se puede tocar. Lo de un sitio no abre lo de otro. */
export const esperaCero = (campo: Campo, P: PasoV[], t: Trabajo): Donde[] => { const k = corteDePlantilla(P)?.plan; return !campo.toca || !k ? [] : impide(campo.id, k, t) }
/** Un campo que toca bornes está cerrado hasta que su sitio da cero. */
export const bloqueado = (campo: Campo, P: PasoV[], t: Trabajo) => esperaCero(campo, P, t).length > 0
/** Anotar una respuesta. Es el único camino, y no deja contestar lo que está cerrado: ni desde su equipo, ni desde la lista, ni con el teclado. */
export function contesta(t: Trabajo, P: PasoV[], clave: string, v: Respuesta): Trabajo {
  const id = clave.split(/[#:]/)[0]!, campo = P.flatMap((p) => p.campos).find((q) => q.id === id)
  return campo && bloqueado(campo, P, t) ? t : { ...t, r: { ...t.r, [clave]: v }, del: t.del.filter((z) => z !== clave) }
}

// ── Puestos: lo que hay que hacer, junto al equipo donde se hace ──
/** El técnico elige el orden, así que la visita no es una fila de pasos: son equipos con cosas pendientes. */
export type PuestoId = 'llegada' | 'paneles' | 'strings' | 'inversor' | 'link' | 'bateria' | 'tablero' | 'medidor' | 'corte' | 'cierre'
export interface Puesto { id: PuestoId; nombre: string; /** Con el sistema andando. */ H: Hueco[]; /** Se mide con tensión, y no hay otra forma. */ V: Hueco[]; /** Toca bornes: cada uno, con su sitio en cero. */ K: Hueco[] }
const NOMBRE_PUESTO: Record<PuestoId, string> = { llegada: 'Llegada', paneles: 'Paneles', strings: 'Strings', inversor: 'Inversor', link: 'Electsun Link', bateria: 'Batería', tablero: 'Protecciones', medidor: 'La calle', corte: 'Corte', cierre: 'Cierre' }
/** Dónde se hace cada cosa. A la plantilla le falta decirlo: sería un `equipo` en cada campo. Lo que no esté aquí va por su paso. */
const SITIO: Record<string, PuestoId> = { antes_paneles: 'paneles', despues_paneles: 'paneles', limpieza_hecha: 'paneles', antes_inversor: 'inversor', monitoreo_en_linea: 'link', antes_tablero: 'tablero', terminales_ok: 'tablero', reapriete_hecho: 'tablero', v_respaldo: 'tablero', bornes_ok: 'bateria', string_voc: 'strings', string_aislamiento: 'strings' }
const POR_PASO: Record<string, PuestoId> = { llegada: 'llegada', inversor_lectura: 'inversor', inversor_estado: 'inversor', paneles: 'paneles', strings: 'strings', protecciones: 'tablero', respaldo: 'tablero', red: 'medidor', bateria: 'bateria', trabajo: 'cierre', cierre: 'cierre' }
const ORDEN_PUESTOS: PuestoId[] = ['llegada', 'paneles', 'strings', 'inversor', 'link', 'tablero', 'medidor', 'bateria', 'corte', 'cierre']
export function puestosDe(P: PasoV[], c: Contexto): Puesto[] {
  const M = new Map<PuestoId, Puesto>(), de = (id: PuestoId) => { let q = M.get(id); if (!q) M.set(id, (q = { id, nombre: NOMBRE_PUESTO[id], H: [], V: [], K: [] })); return q }
  for (const p of P) { if (p.clase) { de('corte'); continue } for (const h of camposDe(p, c)) { const k = h.campo.id, id = SITIO[k] ?? POR_PASO[p.id] ?? 'inversor'; (h.campo.toca ? de(id).K : h.campo.vivo ? de(id).V : de(id).H).push(h) } }
  // En una correctiva, las fotos de después y el arreglo van al final de su puesto, no entre las de antes.
  const fin = (h: Hueco) => (h.paso.id === 'arreglo' ? 1 : alFinal(h) ? 2 : 0); for (const q of M.values()) q.H.sort((a, b) => fin(a) - fin(b))
  return ORDEN_PUESTOS.flatMap((id) => (M.has(id) ? [M.get(id)!] : []))
}
/** Cierre de un puesto: el arreglo y las fotos de después van al final, detrás de lo que se hace con el corte hecho. */
export const alFinal = (h: Hueco) => h.paso.id === 'arreglo' || /^despues|limpieza/.test(h.campo.id)
export interface Cuenta { hecho: number; de: number; /** Algo salió mal ahí. */ ojo: boolean; /** Lo que queda pide cortar. */ candado: boolean; F: Falta[] }
export function cuentaDe(q: Puesto, P: PasoV[], t: Trabajo, ms = Date.now()): Cuenta {
  const k = corteDePlantilla(P), e = corteEn(k, t, ms)
  if (q.id === 'corte') { const L = k?.plan ? pasosDelCorte(k.plan, t, ms) : [], n = L.length + 1, F = [...(k ? faltaEn(k, { tipo: '', string: [], bateria: [] }, t, k, ms) : []), ...(e === 'cortado' || e === 'encendiendo' ? [{ paso: 'encender', clave: 'enciende', texto: 'Volver a encender' }] : [])]; return { hecho: t.apagado || e === 'encendido' ? n : e === 'encendiendo' ? n - 1 : L.filter((z) => z.hecho).length, de: n, ojo: e === 'vivo', candado: false, F: e === 'encendido' || t.apagado ? [] : F } }
  const todos = [...q.H, ...q.V, ...q.K], V = todos.filter((h) => h.campo.obligatorio && h.campo.id !== 'resumen_cliente' && visible(h, t.r)), F = todos.filter((h) => visible(h, t.r)).flatMap((h) => faltaHueco(h, t)), firma = q.id === 'cierre' ? 1 : 0; if (firma && !t.firma) F.push({ paso: 'cierre', clave: 'firma', texto: 'La firma' })
  const mal = new Set(F.map((f) => f.clave.split(':')[0])), libres = [...q.H, ...q.V, ...q.K.filter((h) => !bloqueado(h.campo, P, t))].some((h) => mal.has(h.clave))
  return { hecho: V.filter((h) => !mal.has(h.clave)).length + (firma && t.firma ? 1 : 0), de: V.length + firma, ojo: todos.some((h) => h.campo.siFalla?.includes('hallazgo') && esMala(h.campo, t.r[h.clave]) && t.hallazgos.find((z) => z.campo === h.clave)?.queda !== 'aqui') || t.hallazgos.some((z) => (z.campo?.startsWith(`+${q.id}:`) || (z.campo === 'flojo' && q.id === 'strings')) && z.queda !== 'aqui'), candado: F.length > 0 && !libres && q.id !== 'cierre' && q.K.some((h) => mal.has(h.clave)), F }
}
/** Qué conviene hacer ahora. Es una sugerencia: se puede ir a cualquiera. */
export function sugiere(L: Puesto[], P: PasoV[], t: Trabajo, menos?: PuestoId, ms = Date.now()): Puesto | null {
  const C = new Map(L.map((q) => [q.id, cuentaDe(q, P, t, ms)])), e = corteEn(corteDePlantilla(P), t, ms), falta = (q: Puesto) => C.get(q.id)!.F.length > 0, otro = L.filter((q) => q.id !== menos)
  // Mientras corre la espera se puede adelantar lo que se mide con tensión.
  if (e === 'espera') { const v = otro.find((q) => q.V.some((h) => faltaHueco(h, t).length)); if (v) return v }
  if (e === 'abriendo' || e === 'espera' || e === 'mide' || e === 'vivo' || e === 'encendiendo') return otro.find((q) => q.id === 'corte') ?? null
  if (e === 'cortado') return otro.find((q) => q.K.some((h) => faltaHueco(h, t).length)) ?? otro.find((q) => q.id === 'corte') ?? null
  return otro.find((q) => q.id !== 'corte' && q.id !== 'cierre' && falta(q) && !C.get(q.id)!.candado) ?? otro.find((q) => q.id === 'corte' && falta(q)) ?? otro.find((q) => q.id === 'cierre') ?? null
}

// ── Plantillas ──
const TODOS = ['hibrido', 'inyeccion', 'aislado']
const PELIGRO = new Set(['string_voltaje', 'string_voc', 'string_aislamiento', 'v_l1_l2', 'v_l1_n', 'v_l2_n', 'v_respaldo', 'terminales_ok', 'reapriete_hecho', 'bornes_ok'])
/** Junta lo que toca bornes en un solo paso, entre cortar y volver a encender: se corta una vez y se enciende una vez. Sin nada que tocar, no hay corte. */
export function conCorte(p: Plantilla, x: Item): Plantilla {
  const toca = p.pasos.flatMap((q) => (q.aplicaA.includes(x.tipo) ? q.campos.filter((c) => c.toca) : [])), plan = planDe(toca.map((c) => c.id), x); if (!plan) return p
  const limpios = p.pasos.map((q) => ({ ...q, campos: q.campos.filter((c) => !c.toca) })).filter((q) => q.campos.length), en = limpios.findIndex((q) => q.id === 'trabajo')
  const medio: PasoV[] = [{ id: 'cortar', titulo: 'Cortar', aplicaA: TODOS, campos: [], clase: 'corta', plan }, { id: 'cortado', titulo: 'Con el corte hecho', aplicaA: TODOS, campos: toca }], fin: PasoV = { id: 'encender', titulo: 'Volver a encender', aplicaA: TODOS, campos: [], clase: 'enciende' }
  return { ...p, pasos: [...limpios.slice(0, en), ...medio, fin, ...limpios.slice(en)] }
}
/** Con esto se contesta lo que toca bornes mientras nadie ha revisado el corte: el servidor lo da por sin revisar, y la próxima visita lo ve. */
export const SIN_CORTE = 'El corte no está revisado'
export interface Aplazado { puesto: PuestoId; nombre: string; /** Lo que no se hace, con las palabras de la plantilla. */ que: string[]; claves: string[] }
/** Sin el corte revisado no se abre nada: lo que pide tocar un borne sale de la visita y queda para otra. Lo que ya estaba contestado se queda. */
export function aplaza(P: PasoV[], c: Contexto, r: Respuestas, revisado = REVISADO !== null): { P: PasoV[]; aplazado: Aplazado[] | null } {
  if (revisado) return { P, aplazado: null }
  const H = P.flatMap((p) => camposDe(p, c)), hecho = (k: string) => H.some((h) => h.campo.id === k && !vacia(r[h.clave]) && !(noMedido(r[h.clave]) && (r[h.clave] as { noMedido: string }).noMedido === SIN_CORTE)), fuera = new Set(H.map((h) => h.campo.id).filter((k) => tocaAlgo(k) && !hecho(k)))
  if (!fuera.size) return { P, aplazado: null }
  const aplazado = puestosDe(P, c).flatMap((q) => { const K = [...q.H, ...q.V, ...q.K].filter((h) => fuera.has(h.campo.id)); return K.length ? [{ puesto: q.id, nombre: q.nombre, que: [...new Set(K.map((h) => h.campo.etiqueta))], claves: K.map((h) => h.clave) }] : [] })
  return { P: P.map((p) => ({ ...p, campos: p.campos.filter((q) => !fuera.has(q.id)) })).filter((p) => p.campos.length || p.clase), aplazado }
}
/** Los puestos de la visita. Con el corte sin revisar, el suyo se queda a la vista para decirlo, y no lleva nada que hacer. */
export function puestosCon(P: PasoV[], c: Contexto, aplazado: Aplazado[] | null): Puesto[] {
  const L = puestosDe(P, c); if (!aplazado || L.some((q) => q.id === 'corte')) return L
  const i = L.findIndex((q) => q.id === 'cierre'); L.splice(i < 0 ? L.length : i, 0, { id: 'corte', nombre: NOMBRE_PUESTO.corte, H: [], V: [], K: [] }); return L
}
/** La plantilla de la visita, con lo que pide cuidado señalado. Mientras el corte no esté revisado por un técnico no trae ni el corte ni su orden (`aplaza`). */
export function plantillaDe(p: Api.Plantilla, x: Item, corte = REVISADO !== null): Plantilla {
  const q: Plantilla = { id: p.id, titulo: p.titulo, pasos: p.pasos.map((s) => ({ ...s, campos: s.campos.map((c): Campo => ({ ...c, toca: (corte && tocaAlgo(c.id)) || undefined, vivo: (corte && EN_VIVO.has(c.id)) || undefined, peligro: PELIGRO.has(c.id) || undefined })) })) }
  return corte ? conCorte(q, x) : q
}

// ── El inversor ──
/** Lo que una lectura contesta a este hueco; nulo si no lo contesta. Igual que en el servidor: con varias baterías, o de noche en un string, no dice nada. */
export function deLaLectura(h: Hueco, strings: readonly Api.StringPV[], baterias: number, l: Api.Lectura | null | undefined): number | null {
  const q = h as unknown as Parameters<typeof delString>[0]
  return delString(q, strings, l) ?? (h.campo.repetirPor === 'string' || (h.campo.repetirPor === 'bateria' && baterias > 1) ? null : delInversor(h.campo as Api.Campo, l))
}

// ── Las averías ──
const NIVEL: [Severidad, string][] = [['baja', 'Leve'], ['media', 'Media'], ['alta', 'Grave']], QUEDA: ['aqui' | 'pendiente', string][] = [['aqui', 'Arreglada'], ['pendiente', 'Queda pendiente']]
/** Las de una pregunta contestada mal: el servidor abre su avería solo, con el título de la plantilla. Lo que dice el técnico viaja en la nota de esa pregunta, en palabras: «Grave. Queda pendiente. Flojo». */
export const notaDe = (h: HallazgoV) => [NIVEL.find((q) => q[0] === h.severidad)![1], QUEDA.find((q) => q[0] === h.queda)?.[1], h.nota.trim()].filter(Boolean).join('. ')
/** Lo que dice esa nota: qué tan grave, cómo queda y lo demás. */
export function deNota(nota: string): { severidad?: Severidad; queda: HallazgoV['queda']; nota: string } {
  const L = nota.split('. '), n = NIVEL.find((q) => q[1] === L[0]); if (n) L.shift(); const k = QUEDA.find((q) => q[1] === L[0]); if (k) L.shift()
  return { severidad: n?.[0], queda: k?.[0] ?? null, nota: L.join('. ') }
}
export function averiaDe(h: Hueco, nota: Respuesta | undefined, eq: string): HallazgoV | null {
  if (typeof nota !== 'string' || !nota) return null
  const z = deNota(nota)
  return { id: `h-${h.clave}`, campo: h.clave, tipo: h.campo.hallazgo?.tipo ?? 'averia', severidad: z.severidad ?? h.campo.hallazgo?.severidad ?? 'media', titulo: h.campo.hallazgo?.titulo ?? `${h.etiqueta}, fuera de lo normal`, nota: z.nota, eq, queda: z.queda }
}

export const MOTIVOS = ['Sin luz de la calle', 'Sin sol', 'Sin acceso', 'No era seguro', 'Faltó el equipo', 'No aplica'] as const
export const FRASES: Record<string, string[]> = {
  averia: ['Flojo', 'Quemado', 'Oxidado', 'Mojado', 'Roto', 'Mal instalado'], sombra: ['Creció una mata', 'Construyeron al lado', 'Antena o tinaco'], danio_fisico: ['Cristal roto', 'Punto caliente', 'Marco doblado'], inversor: ['Ventilador ruidoso', 'Huele a quemado', 'Muy caliente'], bateria: ['Borne flojo', 'Bornes sulfatados', 'Hinchada', 'Golpeada', 'Muy caliente'], monitoreo: ['Sin Wi-Fi', 'Cambiaron la clave', 'Cable suelto'], suciedad: ['Polvo', 'Hojas', 'Polvo químico'], aves: ['Nidos debajo', 'Excremento'], otro: ['Flojo', 'Roto', 'Falta'],
}
/** Un borrador en palabras de cliente, hecho solo con lo que se anotó. Quien firma el reporte lo corrige. */
export function borradorDe(c: Contexto, t: Trabajo, aplazado: Aplazado[] | null = null): string {
  const F: string[] = [], bien = (k: string) => t.r[k] === true
  if (bien('limpieza_hecha')) F.push('Se lavaron los paneles.'); if (bien('reapriete_hecho')) F.push('Se apretaron todas las conexiones.')
  const s = c.string.map((q) => t.r[`string_corriente#${q.id}`]).filter((v): v is number => typeof v === 'number'); if (s.length > 1 && s.length === c.string.length && Math.max(...s) > 0) F.push(Math.min(...s) > Math.max(...s) * 0.9 ? `Los ${s.length} grupos de paneles dan parejo.` : 'Un grupo de paneles da menos que los demás.')
  const A = t.hallazgos.filter((h) => h.queda === 'aqui'); if (A.length) F.push(`Encontramos y arreglamos: ${A.map((h) => h.titulo.toLowerCase()).join('; ')}.`)
  const P = t.hallazgos.filter((h) => h.queda === 'pendiente'); if (P.length) F.push(`Queda pendiente: ${P.map((h) => h.titulo.toLowerCase()).join('; ')}.`)
  if (aplazado) F.push(`Queda para otra visita: ${aplazado.flatMap((q) => q.que).map((q) => q.toLowerCase()).join('; ')}.`)
  if (t.cambios.length) F.push(`Se cambió: ${t.cambios.map((q) => q.que.toLowerCase()).join(', ')}.`)
  F.push(t.apagado ? 'El sistema queda apagado hasta la próxima visita.' : bien('queda_operando') ? 'Tu sistema queda funcionando.' : ''); return F.filter(Boolean).join(' ')
}
/** Mejoras que los propios datos sugieren. Nada de catálogo a ciegas. `hoy`: lo que va del día. */
export function propuestasPara(x: Item, hoy: { solCalle: number | null; comprada: number | null }): { tipo: 'mejora' | 'expansion'; que: string; por: string }[] {
  const L: { tipo: 'mejora' | 'expansion'; que: string; por: string }[] = [], { solCalle: s, comprada: k } = hoy
  if (x.planta.bateriaKwh > 1 && s !== null && s > x.planta.bateriaKwh * 0.25) L.push({ tipo: 'expansion', que: 'Otra batería', por: `Hoy sobran unos ${num(s, 0)} kWh que se van a la calle` })
  if (!x.planta.bateriaKwh) L.push({ tipo: 'expansion', que: 'Batería de respaldo', por: 'Sin batería, un apagón lo deja sin nada' })
  if (k !== null && k > 4) L.push({ tipo: 'expansion', que: 'Más paneles', por: `Hoy compra unos ${num(k, 0)} kWh a la calle` })
  L.push({ tipo: 'mejora', que: 'Lavado cada tres meses', por: '' }, { tipo: 'mejora', que: 'Protector de sobretensión', por: 'Cuida el inversor de los picos de la calle' })
  return L.slice(0, 4)
}
