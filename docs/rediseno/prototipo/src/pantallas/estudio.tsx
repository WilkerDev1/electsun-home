/**
 * Fotos de estudio de los equipos (packages/escenas/salida/equipos). Cada pieza trae el cuerpo y capas del mismo tamaño que se apilan:
 * pantalla, luz por estado, interior y carga. Si una pieza aún no existe, `hayFoto` da false y se usa el recorte de la escena o el dibujo.
 */
import { useSyncExternalStore, type CSSProperties } from 'react'
import { muelles } from '../../../tokens'
import { useMuelle } from '../movimiento'
type P = [number, number]
interface Vista { archivo: string; ancho: number; alto: number; mm_por_px: number; caja: [number, number, number, number]; capas?: Record<string, string>; anclas?: Record<string, P>; zonas?: Record<string, P[]> }
interface Pieza { nombre: string; medidas_mm: number[]; estados: Record<string, Record<string, Vista>> }
let piezas: Record<string, Pieza> = {}, pedido = false
const oyentes = new Set<() => void>(), BASE = `${import.meta.env.BASE_URL}escenas/equipos/`
const pedir = () => { pedido = true; fetch(BASE + 'equipos.json').then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.piezas) { piezas = j.piezas; oyentes.forEach((f) => f()) } }).catch(() => {}) }
const suscribe = (f: () => void) => { oyentes.add(f); if (!pedido) pedir(); return () => { oyentes.delete(f) } }
const BUSCA: Record<string, string[]> = { paneles: ['panel-bifacial', 'panel-monofacial'], inversor: ['inversor-hibrido', 'inversor-aislado', 'inversor'], bateria: ['bateria-pared', 'bateria'], medidor: ['medidor', 'contador'], link: ['link', 'electsun-link'] }
export function usePieza(id: string): [string, Pieza] | null {
  const p = useSyncExternalStore(suscribe, () => piezas), k = BUSCA[id]?.find((b) => p[b]) ?? BUSCA[id]?.map((b) => Object.keys(p).find((x) => x.startsWith(b))).find(Boolean)
  return k ? [k, p[k]!] : null
}
interface Props { id: string; alto: number; vista?: 'tres-cuartos' | 'frontal'; estado?: string; luz?: 'bien' | 'aviso' | 'falla' | null; pantalla?: boolean; interior?: boolean; carga?: number | null; style?: CSSProperties }
/** La foto a `alto` px de objeto (sin contar la sombra), con las capas que pida el dato. */
export function FotoEstudio({ id, alto, vista = 'tres-cuartos', estado, luz, pantalla, interior, carga, style }: Props) {
  const p = usePieza(id), f = useMuelle(Math.min(1, Math.max(0, (carga ?? 0) / 100)), muelles.espacio.lento); if (!p) return null
  const [k, pieza] = p, est = pieza.estados[estado ?? ''] ?? Object.values(pieza.estados)[0]!, v = est[vista] ?? Object.values(est)[0]!, H = alto / (v.caja[3] - v.caja[1]), W = (H * v.ancho) / v.alto, chica = H * Math.min(2, devicePixelRatio) <= 620, url = (a: string) => `${BASE}${k}/${chica ? '480/' : ''}${a}`
  const z = v.zonas?.carga, mez = (a: P, b: P): string => `${((a[0] + (b[0] - a[0]) * f) * 100).toFixed(2)}% ${((a[1] + (b[1] - a[1]) * f) * 100).toFixed(2)}%`, pct = (a: P) => `${a[0] * 100}% ${a[1] * 100}%`
  const capa = (n: string, ver: boolean, s?: CSSProperties) => v.capas?.[n] && ver && <img key={n} src={url(v.capas[n]!)} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', ...s }} />
  return <div className="foto" style={{ position: 'relative', width: W * (v.caja[2] - v.caja[0]), height: alto, flex: 'none', ...style }}><div style={{ position: 'absolute', left: -v.caja[0] * W, top: -v.caja[1] * H, width: W, height: H }}>
    <img src={url(v.archivo)} alt="" draggable={false} style={{ width: '100%', height: '100%', display: 'block' }} />{capa('interior', !!interior)}{capa('pantalla', !!pantalla)}{luz && capa(v.capas?.[`luz-${luz}`] ? `luz-${luz}` : luz === 'bien' ? 'luz-en-linea' : 'luz-sin-internet', true)}
    {z && carga !== null && carga !== undefined && capa(carga < 20 ? 'carga-baja' : 'carga', true, { clipPath: `polygon(${pct(z[0]!)}, ${pct(z[1]!)}, ${mez(z[1]!, z[2]!)}, ${mez(z[0]!, z[3]!)})` })}
    {z && carga !== null && carga !== undefined && interior && <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden><path d={`M${(z[0]![0] + (z[3]![0] - z[0]![0]) * f) * 100} ${(z[0]![1] + (z[3]![1] - z[0]![1]) * f) * 100}L${(z[1]![0] + (z[2]![0] - z[1]![0]) * f) * 100} ${(z[1]![1] + (z[2]![1] - z[1]![1]) * f) * 100}`} stroke={carga < 20 ? '#FFD9CF' : '#E6F8FF'} strokeWidth="2.500" vectorEffect="non-scaling-stroke" style={{ filter: `drop-shadow(0 0 5px ${carga < 20 ? '#EA4C3A' : '#31B6EF'})` }} className="late-suave" /></svg>}
  </div></div>
}
