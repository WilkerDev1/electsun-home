import { useLayoutEffect, useRef, useState } from 'react'

/** El título de arriba, siempre en una línea: entero si cabe y, si no, el corto. Se mide, porque depende de la letra del teléfono tanto como del ancho. */
export function Titulo({ largo, corto }: { largo: string; corto: string }) {
  const ref = useRef<HTMLHeadingElement>(null), [cabe, poner] = useState(true)
  useLayoutEffect(() => {
    const h = ref.current, m = h?.lastElementChild; if (!h || !m) return
    const mide = () => poner(m.getBoundingClientRect().width <= h.getBoundingClientRect().width + 0.5), o = new ResizeObserver(mide)
    mide(); o.observe(h); o.observe(m); return () => o.disconnect()
  }, [largo])
  return <h1 ref={ref} className="titular una" aria-label={largo}><span className="corta">{cabe ? largo : corto}</span><span className="una-m" aria-hidden>{largo}</span></h1>
}
