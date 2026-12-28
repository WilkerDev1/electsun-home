import { CASO } from './casos.ts'
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { alVolver } from './corte.ts'
import { enlace, JORNADA, type Parada } from './flota.ts'
import { jornadaDe, KMH, tocaDe, type Hechos, type ParadaDia, type VisitaDia } from './jornada.ts'
import { cuando, deTecnico, diaMes, domingo, itemDe, kmHasta, lee as negocio, oye as oyeNegocio, sem, tecnico } from './negocio.ts'
import { nuevo, type Trabajo } from './visita.ts'
import { deMuestra, hastaPunto, type Punto } from './visitaDemo.ts'
import { guarda, useGuardado } from '../../../panel/guardado'

/**
 * Lo que el técnico va anotando vive en el teléfono y sale cuando puede. Aquí, `localStorage`; en la app, la cola que ya existe (`useCola`).
 * Las pantallas nunca tocan esto: reciben sus datos de `datos.ts`.
 */
export const YO = 't1'
type Trabajos = Record<string, Trabajo>
const lee = (): Trabajos => { try { return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem('visitas') ?? '{}') as Trabajos).map(([id, t]) => [id, { ...nuevo(id), ...t }])) } catch { return {} } }
let T: Trabajos = lee(); const oyen = new Set<() => void>()
const avisa = () => oyen.forEach((f) => f())
export const oye = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
export const useTrabajos = () => useSyncExternalStore(oye, () => T)
/**
 * Lo medido en el corte vale mientras no se salga de la visita: cada entrada es otra sesión, y al cargar la app también. Lo abierto se recuerda; el cero, no.
 * El aviso de salida espera un instante por si la pantalla solo se volvió a montar.
 */
const CARGA = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, salidas = new Map<string, number>(), saliendo = new Map<string, ReturnType<typeof setTimeout>>()
const sesionDe = (id: string) => `${CARGA}-${salidas.get(id) ?? 0}`
export const entraEn = (id: string) => { clearTimeout(saliendo.get(id)); saliendo.delete(id) }
export const saleDe = (id: string) => { clearTimeout(saliendo.get(id)); saliendo.set(id, setTimeout(() => { salidas.set(id, (salidas.get(id) ?? 0) + 1); T = { ...T }; avisa() }, 30)) }
/** Cambia una visita. Devuelve cómo dejarla igual que antes. Cada cambio entra en la cola. */
export function cambia(id: string, f: (t: Trabajo) => Trabajo, base?: Trabajo) {
  const antes = T[id]; T = { ...T, [id]: { ...f(alVolver(antes ?? base ?? nuevo(id), sesionDe(id))), sesion: sesionDe(id) } }; guarda('visitas', T); apunta(); avisa()
  return () => { const n = { ...T }; antes ? (n[id] = antes) : delete n[id]; T = n; guarda('visitas', T); avisa() }
}
export const olvida = () => { T = {}; guarda('visitas', null); avisa() }

/** Solo para la demo: pone una visita en un punto. También desde la dirección, con `en=medias`. */
export function prepara(id: string, ahora: number, punto: Punto) { const v = negocio().visitas.find((q) => q.id === id); if (!v) return; T = { ...T, [id]: { ...hastaPunto(id, itemDe(v.sistema), v.tipo, ahora, punto), sesion: sesionDe(id) } }; guarda('visitas', T); avisa() }

// ── La señal y lo que espera por ella ──
let senal = typeof location === 'undefined' || new URLSearchParams(location.search).get('senal') !== 'no', cola = +(typeof localStorage === 'undefined' ? 0 : (localStorage.getItem('cola') ?? 0)), reloj: ReturnType<typeof setTimeout> | undefined
/** Lo que el servidor no aceptó: qué era, por qué, y a dónde ir a corregirlo. Se queda aquí hasta que alguien decide. */
export interface Rechazo { id: string; que: string; dice: string; h: number; puesto?: string; visita?: string; pierde?: string; foto?: string }
let rechazos: Rechazo[] = CASO === 'noentro' ? [{ id: 'r1', que: 'Tensión del string 2', dice: '4170 V no es posible en este sistema. El máximo es 600 V.', h: 10.7, puesto: 'strings' }, { id: 'r2', que: 'Cambio de batería', dice: 'La serie •••• 2204 ya está puesta en otro sistema.', h: 10.9, puesto: 'bateria' }] : []
const lleno = CASO === 'sinespacio'
/** Aquí, lo que se vuelve a mandar entra. */
export const reintenta = (id?: string) => { rechazos = id ? rechazos.filter((r) => r.id !== id) : []; dice() }
export const vistoLlego = (_id: string) => {}
export const quitaRechazo = (id: string) => { rechazos = rechazos.filter((r) => r.id !== id); dice() }
let foto = { senal, cola, rechazos, lleno }; const oyenS = new Set<() => void>()
const dice = () => { foto = { senal, cola, rechazos, lleno }; try { localStorage.setItem('cola', String(cola)) } catch { /* sin almacén */ } oyenS.forEach((f) => f()) }
/** Con señal, la cola se vacía de a poco; sin señal, espera. */
const vacia = () => { clearTimeout(reloj); if (senal && cola) reloj = setTimeout(() => { cola = Math.max(0, cola - Math.max(1, Math.ceil(cola / 4))); dice(); vacia() }, 420) }
function apunta() { cola++; dice(); vacia() }
export const ponerSenal = (v: boolean) => { senal = v; dice(); vacia() }
export const useSenal = () => { useEffect(() => { const a = () => ponerSenal(true), b = () => ponerSenal(false); addEventListener('online', a); addEventListener('offline', b); vacia(); return () => { removeEventListener('online', a); removeEventListener('offline', b) } }, []); return useSyncExternalStore((f) => { oyenS.add(f); return () => { oyenS.delete(f) } }, () => foto) }

// ── El día ──
/** Mientras el técnico no marque nada, la demo mueve el día con su reloj. En la app esto no existe: solo cuenta lo marcado. */
const porReloj = (hora: number, dura: number, km: number, ahora: number): Hechos => (ahora >= hora + dura ? { salio: hora - km / KMH, llego: hora, termino: hora + dura } : ahora >= hora ? { salio: hora - km / KMH, llego: hora } : {})
const conHechos = (t: Trabajo | undefined) => !!t && (t.salio ?? t.llego ?? t.termino ?? t.problema?.h) !== undefined
/** Qué día es de verdad una visita. Lo que pasó manda sobre lo decidido: si ya salió hacia allá, es de hoy aunque estuviera para el jueves. */
export const diaVisita = (v: { id: string; dia: number }) => (v.dia > 0 && conHechos(T[v.id]) ? 0 : Math.max(0, v.dia))
const alDia = () => negocio().visitas.map((v) => { const dia = v.dia > 0 ? diaVisita(v) : v.dia; return dia === v.dia ? v : { ...v, dia } })
export const visitasDe = (dia: number): VisitaDia[] => deTecnico(alDia(), YO, dia).map((v) => ({ id: v.id, item: itemDe(v.sistema), tipo: v.tipo, motivo: v.motivo, dura: v.dura, dicho: v.dicho ?? null, confirmada: !v.porConfirmar, lleva: v.lleva ?? LLEVA }))
const LLEVA: Parada['lleva'] = [{ id: 'multimetro', nombre: 'Multímetro', n: 1 }, { id: 'candado', nombre: 'Candado', n: 1 }, { id: 'guantes', nombre: 'Guantes', n: 1 }]
export function hechosDe(dia: number, ahora: number): Record<string, Hechos> {
  const V = alDia(); return Object.fromEntries(deTecnico(V, YO, dia).map((v) => { const t = T[v.id]; return [v.id, t && conHechos(t) ? t : dia === 0 ? porReloj(v.hora, v.dura, kmHasta(V, v).km, ahora) : {}] }))
}
export const diaDe = (dia: number, ahora: number, H = hechosDe(dia, ahora)): ParadaDia[] => jornadaDe(visitasDe(dia), H, dia === 0 ? ahora : 8, tecnico(YO).base)
/** Lo anotado de una visita; las que la demo da por hechas esta mañana vienen ya rellenas. */
export function trabajoDe(id: string, ahora: number): Trabajo {
  const t = T[id] && alVolver(T[id]!, sesionDe(id)); if (t && (t.salio ?? t.llego ?? t.problema?.h) !== undefined) return t
  const v = negocio().visitas.find((q) => q.id === id), h = v && v.dia === 0 ? hechosDe(0, ahora)[id] : undefined
  if (v && h?.termino !== undefined) return deMuestra(id, itemDe(v.sistema), v.tipo, h.llego!, h.termino)
  return { ...(t ?? nuevo(id)), ...h, fase: h?.llego !== undefined ? 'sitio' : 'lista' }
}
// El inicio, la ruta y el buscador preguntan por el día a `agendaDe`: desde aquí contesta lo que marcó el técnico.
enlace.jornada = (ahora) => {
  // Si hoy no queda nada, el primer día que tenga algo. Si no hay ninguna puesta, se dice.
  const hoy = diaDe(0, ahora), a = tocaDe(hoy); let D = hoy, d = 0; while (!a && d < 21) { D = diaDe(++d, 8); if (D.length) break }
  const p = a ?? D[0], manana = !a, nombre = d === 1 ? 'mañana' : cuando(d).toLowerCase()
  if (!p) return { lista: [], k: 0, p: JORNADA[0]!, manana: true, enCurso: false, faltan: 0, cuando: '', nada: true }
  const lista: Parada[] = D.map((q) => ({ item: q.item, hora: q.h, dura: q.dura, tipo: q.tipo, km: q.km, lleva: q.lleva, id: q.id, real: q.real, estado: q.estado, tarde: q.tarde, dicho: q.dicho })), k = D.indexOf(p)
  return { lista, k, p: lista[k]!, manana, enCurso: p.estado === 'sitio', faltan: p.h + d * 24 - ahora, cuando: a ? undefined : nombre }
}
/** Los próximos días de trabajo, cada uno con su lista en orden. El domingo solo sale si tiene algo. */
export function useDias(ahora: number, cuantos = 5) {
  const t = useTrabajos(), n = useSyncExternalStore(oyeNegocio, negocio)
  return useMemo(() => { const L = []; for (let d = 0; L.length < cuantos && d < 12; d++) { const paradas = diaDe(d, ahora); if (domingo(d) && !paradas.length) continue; L.push({ dia: d, nombre: cuando(d), fecha: `${sem(d)} ${diaMes(d)}`, km: paradas.reduce((a, p) => a + p.km, 0), paradas, toca: d === 0 ? (tocaDe(paradas)?.id ?? null) : null }) } return L }, [t, n, ahora, cuantos]) // eslint-disable-line react/exhaustive-deps
}
/** Visitas empezadas y sin cerrar que no son la que toca hoy. */
export function usePausadas(ahora: number): string[] { const t = useTrabajos(), hoy = tocaDe(diaDe(0, ahora))?.id; return Object.values(t).filter((q) => q.fase === 'sitio' && q.termino === undefined && !q.problema && q.id !== hoy).map((q) => q.id) }
/** Cuántas faltan hoy, para la cuenta del menú. */
export const quedanHoy = (ahora: number) => diaDe(0, ahora).filter((p) => p.estado !== 'hecha' && p.estado !== 'no').length
export { useGuardado }
{ const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search), en = q?.get('en') as Punto | null, h = q?.get('hora'); if (en && q!.get('ver') === 'visita' && q!.get('de')) { const id = q!.get('de')!, p = q!.get('puesto'); prepara(id, h && +h ? +h : h === 'noche' ? 20.9 : 11.6, en); if (p) T = { ...T, [id]: { ...T[id]!, paso: p } } } }
