import { muelles } from '../../../tokens'
import { fallaEnBateria } from '../../datos/app.ts'
import type { Item } from '../../datos/flota.ts'
import { fraccionDia } from '../../datos/modelo.ts'
import { Luces, usePaquete } from '../../escena/Escena'
import { useIds } from '../../graficas/comun'
import { cajaDe, claseDe, dDe, encuadra, FOTO, type Trazo } from '../../lapiz'
import { useAncho, useMuelle } from '../../movimiento'
import { FotoEstudio, piezaDe, usePiezas } from '../estudio'
import type { Equipo } from '../../datos/sistemas.ts'
import { FotoApi } from '../../ui/FotoApi.tsx'

/** Un breaker de verdad: la palanca baja con el muelle y, abierto, recibe su candado. `giro`: el seccionador DC, que es de perilla. */
export function Breaker({ abierto, candado = abierto, giro, t = 84 }: { abierto: boolean; candado?: boolean; giro?: boolean; t?: number }) {
  const k = useMuelle(abierto ? 1 : 0, muelles.espacio.rapido), c = useMuelle(candado ? 1 : 0, muelles.espacio.normal), id = useIds()
  return <svg viewBox="0 0 84 96" width={(t * 84) / 96} height={t} aria-hidden style={{ flex: 'none', overflow: 'visible' }}>
    <defs><linearGradient id={id('c')} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#C6D0DD" /></linearGradient></defs>
    <rect x="15" y="4" width="60" height="90" rx="10" fill="#8391A5" /><rect x="11" y="2" width="60" height="90" rx="10" fill={`url(#${id('c')})`} />
    {giro ? <><circle cx="41" cy="46" r="25" fill="#F7C948" /><circle cx="41" cy="46" r="25" fill="none" stroke="#0A1B3D" strokeOpacity=".14" strokeWidth="1.500" /><g transform={`rotate(${k * 90} 41 46)`}><rect x="33" y="18" width="16" height="56" rx="8" fill="#B5251A" /><rect x="33" y="18" width="16" height="54" rx="8" fill="#EA4C3A" /><path d="M41 24v14" stroke="#fff" strokeWidth="3.500" strokeLinecap="round" /></g><path d="M41 8.500v6" stroke="#0A1B3D" strokeWidth="3" strokeLinecap="round" /><circle cx="66" cy="70" r="0" /><text x="60" y="84" fontSize="11" fontWeight="700" fill="#0A1B3D">{abierto ? '0' : 'I'}</text></>
      : <><rect x="22" y="16" width="38" height="62" rx="7" fill="#1B2A46" /><path d="M41 23v8" stroke="#8FA8D6" strokeWidth="3" strokeLinecap="round" /><circle cx="41" cy="68" r="4" fill="none" stroke="#8FA8D6" strokeWidth="2.600" /><g transform={`translate(0 ${k * 25})`}><rect x="27" y="22" width="28" height="26" rx="5" fill={abierto ? '#5F6E86' : '#C96F0B'} /><rect x="27" y="20" width="28" height="24" rx="5" fill={abierto ? '#93A2B8' : '#F7A230'} /><path d="M32 28h18M32 34h18" stroke="#0A1B3D" strokeOpacity=".3" strokeWidth="2.400" strokeLinecap="round" /></g></>}
    <g transform={`translate(${52 - (1 - c) * 6} ${54 + (1 - c) * 14}) scale(${Math.max(0, c)})`} opacity={Math.min(1, Math.max(0, c))}><path d={`M6 16V9a8 8 0 0 1 16 0v${7 - (1 - c) * 9}`} fill="none" stroke="#5E6B7C" strokeWidth="5" strokeLinecap="round" /><rect x="0" y="14" width="28" height="23" rx="6" fill="#9E2A1B" /><rect x="0" y="13" width="28" height="22" rx="6" fill="#D9483A" /><path d="M14 22v6" stroke="#4A0F06" strokeWidth="3.600" strokeLinecap="round" /></g>
  </svg>
}
/** La furgoneta. Las ruedas giran solo cuando de verdad se marcó «salgo». */
export function Furgoneta({ w = 128, rueda }: { w?: number; rueda?: boolean }) {
  const R = (x: number) => <g transform={`translate(${x} 66)`}><circle r="11" fill="#111C30" /><g className={rueda ? 'vi-rueda' : undefined}><circle r="5.500" fill="#C6D0DD" /><path d="M0-4.500V4.500M-4.500 0H4.500" stroke="#5E6B7C" strokeWidth="1.800" /></g></g>
  return <svg viewBox="0 0 150 80" width={w} height={(w * 80) / 150} aria-hidden style={{ overflow: 'visible', display: 'block' }}><ellipse cx="75" cy="77" rx="66" ry="3" fill="#0A1B3D" opacity=".22" />
    <path d="M22 14h66M30 14v5M80 14v5" stroke="#5E6B7C" strokeWidth="2.400" strokeLinecap="round" /><path d="M28 9h54l3 4H25Z" fill="#1A2F5E" /><path d="M39 9l-1 4M52 9v4M65 9l1 4" stroke="#8FA8D6" strokeWidth="1" />
    <path d="M8 26a8 8 0 0 1 8-8h80c6 0 9 1 12 5l13 18 14 4c5 1.500 8 5 8 10v6a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6Z" fill="#fff" /><path d="M8 50h135v11a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6Z" fill="#0F2C64" /><path d="M99 24c3 0 5 1 7 3.500L115.500 41H94V29a5 5 0 0 1 5-5Z" fill="#9FC6E8" /><path d="M88 20v46" stroke="#0A1B3D" strokeOpacity=".14" strokeWidth="1.500" /><path d="M94 47h8" stroke="#0A1B3D" strokeOpacity=".3" strokeWidth="2.400" strokeLinecap="round" /><path d="M138 50h5.500v5H138Z" fill="#FFE29A" /><path d="M8 40h4v8H8Z" fill="#EA4C3A" />
    <g transform="translate(46 34)"><circle r="6" fill="#F7A230" />{Array.from({ length: 8 }, (_, i) => <path key={i} d="M0-8.500v-3" transform={`rotate(${i * 45})`} stroke="#F7A230" strokeWidth="2.200" strokeLinecap="round" />)}</g>{R(34)}{R(116)}</svg>
}
/** Cada respuesta con su dibujo: se reconoce sin leer. */
export function DibujoOpcion({ v, t = 56 }: { v: string; t?: number }) {
  const id = useIds(), panel = (encima: React.ReactNode, lavado = 0) => <svg viewBox="0 0 72 48" width={t * 1.5} height={t} aria-hidden style={{ display: 'block' }}><defs><clipPath id={id('p')}><path d="M14 4h44a2 2 0 0 1 2 1.700l6 36a2 2 0 0 1-2 2.300H8a2 2 0 0 1-2-2.300l6-36A2 2 0 0 1 14 4Z" /></clipPath></defs><g clipPath={`url(#${id('p')})`}><path d="M0 0h72v48H0Z" fill="#1C3365" /><path d="M36 0v48M23 0l-5 48M49 0l5 48M0 16h72M0 30h72" stroke="#8FA8D6" strokeWidth="1.300" opacity=".75" /><path d="M10 0h20L12 48H0Z" fill="#fff" opacity=".12" />{lavado > 0 && <path d="M0 0h72v48H0Z" fill="#C9A878" opacity={lavado} />}{encima}</g><path d="M14 4h44a2 2 0 0 1 2 1.700l6 36a2 2 0 0 1-2 2.300H8a2 2 0 0 1-2-2.300l6-36A2 2 0 0 1 14 4Z" fill="none" stroke="#AEB9C7" strokeWidth="2" /></svg>
  const puntos = (n: number, f: string, r = 1.300) => Array.from({ length: n }, (_, i) => <circle key={i} cx={8 + ((i * 37) % 57)} cy={7 + ((i * 23) % 35)} r={r + ((i * 7) % 5) * 0.22} fill={f} />)
  const cielo = (sol: boolean, nube: number) => <svg viewBox="0 0 72 48" width={t * 1.5} height={t} aria-hidden style={{ display: 'block' }}>{sol && <><circle cx={nube ? 44 : 36} cy={nube ? 17 : 24} r="10" fill="var(--sol)" />{Array.from({ length: 10 }, (_, i) => <path key={i} d="M0-14v-4.500" transform={`translate(${nube ? 44 : 36} ${nube ? 17 : 24}) rotate(${i * 36})`} stroke="var(--sol)" strokeWidth="3.200" strokeLinecap="round" />)}</>}{nube > 1 && <path d="M34 26a9 9 0 0 1 17-5 8 8 0 0 1 4 15H36Z" fill="var(--celda4)" />}{nube > 0 && <path d="M14 42a9 9 0 0 1 2-17.500 12 12 0 0 1 22.500 2A8 8 0 0 1 42 42Z" fill={nube > 1 ? 'var(--calle)' : 'var(--calle)'} opacity={nube > 1 ? 1 : 0.85} />}</svg>
  const luz = (c: string | null, gira?: boolean) => <svg viewBox="0 0 72 48" width={t * 1.5} height={t} aria-hidden style={{ display: 'block' }}><rect x="10" y="9" width="52" height="30" rx="9" fill="#15305F" />{Array.from({ length: 12 }, (_, i) => <circle key={i} cx={36 + 9 * Math.cos(i * 0.5236)} cy={24 + 9 * Math.sin(i * 0.5236)} r="1.900" fill={c && (!gira || i < 5) ? c : '#42557A'} />)}</svg>
  const D: Record<string, () => React.ReactNode> = {
    despejado: () => cielo(true, 0), parcial: () => cielo(true, 1), nublado: () => cielo(false, 2),
    limpio: () => panel(<path d="M50 7l2.500 6 6 2.500-6 2.500-2.500 6-2.500-6-6-2.500 6-2.500Z" fill="#fff" />), polvo: () => panel(puntos(26, '#E9D3AC', 1.200), 0.34), polvo_quimico: () => panel(<>{puntos(20, '#F2F4F7', 1.700)}<path d="M0 34c14-5 24 4 38 0s22-4 34 0v14H0Z" fill="#E3E8EF" opacity=".8" /></>, 0.1), excremento_de_aves: () => panel(<><path d="M22 12c5-2 8 2 6 6s2 6-2 7-8-3-7-7 0-5 3-6ZM47 25c4-1 7 2 5 5s1 6-3 6-6-3-5-6 0-4 3-5Z" fill="#F4F1E8" /><circle cx="25" cy="17" r="1.800" fill="#6B5F45" /><circle cx="48" cy="30" r="1.600" fill="#6B5F45" /></>),
    sin_sombras: () => panel(<path d="M50 7l2.500 6 6 2.500-6 2.500-2.500 6-2.500-6-6-2.500 6-2.500Z" fill="#fff" />), vegetacion: () => panel(<><path d="M72 6C58 8 44 16 40 30c-2 8 0 14 4 18h28Z" fill="#050B18" opacity=".62" /><path d="M72 12C60 16 50 24 46 40M56 22l-3-6M50 31l-6-3" stroke="#3E7D46" strokeWidth="2.600" fill="none" strokeLinecap="round" /></>), estructura: () => panel(<path d="M0 0h34l-8 24h12l-6 24H0Z" fill="#050B18" opacity=".62" />),
    verde_fija: () => luz('#4AE08C'), celeste_girando: () => luz('#31B6EF', true), roja: () => luz('#EA4C3A'), apagada: () => luz(null),
  }
  return D[v] ? D[v]() : null
}
export const conDibujo = (v: string) => ['despejado', 'parcial', 'nublado', 'limpio', 'polvo', 'polvo_quimico', 'excremento_de_aves', 'sin_sombras', 'vegetacion', 'estructura', 'verde_fija', 'celeste_girando', 'roja', 'apagada'].includes(v)

/** El techo de ese edificio, de cerca: la escena ampliada hasta donde están sus paneles. */
function Techo({ x, hora, g, nitida }: { x: Item; hora: number; g: number; nitida: boolean }) {
  const p = usePaquete(x.escena)?.anclajes.paneles; if (!p) return null
  return <span style={{ position: 'absolute', width: '360%', aspectRatio: '1500/1250', left: `${50 - p.x * 360 + g * 1.500}%`, top: '50%', translate: `0 ${-p.y * 100}%`, rotate: `${g * 0.500}deg`, display: 'block' }}><Luces escena={x.escena} tipo={x.tipo} d={fraccionDia(hora)} nubes={0.1} ancho={nitida ? 1500 : 960} /></span>
}
/** Lo que se ve en cada foto. En la app es la foto; aquí, la pieza de estudio o el techo de ese edificio, encuadrados a mano. */
export function ImagenFoto({ campo, x, equipos, n = 0, alto, hora, url }: { campo: string; x: Item; equipos: Equipo[]; n?: number; alto: number; hora: number; /** La imagen que se tomó. */ url?: string }) {
  usePiezas()
  if (url) return <FotoApi src={url} alt="" className="fv" draggable={false} style={{ display: 'block', width: '100%', height: alto, objectFit: 'cover' }} />
  const k = campo.split('#')[0]!, eq = (id: string) => { const e = equipos.find((q) => q.id === id); return e ? (piezaDe(e, x.tipo) ?? id) : id }, falla = k.endsWith('_falla'), g = ((n * 47 + k.length * 13) % 7) - 3, h = Math.min(16.200, Math.max(8.500, hora))
  if (/paneles|sombra|suciedad|dano|estructura|techo|cables/.test(k) || (falla && x.estado === 'aviso' && !fallaEnBateria(x))) return <span className="fv techo" style={{ height: alto }}><Techo x={x} hora={h} g={g} nitida={alto > 420} /></span>
  const [id, estado, frente, pantalla] = /pantalla/.test(k) ? [eq('inversor'), undefined, true, true] : /tablero|breaker|protector|sobretension|tierra|terminales|bornes_calle/.test(k) ? ['tablero', 'abierto', false, false] : /bateria|bornes|rejillas|apriete|ambiente|deformacion/.test(k) || (falla && fallaEnBateria(x)) ? [eq('bateria'), undefined, false, false] : falla && x.estado === 'sinluz' ? ['medidor', undefined, true, false] : (falla && x.estado === 'sindatos') || /link|rs485/.test(k) ? ['electsun-link', k.startsWith('despues') ? 'instalado' : undefined, false, false] : /medidor/.test(k) ? ['medidor', undefined, true, false] : falla || /mc4|fusible|voc|strings/.test(k) ? ['panel-bifacial', 'dorso', false, false] : [eq('inversor'), undefined, false, false]
  return <span className={`fv ${k.startsWith('antes') || k.endsWith('_3') ? 'sucia' : ''}`} style={{ height: alto }}><span style={{ rotate: `${g * 1.300}deg`, scale: String(1.050 + (n % 3) * 0.14), translate: `${g * alto * 0.013}px ${g * alto * 0.0065}px`, display: 'block' }}><FotoEstudio id={id as string} estado={estado as string | undefined} vista={frente ? 'frontal' : 'tres-cuartos'} pantalla={!!pantalla} luz={/electsun|instalado/.test(id as string) ? (k.startsWith('despues') ? 'bien' : 'falla') : undefined} alto={alto * 0.800} /></span></span>
}
/** Lo dibujado con el dedo o con el lápiz: siempre a la misma escala a lo ancho y a lo alto. */
export const Trazos = ({ L, w, h, nombre }: { L: Trazo[]; w: number; h: number; nombre?: string }) => <svg viewBox={`0 0 ${w} ${h}`} className="trazos" role={nombre ? 'img' : undefined} aria-label={nombre} aria-hidden={nombre ? undefined : true}>{L.map((t, i) => <path key={i} d={dDe(t)} className={claseDe(t)} />)}</svg>
/** Una foto en el hueco que haya. La imagen y lo marcado comparten un solo marco con la proporción de la foto, así que la marca cae siempre en el mismo punto. Si la foto no llena el hueco, los lados se rellenan con ella misma desenfocada. */
export function Marco({ marcas, alto, crece, tapa, encima, ...o }: { campo: string; x: Item; equipos: Equipo[]; n?: number; hora: number; url?: string; marcas?: Trazo[]; /** Sin esto, llena a su padre. */ alto?: number; /** Si lo marcado no cabe en ese alto, el hueco crece en vez de encoger la foto. */ crece?: boolean; /** Lo que tapa abajo un rótulo puesto encima. */ tapa?: number; encima?: React.ReactNode }) {
  const [ref, { w, h }] = useAncho<HTMLSpanElement>(200), c = marcas?.length ? cajaDe(marcas) : null, H = crece && alto && c ? Math.min((w * FOTO.h) / FOTO.w, Math.max(alto, ((c.Y - c.y + 12) * w) / FOTO.w)) : (alto ?? h), m = encuadra(Math.max(1, w), Math.max(1, H), c, FOTO, tapa)
  return <span ref={ref} className="vi-fm" style={{ height: alto ? H : '100%' }}>{h > 0 && (m.w < w - 1 || m.h < H - 1) && <span className="vi-fm-b" aria-hidden><ImagenFoto {...o} alto={Math.max(H, (w * FOTO.h) / FOTO.w)} /></span>}<span className="vi-fm-i" style={{ left: m.x, top: m.y, width: m.w, height: m.h, ['--trazo' as string]: `${Math.max(2, m.w * 0.0125)}px` }}><ImagenFoto {...o} alto={m.h} />{marcas && marcas.length > 0 && <Trazos L={marcas} {...FOTO} />}{encima}</span></span>
}
