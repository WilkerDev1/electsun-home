import { useEffect, useState } from 'react'

/** Si la página se ha movido más de `px`. Solo redibuja al cruzarlo. */
export function useBajado(px = 16) {
  const [on, poner] = useState(false)
  useEffect(() => { const f = () => poner(scrollY > px); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f) }, [px])
  return on
}
/** El fondo de los botones de arriba, en el móvil: sale al desplazar, para que lo que pasa por debajo no se mezcle con ellos. */
export function Velo() {
  const on = useBajado()
  return <div className="m-velo corto" data-on={on} aria-hidden />
}
