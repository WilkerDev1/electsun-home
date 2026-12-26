import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'

type XY = readonly [number, number]
interface Vista { archivo: string; ancho: number; alto: number; /** El equipo dentro de la imagen, sin su sombra: [x0, y0, x1, y1]. */ caja: readonly [number, number, number, number]; capas: Record<string, string>; anclas: Record<string, XY>; /** Cuatro puntos: abajo izquierda, abajo derecha, arriba derecha, arriba izquierda. `modulo1` es el de más abajo. */ zonas?: Record<string, readonly [XY, XY, XY, XY]> }
export interface Pieza { nombre: string; estados: Record<string, Record<string, Vista>>; catalogo: { type: string; category?: string[] }; /** Recuerda a un equipo de esta marca. */ variante?: { marca: string }; /** Cómo luce cada una de sus luces. */ luces?: Record<string, Ritmo & { [caso: string]: unknown }> }
/** Segundos encendida y apagada. Sin ellos, fija. */
interface Ritmo { enciende?: number; apaga?: number }
/** `equipos.json` de packages/escenas: qué imágenes hay de cada equipo y dónde tiene cada cosa. */
export interface Manifiesto { piezas: Record<string, Pieza>; /** De abajo arriba. */ orden_capas?: string[]; /** Qué imagen le toca a cada equipo del catálogo. */ porCatalogo?: Record<string, { pieza: string; generica?: string; /** Falso: se le parece, no es ese modelo. */ exacta?: boolean }> }

let guardado: Manifiesto | null = null
const pedido = () => fetch('/equipos/equipos.json').then((r) => (r.ok ? (r.json() as Promise<Manifiesto>) : null)).catch(() => null)
export function useManifiesto(): Manifiesto | null {
  const [m, poner] = useState(guardado)
  useEffect(() => { if (guardado) return; let vivo = true; void pedido().then((x) => { guardado = x; if (vivo) poner(x) }); return () => { vivo = false } }, [])
  return m
}

/** Qué imagen le toca a un equipo: la que le da el catálogo; si no está, la de su categoría, y si no, la primera de su clase. */
export function piezaDe(m: Manifiesto | null, e: { id?: string; tipo: string; categoria?: string }): string | null {
  const suya = e.id ? m?.porCatalogo?.[e.id] : undefined
  for (const p of [suya?.pieza, suya?.generica]) if (p && m?.piezas[p]) return p
  const l = Object.entries(m?.piezas ?? {}).filter(([, p]) => p.catalogo.type === e.tipo)
  return (l.find(([, p]) => e.categoria && p.catalogo.category?.includes(e.categoria)) ?? l[0])?.[0] ?? null
}
/** Las que se apilan tienen una foto por cada altura: con dos módulos, la de dos. */
export const estadoDe = (m: Manifiesto | null, pieza: string | null, cantidad: number): string | undefined => (pieza && m?.piezas[pieza]?.estados[String(cantidad)] ? String(cantidad) : undefined)
export const vistaDe = (m: Manifiesto | null, pieza: string | null, estado?: string, vista = 'tres-cuartos'): Vista | null => {
  const p = pieza ? m?.piezas[pieza] : null, e = p && (estado ? p.estados[estado] : Object.values(p.estados)[0])
  return e ? (e[vista] ?? Object.values(e)[0] ?? null) : null
}

/** El ritmo de una luz: el suyo, o el de un caso («luz-bien:sin_calle»). */
function ritmoDe(p: Pieza | undefined, capa: string): { 'data-ritmo'?: string; style?: CSSProperties } {
  const [luz, caso] = capa.split(':') as [string, string?], x = p?.luces?.[luz], r = (caso ? x?.[caso] : x) as Ritmo | undefined
  return r?.enciende && r.apaga ? { 'data-ritmo': r.enciende > r.apaga ? 'largo' : 'igual', style: { '--ritmo': `${r.enciende + r.apaga}s` } as CSSProperties } : {}
}

/** Cuántos módulos enseñar en el gabinete. Si la foto no es de ese modelo, se enseña tal cual. */
export const modulosDe = (m: Manifiesto | null, b: { id: string; cantidad: number } | null): { modulos?: number } => (b && m?.porCatalogo?.[b.id]?.exacta ? { modulos: b.cantidad } : {})
/** Los huecos de un gabinete, de abajo arriba. */
export const huecosDe = (v: Vista | null) => Object.entries(v?.zonas ?? {}).filter(([k]) => k.startsWith('modulo')).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })).map(([, z]) => z)

const lerp = (a: XY, b: XY, k: number) => `${((a[0] + (b[0] - a[0]) * k) * 100).toFixed(2)}% ${((a[1] + (b[1] - a[1]) * k) * 100).toFixed(2)}%`

/**
 * Un equipo con su luz, su pantalla y su carga de ahora mismo. Ocupa solo lo que mide el equipo: la sombra se sale. Se le da el alto o
 * el ancho por CSS. `capas`: las que se encienden encima; la que no exista en el paquete se ignora.
 */
export function Equipo({ m, pieza, estado, vista, capas = [], nivel, modulos, grande = false, clase = '', style, marco = false, children }: { m: Manifiesto | null; pieza: string | null; estado?: string; vista?: string; capas?: readonly (string | false | null | undefined)[]; /** Lo lleno que está, de 0 a 1. */ nivel?: number | null; /** Cuántos lleva, si es un gabinete: los demás huecos salen tapados. */ modulos?: number; grande?: boolean; clase?: string; style?: CSSProperties; /** Llena el hueco que le dejen, sin deformarse ni salirse. */ marco?: boolean; /** Lo que se pinta encima, en las medidas de la imagen. */ children?: ReactNode }) {
  const v = vistaDe(m, pieza, estado, vista)
  if (!v) { const h = <span className={`equipo hueco ${clase}`} style={{ '--ar': 0.62, ...style } as CSSProperties} aria-hidden />; return marco ? <span className="marco">{h}</span> : h }
  const [x0, y0, x1, y1] = v.caja, base = `/equipos/${pieza}/${grande ? '' : '480/'}`, huecos = huecosDe(v), faltan = modulos ? Math.max(0, huecos.length - modulos) : 0, frente = v.zonas?.carga, z = frente && faltan ? ([huecos[faltan]![0], huecos[faltan]![1], frente[2], frente[3]] as const) : frente, baja = nivel != null && nivel <= 0.2 && v.capas['carga-baja'] ? 'carga-baja' : 'carga'
  // El paquete dice qué va encima de qué.
  const orden = m?.orden_capas ?? [], en = (x: string, c = x.split(':')[0]!) => orden.findIndex((o) => (o.endsWith('*') ? c.startsWith(o.slice(0, -1)) : o === c)), puestas = capas.filter((c): c is string => !!c).sort((a, b) => en(a) - en(b))
  const hoja: CSSProperties = { left: `${(-x0 / (x1 - x0)) * 100}%`, top: `${(-y0 / (y1 - y0)) * 100}%`, width: `${100 / (x1 - x0)}%`, height: `${100 / (y1 - y0)}%` }
  const ar = (v.ancho * (x1 - x0)) / (v.alto * (y1 - y0)), corte = (k: number) => z && `${lerp(z[0], z[0], 0)}, ${lerp(z[1], z[1], 0)}, ${lerp(z[1], z[2], k)}, ${lerp(z[0], z[3], k)}`
  const foto = (
    <span className={`equipo ${clase}`} aria-hidden style={{ aspectRatio: String(ar), '--ar': ar, ...style } as CSSProperties}>
      <span className="hoja-equipo" style={hoja}>
        <img src={base + v.archivo} alt="" decoding="async" />
        {puestas.map((c) => { const s = c.split(':')[0]!; return v.capas[s] ? <img key={s} className="capa" data-capa={s} src={base + v.capas[s]} alt="" decoding="async" {...ritmoDe(pieza ? m?.piezas[pieza] : undefined, c)} /> : null })}
        {faltan ? <svg className="encima" viewBox={`0 0 ${v.ancho} ${v.alto}`}>{huecos.slice(0, faltan).map((h, i) => <polygon key={i} className="tapa" points={h.map(([x, y]) => `${x * v.ancho},${y * v.alto}`).join(' ')} />)}</svg> : null}
        {children ? <svg className="encima" viewBox={`0 0 ${v.ancho} ${v.alto}`}>{children}</svg> : null}
        {nivel != null && z && v.capas[baja] ? <img className="capa carga" src={base + v.capas[baja]} alt="" decoding="async" style={{ clipPath: `polygon(${corte(nivel)})` }} />
          : nivel != null && z ? <span className="capa carga pintada" data-gabinete={huecos.length > 0 || undefined} data-baja={nivel <= 0.2 || undefined} style={{ clipPath: `polygon(${corte(nivel)})` }} /> : null}
      </span>
    </span>
  )
  return marco ? <span className="marco">{foto}</span> : foto
}
/** Un punto del equipo, en fracción de la caja que ocupa. */
export function anclaDe(v: Vista, k: string): XY | null { const a = v.anclas[k], [x0, y0, x1, y1] = v.caja; return a ? [(a[0] - x0) / (x1 - x0), (a[1] - y0) / (y1 - y0)] : null }

/** Hacia dónde mira un string y dónde está el sol, vistos desde arriba: si el sol cae en su abanico, le da. */
export function Rosa({ azimut, sol, luz, tamano = 48 }: { azimut: number; sol: { azimut: number; elevacion: number }; /** 0 a 1: cuánto le da. */ luz: number; tamano?: number }) {
  const G = Math.PI / 180, R = 21, en = (az: number, r: number) => [24 + r * Math.sin(az * G), 24 - r * Math.cos(az * G)] as const
  const [x1, y1] = en(azimut - 52, R), [x2, y2] = en(azimut + 52, R), dia = sol.elevacion > 0, [sx, sy] = en(sol.azimut, dia ? ((90 - Math.min(90, sol.elevacion)) / 90) * (R - 1.5) : R), [nx, ny] = en(0, R + 0.5)
  return (
    <svg className="rosa" viewBox="0 0 48 48" width={tamano} height={tamano} aria-hidden>
      <circle cx={24} cy={24} r={R} fill="var(--celda3)" />
      <path d={`M24 24L${x1.toFixed(2)} ${y1.toFixed(2)}A${R} ${R} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}Z`} fill="var(--sol)" opacity={0.2 + 0.75 * luz} />
      <circle cx={nx} cy={ny} r={1.8} fill="var(--tinta2)" />
      <circle cx={sx} cy={sy} r={dia ? 4.4 : 3} fill={dia ? 'var(--tinta)' : 'none'} stroke={dia ? 'none' : 'var(--tinta2)'} strokeWidth={1.4} />
    </svg>
  )
}

interface Mide { /** El voltaje, para su pantalla. */ v: string; /** Comprando, 1; mandando, −1. */ sentido: -1 | 0 | 1; corta: boolean }
/** Lo que marca la pantalla del medidor de la foto: el voltaje de verdad, y hacia dónde va la luz. */
export const Marca = ({ v, sentido, corta }: Mide) => (corta ? null : (
  <g className="marca-lcd"><rect x="190" y="363" width="167" height="61" rx="3" /><text x={sentido ? 254 : 273} y="410" textAnchor="middle">{v}</text>{sentido ? <path d={sentido > 0 ? 'M314 394h28m-11-11 11 11-11 11' : 'M342 394h-28m11-11-11 11 11 11'} /> : null}</g>
))
export const capasMedidor = (corta: boolean) => (corta ? [] : ['pantalla', 'luz-bien'])
/** El medidor de la calle: su foto, y un dibujo si el paquete no la trae. */
export function Medidor({ m, ...x }: Mide & { m: Manifiesto | null }) {
  return m?.piezas.medidor ? <Equipo m={m} pieza="medidor" vista="frontal" capas={capasMedidor(x.corta)} marco><Marca {...x} /></Equipo> : <MedidorDibujo {...x} />
}
function MedidorDibujo({ v, sentido, corta }: Mide) {
  return (
    <span className="marco"><svg className="equipo medidor" style={{ '--ar': 104 / 140 } as CSSProperties} viewBox="0 0 104 140" aria-hidden data-corta={corta || undefined}>
      <defs>
        <linearGradient id="caja-m" x1="0" x2="1"><stop offset="0" stopColor="#F4F7FA" /><stop offset=".62" stopColor="#D9E1EA" /><stop offset="1" stopColor="#A9B6C6" /></linearGradient>
        <linearGradient id="vidrio-m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2A3A55" /><stop offset=".5" stopColor="#111C30" /><stop offset="1" stopColor="#1B2942" /></linearGradient>
      </defs>
      <ellipse cx="54" cy="135" rx="40" ry="4" fill="#0A1B3D" opacity=".16" />
      <path d="M38 118h28v14a3 3 0 0 1-3 3H41a3 3 0 0 1-3-3Z" fill="#8796AA" /><path d="M44 118h5v17h-5zM55 118h5v17h-5z" fill="#6A798E" />
      <rect x="10" y="6" width="84" height="114" rx="17" fill="url(#caja-m)" /><rect x="10.8" y="6.8" width="82.4" height="112.4" rx="16.2" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1.4" />
      <circle cx="52" cy="55" r="36" fill="#C3CEDB" /><circle cx="52" cy="54" r="33" fill="url(#vidrio-m)" />
      <rect x="29" y="38" width="46" height="21" rx="4" className="lcd" />
      <text x="52" y="53.5" textAnchor="middle" className="lcd-n">{v}</text>
      <g className="lcd-s" data-hacia={sentido}><path d="M41 68l-5 4.5 5 4.5M37 72.5h12" /><path d="M63 68l5 4.5-5 4.5M67 72.5H55" /></g>
      <path d="M27 36a32 32 0 0 1 34-13" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="3" strokeLinecap="round" />
      <circle cx="30" cy="106" r="3.4" className="led" /><path d="M42 103h32M42 109h22" stroke="#9AA8BA" strokeWidth="2.6" strokeLinecap="round" />
    </svg></span>
  )
}
