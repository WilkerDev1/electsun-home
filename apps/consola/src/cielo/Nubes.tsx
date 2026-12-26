import { useEffect, useRef, useState } from 'react'
import { Icono } from '@/ui/base'
import { Signo } from '../ui/Signo'

/** De despejado a cubierto. Mientras nadie lo toque, enseña las nubes que tocan ese día. */
export function Nubes({ valor, mano, alCambiar }: { valor: number; mano: boolean; alCambiar: (n: number) => void }) {
  const [mio, poner] = useState<number | null>(null), t = useRef<ReturnType<typeof setTimeout>>(undefined), envio = useRef(0)
  const v = Math.round((mio ?? valor) * 100)
  useEffect(() => () => clearTimeout(t.current), [])
  const cambiar = (n: number) => {
    poner(n)
    clearTimeout(t.current)
    // Va mandando mientras se arrastra, y al soltar deja que la planta diga lo suyo.
    if (performance.now() - envio.current > 110) { envio.current = performance.now(); alCambiar(n) }
    t.current = setTimeout(() => { alCambiar(n); t.current = setTimeout(() => poner(null), 700) }, 120)
  }
  return (
    <label className="nubes" data-mano={mano || undefined}>
      <Icono n="sol" tamano={18} color="tinta2" />
      <input type="range" min={0} max={100} step={5} value={v} aria-label="Nubes" aria-valuetext={v < 15 ? 'Despejado' : v < 45 ? 'Algunas nubes' : v < 80 ? 'Nublado' : 'Cubierto'} onChange={(e) => cambiar(Number(e.target.value) / 100)} />
      <Signo n="nubes" tamano={20} color="tinta2" />
    </label>
  )
}
