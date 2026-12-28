import { useEffect, useRef } from 'react'
import { usarQuieto } from '../contexto'
import { atiendeLlegadas, comoDireccion, malEnlace } from '../entrada/llegada.ts'
import { atiendeEnlace, verDe } from '../fuentes/motor.ts'
import { cierraTodo, hondura, loDeEncima } from '../ui/atras.ts'

/** Pantallas donde se va anotando algo: de ahí no se saca a nadie sin preguntar. */
const A_MEDIAS = new Set(['visita', 'alta'])
/** Algo escrito en un campo que aún tiene el cursor. */
const escribiendo = () => { const n = document.activeElement; return (n instanceof HTMLInputElement || n instanceof HTMLTextAreaElement) && n.value !== '' }

/**
 * Un enlace de fuera con la app abierta. Sin nada entre manos, se va. Con una hoja, la cámara, una visita o un alta delante,
 * se avisa y decide quien la tiene en la mano: no se pierde nada. Solo en la app.
 */
export function Enlaces() {
  const c = usarQuieto(), vivo = useRef(c); vivo.current = c
  useEffect(() => {
    let reloj: ReturnType<typeof setTimeout> | undefined
    const va = (ruta: string) => {
      const u = comoDireccion(ruta)
      // Vincular y poner la clave no son pantallas: abren lo suyo, como al llegar por la web.
      if (atiendeEnlace(u)) return
      const v = verDe(u), mal = malEnlace(v, vivo.current.papel)
      if (mal) vivo.current.avisar(mal); else vivo.current.ir(v)
    }
    /** Cierra lo de encima y, cuando su entrada del historial ya se quitó, va. */
    const cierraYVa = (ruta: string, veces = 30) => { if ((loDeEncima() || hondura()) && veces) { if (veces === 30) cierraTodo(); reloj = setTimeout(() => cierraYVa(ruta, veces - 1), 30) } else va(ruta) }
    const pregunta = (ruta: string) => {
      // Con la cámara o el dibujo delante los avisos no se ven: se dice al salir de ellos.
      if (document.querySelector('.vi-cam')) { reloj = setTimeout(() => pregunta(ruta), 500); return }
      vivo.current.avisar('Llegó un enlace', () => cierraYVa(ruta), 'Abrir')
    }
    const deja = atiendeLlegadas((ruta) => {
      clearTimeout(reloj)
      if (loDeEncima() || A_MEDIAS.has(vivo.current.ver.id) || escribiendo()) pregunta(ruta); else va(ruta)
    })
    return () => { clearTimeout(reloj); deja() }
  }, [])
  return null
}
