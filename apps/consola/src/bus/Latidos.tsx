import type { CSSProperties } from 'react'
import { dormido, type Cinta } from './cinta'

/** Los últimos intercambios, uno por barra: lo alto, lo que tardó; en rojo, el que falló. */
export function Latidos({ cinta, cuantos = 14, vueltas }: { cinta: Cinta; cuantos?: number; /** Las que cuenta el propio Link: están desde antes de abrir la consola. */ vueltas?: readonly { ts: string; ms: number; hechas: number; contestadas: number }[] | undefined }) {
  if (vueltas?.length) { const v = vueltas.slice(-cuantos), tope = Math.max(400, ...v.map((x) => x.ms)); return <span className="latidos" aria-hidden>{Array.from({ length: cuantos }, (_, k) => { const x = v[k - (cuantos - v.length)]; return <i key={x?.ts ?? `v${k}`} data-mal={(x && x.contestadas < x.hechas) || undefined} data-nada={!x || undefined} style={{ '--h': x ? 0.2 + (x.ms / tope) * 0.8 : 0.5 } as CSSProperties} /> })}</span> }
  const l = cinta.lista.filter((i) => i.cerrado).slice(0, cuantos).reverse()
  return <span className="latidos" aria-hidden>{Array.from({ length: cuantos }, (_, k) => { const i = l[k - (cuantos - l.length)]; return <i key={i?.n ?? `v${k}`} data-mal={(i?.fallo && !dormido(i)) || undefined} data-nada={!i || dormido(i) || undefined} style={{ '--h': i?.ms != null ? Math.min(1, 0.2 + i.ms / 420) : 0.5 } as CSSProperties} /> })}</span>
}
