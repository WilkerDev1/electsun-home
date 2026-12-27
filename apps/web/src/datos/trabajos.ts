/**
 * Lo que el técnico va haciendo en sus visitas: lo que ya sabe el servidor, con lo que aún está en la cola encima, y su día calculado con eso.
 * Todo se ve en el momento y funciona sin señal. Cada cambio se reparte aquí: a la cola, y a la libreta del aparato lo poco que la API no guarda.
 */
import { jornada, type Agenda as AgendaEquipo } from '@electsun/agenda'
import type { Api } from '@electsun/contratos'
import { useMemo, useSyncExternalStore } from 'react'
import { conPendientes, conMarcas, fotoEn, type Pendiente, type Rechazo as RechazoCola } from '../fuentes/real/cola.ts'
import { subidas } from '../fuentes/real/entrada.ts'
import { almacen } from '../fuentes/real/almacen.ts'
import { TIPO } from '../fuentes/real/adaptar/flota.ts'
import { llevarDe } from '../fuentes/real/adaptar/llevar.ts'
import { diaDe as numeroDe, fechaDe, local, larga, corta, medianoche } from '../fuentes/real/adaptar/tiempo.ts'
import { traeDibujos } from '../fuentes/real/dibujos.ts'
import { conNombres, junta, SIN_CAMPO, type Datos } from '../fuentes/real/campo.ts'
import { anota, libretaDe, libretasDe, libretaSinDisco, ponUrl, urlDe, type Libreta } from '../fuentes/real/libreta.ts'
import { DE_AQUI, NO_VALE } from '../fuentes/real/subidas.ts'
import { ahoraMs, alPublicar, caduca, enLinea, falloDe, hora, leer, mandar, publicar, quien, recibir, red, retocar } from '../fuentes/real/tienda.ts'
import { uuid } from '../fuentes/real/uuid.ts'
import { dDe, type Trazo } from '../lapiz.ts'
import { alVolver, type Prueba } from './corte.ts'
import { historialDe } from './ficha.ts'
import { enlace, itemPor, SIN_ITEM, type Item, type Parada } from './flota.ts'
import { jornadaDe, tocaDe, type ParadaDia, type VisitaDia } from './jornada.ts'
import { fichaDe } from './sistemas.ts'
import { aplaza, averiaDe, camposDe, contextoDe, deLaLectura, esMala, noMedido, notaDe, nuevo, pasosDe, plantillaDe, puestosDe, SIN_CORTE, visible, type Aplazado, type CambioV, type Contexto, type FotoV, type HallazgoV, type Hueco, type PasoV, type Trabajo } from './visita.ts'

type Accion = Parameters<typeof subidas.cola.agregar>[0]
const yo = () => (quien.yo?.rol === 'tecnico' ? quien.yo.id : null)
const oyen = new Set<() => void>(); let V: object = {}
const hechosAqui = new Map<string, Trabajo | null>(), abiertas = new Map<string, Abierta | null>()
const cambio = () => { V = {}; hechosAqui.clear(); abiertas.clear(); oyen.forEach((f) => f()) }
export const oye = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
/** Cambia cada vez que cambia algo de lo que hay aquí. */
export const useTrabajos = () => useSyncExternalStore(oye, () => V)
/** La hora de verdad, en horas de hoy: sin señal también corre. */
export const ahora = () => local(ahoraMs(), hora.zona)
/** De las horas de hoy a la hora universal. Lo que se acaba de tocar lleva el segundo exacto: la pantalla cuenta por ratos. */
const isoDe = (h: number) => new Date(Math.abs(h - ahora().h) < 0.1 ? ahoraMs() : medianoche(ahora().dia, hora.zona) + h * 36e5).toISOString()
const enHoras = (ms: number) => { const t = local(ms, hora.zona); return t.h + (t.dia - ahora().dia) * 24 }

// ── La cola ──
/** Lo que se acaba de tocar: se ve antes de que termine de guardarse. */
let recien: Pendiente[] = []
const pendientes = (): readonly Pendiente[] => (recien.length ? [...subidas.cola.estado().pendientes, ...recien] : subidas.cola.estado().pendientes)
const DEL_DIA = new Set<Pendiente['tipo']>(['hecho', 'desmarcar', 'preparar', 'enviar', 'soltar', 'noPuedo', 'mover', 'agendar'])
function mete(a: Accion) {
  recien = [...recien, a]; DEL_DIA.has(a.tipo) ? publicar() : cambio()
  return subidas.cola.agregar(a).catch(() => {}).finally(() => { recien = recien.filter((x) => x !== a); cambio() })
}
/** Hasta que pasa su «Deshacer», lo que no tiene vuelta atrás no sale. */
const LUEGO = 7500
subidas.cola.escuchar(cambio)
const conHecho = (m: Api.MiAgenda, h: Api.EntradaHecho): Api.MiAgenda => ({ ...m, agenda: { ...m.agenda, hechos: [...m.agenda.hechos.filter((q) => q.id !== h.id), { ...h, tecnico: yo() ?? h.tecnico ?? '', cuando: Date.parse(h.cuando) }] } })
/** Lo del dibujo de un sistema no es de ninguna visita: de eso se ocupa `instalacion.ts`. */
const DE_SISTEMA = new Set<Pendiente['tipo']>(['instalacion', 'dibujo', 'lectura', 'fotoPieza'])
subidas.alEnviar((p, r) => {
  if (DE_SISTEMA.has(p.tipo)) return
  const id = p.visitaId, u = yo(), mia = (f: (m: Api.MiAgenda) => Api.MiAgenda) => { retocar('miAgenda', {}, f); caduca('miAgenda') }, suya = (f: (v: Api.Visita) => Api.Visita) => { if (!retocar('visita', { id }, f)) caduca('visita', id) }
  corregido(p)
  switch (p.tipo) {
    case 'foto': { const f = r as Api.Foto; if (u) anota(u, id, (l) => ({ ...l, nombres: { ...l.nombres, [f.id]: p.foto.clienteId } })); suya((v) => ({ ...v, fotos: [...v.fotos.filter((q) => q.id !== f.id), f] })); break }
    case 'campo': if ((r as Api.GuardadoCampo).atrasadas.length || !retocar('campoVisita', { id }, (c) => junta(c, conNombres(p.datos, alla(id)), p.hecho))) caduca('campoVisita', id); break
    case 'quitarFoto': suya((v) => ({ ...v, fotos: v.fotos.filter((q) => q.id !== p.id) })); break
    case 'hallazgo': case 'editarHallazgo': { const h = r as Api.Hallazgo; if (u && p.tipo === 'hallazgo' && h.id !== p.hallazgo.clienteId) anota(u, id, (l) => ({ ...l, puestos: { ...l.puestos, [h.id]: l.puestos?.[p.hallazgo.clienteId] ?? '' } })); suya((v) => ({ ...v, hallazgos: v.hallazgos.some((q) => q.id === h.id) ? v.hallazgos.map((q) => (q.id === h.id ? h : q)) : [...v.hallazgos, h] })); break }
    case 'quitarHallazgo': suya((v) => ({ ...v, hallazgos: v.hallazgos.filter((h) => h.id !== p.id) })); break
    case 'hecho': mia((m) => conHecho(m, p.hecho)); caduca('flota'); break
    case 'desmarcar': mia((m) => ({ ...m, agenda: { ...m.agenda, hechos: m.agenda.hechos.filter((h) => h.id !== p.id) } })); caduca('flota'); break
    case 'soltar': mia((m) => sinEsas(m, [id])); caduca('flota'); break
    case 'noPuedo': mia((m) => dejadoElDia(m, p.ausencia)); caduca('flota'); break
    case 'mover': { const v = r as Api.VisitaResumen | null; if (v) { mia((m) => conOtroDia(m, id, v.dia ?? null, minutoDe(v.programada))); suya((q) => ({ ...q, ...v, id: q.id })); caduca('flota'); caduca('fichaSistema', v.sistemaId) } break }
    case 'agendar': { const v = r as Api.VisitaResumen; mia((m) => conNueva(m, p, v.id)); caduca('flota'); caduca('fichaSistema', p.sistema); caduca('historial'); break }
    default: {
      if (r) recibir('visita', { id }, r as Api.Visita); else caduca('visita', id)
      if (r && u) {
        const v = r as Api.Visita, q = v.llego
        // Lo suyo puede haberse guardado en otra visita: aquí sigue llamándose igual, y el servidor entiende los dos nombres.
        if (v.id !== id || (q && !libretaDe(u, id).llego)) anota(u, id, (l) => ({ ...l, ...(v.id !== id ? { alla: v.id } : {}), ...(q ? { llego: l.llego ?? { porque: q.porque, motivo: q.motivo } } : {}) }))
      }
      if (p.tipo === 'preparar') { const v = r as Api.Visita; mia((m) => conPreparado({ ...m, visitas: m.visitas.map((q) => (q.id === id ? { ...q, llevar: v.llevar ?? q.llevar } : q)) }, id, p.entrada)); caduca('flota') }
      if (p.tipo === 'enviar') { mia((m) => conHecho(m, p.termine)); if (u) anota(u, id, (l) => ({ ...l, enviada: Date.now() })); caduca('flota'); caduca('historial') }
    }
  }
})
/** Lo mandó otra pestaña: se da por hecho aquí también, y se pregunta de nuevo. */
subidas.alSalir((L) => {
  L = L.filter((p) => !DE_SISTEMA.has(p.tipo)); if (!L.length) return
  for (const id of new Set(L.map((p) => p.visitaId))) {
    retocar('visita', { id }, (v) => conPendientes(v, L, new Date(ahoraMs()).toISOString(), id)); caduca('visita', id)
    retocar('campoVisita', { id }, (c) => L.reduce((q, p) => (p.tipo === 'campo' && p.visitaId === id ? junta(q, p.datos, p.hecho) : q), c)); caduca('campoVisita', id)
  }
  retocar('miAgenda', {}, (m) => L.reduce((q, p) => (p.tipo === 'hecho' ? conHecho(q, p.hecho) : p.tipo === 'enviar' ? conHecho(q, p.termine) : q), m)); caduca('miAgenda'); caduca('flota')
})
/** La oficina ya la había tocado: se pide de nuevo cómo quedó. */
subidas.alChocar((p) => { caduca('miAgenda'); caduca('flota'); if (p.tipo === 'mover') caduca('visita', p.visitaId); if (p.tipo === 'agendar') caduca('fichaSistema', p.sistema) })
/** Para la demo del prototipo. Aquí no hacen nada: la señal es la que hay y lo anotado no se borra de un toque. */
export const olvida = () => {}, ponerSenal = (_v: boolean) => {}, prepara = (_id: string, _ahora: number, _punto: string) => {}

/** Lo que el servidor no aceptó: qué era, por qué, y a dónde ir a corregirlo. Se queda aquí hasta que alguien decide. */
export interface Rechazo { id: string; que: string; dice: string; /** Nula en lo que se guardó antes de llevar la cuenta. */ h: number | null; puesto?: string; /** De qué visita. */ visita?: string; /** Lo que se va con ella y no se puede rehacer de un toque: se pregunta antes de descartarlo. */ pierde?: string; /** La foto que no entró. */ foto?: string; /** Volver a mandarlo no serviría: solo queda darse por enterado. */ firme?: boolean }
export interface Senal { senal: boolean; cola: number; rechazos: Rechazo[]; /** El aparato no pudo guardarlo: solo está en la memoria. */ lleno: boolean; /** La oficina la canceló o se la dio a otro mientras se hacía, y lo hecho ya está guardado. */ llego?: { id: string; que: string; dice: string }[] }
let foto: { de: object; s: Senal } | null = null
const QUE: Record<Pendiente['tipo'], string> = { respuestas: 'Una respuesta', foto: 'Una foto', campo: 'Algo anotado', quitarFoto: 'Quitar una foto', hallazgo: 'Una avería', editarHallazgo: 'Corregir una avería', quitarHallazgo: 'Quitar una avería', cambios: 'Los cambios de equipo', cambio: 'Un cambio de equipo', quitarCambio: 'Quitar un cambio de equipo', hecho: 'La hora', desmarcar: 'Quitar la hora', empezar: 'Empezar la visita', preparar: 'Qué llevar', enviar: 'El envío', soltar: 'Soltar la visita', noPuedo: 'Devolver el día', mover: 'El cambio de día', agendar: 'La visita nueva', instalacion: 'Lo cambiado en el diagrama', dibujo: 'Dónde va cada cosa', lectura: 'La lectura del medidor', fotoPieza: 'Una foto', problema: 'Un problema reportado' }
function senalDe(): Senal {
  if (foto?.de !== V) { const e = subidas.cola.estado(); foto = { de: V, s: { senal: red.sinDesde === null, cola: pendientes().length, rechazos: e.rechazos.map(rechazoDe), lleno: e.sinDisco || libretaSinDisco(), llego: llegosDe() } } }
  return foto.s
}
function llegosDe(): Senal['llego'] {
  const L = Object.entries(yo() ? libretasDe(yo()!) : {}).flatMap(([id, l]) => { if (!l.llego || l.llego.visto) return []; const x = abiertaDe(id)?.x.nombre, c = l.llego.porque === 'cancelada'; return [{ id, que: c ? 'Visita cancelada' : 'Visita de otro técnico', dice: `La oficina ${c ? 'canceló la visita' : 'le dio a otro técnico la visita'}${x ? ` a ${x}` : ''}${c && l.llego.motivo ? ` (${l.llego.motivo})` : ''}. Lo que hiciste ya está guardado.` }] })
  return L.length ? L : undefined
}
/** Ya lo leyó. */
export const vistoLlego = (id: string) => { const u = yo(); if (u) anota(u, id, (l) => ({ ...l, llego: l.llego && { ...l.llego, visto: true } })); cambio() }
export const useSenal = () => useSyncExternalStore(oye, senalDe)
/** El servidor ya no deja tocar esa visita: se dice qué pasó, no el código. */
const AJENA = new Set(['no_existe', 'no_es_tu_visita', 'sin_permiso'])
/** Lo que se perdería al descartarla. */
function pierde(p: Pendiente): string | undefined {
  if (p.tipo === 'foto') return 'La foto solo está en este aparato. Si la descartas, se pierde.'
  if (p.tipo === 'campo') return 'firma' in p.datos && p.datos.firma ? 'La firma solo está en este aparato. Si la descartas, el cliente tiene que firmar otra vez.' : Object.keys(p.datos).some((k) => k.startsWith('manos.')) ? 'Lo escrito a mano solo está en este aparato. Si lo descartas, se pierde.' : undefined
  if (p.tipo === 'enviar') return 'La visita se queda sin enviar y la oficina no la ve.'
  if (p.tipo === 'hallazgo') return 'La avería solo está en este aparato. Si la descartas, se pierde.'
  const n = p.tipo === 'respuestas' ? Object.keys(p.respuestas).length : 0; return n > 1 ? `Son ${n} respuestas y solo están en este aparato. Si las descartas, se pierden.` : undefined
}
function rechazoDe(r: RechazoCola): Rechazo {
  const q = r.que, cuando = Date.parse(r.cuando ?? '')
  if (q.tipo === 'mover' || q.tipo === 'agendar') { const x = q.tipo === 'agendar' ? itemPor(q.sistema)?.nombre : casaDe(q.visitaId); return { id: q.n!, que: `${QUE[q.tipo]}${x ? `, ${x}` : ''}`, dice: r.motivo, h: Number.isFinite(cuando) ? local(cuando, hora.zona).h : null, firme: true } }
  if (DE_SISTEMA.has(q.tipo)) { const x = itemPor(q.visitaId)?.nombre, f = fotoEn(q); return { id: q.n!, que: `${f && 'rotulo' in f && f.rotulo ? f.rotulo : QUE[q.tipo]}${x ? `, ${x}` : ''}`, dice: AJENA.has(r.codigo ?? '') ? 'La oficina ya no te tiene en este sistema. Lo tuyo sigue guardado aquí.' : r.motivo, h: Number.isFinite(cuando) ? local(cuando, hora.zona).h : null, foto: f?.uri, pierde: q.tipo === 'dibujo' ? undefined : f ? 'La foto solo está en este aparato. Si la descartas, se pierde.' : 'Solo está en este aparato. Si lo descartas, se pierde.', firme: r.codigo === NO_VALE } }
  const p = r.que, v = p.visitaId, a = v ? abiertaDe(v) : null, k = p.tipo === 'respuestas' ? Object.keys(p.respuestas)[0]?.replace(/:nota$/, '') : p.tipo === 'foto' ? p.foto.campo : p.tipo === 'campo' ? Object.keys(p.datos)[0] : undefined
  const H = a?.P.flatMap((q) => camposDe(q, a.c)).find((q) => q.clave === k), S = a && H ? puestosDe(a.P, a.c).find((q) => [...q.H, ...q.V, ...q.K].some((z) => z.clave === k)) : undefined, t = Date.parse(r.cuando ?? '')
  return {
    id: p.n!, visita: v || undefined, pierde: pierde(p), foto: p.tipo === 'foto' ? p.foto.uri : undefined, dice: AJENA.has(r.codigo ?? '') && v ? 'La oficina ya no te tiene en esta visita. Lo tuyo sigue guardado aquí.' : r.motivo, h: Number.isFinite(t) ? local(t, hora.zona).h : null,
    que: H ? H.etiqueta : p.tipo === 'foto' ? p.foto.rotulo || QUE.foto : p.tipo === 'hallazgo' ? p.hallazgo.titulo : p.tipo === 'cambio' ? p.descripcion : p.tipo === 'campo' && k === 'firma' ? 'La firma' : p.tipo === 'campo' && /^(notas|manos)/.test(k ?? '') ? 'Una nota' : QUE[p.tipo],
    // Con la visita ya enviada no hay dónde corregir.
    puesto: !a || ENVIADA(a.v.estado) ? undefined : S?.id ?? (p.tipo === 'campo' && k === 'firma' || p.tipo === 'enviar' ? 'cierre' : p.tipo === 'campo' && /^(notas|manos)\./.test(k ?? '') ? k!.split('.')[1] : undefined),
  }
}
const elRechazo = (id: string) => subidas.cola.estado().rechazos.find((r) => r.que.n === id)
/** Vuelve a mandar lo que no entró; sin decir cuál, todo, en el orden en que se hizo. */
export const reintenta = (id?: string) => void subidas.cola.reintentar(subidas.cola.estado().rechazos.filter((r) => !id || r.que.n === id))
/** Descarta uno, y ningún otro. */
export const quitaRechazo = (id: string) => { const r = elRechazo(id); if (r) void subidas.olvidarRechazo(r) }
/** Deja la visita en el puesto donde se corrige. */
export const ponPuesto = (visita: string, puesto: string) => void cambia(visita, (t) => ({ ...t, paso: puesto }))
/** Lo que se volvió a contestar bien ya no está rechazado. */
const corregido = (p: Pendiente) => { if (p.tipo !== 'respuestas') return; for (const r of subidas.cola.estado().rechazos) if (r.que.tipo === 'respuestas' && r.que.visitaId === p.visitaId && Object.keys(r.que.respuestas).every((k) => k in p.respuestas)) void subidas.olvidarRechazo(r) }
/** La visita que está en la agenda pero nunca se bajó. Nulo: ya está, o el servidor dijo otra cosa. `nueva`: se puso aquí y el servidor aún no la tiene. */
export function porBajar(id: string): { x: Item; cuando: string; nueva?: boolean } | null {
  const m = agenda(), v = m?.agenda.visitas.find((q) => q.id === id), nueva = sinCrear(id), e = nueva ? null : falloDe('visita', { id }); if (!m || !v || abiertaDe(id) || (e && e.estado !== 0)) return null
  return { x: paradaEn(m, id, v.casa).item, cuando: nombreDe(diaVisita(id)), ...(nueva ? { nueva } : {}) }
}
/** El nombre de la casa de una visita, si la agenda la tiene. */
const casaDe = (id: string) => { const m = agenda(), v = m?.agenda.visitas.find((q) => q.id === id); return v ? paradaEn(m!, id, v.casa).item.nombre : undefined }
/** Puesta en este aparato y todavía sin crear: no hay nada que pedirle al servidor. */
const sinCrear = (id: string) => pendientes().some((p) => p.tipo === 'agendar' && p.visitaId === id) || subidas.cola.estado().rechazos.some((r) => r.que.tipo === 'agendar' && r.que.visitaId === id)

// ── Otro día, o una nueva ──
export interface DiaPosible { /** Contado desde hoy. */ dia: number; nombre: string; /** Cuántas hay ya ese día. */ hay: number; /** A qué hora le tocaría, detrás de las que hay. */ h: number | null; noCabe: boolean }
const conEseDia = (m: Api.MiAgenda, id: string, d: number): ParadaDia[] => diaEn(conOtroDia(m, id, fechaDe(ahora().dia + d), 1439), d)
/** Los próximos días de trabajo a los que se puede pasar, cada uno con lo que ya tiene. */
export function diasPara(id: string, cuantos = 6): DiaPosible[] {
  const m = agenda(), v = m?.agenda.visitas.find((q) => q.id === id); if (!m || !v) return []
  const L: DiaPosible[] = [], H = huecosDe(id, v)
  for (let d = 1; L.length < cuantos && d < 15; d++) {
    if ((ahora().dia + d) % 7 === 3 || fechaDe(ahora().dia + d) === v.dia) continue
    const P = conEseDia(m, id, d), p = P.find((q) => q.id === id), s = H?.find((q) => q.dia === fechaDe(ahora().dia + d))
    L.push({ dia: d, nombre: nombreDe(d), hay: P.filter((q) => q.id !== id).length, h: H ? (s ? s.llega / 60 : null) : p && Number.isFinite(p.h) ? p.h : null, noCabe: H ? !s : !!p?.noCabe })
  }
  return L
}
/** Con señal, dónde cabe y a qué hora se llega lo dice el servidor: es la hora que queda. Sin ella, o antes de que llegue, se calcula aquí. */
function huecosDe(id: string, v: { casa: string; minutos: number | null }): Api.HuecoLibre[] | undefined {
  if (!enLinea() || sinCrear(id)) return undefined
  return leer('huecos', { id: v.casa, consulta: v.minutos ? { minutos: v.minutos } : {} }, 30_000)?.filter((q) => q.tecnico === yo())
}
/** Sin señal: a qué hora le tocaría a esta casa cada uno de los próximos días que este aparato conoce, detrás de las que ya hay. */
export function huecosSinRed(sistema: string, dura: number): { dia: number; hora: number }[] {
  const m = agenda(); if (!m || !yo()) return []
  return [1, 2, 3, 4, 5, 6].filter((d) => (ahora().dia + d) % 7 !== 3).flatMap((d) => {
    const entrada = { tipo: 'preventiva' as const, programada: alMinuto(ahora().dia + d, 1439), duracionMin: Math.round(dura * 60) }
    const p = diaEn(conNueva(m, { tipo: 'agendar', visitaId: 'hueco', dia: fechaDe(ahora().dia + d), sistema, entrada, habia: [] }, 'hueco'), d).find((q) => q.id === 'hueco')
    return p && !p.noCabe && Number.isFinite(p.h) ? [{ dia: d, hora: p.h }] : []
  })
}
const alMinuto = (dia: number, min: number) => new Date(medianoche(dia, hora.zona) + min * 60_000).toISOString()
/** La pasa a otro día, detrás de las que ya tiene. Se ve al momento y sube cuando se pueda. Devuelve cómo dejarla donde estaba. */
export function pasaA(id: string, d: number): (() => void) | null {
  const m = agenda(), v = m?.agenda.visitas.find((q) => q.id === id); if (!m || !v || !yo()) return null
  const otras = m.agenda.visitas.filter((q) => q.id !== id && q.dia === fechaDe(ahora().dia + d) && q.tecnico === yo()), h = conEseDia(m, id, d).find((q) => q.id === id)?.h, s = huecosDe(id, v)?.find((q) => q.dia === fechaDe(ahora().dia + d))
  const min = s ? s.llega : Math.min(23 * 60, Math.round(Math.max(Number.isFinite(h) ? h! * 60 : 8 * 60, ...otras.map((q) => q.orden + 30)) / 5) * 5)
  const era = { dia: v.dia, tecnico: v.tecnico, dicho: v.dicho, confirmada: !!v.confirmada }
  void mete({ tipo: 'mover', visitaId: id, dia: fechaDe(ahora().dia + d), programada: alMinuto(ahora().dia + d, min), era, desde: Date.now() + LUEGO })
  return () => { const q = agenda()?.agenda.visitas.find((x) => x.id === id); if (!q || !era.dia) return; void mete({ tipo: 'mover', visitaId: id, dia: era.dia, programada: alMinuto(numeroDe(era.dia), v.orden), era: { dia: q.dia, tecnico: q.tecnico, dicho: q.dicho, confirmada: !!q.confirmada }, desde: Date.now() + LUEGO }) }
}
/** Una visita nueva, puesta por el técnico. `id` lo pone este aparato. Devuelve cómo quitarla. */
export function apuntaVisita(id: string, sistema: string, entrada: Extract<Accion, { tipo: 'agendar' }>['entrada'], habia: string[]): () => void {
  void mete({ tipo: 'agendar', visitaId: id, dia: fechaDe(local(Date.parse(entrada.programada), hora.zona).dia), sistema, entrada, habia, desde: Date.now() + LUEGO })
  return () => void subidas.cola.retirar((q) => (q.tipo === 'agendar' || q.tipo === 'mover') && q.visitaId === id).then(async (si) => { if (si) return
    // Ya había subido: se cancela, como hace la oficina.
    await mandar('cancelarVisita', { id: await subidas.alla(id), entrada: { motivo: 'Se deshizo al agendarla' } }); caduca('miAgenda'); caduca('flota'); caduca('fichaSistema', sistema) }).catch(() => {})
}

// ── El día ──
const conPreparado = (m: Api.MiAgenda, id: string, e: Api.EntradaPreparacion): Api.MiAgenda => (e.duracionMin === undefined ? m : { ...m, agenda: { ...m.agenda, visitas: m.agenda.visitas.map((v) => (v.id === id ? { ...v, minutos: e.duracionMin! } : v)) } })
/** Lo que no ha empezado de esos días vuelve a la oficina. */
const dejadoElDia = (m: Api.MiAgenda, x: Api.EntradaNoPuedo): Api.MiAgenda => ({ ...m, agenda: { ...m.agenda, visitas: m.agenda.visitas.map((v) => (v.dia && v.dia >= x.desde && v.dia <= x.hasta && !m.agenda.hechos.some((h) => h.visita === v.id && h.que !== 'salgo') ? { ...v, dia: null, tecnico: null } : v)) } })
/** Solo esas vuelven a la oficina. */
const sinEsas = (m: Api.MiAgenda, ids: readonly string[]): Api.MiAgenda => ({ ...m, agenda: { ...m.agenda, visitas: m.agenda.visitas.map((v) => (ids.includes(v.id) ? { ...v, dia: null, tecnico: null } : v)) } })
/** El minuto del día de una hora universal, allí. */
const minutoDe = (ts: string) => Math.round(local(Date.parse(ts), hora.zona).h * 60)
/** Otro día: lo que se le había dicho al cliente del anterior ya no vale, y hay que volver a preguntarle. */
const conOtroDia = (m: Api.MiAgenda, id: string, dia: string | null, orden: number): Api.MiAgenda => ({ ...m, visitas: m.visitas.map((v) => (v.id === id ? { ...v, confirmada: false } : v)), agenda: { ...m.agenda, visitas: m.agenda.visitas.map((v) => (v.id === id && v.dia !== dia ? { ...v, dia, orden, dicho: null, confirmada: null } : v)) } })
/** La visita que se acaba de poner, en mi día antes de que el servidor la sepa. */
function conNueva(m: Api.MiAgenda, p: Extract<Accion, { tipo: 'agendar' }>, id: string): Api.MiAgenda {
  if (m.agenda.visitas.some((v) => v.id === id)) return m
  const x = itemPor(p.sistema) ?? { ...SIN_ITEM, id: p.sistema }, casa = m.agenda.casas.some((c) => c.id === p.sistema)
  return { ...m, visitas: [...m.visitas, { id, tipo: p.entrada.tipo, informe: 'programada', avance: 0, sistema: x.nombre, sector: x.sector, contacto: null, con: [], confirmada: false, llevar: [] }],
    agenda: { ...m.agenda, casas: casa ? m.agenda.casas : [...m.agenda.casas, { id: p.sistema, nombre: x.nombre, lugar: { latitud: x.lat, longitud: x.lon }, instalo: null }],
      visitas: [...m.agenda.visitas, { id, casa: p.sistema, tecnico: yo(), dia: p.dia, orden: minutoDe(p.entrada.programada), dicho: null, confirmada: null, cancelada: null, motivos: [], minutos: p.entrada.duracionMin ?? null, sigue: null }] } }
}
/** Mi agenda con lo que marqué, haya subido o no, y a la hora de ahora. */
function mia(): Api.MiAgenda | null {
  if (!yo()) return null
  let m = leer('miAgenda', {}, 60_000); if (!m) return null
  // La que se guardó aparte se sigue llamando como aquí.
  const N = new Map(Object.entries(libretasDe(yo()!)).flatMap(([id, l]) => (l.alla ? [[l.alla, id] as const] : []))), de = (id: string) => N.get(id) ?? id
  if (N.size) m = { ...m, visitas: m.visitas.map((v) => ({ ...v, id: de(v.id) })), agenda: { ...m.agenda, visitas: m.agenda.visitas.map((v) => ({ ...v, id: de(v.id) })), hechos: m.agenda.hechos.map((h) => ({ ...h, visita: de(h.visita) })) } }
  const P = pendientes(), fuera = new Set(P.flatMap((p) => (p.tipo === 'desmarcar' ? [p.id] : [])))
  for (const p of P) m = p.tipo === 'hecho' ? conHecho(m, p.hecho) : p.tipo === 'enviar' ? conHecho(m, p.termine) : p.tipo === 'preparar' ? conPreparado(m, p.visitaId, p.entrada) : p.tipo === 'soltar' ? sinEsas(m, [p.visitaId]) : p.tipo === 'noPuedo' ? dejadoElDia(m, p.ausencia) : p.tipo === 'mover' ? conOtroDia(m, p.visitaId, p.dia, minutoDe(p.programada)) : p.tipo === 'agendar' ? conNueva(m, p, p.visitaId) : m
  return { ...m, visitas: m.visitas.map((v) => ({ ...v, llevar: conMarcas(v.llevar, P, v.id) })), agenda: { ...m.agenda, ahora: ahoraMs(), hechos: m.agenda.hechos.filter((h) => !fuera.has(h.id)) } }
}
let deV: { de: object; m: Api.MiAgenda | null } | null = null
const agenda = () => { if (deV?.de !== V) deV = { de: V, m: mia() }; return deV!.m }
export interface Marcas { salio?: number; llego?: number; termino?: number; problema?: Trabajo['problema'] }
/** Lo que se marcó de una visita. Si no había nadie, ese intento se acabó. */
function marcasDe(m: Api.MiAgenda | null, id: string, enviada: boolean): Marcas {
  let r: Marcas = {}
  for (const h of (m?.agenda.hechos ?? []).filter((q) => q.visita === id).sort((a, b) => a.cuando - b.cuando)) {
    const t = enHoras(h.cuando)
    if (h.que === 'salgo') { if (t >= 0) r = { ...r, salio: t, ...(r.problema?.caso === 'nadie' ? { problema: undefined } : {}) } } else if (h.que === 'llegue') r = { ...r, llego: r.llego ?? t, problema: undefined }
    else if (h.que === 'nadie') r = { problema: { caso: 'nadie', h: t, detalle: h.nota ?? 'No había nadie' } }
    else { r = h.resueltos?.length || enviada ? { ...r, termino: t } : { ...r, problema: { caso: 'pieza', h: t, detalle: h.nota ?? '' } }; break }
  }
  return r
}
const ENVIADA = (e: string) => e === 'pendiente_validacion' || e === 'cerrada'
const enviadaEn = (m: Api.MiAgenda, id: string) => ENVIADA(m.visitas.find((v) => v.id === id)?.informe ?? '') || pendientes().some((p) => p.tipo === 'enviar' && p.visitaId === id)
const itemDeCasa = (casa: string, d?: Api.VisitaDelDia, c?: { nombre: string; lugar: Api.Lugar }): Item => itemPor(casa) ?? { ...SIN_ITEM, id: casa, nombre: d?.sistema ?? c?.nombre ?? '—', sector: d?.sector ?? '', cliente: d?.contacto?.nombre ?? '', lat: c?.lugar.latitud ?? SIN_ITEM.lat, lon: c?.lugar.longitud ?? SIN_ITEM.lon }
function paradaEn(m: Api.MiAgenda, visita: string, casa: string): Omit<VisitaDia, 'dura' | 'dicho'> {
  const d = m.visitas.find((v) => v.id === visita), v = m.agenda.visitas.find((q) => q.id === visita)
  return { id: visita, item: itemDeCasa(casa, d, m.agenda.casas.find((c) => c.id === casa)), tipo: TIPO[d?.tipo ?? 'preventiva'], motivo: m.agenda.motivos.filter((q) => v?.motivos.includes(q.id)).map((q) => q.texto).join('. '), confirmada: !!v?.confirmada, con: d?.con, lleva: (d?.llevar ?? []).map((l) => ({ ...llevarDe(l), listo: l.listo, visita })) }
}
function diaEn(m: Api.MiAgenda, dia: number): ParadaDia[] {
  const f = fechaDe(ahora().dia + dia), D = m.agenda.visitas.flatMap((v) => { const q = marcasDe(m, v.id, enviadaEn(m, v.id)).problema; return q && Math.floor(q.h / 24) === dia ? [{ visita: v.id, casa: v.casa, h: q.h }] : [] })
  return jornadaDe(m.agenda as AgendaEquipo, yo()!, f, (v, c) => paradaEn(m, v, c), D)
}
/** El día `dia`, contado desde hoy. */
export const diaDe = (dia: number): ParadaDia[] => { const m = agenda(); return m ? diaEn(m, dia) : [] }
/** Qué día es una visita: si está abierta, hoy. */
export function diaVisita(id: string): number { const m = agenda(), v = m?.agenda.visitas.find((q) => q.id === id), q = m && marcasDe(m, id, false); return !v?.dia || (q && (q.llego ?? q.salio ?? q.problema?.h) !== undefined) ? 0 : Math.max(0, numeroDe(v.dia) - ahora().dia) }
const nombreDe = (d: number) => (d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : d < 7 ? larga(ahora().dia + d) : corta(ahora().dia + d, false))
/** Los próximos días de trabajo, cada uno con su lista en orden. El domingo solo sale si tiene algo. */
export function useDias(_ahora: number, cuantos = 5) {
  const t = useTrabajos()
  return useMemo(() => {
    const m = agenda(), hoy = ahora().dia, L = []
    for (let d = 0; L.length < cuantos && d < 7; d++) { const paradas = m ? diaEn(m, d) : []; if ((hoy + d) % 7 === 3 && !paradas.length) continue; const f = corta(hoy + d, false).split(' ')[0]!; L.push({ dia: d, nombre: nombreDe(d), fecha: `${larga(hoy + d).slice(0, 3).toLowerCase()} ${f}`, km: paradas.reduce((a, p) => a + (p.km ?? 0), 0), paradas, toca: d === 0 ? (tocaDe(paradas)?.id ?? null) : null }) }
    return L
  }, [t, cuantos]) // eslint-disable-line
}
/** Visitas empezadas y sin cerrar que no son la que toca hoy. */
export function usePausadas(_ahora: number): string[] {
  const t = useTrabajos()
  return useMemo(() => { const m = agenda(); if (!m) return []; const hoy = tocaDe(diaEn(m, 0))?.id; return m.agenda.visitas.filter((v) => { if (v.id === hoy || enviadaEn(m, v.id)) return false; const q = marcasDe(m, v.id, false); return q.llego !== undefined && q.termino === undefined && !q.problema }).map((v) => v.id) }, [t]) // eslint-disable-line
}
/** Cuántas faltan hoy, para la cuenta del menú. */
export const quedanHoy = () => diaDe(0).filter((p) => p.estado !== 'hecha' && p.estado !== 'no').length
/** Los motivos por los que se va: al enviar el informe, quedan resueltos. */
export const motivosDe = (id: string): string[] => [...(agenda()?.agenda.visitas.find((v) => v.id === id)?.motivos ?? [])]
/** Los mismos, en palabras. */
export const porQueVa = (id: string): { id: string; texto: string }[] => { const m = agenda(); return motivosDe(id).flatMap((k) => { const q = m!.agenda.motivos.find((z) => z.id === k); return q ? [{ id: k, texto: q.texto }] : [] }) }
/** Lo que se sumó a la visita después de ponérsela: va también por ello, y al enviar se pregunta si quedó hecho. */
export const sumadosA = (id: string): { id: string; texto: string }[] => { const m = agenda(); return m ? jornada(m.agenda as AgendaEquipo, yo()!, fechaDe(ahora().dia + diaVisita(id))).paradas.find((p) => p.visita === id)?.sumados.map((q) => ({ id: q.id, texto: q.texto })) ?? [] : [] }
/** ¿Ya se sabe mi agenda? */
export const hayAgenda = () => !!agenda()
// El inicio, la ruta y el buscador preguntan por el día a `agendaDe`: al técnico le contesta su agenda, con lo que acaba de marcar.
enlace.jornada = () => {
  const m = agenda(); if (!m) return null
  let dia = 0, D = diaEn(m, 0), p = tocaDe(D); while (!p && dia < 6) { D = diaEn(m, ++dia); p = tocaDe(D) }
  if (!p) return { lista: [], k: 0, p: null, manana: false, cuando: 'hoy', enCurso: false, faltan: NaN, nada: true }
  const lista = D.map((q): Parada => ({ item: q.item, hora: q.h, dura: q.dura, tipo: q.tipo, km: q.km, lleva: q.lleva, visita: q.id, id: q.id, real: q.real, estado: q.estado, tarde: q.tarde, dicho: q.dicho })), k = D.indexOf(p), n = nombreDe(dia)
  return { lista, k, p: lista[k]!, manana: dia > 0, cuando: dia < 2 ? n.toLowerCase() : `el ${n[0]!.toLowerCase()}${n.slice(1)}`, enCurso: p.estado === 'sitio', faltan: p.h + dia * 24 - ahora().h }
}
enlace.lleva = (visita, id, listo) => (yo() ? (void mete({ tipo: 'preparar', visitaId: visita, entrada: { llevar: { [id]: { listo } } } }), true) : false)

// ── Una visita ──
export interface Abierta { v: Api.Visita; x: Item; P: PasoV[]; /** Lo que toca bornes, para cuando el corte esté revisado. */ aplazado: Aplazado[] | null; c: Contexto; titulo: string; strings: Api.StringPV[]; equipos: Api.EquipoInstalado[] }
/** La visita con lo que se contestó, haya subido o no. Nula mientras no llega. */
export function abiertaDe(id: string): Abierta | null {
  let r = abiertas.get(id); if (r !== undefined) return r
  if (sinCrear(id)) return null
  const de = leer('visita', { id }, 5 * 60_000); r = null
  if (de) { const v = { ...conPendientes(de, pendientes(), new Date(ahoraMs()).toISOString(), id), id }, x = itemDeCasa(v.sistemaId, undefined), s = v.sistemaInicial ?? fichaDe(v.sistemaId)?.sistema ?? null, y = x.nombre === '—' ? { ...x, nombre: v.sistema, sector: v.sector, cliente: v.contacto?.nombre ?? '' } : x
    // Sin la ficha no se sabe cuántos strings hay: con menos preguntas de las que son, parecería lista antes de tiempo.
    if (s) { const c = contextoDe(y.tipo, s), pl = plantillaDe(v.plantilla, y); r = { v, x: y, c, ...aplaza(pasosDe(pl, c), c, v.respuestas as Trabajo['r']), titulo: pl.titulo.replace(/ \(demo\)$/, ''), strings: s.strings, equipos: s.equipos } } }
  abiertas.set(id, r); return r
}
const EQ: Record<string, string> = { bateria: 'bateria', inversor: 'inversor', monitoreo: 'link' }
/** La avería anotada fuera de una pregunta: cuelga de un puesto, no de la plantilla. */
const aparte = (h: Pick<HallazgoV, 'campo'>) => !h.campo || h.campo.startsWith('+') || h.campo === 'flojo'
const DE_TIPO: Partial<Record<Api.Hallazgo['tipo'], string>> = { inversor: 'inversor', bateria: 'bateria', monitoreo: 'link' }
/** De qué puesto cuelga. Lo recuerda el aparato donde se anotó; en otro se saca del equipo del que habla. */
function puestoDeH(h: Api.Hallazgo, a: Pick<Abierta, 'equipos'>, L: Libreta): { eq: string; campo: string } {
  const eq = NOMBRE_TIPO[a.equipos.find((e) => e.id === h.equipoId)?.tipo ?? '']?.[0] ?? DE_TIPO[h.tipo] ?? 'paneles', k = L.puestos?.[h.id]
  return k ? { eq: k.startsWith('+') ? k.slice(1).split(':')[0]! : eq, campo: k } : /^(El string \d|Los strings )/.test(h.titulo) ? { eq: 'paneles', campo: 'flojo' } : { eq, campo: `+${eq}:${h.id}` }
}
const CARGA = uuid().slice(0, 8), salidas = new Map<string, number>(), saliendo = new Map<string, ReturnType<typeof setTimeout>>()
const sesionDe = (id: string) => `${CARGA}-${salidas.get(id) ?? 0}`
/** Lo medido en el corte vale mientras no se salga de la visita. El aviso de salida espera un instante por si la pantalla solo se volvió a montar. */
export const entraEn = (id: string) => { clearTimeout(saliendo.get(id)); saliendo.delete(id) }
export const saleDe = (id: string) => { clearTimeout(saliendo.get(id)); saliendo.set(id, setTimeout(() => { salidas.set(id, (salidas.get(id) ?? 0) + 1); cambio() }, 30)) }
const enviando = new Set<string>()
/** Cómo se llama en el servidor una foto hecha aquí. */
const alla = (id: string) => { const N = Object.entries(yo() ? (libretaDe(yo()!, id).nombres ?? {}) : {}); return (f: string) => N.find(([, c]) => c === f)?.[0] ?? f }
/** Lo anotado fuera de la hoja: lo que tiene el servidor, también de otro aparato, con lo que aún no ha salido encima. */
export function campoDe(id: string): Api.CampoVisita { const n = alla(id); return pendientes().reduce((c, p) => (p.tipo === 'campo' && p.visitaId === id ? junta(c, conNombres(p.datos, n), p.hecho) : c), leer('campoVisita', { id }, 5 * 60_000) ?? SIN_CAMPO) }
/** Lo que el reloj de este aparato se aparta del del servidor: la espera del corte se cuenta con el de aquí. */
const deAqui = () => ahoraMs() - Date.now()
const horas = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, q]) => [k, enHoras(Date.parse(q))]))
/** Lo anotado, con la forma del trabajo. */
function delCampo(C: Api.CampoVisita, L: Libreta, sesion: string): Partial<Trabajo> {
  const k = C.corte, T = Object.values(k.abierto).map((q) => Date.parse(q) - deAqui()), F = C.firma, todas = Object.values(k.pruebas).sort((a, b) => a.cuando.localeCompare(b.cuando)), mias = todas.filter((q) => q.sesion === sesion)
  const prueba = ({ sesion: _s, cuando, ...q }: Api.PruebaCorte) => ({ ...q, h: enHoras(Date.parse(cuando)), ms: Date.parse(cuando) - deAqui() }) as Prueba
  return {
    previo: horas(k.previo), abierto: horas(k.abierto), cerrado: horas(k.cerrado), seguro: Object.keys(k.seguro), esperaMin: k.esperaMin ?? undefined, apagado: k.apagado ?? undefined,
    // Lo medido vale en la entrada en que se midió. Con lo de otra, `alVolver` pide medir de nuevo.
    pruebas: (mias.length ? mias : todas).map(prueba), sesion: mias.length || !todas.length ? sesion : 'otra',
    // Desde el último breaker que se movió, sea quien sea el que lo movió: la espera nunca sale más corta.
    abiertoMs: T.length && !Object.keys(k.cerrado).length ? Math.max(...T, L.abiertoMs ?? 0) : undefined,
    notas: C.notas, manos: C.manos, piezas: C.piezas, paso: L.paso ?? C.paso,
    firma: !F ? undefined : 'ausente' in F ? { ausente: true, h: enHoras(Date.parse(F.cuando)) } : { trazo: F.trazos.map(dDe).join('|'), nombre: F.nombre, h: enHoras(Date.parse(F.cuando)) },
  }
}
export function trabajoDe(id: string): Trabajo | null {
  const ya = hechosAqui.get(id); if (ya !== undefined) return ya
  const a = abiertaDe(id), u = yo(); if (!a || !u) { hechosAqui.set(id, null); return null }
  const { v, c, P } = a, L = libretaDe(u, id), C = campoDe(id), enviada = ENVIADA(v.estado) || enviando.has(id), M = marcasDe(agenda(), id, enviada), { resumen_cliente: resumen, ...r } = v.respuestas as Trabajo['r'], H = P.flatMap((p) => camposDe(p, c))
  const lecturas = [...(v.lecturasAnteriores ?? []), ...(v.lecturaInversor ? [v.lecturaInversor] : [])], del = H.filter((h) => { const x = r[h.clave]; return typeof x === 'number' && (v.delInversor ? v.delInversor.includes(h.clave) : x === deLaLectura(h, a.strings, c.bateria.length, v.lecturaInversor)) }).map((h) => h.clave)
  const n = new Map<string, number>(), deFoto = (q: { id: string; campo: string; url: string; tomada: number }): FotoV => { const i = n.get(q.campo) ?? 0; n.set(q.campo, i + 1); return { id: q.id, campo: q.campo, h: enHoras(q.tomada), n: i, marcas: L.marcas?.[q.id] ?? C.marcas[q.id] ?? C.marcas[alla(id)(q.id)], url: q.url } }
  const mejora = (h: Api.Hallazgo) => h.tipo === 'mejora' || h.tipo === 'expansion', titulos = H.filter((h) => h.campo.siFalla?.includes('hallazgo')).map((h) => h.campo.hallazgo?.titulo)
  // Las que alguien anotó por su cuenta. Las de una pregunta las abre el servidor y aquí salen de su respuesta; una visita de antes no dice de dónde salió cada una, y se mira el título.
  const otras = v.hallazgos.filter((h) => h.estado !== 'descartado' && (h.campo === undefined ? !titulos.some((t) => t && h.titulo.startsWith(t.slice(0, 24))) : !h.campo)), sueltas = otras.filter((h) => !mejora(h)).map((h): HallazgoV => ({ id: h.id, tipo: h.tipo, severidad: h.severidad, titulo: h.titulo, nota: h.descripcion, ...puestoDeH(h, a, L), queda: h.queda ?? (h.estado === 'resuelto' ? 'aqui' : h.queda === undefined ? 'pendiente' : null) }))
  const deAveria = (k: string | null) => (k?.startsWith('hallazgo:') ? (sueltas.find((h) => h.id === k.slice(9).replace('@', ''))?.campo ?? null) : k)
  const fotos = [...v.fotos.map((f) => { const suyo = L.nombres?.[f.id] ?? f.id; return deFoto({ id: suyo, campo: deAveria(f.campo) ?? L.campos?.[suyo] ?? '+', url: f.url.startsWith('blob:') ? f.url : urlDe(f.id, f.url, cambio), tomada: Date.parse(f.tomada) }) })]
  const malas = H.filter((h) => h.campo.siFalla?.includes('hallazgo') && visible(h, r) && esMala(h.campo, r[h.clave])), deRespuesta = malas.flatMap((h) => { const z = averiaDe(h, r[`${h.clave}:nota`], EQ[h.campo.hallazgo?.tipo ?? ''] ?? 'paneles'); return z ? [z] : [] })
  const t: Trabajo = {
    ...nuevo(id), ...delCampo(C, L, sesionDe(id)), r, resumen: typeof resumen === 'string' ? resumen : undefined, fotos, lecturas: lecturas.map((l) => ({ h: enHoras(Date.parse(l.ts)), valores: Object.fromEntries(Object.entries(l.valores).flatMap(([k, x]) => (typeof x === 'number' ? [[k, k === 'pv.potencia' ? x / 1000 : x]] : []))) })), del,
    lleva: (v.llevar ?? []).filter((l) => l.listo).map((l) => l.id), cambios: v.cambios.map((q) => cambioV(q, a)),
    hallazgos: [...deRespuesta, ...sueltas],
    propuestas: Object.keys(C.propuestas).length ? Object.entries(C.propuestas).map(([k, q]) => ({ id: k, ...q })) : v.hallazgos.filter((h) => mejora(h) && h.estado !== 'descartado').map((h) => ({ id: h.id, tipo: h.tipo as 'mejora' | 'expansion', que: h.titulo, n: 1, por: h.descripcion })),
    ...M, fase: enviada ? 'enviada' : M.llego !== undefined ? 'sitio' : M.salio !== undefined ? 'camino' : 'lista',
  }
  const w = alVolver(t, sesionDe(id)); hechosAqui.set(id, w); return w
}
const NOMBRE_TIPO: Record<string, [string, string]> = { panel: ['paneles', 'Paneles'], inversor: ['inversor', 'Inversor'], bateria: ['bateria', 'Batería'], monitoreo: ['link', 'Electsun Link'] }
export function cambioV(q: Api.CambioEquipo, a: Abierta): CambioV {
  const e = a.equipos.find((z) => z.id === q.equipoId), [eq, que] = NOMBRE_TIPO[e?.tipo ?? q.tipo ?? ''] ?? ['paneles', 'Equipo'], C = leer('catalogo', {}, 864e5)?.find((z) => z.id === q.catalogoId)
  return { id: q.id ?? q.descripcion, eq, que, sale: e ? `${e.marca} ${e.modelo}` : '—', entra: C?.displayName ?? (q.modelo ? [q.marca, q.modelo].filter(Boolean).join(' ') : undefined) ?? q.descripcion.split('→').at(-1)!.trim(), serie: q.serie ?? '—', h: 0 }
}

// ── Cambiarla ──
const igual = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)
/** Lo que cambió fuera de la hoja, dato a dato. */
function anotado(id: string, a: Trabajo, b: Trabajo): Datos {
  const D: Datos = {}, iso = (ms: number) => new Date(ms + deAqui()).toISOString(), ya = isoDe(ahora().h)
  const por = <T,>(de: string, x: Record<string, T> = {}, y: Record<string, T> = {}, como: (v: T) => unknown = (v) => v) => { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (!igual(x[k], y[k])) D[`${de}.${k}`] = y[k] === undefined ? null : como(y[k]!) }
  por('notas', a.notas, b.notas, (n) => n.slice(0, 4000)); por('manos', a.manos, b.manos); por('piezas', a.piezas, b.piezas)
  const P = (t: Trabajo) => Object.fromEntries(t.propuestas.map(({ id: k, ...q }) => [k, q])); por('propuestas', P(a), P(b))
  if (!igual(a.firma, b.firma)) D.firma = !b.firma ? null : 'ausente' in b.firma ? { ausente: true, cuando: isoDe(b.firma.h) } : { trazos: b.firma.trazo.split('|'), nombre: b.firma.nombre, cuando: isoDe(b.firma.h) }
  if (a.paso !== b.paso) D.paso = b.paso
  por('corte.previo', a.previo, b.previo, isoDe); por('corte.abierto', a.abierto, b.abierto, isoDe); por('corte.cerrado', a.cerrado, b.cerrado, isoDe)
  // Dejar de dar por cerrado un breaker es haberlo abierto ahora: la espera empieza de nuevo, también en otro aparato.
  if (Object.keys(a.cerrado).some((k) => b.cerrado[k] === undefined)) for (const k of Object.keys(b.abierto)) D[`corte.abierto.${k}`] = ya
  for (const k of new Set([...a.seguro, ...b.seguro])) if (a.seguro.includes(k) !== b.seguro.includes(k)) D[`corte.seguro.${k}`] = b.seguro.includes(k) ? ya : null
  if (a.esperaMin !== b.esperaMin) D['corte.esperaMin'] = b.esperaMin ?? null
  if (a.apagado !== b.apagado) D['corte.apagado'] = b.apagado?.trim() || null
  const de = (q: Prueba) => `${q.ms}-${q.q === 'mide' ? q.en : 'vivo'}`, mide = ({ h: _h, ms, ...q }: Prueba) => ({ ...q, cuando: iso(ms), sesion: sesionDe(id) })
  // Mover un breaker borra todo lo medido, sea de quien sea.
  if (!b.pruebas.length && (a.pruebas.length || !igual([a.abierto, a.cerrado, a.previo], [b.abierto, b.cerrado, b.previo]))) for (const k of Object.keys(campoDe(id).corte.pruebas)) D[`corte.pruebas.${k}`] = null
  const L = new Set(a.pruebas.map(de)); for (const q of b.pruebas) if (!L.has(de(q))) D[`corte.pruebas.${de(q)}`] = mide(q)
  return D
}
const apuntaCampo = (id: string, datos: Datos) => mete({ tipo: 'campo', visitaId: id, hecho: new Date(ahoraMs()).toISOString(), datos })
const contestaAhora = (id: string, respuestas: Record<string, Api.Respuesta>) => mete({ tipo: 'respuestas', visitaId: id, hecho: new Date(ahoraMs()).toISOString(), respuestas })
/** Las averías sueltas suben al anotarlas, una a una: ninguna espera al envío. */
const dichoDe = (id: string, h: HallazgoV) => ({ tipo: h.tipo, severidad: h.severidad, titulo: h.titulo.slice(0, 200), descripcion: h.nota.trim().slice(0, 2000), queda: h.queda, equipoId: (abiertaDe(id)?.equipos ?? []).find((e) => NOMBRE_TIPO[e.tipo]?.[0] === (h.eq === 'strings' ? 'paneles' : h.eq))?.id ?? null })
const nuevaH = (id: string, h: HallazgoV, clienteId: string): Accion => { const { queda, equipoId, ...z } = dichoDe(id, h); return { tipo: 'hallazgo', visitaId: id, hallazgo: { ...z, clienteId, ...(queda ? { queda } : {}), ...(equipoId ? { equipoId } : {}) } } }
function repartePor(id: string, antes: readonly HallazgoV[], ahora: readonly HallazgoV[]) {
  const u = yo(), cuelga = (clave: string, h: HallazgoV) => { if (u && h.campo) anota(u, id, (l) => ({ ...l, puestos: { ...l.puestos, [clave]: h.campo! } })) }
  const manda = (clienteId: string, h: HallazgoV) => { cuelga(clienteId, h); void mete(nuevaH(id, h, clienteId)) }
  for (const h of ahora) {
    const q = antes.find((z) => z.id === h.id)
    // Vuelve una que se acababa de quitar. Si ya no está en el servidor no revive: es otra igual.
    if (!q && pendientes().some((p) => p.tipo === 'quitarHallazgo' && p.id === h.id)) void subidas.cola.retirar((p) => p.tipo === 'quitarHallazgo' && p.id === h.id).then((si) => { if (!si) manda(uuid(), h) })
    else if (!q) manda(h.id, h)
    else { const x = dichoDe(id, q), y = dichoDe(id, h), cambios = Object.fromEntries(Object.entries(y).filter(([k, v]) => v !== x[k as keyof typeof x])); if (q.campo !== h.campo) cuelga(h.id, h); if (Object.keys(cambios).length) void mete({ tipo: 'editarHallazgo', visitaId: id, id: h.id, cambios }) }
  }
  for (const h of antes) if (!ahora.some((z) => z.id === h.id)) void mete({ tipo: 'quitarHallazgo', visitaId: id, id: h.id, desde: Date.now() + LUEGO })
}
/** Cada diferencia entre lo que había y lo que queda, a su sitio. */
function reparte(id: string, a: Trabajo, b: Trabajo) {
  const u = yo(); if (!u) return
  const r: Record<string, Api.Respuesta> = {}
  for (const k of new Set([...Object.keys(a.r), ...Object.keys(b.r)])) if (!igual(a.r[k], b.r[k])) r[k] = b.r[k] ?? null
  if (a.resumen !== b.resumen) r.resumen_cliente = b.resumen || null
  for (const h of b.hallazgos) if (!aparte(h) && !igual(h, a.hallazgos.find((q) => q.id === h.id))) r[`${h.campo}:nota`] = notaDe(h)
  for (const h of a.hallazgos) if (!aparte(h) && !b.hallazgos.some((q) => q.campo === h.campo)) r[`${h.campo}:nota`] = null
  const l: Partial<Libreta> = {}, D = anotado(id, a, b); if (a.paso !== b.paso) l.paso = b.paso; if (a.abiertoMs !== b.abiertoMs) l.abiertoMs = b.abiertoMs
  for (const f of b.fotos) if (!igual(f.marcas, a.fotos.find((q) => q.id === f.id)?.marcas)) D[`marcas.${f.id}`] = f.marcas ?? null
  if (Object.keys(l).length) anota(u, id, (q) => ({ ...q, ...l }))
  const lleva: Record<string, { listo: boolean }> = {}; for (const k of new Set([...a.lleva, ...b.lleva])) if (a.lleva.includes(k) !== b.lleva.includes(k)) lleva[k] = { listo: b.lleva.includes(k) }
  if (Object.keys(r).length) contestaAhora(id, r)
  repartePor(id, a.hallazgos.filter(aparte), b.hallazgos.filter(aparte))
  if (Object.keys(lleva).length) void mete({ tipo: 'preparar', visitaId: id, entrada: { llevar: lleva } })
  if (Object.keys(D).length && a.fase !== 'enviada') apuntaCampo(id, D)
  cambio()
}
/** Cambia una visita. Devuelve cómo dejar esas mismas cosas igual que antes, sin tocar lo que se haya hecho después. */
export function cambia(id: string, f: (t: Trabajo) => Trabajo): () => void {
  const a = trabajoDe(id); if (!a) return () => {}
  const b = { ...f(a), sesion: sesionDe(id) }; reparte(id, a, b)
  return () => { const n = trabajoDe(id); if (!n) return; const v = { ...n } as Trabajo; for (const k of Object.keys(b) as (keyof Trabajo)[]) if (k === 'r') { v.r = { ...n.r }; for (const q of new Set([...Object.keys(a.r), ...Object.keys(b.r)])) if (!igual(a.r[q], b.r[q])) a.r[q] === undefined ? delete v.r[q] : (v.r[q] = a.r[q]!) } else if (k !== 'sesion' && !igual(a[k], b[k])) (v as unknown as Record<string, unknown>)[k] = a[k]; reparte(id, n, v) }
}
/** Salgo, llegué, no había nadie o terminé, con la hora de ahora. Devuelve cómo quitarlo. */
export function marcaHecho(id: string, que: Api.EntradaHecho['que'], o: Pick<Api.EntradaHecho, 'resueltos' | 'nota'> = {}): () => void {
  const hecho: Api.EntradaHecho = { id: uuid(), visita: id, que, cuando: new Date(ahoraMs()).toISOString(), ...o }; void mete({ tipo: 'hecho', visitaId: id, hecho })
  return () => void mete({ tipo: 'desmarcar', visitaId: id, id: hecho.id })
}
export const empieza = (id: string) => void mete({ tipo: 'empezar', visitaId: id, cuando: new Date(ahoraMs()).toISOString() })
export const dura = (id: string, min: number) => void mete({ tipo: 'preparar', visitaId: id, entrada: { duracionMin: Math.min(720, Math.max(15, Math.round(min))) } })
/** Hoy no puede seguir. Lo que no ha empezado vuelve a la oficina; hasta que pasa el «Deshacer» no sale. */
export function noPuedo(id: string, por = ''): () => void {
  const f = fechaDe(ahora().dia), nota = por.trim().slice(0, 500), a = { tipo: 'noPuedo' as const, visitaId: id, ausencia: { id: uuid(), desde: f, hasta: f, ...(nota ? { nota } : {}) }, desde: Date.now() + LUEGO }; void mete(a)
  return () => void subidas.cola.retirar((p) => p.tipo === 'noPuedo' && p.ausencia.id === a.ausencia.id).then(publicar)
}
/** No llega a esa: vuelve a la oficina con su porqué, y el resto del día sigue igual. Nulo si no está en su agenda. */
export function suelta(id: string, motivo: string): (() => void) | null {
  const dia = agenda()?.agenda.visitas.find((v) => v.id === id)?.dia; if (!dia) return null
  const a = { tipo: 'soltar' as const, visitaId: id, soltada: { id: uuid(), dia, motivo: motivo.trim().slice(0, 500) }, desde: Date.now() + LUEGO }; void mete(a)
  return () => void subidas.cola.retirar((p) => p.tipo === 'soltar' && p.soltada.id === a.soltada.id).then(publicar)
}
/** Cómo quedaría hoy si… Sin guardar nada. */
export function supon(id: string, o: { minutos?: number; deja?: boolean; /** Las que se soltarían. */ sin?: readonly string[] }): ParadaDia[] {
  let m = agenda(); if (!m) return []
  if (o.minutos) m = conPreparado(m, id, { duracionMin: o.minutos })
  if (o.sin?.length) m = sinEsas(m, o.sin)
  if (o.deja) { const f = fechaDe(ahora().dia); m = dejadoElDia(m, { id: '', desde: f, hasta: f }) }
  return diaEn(m, 0)
}
/** Lo que se deja libre antes de tiempo, con su hora: la agenda cuenta el resto del día desde ahí. */
export function suponDejada(id: string, que: 'nadie' | 'termine'): ParadaDia[] { const m = agenda(); return m ? diaEn(conHecho(m, { id: 'x', visita: id, que, cuando: new Date(ahoraMs()).toISOString(), ...(que === 'termine' ? { resueltos: [] } : {}) }), 0) : [] }

// ── Las fotos ──
const tipoDe = (campo: string): Api.Foto['tipo'] => (/^antes/.test(campo) ? 'antes' : /^despues/.test(campo) ? 'despues' : /^(\+.*:|flojo)/.test(campo) ? 'danio' : 'otro')
/** Una foto recién hecha. Sale ya; la de una avería, detrás de ella. */
export async function guardaFoto(id: string, campo: string, rotulo: string, url: string): Promise<void> {
  const u = yo(), f = uuid(), tomada = ahoraMs(); if (!u) return
  ponUrl(f, url); const cabe = await almacen.guardar(f, url).then(() => true, () => false)
  const propia = campo.startsWith('+') || campo === 'flojo', h = propia ? trabajoDe(id)?.hallazgos.find((q) => q.campo === campo) : undefined
  if (propia && !h) anota(u, id, (l) => ({ ...l, campos: { ...l.campos, [f]: campo } }))
  if (!cabe) subidas.cola.fotoSinDisco(f)
  // Se había dicho que no se podía.
  if (noMedido(trabajoDe(id)?.r[campo])) void contestaAhora(id, { [campo]: null })
  await mete({ tipo: 'foto', visitaId: id, foto: { uri: url, tipo: tipoDe(campo), rotulo, campo: h ? `${DE_AQUI}${h.id}` : propia ? '' : campo, clienteId: f, tomada: new Date(tomada).toISOString() } })
}
/** Quita una foto. No sale hasta que pasa el «Deshacer»: después ya no habría de dónde recuperarla. */
export function quitaFoto(id: string, foto: string): () => void {
  const u = yo(); if (!u) return () => {}
  const L = libretaDe(u, id)
  const suyo = Object.entries(L.nombres ?? {}).find(([, c]) => c === foto)?.[0], p = subidas.cola.estado().pendientes.find((q) => q.tipo === 'foto' && q.foto.clienteId === foto)
  if (p && !suyo) {
    const marcas = trabajoDe(id)?.fotos.find((f) => f.id === foto)?.marcas
    // Si justo está saliendo, se quita después, con el nombre que le ponga el servidor (`subidas.ts`).
    void subidas.cola.agregar({ tipo: 'quitarFoto', visitaId: id, id: foto, desde: Date.now() + LUEGO })
    return () => void subidas.cola.retirar((q) => q.tipo === 'quitarFoto' && q.id === foto).then((r) => { if (!r) { const { de: _de, ...a } = p; void mete(a); if (marcas) void apuntaCampo(id, { [`marcas.${foto}`]: marcas }) } })
  }
  const cual = suyo ?? foto; void mete({ tipo: 'quitarFoto', visitaId: id, id: cual, desde: Date.now() + LUEGO }); return () => void subidas.cola.retirar((q) => q.tipo === 'quitarFoto' && q.id === cual)
}

// ── Los equipos que se cambian ──
const API_TIPO: Record<string, string> = { paneles: 'panel', inversor: 'inverter', bateria: 'battery' }
/** Los modelos por los que se puede cambiar ese equipo. */
export const modelosDe = (eq: string): string[] => (leer('catalogo', {}, 864e5) ?? []).filter((c) => c.type === API_TIPO[eq]).map((c) => c.displayName)
const TIPO_EQ: Record<string, 'panel' | 'inversor' | 'bateria'> = { paneles: 'panel', inversor: 'inversor', bateria: 'bateria' }
/** Sale uno y entra otro. El que no está en el catálogo va con lo que dice su placa. La ficha cambia al validar. */
export function cambiaEquipo(id: string, z: CambioV): void { const x = yo() && accionCambio(id, z); if (x) void mete(x) }
function accionCambio(id: string, z: CambioV): Accion | null {
  const a = abiertaDe(id); if (!a) return null
  const e = a.equipos.find((q) => NOMBRE_TIPO[q.tipo]?.[0] === z.eq), C = leer('catalogo', {}, 864e5) ?? [], cat = (z.entra === z.sale ? e?.catalogoId : null) ?? C.find((c) => c.displayName.toLowerCase() === z.entra.toLowerCase())?.id ?? null
  const cambio = { accion: e ? 'reemplazado' as const : 'agregado' as const, equipoId: e?.id ?? null, catalogoId: cat, ...(cat ? {} : { modelo: z.entra.trim().slice(0, 120) }), ...(e ? {} : { tipo: TIPO_EQ[z.eq] ?? 'otro' as const }), cantidad: 1, serie: z.serie.slice(0, 60), nota: null, clienteId: z.id }
  return { tipo: 'cambio', visitaId: id, cambio, descripcion: e ? `${z.sale} → ${z.entra}` : z.entra }
}
export function quitaCambio(id: string, cual: string): () => void {
  const z = trabajoDe(id)?.cambios.find((q) => q.id === cual); if (!yo() || !z) return () => {}
  void mete({ tipo: 'quitarCambio', visitaId: id, id: cual })
  return () => cambiaEquipo(id, { ...z, id: uuid() })
}
/** Lo que una versión anterior guardaba solo en el aparato pasa a la cola en cuanto se conoce la visita, una vez. Se borra de aquí cuando ya está escrito allí. */
const mudando = new Set<string>()
async function muda(u: string) {
  for (const [id, L] of Object.entries(libretasDe(u))) {
    if (L.enviada || mudando.has(id) || !(L.hallazgos?.length || L.cambios?.length || L.fotos?.length)) continue
    const a = abiertaDe(id); if (!a || ENVIADA(a.v.estado)) continue
    mudando.add(id)
    try {
      const hay = new Set(a.v.hallazgos.map((h) => h.id)), F = L.fotos ?? [], de = (f: { campo: string }) => L.hallazgos?.find((q) => q.campo === f.campo), M = Object.entries(L.marcas ?? {})
      anota(u, id, (l) => ({ ...l, puestos: { ...l.puestos, ...Object.fromEntries((L.hallazgos ?? []).flatMap((h) => (h.campo ? [[h.id, h.campo]] : []))) }, campos: { ...l.campos, ...Object.fromEntries(F.filter((f) => !de(f)).map((f) => [f.id, f.campo])) } }))
      const T: (Accion | null)[] = [
        ...(L.hallazgos ?? []).filter((h) => !hay.has(h.id)).map((h) => nuevaH(id, h, h.id)), ...(L.cambios ?? []).map((z) => accionCambio(id, z)),
        ...F.map((f): Accion => { const h = de(f); return { tipo: 'foto', visitaId: id, foto: { uri: urlDe(f.id, '', cambio), tipo: 'danio', rotulo: f.rotulo, campo: h ? `${DE_AQUI}${h.id}` : '', clienteId: f.id, tomada: new Date(f.tomada).toISOString() } } }),
        ...(M.length ? [{ tipo: 'campo' as const, visitaId: id, hecho: new Date(ahoraMs()).toISOString(), datos: Object.fromEntries(M.map(([k, m]) => [`marcas.${k}`, m])) }] : []),
      ]
      for (const x of T) if (x) await subidas.cola.agregar(x)
      if (!subidas.cola.estado().sinDisco) anota(u, id, (l) => ({ ...l, hallazgos: undefined, cambios: undefined, fotos: undefined, marcas: undefined }))
    } catch { // sin sesión: sigue en la libreta, y se prueba a la siguiente
      mudando.delete(id)
    }
  }
}

// ── Enviar ──
/** Por qué no quedó resuelto uno de los motivos de la visita, apuntado como una nota más: `sin:<motivo>`. */
export const SIN = 'sin:'
/** Lo contestado de algo que se sumó: `sumado:<motivo>`, «si» o «no». El servidor lee los «no» (`cierreDe`). */
export const SUMADO = 'sumado:'
/** Manda la visita. Las averías, los cambios y las fotos ya salieron al anotarlos; las propuestas salen ahora, como hallazgos, que es como la oficina las cotiza. Sin señal, todo espera en orden. */
export async function envia(id: string, o: { resumen: string; resueltos: string[]; /** Qué faltó para lo que no quedó resuelto. */ nota?: string }): Promise<void> {
  const u = yo(), t = trabajoDe(id), a = abiertaDe(id); if (!u || !t || !a || enviando.has(id)) return
  const termine: Api.EntradaHecho = { id: uuid(), visita: id, que: 'termine', cuando: new Date(ahoraMs()).toISOString(), resueltos: o.resueltos, ...(o.nota?.trim() ? { nota: o.nota.trim().slice(0, 500) } : {}) }
  enviando.add(id); cambio()
  try {
    await contestaAhora(id, { resumen_cliente: o.resumen, ...Object.fromEntries((a.aplazado ?? []).flatMap((q) => q.claves).map((k) => [k, { noMedido: SIN_CORTE }])) })
    for (const p of t.propuestas) await mete({ tipo: 'hallazgo', visitaId: id, hallazgo: { tipo: p.tipo, severidad: 'baja', titulo: p.que, descripcion: p.por, clienteId: p.id } })
    // Si antes la había dejado a medias, eso ya no vale.
    const antes = agenda()?.agenda.hechos.find((h) => h.visita === id && h.que === 'termine'); if (antes) await mete({ tipo: 'desmarcar', visitaId: id, id: antes.id })
    await mete({ tipo: 'enviar', visitaId: id, termine })
  } finally { enviando.delete(id); publicar() }
}

// ── Para que no falte nada donde no hay señal ──
/** Al abrir con señal se trae lo de hoy y lo del próximo día con visitas: el formulario, la ficha, lo de la vez pasada y el catálogo. */
function preve() {
  const m = agenda(); if (!m) return
  const hoy = diaEn(m, 0), otro = [1, 2, 3, 4, 5, 6].map((d) => diaEn(m, d)).find((D) => D.length) ?? []
  for (const p of [...hoy.filter((q) => q.estado !== 'hecha'), ...otro]) { if (sinCrear(p.id)) continue; leer('visita', { id: p.id }, 5 * 60_000); leer('campoVisita', { id: p.id }, 5 * 60_000); if (p.item.id && fichaDe(p.item.id) && p.item.nombre) historialDe(p.item) }
  if (hoy.length || otro.length) { leer('catalogo', {}, 864e5); traeDibujos([...hoy, ...otro].map((p) => p.item)) }
}
alPublicar(() => { cambio(); if (yo()) { preve(); void muda(yo()!) } })
export type { Hueco }
