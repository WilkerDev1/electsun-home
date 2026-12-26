import type { CSSProperties } from 'react'
import type { Cinta } from '../bus/cinta'
import type { Vista } from '../datos'
import { anclaDe, Equipo, vistaDe, type Manifiesto } from '../equipos/Equipo'
import type { LuzLink } from '../equipos/estado'
import { HiloDatos } from '../sala/Sala'
import { Signo } from '../ui/Signo'

export type Paso = Vista['fase'] | 'sin_link'
interface Props { /** El Link habla con el inversor por Bluetooth. */ radio: boolean; fase: Paso; m: Manifiesto | null; /** La imagen del reconocido; sin reconocer, una silueta. */ pieza: string | null; luz: string | null; luzLink: LuzLink; cinta: Cinta; x: number; ancho: number; alto: number; /** Dónde pisa. */ suelo: number; vieja: boolean }

/** Dónde queda cada cosa, según lo que mida la imagen de cada una. */
export function medirBanco({ m, pieza, x, ancho: W, alto: H, suelo }: Pick<Props, 'm' | 'pieza' | 'x' | 'ancho' | 'alto' | 'suelo'>) {
  const inv = pieza ?? 'inversor-hibrido', vi = vistaDe(m, inv), vl = vistaDe(m, 'electsun-link')
  if (!vi || !vl) return null
  const ar = (v: typeof vi) => (v.ancho * (v.caja[2] - v.caja[0])) / (v.alto * (v.caja[3] - v.caja[1]))
  const hi = Math.min(H * 0.92, 340, (W * 0.44) / ar(vi)), hl = Math.min(hi * 0.56, (W * 0.3) / ar(vl)), wi = hi * ar(vi), wl = hl * ar(vl), hueco = Math.min(W * 0.2, 150), x0 = x + (W - wl - hueco - wi) / 2
  return { inv, vi, vl, L: { x: x0, y: suelo - hl, ancho: wl, alto: hl }, I: { x: x0 + wl + hueco, y: suelo - hi, ancho: wi, alto: hi } }
}

/** El Link, el cable y el inversor: lo que pasa entre ellos en cada momento. El inversor es una sombra hasta que dice quién es. */
export function Banco({ radio, fase, m, pieza, luz, luzLink, cinta, x, ancho: W, alto: H, suelo, vieja }: Props) {
  const medida = medirBanco({ m, pieza, x, ancho: W, alto: H, suelo })
  if (!medida) return null
  const { inv, vi, vl, L, I } = medida, { ancho: wi, alto: hi } = I, { ancho: wl, alto: hl } = L
  const al = anclaDe(vl, 'inversor') ?? [0.26, 0.95], ai = anclaDe(vi, 'antena') ?? [0.7, 0.98], a = [L.x + al[0] * wl, L.y + al[1] * hl] as const, b = [I.x + ai[0] * wi, I.y + Math.min(0.97, ai[1]) * hi] as const
  const cae = 34, camino = `M${b[0]} ${b[1]}C${b[0]} ${b[1] + cae} ${b[0] - (b[0] - a[0]) * 0.3} ${suelo + cae * 0.62} ${(a[0] + b[0]) / 2} ${suelo + cae * 0.6}S${a[0]} ${a[1] + cae} ${a[0]} ${a[1]}`
  const cx = (a[0] + b[0]) / 2, cy = suelo + cae * 0.6, sinLink = fase === 'sin_link'
  const marca = fase === 'desconocido' ? <b>?</b> : fase === 'dormido' ? <Signo n="dormido" t={30} /> : null
  return (
    <div className="banco" data-fase={fase} data-vieja={vieja || undefined} aria-hidden>
      {sinLink ? null : radio ? <HiloDatos radio cinta={cinta} de={[I.x, L.y + hl * 0.42]} a={[L.x + wl, L.y + hl * 0.42]} /> : <HiloDatos cinta={cinta} de={b} a={a} camino={camino} suelto={fase === 'sin_adaptador'} />}
      <span className={`puesto inv ${pieza ? '' : 'silueta'}`} style={{ left: I.x, top: I.y, width: wi, height: hi }}><Equipo key={inv} m={m} pieza={inv} capas={pieza && fase !== 'dormido' ? ['pantalla', luz] : []} grande={wi * devicePixelRatio > 300} /></span>
      <span className={`puesto ${sinLink ? 'silueta' : ''}`} style={{ left: L.x, top: L.y, width: wl, height: hl }}><Equipo m={m} pieza="electsun-link" capas={[luzLink]} /></span>
      {marca ? <span className="marca-inv" style={{ left: I.x + wi / 2, top: I.y + hi * 0.44 }}>{marca}</span> : null}
      {fase === 'oyendo' ? <span className="ondas" style={{ left: cx, top: cy }}><i /><i /><i /><Signo n="oir" t={22} /></span>
        : fase === 'cable_ocupado' ? <span className="intruso" style={{ left: cx, top: cy }}><Signo n="nodo" t={24} /></span>
        : fase === 'sin_adaptador' ? <span className="intruso" style={{ left: cx, top: cy }}><Signo n="usb" t={24} /></span> : null}
    </div>
  )
}

/** Las velocidades que va probando, con lo que ha preguntado en cada una. */
export const Dial = ({ p }: { p: readonly { baudios: number; veces: number; contesto: boolean; ahora: boolean }[] }) => (
  <ol className="dial" aria-label="Velocidades probadas">{p.map((x) => <li key={x.baudios} data-ahora={x.ahora || undefined} data-si={x.contesto || undefined}><b>{x.baudios}</b><span aria-hidden style={{ '--n': Math.min(12, x.veces) } as CSSProperties} /></li>)}</ol>
)
