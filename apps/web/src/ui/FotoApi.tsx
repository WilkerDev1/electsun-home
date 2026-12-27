/**
 * La única pieza que pinta imágenes de la API (`/api/…`). En el navegador es el `<img>` de siempre, con su dirección.
 * En la app de Android se pide con la sesión, solo al acercarse a la pantalla, y se suelta al alejarse (`nativo/archivos.ts`).
 * Mientras llega, el mismo `<img>` guarda su hueco; si falla, lo dice y al tocarlo se repite.
 */
import { useEffect, useRef, useState, type ImgHTMLAttributes, type MouseEvent } from 'react'
import { esImagenApi, fotos, medidas, type Vista } from '../nativo/archivos.ts'
import { esApp } from '../nativo/puente.ts'
import './archivos.css'

type Props = ImgHTMLAttributes<HTMLImageElement> & { src: string }
export function FotoApi(p: Props) { return esApp && p.src.startsWith('/api/') ? <DeLaApi {...p} /> : <img {...p} /> }

/** Uno para todas: con cientos de fotos, uno por foto pesa. El margen va también por dentro de lo que se desplaza. */
const MARGEN = '600px', miran = new Map<Element, (cerca: boolean) => void>()
let ojo: IntersectionObserver | null = null
function observa(n: Element, f: (cerca: boolean) => void) {
  ojo ??= new IntersectionObserver((L) => { for (const q of L) miran.get(q.target)?.(q.isIntersecting) }, { rootMargin: MARGEN, scrollMargin: MARGEN } as IntersectionObserverInit)
  miran.set(n, f); ojo.observe(n)
  return () => { miran.delete(n); ojo!.unobserve(n) }
}

const svg = (w: number, h: number, dentro = '') => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${dentro}</svg>`)}`
/** Del tamaño de lo que ocupa, para que las letras salgan a su tamaño. El gris se lee sobre el fondo de día y el de noche. */
const roto = (w: number, h: number) => svg(w, h, `<g fill="none" stroke="#7D8798" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" transform="translate(${w / 2 - 12} ${h / 2 - (h > 76 ? 24 : 12)})"><path d="M20 12a8 8 0 1 1-2.3-5.6M19 3v4h-4"/></g>${h > 76 ? `<text x="${w / 2}" y="${h / 2 + 20}" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#7D8798">No cargó</text>` : ''}`)

function DeLaApi({ src, alt, className = '', onClick, onLoad, onError: _, loading: __, ...r }: Props) {
  const ref = useRef<HTMLImageElement>(null), vale = esImagenApi(src)
  const [cerca, ponCerca] = useState(false), [vuelta, otra] = useState(0), [vista, pon] = useState<Vista>(() => ({ estado: 'espera' }))
  const [caja, mide] = useState<[number, number]>([104, 104])
  useEffect(() => observa(ref.current!, ponCerca), [])
  useEffect(() => {
    if (!cerca || !vale) return pon({ estado: vale ? 'espera' : 'mal' })
    const ve = (olvidada?: boolean) => { if (olvidada) otra((n) => n + 1); else pon(fotos.ver(src)) }
    const deja = fotos.quiere(src, ve); pon(fotos.ver(src))
    return deja
  }, [src, cerca, vale, vuelta])
  const mal = vista.estado === 'mal', m = medidas.get(src) ?? [1600, 1200]
  // Se mide al fallar: el hueco ya está puesto y es el que va a ocupar el aviso.
  useEffect(() => { const n = ref.current; if (mal && n?.clientWidth && n.clientHeight) mide([n.clientWidth, n.clientHeight]) }, [mal])
  const toca = (e: MouseEvent<HTMLImageElement>) => {
    // Sobre un enlace o un botón, repetir no los pulsa.
    if (mal && vale) { e.preventDefault(); e.stopPropagation(); fotos.reintenta(src) } else onClick?.(e)
  }
  return <img {...r} ref={ref} className={`${className} ${mal ? 'foto-mal' : vista.blob ? '' : 'foto-hueco'}`.trim() || undefined}
    src={vista.blob ?? (mal ? roto(...caja) : svg(...m))} alt={mal ? 'No se pudo cargar. Toca para repetir' : alt} data-foto-api={vista.estado}
    onClick={toca} onLoad={(e) => { if (vista.blob) { const n = e.currentTarget; if (n.naturalWidth) medidas.set(src, [n.naturalWidth, n.naturalHeight]); onLoad?.(e) } }} />
}
