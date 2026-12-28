import { useEffect, useState } from 'react'
import { Icono } from '../iconos'
import { camara } from '../nativo/puente.ts'

/**
 * Dentro de la app, cuando Android ya no pregunta por la cámara: una fila corta que lleva a sus ajustes. En el navegador, y
 * mientras se pueda pedir, nada. Al volver de los ajustes se mira otra vez (y la cámara abierta se prueba sola, `datos/camara`).
 */
export function FilaCamara() {
  const [cerrada, pon] = useState(false)
  useEffect(() => {
    let vale = true
    const mira = () => { if (!document.hidden) void camara.estado().then((e) => { if (vale) pon(e === 'nunca') }) }
    // Un momento después: la cámara que se intentaba abrir acaba de pedir el permiso.
    mira(); const t = setTimeout(mira, 800)
    document.addEventListener('visibilitychange', mira)
    return () => { vale = false; clearTimeout(t); document.removeEventListener('visibilitychange', mira) }
  }, [])
  if (!cerrada) return null
  return <div className="fila-camara" role="status"><span>La cámara está bloqueada</span><button type="button" className="bt chico tono" onClick={() => void camara.ajustes()}><Icono n="ajustes" t={18} />Abrir ajustes</button></div>
}
