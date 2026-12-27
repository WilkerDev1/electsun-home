/**
 * La instalación de cada sistema: sus piezas, sus cables, lo que alguien anotó y dónde va cada cosa en el dibujo.
 * Sale de `/sistemas/:id/instalacion`. Aquí no se deduce ningún calibre ni ningún breaker: lo que nadie anotó llega ausente y así se ve.
 */
import type { Api } from '@electsun/contratos'
import { lecturasDe, type Cable, type Id, type Instalacion, type Lecturas, type Pieza, type Valor } from '@electsun/instalacion'
import { deLaFicha, leidaDe, valoresDe, type Leida } from '../fuentes/real/adaptar/instalacion.ts'
import { corta, deTs, diaDe, fechaDe } from '../fuentes/real/adaptar/tiempo.ts'
import { alPublicar, falloDe, hora, leer, oir } from '../fuentes/real/tienda.ts'
import type { Circuito } from '../diagrama/circuito.ts'
import type { Disposicion, Forma } from '../instalacion/orden.ts'
import type { Item } from './flota.ts'
import type { Dia } from './modelo.ts'
import { cadaUnoA, entradasDeSistema, fichaDe, lineasDe, ultimaDe, type Estado, type Momento, type Sistema } from './sistemas.ts'

export type { Lectura } from '../fuentes/real/adaptar/instalacion.ts'
export type Nota = Partial<Omit<Pieza, 'id' | 'clase'>> & Partial<Omit<Cable, 'id' | 'de' | 'a'>>
export interface Perfil extends Leida { /** Aún no ha llegado y no se sabe nada: no hay qué dibujar. */ vacia?: boolean }
export interface Historia { p: Perfil; atras: Perfil[]; delante: Perfil[] }
export const instalacionDe = (p: Perfil): Instalacion => p.inst

// ── Las fechas, con la hora de la casa ──
export let HOY_MS = hora.ms
alPublicar(() => { HOY_MS = hora.ms })
export const DIA_MS = 86_400_000
/** «12 ene»; con el año si no es de este. */
export const fechaTs = (ts: number) => { const d = deTs(new Date(ts).toISOString(), hora.zona).dia; return corta(d, fechaDe(d).slice(0, 4) !== fechaDe(hora.dia).slice(0, 4)) }
export const fechaDia = (iso: string) => fechaTs(Date.parse(`${iso}T16:00:00Z`))
export const hoyIso = () => fechaDe(hora.dia)
export const haceTs = (ts: number) => (deTs(new Date(ts).toISOString(), hora.zona).dia >= hora.dia ? 'hoy' : fechaTs(ts))

// ── Lo que hay ──
const VACIA: Historia = { p: { vacia: true, como: { tipo: 'hibrido' }, inst: { servicio: null, piezas: [], cables: [], equipos: [], strings: [] }, lecturas: [], marca: null, disp: { alta: {}, ancha: {}, montaje: {} } }, atras: [], delante: [] }
const hechas = new Map<string, { de: object; huella: string; dia: number; h: Historia }>()
export const oyePerfiles = oir
/** La de un sistema. Si no se puede leer la guardada y no hay copia, la de partida con lo que dice su ficha. */
export function historiaDeItem(x: Item, _s: Sistema): Historia {
  const r = x.id ? leer('instalacion', { id: x.id }, 60_000) : undefined, f = r || !x.id || !falloDe('instalacion', { id: x.id }) ? undefined : fichaDe(x.id), de = r ?? f; if (!de) return VACIA
  const ya = hechas.get(x.id); if (ya?.de === de && ya.dia === hora.dia) return ya.h
  // Vuelve a llegar cada minuto: si dice lo mismo, es la misma y no se dibuja otra vez.
  const huella = r ? JSON.stringify(r) : JSON.stringify([f!.sistema.equipos, f!.sistema.strings, f!.red]); if (ya?.huella === huella && ya.dia === hora.dia) { ya.de = de; return ya.h }
  const h: Historia = { p: r ? leidaDe(r, hora.dia, hora.zona) : deLaFicha(f!), atras: [], delante: [] }; hechas.set(x.id, { de, huella, dia: hora.dia, h }); return h
}
/** Ya se sabe qué hay instalado, o que no se puede saber. Antes no se dibuja nada: aparecería una casa y luego otra. */
export const instalacionLista = (x: Item): boolean => !!x.id && !historiaDeItem(x, undefined as never).p.vacia

// ── Lo que pasa ──
const numeros = (v: Api.Lectura['valores']) => v as Record<string, number | string | null>
/** Lo leído a esa hora, puesto en el inversor que lee el Link. Vacío: no hay lectura, y cada cifra saldrá ausente con su porqué. */
export function leidoDe(s: Sistema, inst: Instalacion, C: Circuito, m: Momento, h: number, d: Dia): Lecturas {
  if (Math.abs(h - hora.h) < 0.02) { const u = ultimaDe(s.id), P = u?.l.porInversor; return u?.vale ? lecturasDe(inst, numeros(u.l.valores), {}, P && Object.fromEntries(Object.entries(P).filter(([, q]) => !q.antigua).map(([k, q]) => [k, numeros(q.valores)]))) : {} }
  const P = m.estimado ? null : cadaUnoA(s, h)
  if (m.estimado || (!P && m.pv === null && m.casa === null && m.calle === null)) return {}
  const E = entradasDeSistema(s), r = lecturasDe(inst, valoresDe(m, { strings: C.L.strings.map((q, i) => ({ mppt: E[i]?.mppt ?? null, kw: q.kw, v: q.v, a: q.a })), bateriaV: C.L.bateriaV, bateriaA: C.L.bateriaA, calleV: C.L.calleV ?? null }, lineasDe(d, h)))
  if (!P) return r
  // De cada inversor, sus paneles y su salida. La calle, la casa y la batería se guardan de todos y siguen donde estaban.
  const I = inst.piezas.filter((q) => q.clase === 'inversor')
  return I.length < 2 ? r : { ...r, ...Object.fromEntries(I.map((p) => { const suyo = p.equipo && I.filter((x) => x.equipo === p.equipo).length === 1 ? P[p.equipo] : undefined; return [p.id, { ...Object.fromEntries(Object.entries(r[p.id] ?? {}).filter(([k]) => !/^pv\.|^inversor\.potencia$/.test(k))), ...suyo?.valores }] })) }
}
/** Lo que debería marcar el medidor ahora. Lo saca el servidor, que tiene la historia entera. */
export const marcaDe = (_s: Sistema, p: Perfil): Valor | null => p.marca
/** El inversor está parado a esa hora. */
export const paradoDe = (s: Sistema, estado: Estado, h: number) => estado === 'falla' && s.averia === 'inversor' && Math.abs(h - hora.h) < 0.02

// ── Cambiarla ──
/** Anotar y mover piezas llega en la próxima entrega: mientras, el dibujo se mira. */
export const EDITA = false
export const anota = (p: Perfil, _id: Id, _n: Nota, _quien: string, _cuando: number): Perfil => p
export const mueve = (p: Perfil, _forma: Forma, _sitios: Disposicion): Perfil => p
export const ordenaSolo = (p: Perfil, _forma: Forma): Perfil => p
export const mete = (p: Perfil, _cable: Id, _pieza: Omit<Pieza, 'id'>): [Perfil, Id] => [p, '']
export const saca = (_p: Perfil, _id: Id): Perfil | null => null
export const cambia = (p: Perfil, _como: Partial<Perfil['como']>): Perfil => p
export const guarda = (_id: string, _p: Perfil) => {}
export const deshaz = (_id: string) => {}
export const rehaz = (_id: string) => {}
export const cierra = (_id: string) => {}
