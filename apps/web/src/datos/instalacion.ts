/**
 * La instalación de cada sistema: sus piezas, sus cables, lo que alguien anotó y dónde va cada cosa en el dibujo.
 * Sale de `/sistemas/:id/instalacion`. Aquí no se deduce ningún calibre ni ningún breaker: lo que nadie anotó llega ausente y así se ve.
 */
import type { Api } from '@electsun/contratos'
import { lecturasDe, quitar, type Cable, type Id, type Instalacion, type Lecturas, type Pieza, type Valor } from '@electsun/instalacion'
import { aplica, contrarios, instDe, sella, type Cambio, type Catalogo, type DeFicha, type Hecho, type Que } from '../fuentes/real/adaptar/cambios.ts'
import { deLaFicha, leidaDe, valoresDe, type Leida, type Lectura } from '../fuentes/real/adaptar/instalacion.ts'
import { corta, deTs, diaDe, fechaDe } from '../fuentes/real/adaptar/tiempo.ts'
import { almacen } from '../fuentes/real/almacen.ts'
import { fotoEn, type Pendiente } from '../fuentes/real/cola.ts'
import { subidas } from '../fuentes/real/entrada.ts'
import { ahoraMs, alPublicar, caduca, falloDe, hora, leer, oir, quien, recibir, retocar } from '../fuentes/real/tienda.ts'
import { uuid } from '../fuentes/real/uuid.ts'
import type { Circuito } from '../diagrama/circuito.ts'
import type { Disposicion, Forma } from '../instalacion/orden.ts'
import type { Item } from './flota.ts'
import type { Dia } from './modelo.ts'
import { cadaUnoA, entradasDeSistema, fichaDe, lineasDe, ultimaDe, type Estado, type Momento, type Sistema } from './sistemas.ts'

export type { Lectura } from '../fuentes/real/adaptar/instalacion.ts'
export type Nota = Partial<Omit<Pieza, 'id' | 'clase'>> & Partial<Omit<Cable, 'id' | 'de' | 'a'>>
export interface FotoP { id: string; url: string; pieza: Id; que: Api.QueFoto; rotulo: string; /** Está en este aparato y aún no ha subido. */ aqui?: boolean }
export interface Perfil extends Leida {
  /** Aún no ha llegado y no se sabe nada: no hay qué dibujar. */ vacia?: boolean
  /** Lo que dijo el servidor, con lo pendiente encima. Sin ello no se puede cambiar nada. */ r?: Api.InstalacionSistema
  fotos?: FotoP[]
  /** Lo que se acaba de cambiar y aún no se ha guardado, en orden. */ hechos?: Hecho[]
  /** Lo demás que hay que guardar: lecturas del medidor y fotos. */ otros?: Accion[]
}
export interface Historia { p: Perfil; atras: readonly unknown[]; delante: readonly unknown[] }
type Accion = Extract<Pendiente, { tipo: 'instalacion' | 'dibujo' | 'lectura' | 'fotoPieza' }>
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
const hechas = new Map<string, { de: object; huella: string; dia: number; pend: string; v: number; h: Historia }>(), oyen = new Set<() => void>(), avisa = () => oyen.forEach((f) => f())
export const oyePerfiles = (f: () => void) => { const deja = [oir(f), subidas.cola.escuchar(f)]; oyen.add(f); return () => { deja.forEach((q) => q()); oyen.delete(f) } }
/** Lo que se acaba de tocar: se ve antes de que termine de guardarse. */
let recien: Accion[] = []
const DE_AQUI = new Set<Pendiente['tipo']>(['instalacion', 'dibujo', 'lectura', 'fotoPieza']), suyos = (id: string): Accion[] => [...subidas.cola.estado().pendientes, ...recien].filter((p): p is Accion => DE_AQUI.has(p.tipo) && p.visitaId === id)
/** Mientras se guarda, lo mismo puede estar un momento en los dos sitios. */
const unicos = <T,>(L: T[], de: (x: T) => string): T[] => [...new Map(L.map((x) => [de(x), x])).values()]
const hechosDe = (L: Accion[]): Hecho[] => unicos(L.flatMap((p): Hecho[] => (p.tipo === 'instalacion' ? p.cambios.map((cambio) => ({ cambio, repone: p.repone?.[cambio.id] })) : [])), (h) => h.cambio.id), catalogo = (): Catalogo => (leer('catalogo', {}, 864e5) ?? []) as Catalogo, yo = () => quien.yo?.nombre ?? ''
/** Lo del servidor con lo pendiente encima. */
function conLoMio(r: Api.InstalacionSistema, L: Accion[]): Perfil {
  const H = hechosDe(L), q = H.length ? aplica(r, H, yo(), H.some((h) => h.cambio.que === 'equipo') ? catalogo() : []) : r, p = leidaDe(q, hora.dia, hora.zona), lee = unicos(L.flatMap((x) => (x.tipo === 'lectura' && !r.medidor.lecturas.some((l) => l.id === x.lectura.id) ? [x.lectura] : [])), (l) => l.id)
  const disp = L.reduce((d, x) => (x.tipo === 'dibujo' ? { ...d, [x.dibujo.forma]: (x.dibujo.sitios ?? {}) as Disposicion } : d), p.disp), fotos = unicos(L.flatMap((x): FotoP[] => (x.tipo === 'fotoPieza' && !r.fotos.some((f) => f.id === x.foto.clienteId) ? [{ id: x.foto.clienteId, url: x.foto.uri, pieza: x.foto.pieza, que: x.foto.que, rotulo: x.foto.rotulo, aqui: true }] : [])), (f) => f.id)
  // Con una lectura que el servidor aún no tiene, lo que debería marcar ya no vale.
  return { ...p, r: q, disp, fotos: [...fotos, ...r.fotos], ...(lee.length && { lecturas: [...p.lecturas, ...lee.map((l): Lectura => ({ hace: hora.dia - deTs(l.ts, hora.zona).dia, kwh: l.kwh, entregado: l.entregado ?? null, quien: yo() }))], marca: null }) }
}
/** La de un sistema. Si no se puede leer la guardada y no hay copia, la de partida con lo que dice su ficha: esa se mira, no se cambia. */
export function historiaDeItem(x: Pick<Item, 'id'>, _s?: Sistema): Historia {
  const r = x.id ? leer('instalacion', { id: x.id }, 60_000) : undefined, f = r || !x.id || !falloDe('instalacion', { id: x.id }) ? undefined : fichaDe(x.id), de = r ?? f; if (!de) return VACIA
  const L = r ? suyos(x.id) : [], C = L.some((q) => q.tipo === 'instalacion' && q.cambios.some((c) => c.que === 'equipo')) ? catalogo().length : 0, pend = `${C}|${L.map((q) => (q.tipo === 'instalacion' ? q.cambios.map((c) => c.id).join() : q.tipo === 'dibujo' ? `${q.dibujo.forma}${q.dibujo.cuando}` : q.tipo === 'lectura' ? q.lectura.id : q.foto.clienteId + q.foto.uri)).join('|')}`, P = pasosDe(x.id)
  const ya = hechas.get(x.id); if (ya?.de === de && ya.dia === hora.dia && ya.pend === pend && ya.v === P.v) return ya.h
  // Vuelve a llegar cada minuto: si dice lo mismo, es la misma y no se dibuja otra vez.
  const huella = r ? JSON.stringify(r) : JSON.stringify([f!.sistema.equipos, f!.sistema.strings, f!.red]), igual = ya?.huella === huella && ya.dia === hora.dia && ya.pend === pend; if (igual && ya.v === P.v) { ya.de = de; return ya.h }
  const h: Historia = { p: igual ? ya.h.p : r ? conLoMio(r, L) : deLaFicha(f!), atras: P.atras, delante: P.delante }; hechas.set(x.id, { de, huella, dia: hora.dia, pend, v: P.v, h }); return h
}
/** Ya se sabe qué hay instalado, o que no se puede saber. Antes no se dibuja nada: aparecería una casa y luego otra. */
export const instalacionLista = (x: Item): boolean => !!x.id && !historiaDeItem(x).p.vacia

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

// ── Cambiarla. Cada cosa da un perfil nuevo, y solo se guarda con `guarda`. ──
export const EDITA = true
/** Llegó del servidor: sobre la de partida, sacada de la ficha, no se anota nada. */
export const seEdita = (p: Perfil) => !!p.r
/** Esos cambios puestos encima. */
export function con(p: Perfil, Q: { que: Que; repone?: Hecho['repone'] }[]): Perfil {
  if (!p.r || !Q.length) return p
  const H = Q.map(({ que, repone }): Hecho => ({ cambio: sella(que, ahoraMs()) as Cambio, ...(repone && { repone }) })), r = aplica(p.r, H, yo(), H.some((h) => h.cambio.que === 'equipo') ? catalogo() : [])
  const { como, inst } = leidaDe(r, hora.dia, hora.zona); return { ...p, como, inst, r, hechos: [...(p.hechos ?? []), ...H] }
}
const conDisp = (p: Perfil, disp: Perfil['disp']): Perfil => ({ ...p, disp })
/** Lo que se movió a mano ya no vale si cambia por dónde va la corriente: se vuelve a ordenar solo. */
export const suelta = (p: Perfil): Perfil => (Object.values(p.disp).some((d) => Object.keys(d).length) ? conDisp(p, { alta: {}, ancha: {}, montaje: {} }) : p)
const dichos = <T extends object>(n: T) => Object.fromEntries(Object.entries(n).filter(([k, v]) => v !== undefined && k !== 'anotado')) as T
export const anota = (p: Perfil, id: Id, n: Nota, _quien: string, _cuando: number): Perfil => (p.r?.piezas.some((q) => q.id === id) ? con(p, [{ que: { que: 'pieza', pieza: id, datos: dichos(n) as never } }]) : p.r?.cables.some((q) => q.id === id) ? con(p, [{ que: { que: 'cable', cable: id, datos: dichos(n) as never } }]) : p)
export const mueve = (p: Perfil, forma: Forma, sitios: Disposicion): Perfil => conDisp(p, { ...p.disp, [forma]: sitios })
export const ordenaSolo = (p: Perfil, forma: Forma): Perfil => mueve(p, forma, {})
export function mete(p: Perfil, cable: Id, { anotado: _, ...pieza }: Omit<Pieza, 'id'>): [Perfil, Id] { const id = `${pieza.clase}:${uuid()}`; return [con(p, [{ que: { que: 'insertar', cable, nuevo: `${id}>`, pieza: { ...dichos(pieza), id } as never } }]), id] }
/** Nulo: es de la ficha, o de ella cuelgan varios cables y habría que mover antes lo que cuelga. */
export function saca(p: Perfil, id: Id): Perfil | null { const q = p.r?.piezas.find((x) => x.id === id); return !q || q.equipo || q.string || q.clase === 'monitoreo' || !quitar(instDe(p.r!), id) ? null : con(p, [{ que: { que: 'quitar', pieza: id } }]) }
export function cambia(p: Perfil, { monitoreo: _, generador, ...como }: Partial<Perfil['como']>): Perfil { const q = con(p, [{ que: { que: 'como', datos: { ...dichos(como), ...(generador !== undefined && { generador: generador ?? 'no' }) } } }]); return q === p ? p : suelta(q) }
/** Lo que marca el medidor ahora, con su foto si se tomó. */
export function conLectura(p: Perfil, l: { kwh: number; entregado: number | null; foto: string | null }, _quien: string): Perfil {
  const id = uuid(), ts = new Date(ahoraMs()).toISOString(), medidor = p.r?.piezas.find((q) => q.clase === 'medidor')?.id; if (!medidor) return p
  return { ...p, otros: [...(p.otros ?? []), { tipo: 'lectura', visitaId: '', lectura: { id, ts, kwh: l.kwh, entregado: l.entregado } }, ...(l.foto ? [{ tipo: 'fotoPieza' as const, visitaId: '', foto: { uri: l.foto, pieza: medidor, que: 'medidor' as const, rotulo: 'Medidor', clienteId: uuid(), tomada: ts, lecturaId: id } }] : [])] }
}
export const conFoto = (p: Perfil, pieza: Id, que: Api.QueFoto, rotulo: string, uri: string): Perfil => ({ ...p, otros: [...(p.otros ?? []), { tipo: 'fotoPieza', visitaId: '', foto: { uri, pieza, que, rotulo, clienteId: uuid(), tomada: new Date(ahoraMs()).toISOString() } }] })

// ── Guardar: a la cola, y se ve en el momento ──
/** Un paso que se puede deshacer. `f`: lo que decía la ficha de lo que se tocó. */
interface Paso { hechos: Cambio[]; antes: Api.InstalacionSistema; ahora: Api.InstalacionSistema; f: DeFicha; disp: { forma: Forma; antes: Disposicion; ahora: Disposicion }[] }
interface Pasos { v: number; atras: Paso[]; delante: Paso[]; nombres: Map<string, string> }
const pasos = new Map<string, Pasos>(), pasosDe = (id: string): Pasos => { let p = pasos.get(id); if (!p) pasos.set(id, (p = { v: 0, atras: [], delante: [], nombres: new Map() })); return p }
function alaCola(a: Accion) {
  recien = [...recien, a]; const f = fotoEn(a)
  // La foto se guarda en el aparato antes de apuntarla: así nunca hay una apuntada sin su archivo.
  const guardada = f ? almacen.guardar(f.clienteId, f.uri).then(() => {}, () => subidas.cola.fotoSinDisco(f.clienteId)) : Promise.resolve()
  void guardada.then(() => subidas.cola.agregar(a)).catch(() => {}).finally(() => { recien = recien.filter((x) => x !== a); avisa() })
}
const FORMAS: Forma[] = ['alta', 'ancha', 'montaje'], sinNada = (d: Disposicion) => !Object.keys(d).length
/** Lo que dice la ficha de esos equipos y strings ahora, antes de cambiarlos. */
function deFicha(id: string, H: Cambio[]): DeFicha {
  const E = new Map(H.flatMap((c) => (c.que === 'equipo' || c.que === 'quitar_equipo' ? [[c.equipo, { serie: serieDe(id, c.equipo), instalado: puestoDe(id, c.equipo), instaladoPor: fichaDe(id)?.sistema.equipos.find((e) => e.id === c.equipo)?.instaladoPor }] as const] : []))), S = new Map(fichaDe(id)?.sistema.strings.map((s) => [s.id, { azimut: s.azimut, inclinacion: s.inclinacion }]))
  return { serie: (q) => E.get(q)?.serie ?? null, puesto: (q) => ({ instalado: E.get(q)?.instalado ?? null, instaladoPor: E.get(q)?.instaladoPor }), string: (q) => S.get(q) ?? null }
}
/** Lo pone todo en la cola y dice qué paso fue. Nulo: no cambió nada. */
function manda(id: string, p: Perfil): Paso | null {
  const era = historiaDeItem({ id }).p, H = p.hechos ?? [], disp = FORMAS.flatMap((forma) => { const antes = era.disp[forma], ahora = p.disp[forma]; return antes === ahora || (sinNada(antes) && sinNada(ahora)) ? [] : [{ forma, antes, ahora }] }); if (!era.r || !p.r) return null
  const paso: Paso = { hechos: H.map((h) => h.cambio), antes: era.r, ahora: p.r, f: deFicha(id, H.map((h) => h.cambio)), disp }, repone = Object.fromEntries(H.flatMap((h) => (h.repone ? [[h.cambio.id, h.repone]] : []))), cuando = new Date(ahoraMs()).toISOString()
  if (H.length) alaCola({ tipo: 'instalacion', visitaId: id, cambios: paso.hechos, ...(Object.keys(repone).length && { repone }) })
  for (const d of disp) alaCola({ tipo: 'dibujo', visitaId: id, dibujo: { forma: d.forma, sitios: d.ahora as Record<string, [number, number]>, cuando } })
  for (const o of p.otros ?? []) alaCola({ ...o, visitaId: id })
  return H.length || disp.length ? paso : null
}
export function guarda(id: string, p: Perfil) { const P = pasosDe(id), paso = manda(id, p); if (paso) pasos.set(id, { ...P, v: P.v + 1, atras: [...P.atras, paso].slice(-60), delante: [] }); avisa() }
/** Lo contrario de un paso, sobre lo que hay ahora. */
function vuelve(id: string, x: Paso): Paso | null {
  const p = historiaDeItem({ id }).p, q = con(p, contrarios(x.hechos, x.antes, x.ahora, x.f, pasosDe(id).nombres, uuid))
  return manda(id, conDisp(q, x.disp.reduce((d, f) => ({ ...d, [f.forma]: f.antes }), q.disp)))
}
export function deshaz(id: string) { const P = pasosDe(id), x = P.atras.at(-1); if (!x) return; const y = vuelve(id, x); pasos.set(id, { ...P, v: P.v + 1, atras: P.atras.slice(0, -1), delante: y ? [y, ...P.delante] : P.delante }); avisa() }
export function rehaz(id: string) { const P = pasosDe(id), x = P.delante[0]; if (!x) return; const y = vuelve(id, x); pasos.set(id, { ...P, v: P.v + 1, delante: P.delante.slice(1), atras: y ? [...P.atras, y] : P.atras }); avisa() }
/** Al salir de editar, lo hecho queda como está y ya no se deshace con estos botones. */
export function cierra(id: string) { const P = pasos.get(id); if (P && (P.atras.length || P.delante.length)) { pasos.set(id, { v: P.v + 1, atras: [], delante: [], nombres: new Map() }); avisa() } }

/** La serie de un equipo: la que se acaba de escribir o la de su ficha. La instalación no la trae. */
export function serieDe(sistema: string, equipo: Id): string | null {
  const c = hechosDe(suyos(sistema)).findLast((h) => h.cambio.que === 'equipo' && h.cambio.equipo === equipo && h.cambio.datos.serie !== undefined)?.cambio
  return c?.que === 'equipo' ? c.datos.serie || null : fichaDe(sistema)?.sistema.equipos.find((e) => e.id === equipo)?.serie ?? null
}
/** Desde cuándo está puesto: lo que se acaba de escribir o lo de su ficha. */
export function puestoDe(sistema: string, equipo: Id): string | null {
  const c = hechosDe(suyos(sistema)).findLast((h) => h.cambio.que === 'equipo' && h.cambio.equipo === equipo && h.cambio.datos.instalado !== undefined)?.cambio
  return c?.que === 'equipo' ? c.datos.instalado || null : fichaDe(sistema)?.sistema.equipos.find((e) => e.id === equipo)?.instalado ?? null
}
subidas.alEnviar((p, r) => {
  const id = p.visitaId
  if (p.tipo === 'instalacion') {
    const x = r as Api.RespuestaCambios; if (x.instalacion) recibir('instalacion', { id }, x.instalacion); else caduca('instalacion', id)
    const S = new Map<string, { serie?: string | null; instalado?: string | null }>()
    for (const c of p.cambios) if (c.que === 'equipo') S.set(c.equipo, { ...S.get(c.equipo), ...(c.datos.serie !== undefined && { serie: c.datos.serie || null }), ...(c.datos.instalado !== undefined && { instalado: c.datos.instalado }) })
    if (S.size) retocar('fichaSistema', { id }, (f) => ({ ...f, sistema: { ...f.sistema, equipos: f.sistema.equipos.map((e) => (S.has(e.id) ? { ...e, ...S.get(e.id) } : e)) } }))
    if (p.cambios.some((c) => !['pieza', 'cable', 'insertar', 'armar', 'quitar'].includes(c.que))) { caduca('fichaSistema', id); caduca('flota') }
  } else if (p.tipo === 'dibujo') { if (!retocar('instalacion', { id }, (i) => ({ ...i, dibujo: r as Api.Dibujo }))) caduca('instalacion', id) }
  else if (p.tipo === 'lectura') { retocar('instalacion', { id }, (i) => ({ ...i, medidor: r as Api.Medidor })); caduca('instalacion', id) }
  else if (p.tipo === 'fotoPieza') { const f = r as Api.FotoPieza; if (!retocar('instalacion', { id }, (i) => ({ ...i, fotos: [f, ...i.fotos.filter((q) => q.id !== f.id)] }))) caduca('instalacion', id) }
})
subidas.alSalir((L) => { for (const id of new Set(L.filter((p) => DE_AQUI.has(p.tipo)).map((p) => p.visitaId))) { caduca('instalacion', id); caduca('fichaSistema', id) } })
