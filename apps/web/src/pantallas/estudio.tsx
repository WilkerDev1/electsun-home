/**
 * Fotos de estudio de los equipos (packages/escenas/salida/equipos). Cada pieza trae el cuerpo y capas del mismo tamaño que se apilan:
 * pantalla, luz por estado, interior y carga. Si una pieza aún no existe, `hayFoto` da false y se usa el recorte de la escena o el dibujo.
 */
import { useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { muelles } from '../../tokens'
import type { Equipo } from '../datos/sistemas.ts'
import { esperaDibujo } from '../escena/otraVez'
import { useMuelle } from '../movimiento'
type P = [number, number]
interface Vista { archivo: string; ancho: number; alto: number; mm_por_px: number; caja: [number, number, number, number]; capas?: Record<string, string>; anclas?: Record<string, P>; zonas?: Record<string, P[]> }
export interface Pieza { nombre: string; medidas_mm: number[]; estados: Record<string, Record<string, Vista>> }
let piezas: Record<string, Pieza> = {}, catalogo: Record<string, { pieza: string; exacta: boolean }> = {}, pedido = false
const oyentes = new Set<() => void>(), BASE = `${import.meta.env.BASE_URL}escenas/equipos/`
/** Sin esta lista no hay foto de ningún equipo: si no llega, se pide otra vez sola. */
const pedir = () => { pedido = true; const lista = BASE + 'equipos.json'; fetch(lista).then((r) => { if (!r.ok) throw r; return r.json() }).then((j) => { if (j?.piezas) { piezas = j.piezas; catalogo = j.porCatalogo ?? {}; oyentes.forEach((f) => f()) } }).catch(() => { esperaDibujo(lista, pedir) }) }
const suscribe = (f: () => void) => { oyentes.add(f); if (!pedido) pedir(); return () => { oyentes.delete(f) } }
const BUSCA: Record<string, string[]> = { paneles: ['panel-bifacial', 'panel-monofacial'], inversor: ['inversor-hibrido', 'inversor-aislado', 'inversor'], bateria: ['bateria-pared', 'bateria'], medidor: ['medidor', 'contador'], link: ['link', 'electsun-link'] }
export function usePieza(id: string): [string, Pieza] | null {
  const p = useSyncExternalStore(suscribe, () => piezas), k = p[id] ? id : BUSCA[id]?.find((b) => p[b]) ?? BUSCA[id]?.map((b) => Object.keys(p).find((x) => x.startsWith(b))).find(Boolean)
  return k ? [k, p[k]!] : null
}
const GENERICA = (e: Equipo, tipo: string) => ({ paneles: 'panel-bifacial', inversor: tipo === 'inyeccion' ? 'inversor-red' : 'inversor-hibrido', bateria: e.cantidad > 3 ? 'bateria-apilable' : 'bateria-pared', medidor: 'medidor', link: 'electsun-link' })[e.id]
/** La foto del equipo que está puesto de verdad, por su ficha del catálogo; si el modelo no tiene, la genérica de su clase. */
export const piezaDe = (e: Equipo, tipo: string) => (e.cat && piezas[catalogo[e.cat]?.pieza ?? ''] ? catalogo[e.cat]!.pieza : GENERICA(e, tipo))
export const usePiezas = () => useSyncExternalStore(suscribe, () => piezas)
interface Props { nitida?: boolean; id: string; alto: number; vista?: 'tres-cuartos' | 'frontal'; estado?: string; luz?: 'bien' | 'aviso' | 'falla' | null; pantalla?: boolean; carga?: number | null; style?: CSSProperties }
/** Lo que no llegó: primero se prueba la foto chica, que es la que se guarda para verla sin señal; si tampoco, no hay foto. Cuando se pueda pedir se intenta otra vez. */
function useSinFoto(k: string): [0 | 1 | 2, (n: 1 | 2, url: string) => void] {
  const [mal, poner] = useState<{ k: string; n: 1 | 2; url: string } | null>(null)
  useEffect(() => (mal ? esperaDibujo(mal.url, () => poner(null)) : undefined), [mal])
  return [mal?.k === k ? mal.n : 0, (n, url) => poner({ k, n, url })]
}
/** La foto a `alto` px de objeto (sin contar la sombra), con las capas que pida el dato. Con `carga` (null: sin lectura), la batería que tenga interior enseña sus celdas. */
export function FotoEstudio({ id, alto, vista = 'tres-cuartos', estado, luz, pantalla, carga, style, nitida }: Props) {
  const p = usePieza(id), [mal, falla] = useSinFoto(p?.[0] ?? ''), f = useMuelle(Math.min(1, Math.max(0, (carga ?? 0) / 100)), muelles.espacio.lento); if (!p || mal === 2) return null
  const [k, pieza] = p, est = pieza.estados[estado ?? ''] ?? Object.values(pieza.estados)[0]!, v = est[vista] ?? Object.values(est)[0]!, H = alto / (v.caja[3] - v.caja[1]), W = (H * v.ancho) / v.alto, chica = mal === 1 || !nitida && H * Math.min(2, devicePixelRatio) <= 620, url = (a: string) => `${BASE}${k}/${chica ? '480/' : ''}${a}`
  const z = v.zonas?.carga, mez = (a: P, b: P): string => `${((a[0] + (b[0] - a[0]) * f) * 100).toFixed(2)}% ${((a[1] + (b[1] - a[1]) * f) * 100).toFixed(2)}%`, pct = (a: P) => `${a[0] * 100}% ${a[1] * 100}%`
  const capa = (n: string, ver: boolean, s?: CSSProperties) => v.capas?.[n] && ver && <img key={n} src={url(v.capas[n]!)} alt="" draggable={false} onLoad={(e) => { e.currentTarget.hidden = false }} onError={(e) => { const i = e.currentTarget, s = i.src; i.hidden = true; esperaDibujo(s, () => { if (i.isConnected && i.src === s) i.src = s }) }} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', ...s }} />
  return <div className="foto" style={{ position: 'relative', width: W * (v.caja[2] - v.caja[0]), height: alto, flex: 'none', ...style }}><div style={{ position: 'absolute', left: -v.caja[0] * W, top: -v.caja[1] * H, width: W, height: H, isolation: 'isolate' }}>
    <img src={url(v.archivo)} alt="" draggable={false} onError={(e) => falla(chica ? 2 : 1, e.currentTarget.src)} style={{ width: '100%', height: '100%', display: 'block' }} />{capa('interior', carga !== undefined)}{capa('pantalla', !!pantalla)}{luz && capa(v.capas?.[`luz-${luz}`] ? `luz-${luz}` : luz === 'bien' ? 'luz-en-linea' : 'luz-sin-internet', true)}
    {z && carga !== null && carga !== undefined && capa(carga < 20 ? 'carga-baja' : 'carga', true, { clipPath: `polygon(${pct(z[0]!)}, ${pct(z[1]!)}, ${mez(z[1]!, z[2]!)}, ${mez(z[0]!, z[3]!)})` })}
    {z && carga !== null && carga !== undefined && !v.capas?.carga && <i style={{ position: 'absolute', inset: 0, mixBlendMode: 'multiply', background: carga < 20 ? '#FFB3A6' : 'linear-gradient(#C4ECFF, #7FCDF6)', clipPath: `polygon(${pct(z[0]!)}, ${pct(z[1]!)}, ${mez(z[1]!, z[2]!)}, ${mez(z[0]!, z[3]!)})` }} />}
    {z && carga !== null && carga !== undefined && <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden><path d={`M${(z[0]![0] + (z[3]![0] - z[0]![0]) * f) * 100} ${(z[0]![1] + (z[3]![1] - z[0]![1]) * f) * 100}L${(z[1]![0] + (z[2]![0] - z[1]![0]) * f) * 100} ${(z[1]![1] + (z[2]![1] - z[1]![1]) * f) * 100}`} stroke={carga < 20 ? '#FFD9CF' : '#E6F8FF'} strokeWidth="2.500" vectorEffect="non-scaling-stroke" style={{ filter: `drop-shadow(0 0 5px ${carga < 20 ? '#EA4C3A' : '#31B6EF'})` }} className="late-suave" /></svg>}
  </div></div>
}
