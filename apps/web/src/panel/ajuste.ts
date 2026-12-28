/**
 * La oficina, dentro de la pantalla de un cliente: un borrador de lo que él verá en sus tres vistas. Nada le llega hasta «Guardar».
 * Con la vista de teléfono en un marco, el marco trabaja sobre el mismo borrador que la página que lo abrió.
 */
import { funde, tarjetaDe, tipoDe, CATALOGO, type Cambios, type Vista } from '@electsun/vistas'
import { useSyncExternalStore } from 'react'
import { aplicarPlantilla, borrarPlantilla, cambiarPlantilla, crearPlantilla, guardaAjuste, puedeAjustar, traeParaAjustar, traePlantillas, type ParaAjustar, type PlantillasVista, type VistasDePlantilla } from '../datos/vistas.ts'
import { mirando } from '../ui/mirar.ts'
import type { Editor } from './useEditor'

export type VistaC = keyof VistasDePlantilla
export const VISTAS_C = [['inicio-cliente', 'Inicio', 'inicio'], ['energia-cliente', 'Energía', 'energia'], ['equipos-cliente', 'Equipos', 'equipos']] as const satisfies readonly (readonly [VistaC, string, string])[]
interface Una { de: ParaAjustar; mio: Cambios }
export interface Ajuste {
  activo: boolean; /** Colocando tarjetas; si no, se ve tal como la verá. */ editando: boolean; cargando: boolean; guardando: boolean; mal: string | null
  vistas: Partial<Record<VistaC, Una>>; plantillas: PlantillasVista | null; telefono: boolean; /** La vista que se tiene delante. */ donde: VistaC | null; /** Al mirar, con lo que cambió esta cuenta suya. */ con: string | null
  /** La plantilla que se le quiere poner, aún sin guardar; nulo, ninguna. Sin decirlo, la que tiene. */ elegida: string | null | undefined
}
const NADA: Ajuste = { activo: false, editando: false, cargando: false, guardando: false, mal: null, vistas: {}, plantillas: null, telefono: false, donde: null, con: null, elegida: undefined }
class Borrador {
  /** Quién coloca las tarjetas de cada vista ahora: la página, o el teléfono del marco. Por ahí pasa todo, para que «Deshacer» lo sepa. */ manos = new Map<string, Editor>()
  e = NADA; private oyen = new Set<() => void>()
  pon(n: Partial<Ajuste>) { this.e = { ...this.e, ...n }; this.oyen.forEach((f) => f()) }
  oye = (f: () => void) => { this.oyen.add(f); return () => { this.oyen.delete(f) } }
}
type ConBorrador = typeof globalThis & { __ajuste?: Borrador }
/** En el marco del teléfono, el de la página de fuera. Solo si es de esta misma app: si no, el navegador no lo deja leer. */
const deFuera = (): Borrador | null => { try { return typeof parent !== 'undefined' && parent !== (globalThis as unknown as Window) ? (parent as unknown as ConBorrador).__ajuste ?? null : null } catch { return null } }
const fuera = deFuera(), B = fuera ?? new Borrador(); if (!fuera) (globalThis as ConBorrador).__ajuste = B
/** Esta página es el teléfono que se ve dentro de otra. */
export const enMarco = !!fuera
/** Al irse el marco, sus oyentes se sueltan: la página de fuera no llama a una que ya no está. */
const sueltas = new Set<() => void>(), oye = !enMarco ? B.oye : (f: () => void) => { const s = B.oye(f), deja = () => { s(); sueltas.delete(deja) }; sueltas.add(deja); return deja }
if (enMarco) addEventListener('pagehide', () => { for (const f of [...sueltas]) f(); for (const [v] of VISTAS_C) B.manos.delete(mano(v, true)) })

export const useAjuste = () => useSyncExternalStore(oye, () => B.e)
const mano = (v: VistaC, marco: boolean) => `${marco ? 'marco' : 'aqui'}:${v}`
const seña = (E?: Editor) => E && JSON.stringify([E.oficina, E.cartas.map((q) => [q.id, q.fija, q.recogida])])
/** Se avisa solo si cambió lo que las opciones enseñan de ella. */
export function apuntaEditor(v: VistaC, E: Editor) { const k = mano(v, enMarco), antes = B.manos.get(k); B.manos.set(k, E); if (B.e.donde !== v || seña(antes) !== seña(E)) B.pon({ donde: v }) }
export function sueltaEditor(v: VistaC) { B.manos.delete(mano(v, enMarco)); if (B.e.donde === v) B.pon({ donde: null }) }
export const editorDe = (v: VistaC): Editor | undefined => (B.e.telefono ? B.manos.get(mano(v, true)) : undefined) ?? B.manos.get(mano(v, false))
export const ponAjuste = (n: Partial<Ajuste>) => B.pon(n)
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
export const tocadas = (e: Ajuste) => VISTAS_C.map(([v]) => v).filter((v) => e.vistas[v] && !igual(e.vistas[v]!.mio, e.vistas[v]!.de.ajuste.cambios))

/** La plantilla con la que se está viendo: la elegida, o la que ya tiene. */
export function plantillaDe(e: Ajuste, v: VistaC): ParaAjustar['plantilla'] {
  if (e.elegida === undefined) return e.vistas[v]?.de.plantilla ?? null
  const p = e.plantillas?.plantillas.find((q) => q.id === e.elegida); return p ? { id: p.id, nombre: p.nombre, cambios: p.vistas[v] ?? {} } : null
}
const laSuya = (e: Ajuste) => VISTAS_C.map(([v]) => e.vistas[v]?.de.plantilla).find((p) => p)?.id ?? null
/** Se ve ya con ella; al cliente le llega al guardar. */
export const eligePlantilla = (id: string | null) => B.pon({ elegida: id === laSuya(B.e) ? undefined : id, mal: null })
export const haySinGuardar = (e: Ajuste) => e.elegida !== undefined || tocadas(e).length > 0

async function trae(guarda: boolean): Promise<string | null> {
  const s = mirando?.sistema; if (!s) return 'No hay ningún sistema'
  const [P, ...R] = await Promise.all([traePlantillas(), ...VISTAS_C.map(([v]) => traeParaAjustar(s, v))]), vistas: Ajuste['vistas'] = {}
  for (const [i, r] of R.entries()) { if ('mal' in r) return r.mal; const v = VISTAS_C[i]![0], ya = B.e.vistas[v]; vistas[v] = { de: r.ok, mio: guarda && ya ? funde(ya.de.ajuste.cambios, ya.mio, r.ok.ajuste.cambios) : r.ok.ajuste.cambios } }
  const plantillas = 'ok' in P ? P.ok : B.e.plantillas, sigue = B.e.elegida === null || !!plantillas?.plantillas.some((p) => p.id === B.e.elegida)
  B.pon({ vistas, plantillas }); B.pon({ elegida: sigue && B.e.elegida !== laSuya(B.e) ? B.e.elegida : undefined }); return null
}
export async function empiezaAjuste() {
  if (!puedeAjustar() || B.e.activo || B.e.cargando) return
  B.pon({ cargando: true, mal: null }); const mal = await trae(false)
  B.pon(mal ? { cargando: false, mal } : { cargando: false, activo: true, editando: true })
}
export const cambiaAjuste = (v: VistaC, mio: Cambios) => { const u = B.e.vistas[v]; if (u) B.pon({ vistas: { ...B.e.vistas, [v]: { ...u, mio } }, mal: null }) }
export const descartaAjuste = () => B.pon({ vistas: Object.fromEntries(Object.entries(B.e.vistas).map(([v, u]) => [v, { ...u!, mio: u!.de.ajuste.cambios }])), elegida: undefined, mal: null })
/** Verdadero si todo quedó guardado. Si otro lo cambió antes, se junta lo suyo con el borrador y se pide mirar otra vez. */
export async function guardaTodo(): Promise<boolean> {
  const s = mirando?.sistema; if (!s || B.e.guardando) return false
  B.pon({ guardando: true, mal: null }); let mal: string | null = null
  if (B.e.elegida !== undefined) {
    const r = await aplicarPlantilla(B.e.elegida, [s]); if ('mal' in r) { B.pon({ guardando: false, mal: r.mal }); return false }
    const P = await traePlantillas(), e = B.e
    B.pon({ vistas: Object.fromEntries(Object.entries(e.vistas).map(([v, u]) => [v, { ...u!, de: { ...u!.de, plantilla: plantillaDe(e, v as VistaC) } }])), elegida: undefined, ...('ok' in P && { plantillas: P.ok }) })
  }
  for (const v of tocadas(B.e)) {
    const u = B.e.vistas[v]!, r = await guardaAjuste(s, v, u.mio, u.de.ajuste.version)
    if ('ok' in r) { const a = B.e.vistas[v]!; B.pon({ vistas: { ...B.e.vistas, [v]: { mio: a.mio, de: { ...a.de, ajuste: { cambios: u.mio, version: r.ok } } } } }) } else { mal = r.cambiada ? 'Alguien lo cambió antes. Mira cómo queda y guarda otra vez.' : r.mal; if (r.cambiada) await trae(true); break }
  }
  B.pon({ guardando: false, mal }); return !mal
}

// ── Plantillas ──
/** Lo de la plantilla de ahora con lo ajustado encima: lo que verían los demás si se les pone. */
export const juntas = (e: Ajuste): VistasDePlantilla => Object.fromEntries(VISTAS_C.flatMap(([v]) => { const u = e.vistas[v]; if (!u) return []; const c = funde({}, u.mio, plantillaDe(e, v)?.cambios ?? {}); return Object.keys(c).length ? [[v, c]] : [] }))
/** El ajuste propio ya va dentro de la plantilla: se quita, para que lo que se corrija en ella le llegue. */
async function sinPropio(): Promise<boolean> { B.pon({ vistas: Object.fromEntries(Object.entries(B.e.vistas).map(([v, u]) => [v, { ...u!, mio: {} }])) }); return guardaTodo() }
/** `sistemas`: a cuáles se les pone, además de este. */
export async function nuevaPlantilla(nombre: string, sistemas: string[]): Promise<string | null> {
  const s = mirando!.sistema, r = await crearPlantilla(nombre, juntas(B.e)); if ('mal' in r) return r.mal
  const a = await aplicarPlantilla(r.ok.id, [...new Set([s, ...sistemas])]); if ('mal' in a) return a.mal
  B.pon({ elegida: undefined })
  return (await sinPropio()) ? trae(false) : B.e.mal
}
/** Lo de este cliente pasa a ser la plantilla: cambia en todos los que la usan. */
export async function corrigePlantilla(id: string): Promise<string | null> {
  const p = B.e.plantillas?.plantillas.find((q) => q.id === id); if (!p) return 'Esa plantilla ya no está'
  const r = await cambiarPlantilla(id, { vistas: juntas(B.e) }, p.version); if ('mal' in r) { await trae(true); return r.mal }
  return (await sinPropio()) ? trae(false) : B.e.mal
}
/** Sus sistemas vuelven a lo de fábrica, cada uno con lo ajustado que tuviera. */
export async function quitaPlantilla(id: string): Promise<string | null> { const r = await borrarPlantilla(id); return 'mal' in r ? r.mal : trae(true) }
export async function ponPlantilla(id: string | null, sistemas: string[]): Promise<string | null> { const r = await aplicarPlantilla(id, sistemas); return 'mal' in r ? r.mal : trae(true) }

// ── Lo que cambió el cliente, dicho ──
const nombre = (id: string) => { const x = tarjetaDe(id) ?? CATALOGO.find((q) => q.id === tipoDe(id)); return x ? (x.suyo ?? x.nombre) : null }
const nombres = (L: readonly string[]) => [...new Set(L.flatMap((id) => nombre(id) ?? []))]
export function loCambiado(L: readonly Cambios[]): string[] {
  const de = (f: (c: Cambios) => string[]) => nombres(L.flatMap(f)), fila = (que: string, N: string[]) => (N.length ? [`${que} ${N.map((n) => `«${n}»`).join(', ')}`] : [])
  const quitadas = de((c) => [...(c.quitadas ?? []), ...(c.en?.movil?.quitadas ?? []), ...(c.en?.ancho?.quitadas ?? [])]), puestas = de((c) => [...(c.puestas ?? []), ...(c.en?.movil?.puestas ?? []), ...(c.en?.ancho?.puestas ?? [])].map((p) => p.id))
  const movil = L.some((c) => c.orden?.movil?.length), ancho = L.some((c) => c.orden?.ancho?.length)
  return [...fila('Añadió', puestas), ...fila('Quitó', quitadas), ...fila('Recogió', de((c) => c.recogidas ?? [])), ...(movil || ancho ? [`Cambió el orden en ${movil && ancho ? 'el teléfono y la computadora' : movil ? 'el teléfono' : 'la computadora'}`] : [])]
}
