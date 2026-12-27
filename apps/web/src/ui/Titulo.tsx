import { useLayoutEffect, useRef, useState } from 'react'

/** El título de arriba, siempre en una línea: el primero de `de` que quepa, del más largo al más corto. Se mide, porque depende de la letra del teléfono tanto como del ancho. */
export function Titulo({ de }: { de: string[] }) {
  const ref = useRef<HTMLHeadingElement>(null), [k, poner] = useState(0), junto = de.join('|')
  useLayoutEffect(() => {
    const h = ref.current; if (!h) return
    const M = [...h.querySelectorAll('.una-m')], mide = () => { const w = h.getBoundingClientRect().width + 0.5, i = M.findIndex((m) => m.getBoundingClientRect().width <= w); poner(i < 0 ? M.length - 1 : i) }, o = new ResizeObserver(mide)
    mide(); o.observe(h); for (const m of M) o.observe(m); return () => o.disconnect()
  }, [junto])
  return <h1 ref={ref} className="titular una" aria-label={de[0]}><span className="corta">{de[k] ?? de.at(-1)}</span>{de.map((t) => <span key={t} className="una-m" aria-hidden>{t}</span>)}</h1>
}
