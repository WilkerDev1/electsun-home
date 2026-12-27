import { useEffect, useState } from 'react'

/** El fondo de los botones de arriba, en el móvil: sale al desplazar, para que lo que pasa por debajo no se mezcle con ellos. */
export function Velo() {
  const [on, poner] = useState(false)
  useEffect(() => { const f = () => poner(scrollY > 16); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f) }, [])
  return <div className="m-velo corto" data-on={on} aria-hidden />
}
