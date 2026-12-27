/**
 * Dentro de la app de Android, un enlace a la API no puede abrir otra pestaña: no lleva la sesión, y el WebView no enseña PDF ni guarda
 * lo que se baja. Aquí se recogen todos, también los que se escriban mañana:
 *
 * - con `download`: el documento va a la hoja de compartir del teléfono;
 * - con una imagen dentro, o `data-foto`: se ve a pantalla completa y se cierra con el gesto de atrás;
 * - lo demás es un documento: lo abre el visor del teléfono.
 *
 * En el navegador no se instala.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { Icono } from '../iconos'
import { alCambiarSesion } from '../nativo/archivos.ts'
import { useBarra } from '../nativo/barras.ts'
import { archivos, esApp, type Para } from '../nativo/puente.ts'
import { useAtras } from './atras.ts'
import { alNoSalir, DICE_FALLO, noSalio, type Fallo } from './falloArchivo.ts'
import { FotoApi } from './FotoApi.tsx'

export interface Visto { foto: { url: string; nombre: string } | null; /** Un documento de camino. */ abriendo: string | null; fallo: { f: Fallo; repite?: () => void } | null }
const NADA: Visto = { foto: null, abriendo: null, fallo: null }
let estado = NADA, quita: ReturnType<typeof setTimeout>, turno = 0
const oyen = new Set<() => void>(), pon = (q: Partial<Visto>) => { estado = { ...estado, ...q }; for (const f of oyen) f() }
export const loVisto = () => estado

/** Un documento del servidor, por el binario. Tocar dos veces no lo baja dos veces. */
export async function documento(ruta: string, para: Para) {
  if (estado.abriendo === ruta) return
  const mio = ++turno
  clearTimeout(quita); pon({ abriendo: ruta, fallo: null })
  const f = await archivos.abre(ruta, para)
  // Si entretanto se pidió otro o cambió la cuenta, esto ya no es de nadie.
  if (mio !== turno) return
  pon({ abriendo: null })
  if (f) noSalio(f, f === 'sin_visor' ? () => void documento(ruta, 'compartir') : () => void documento(ruta, para))
}

export function alPulsar(e: MouseEvent) {
  if (e.defaultPrevented) return
  const a = (e.target as Element | null)?.closest?.('a[href]'), ruta = a?.getAttribute('href')
  if (!a || !ruta?.startsWith('/api/')) return
  e.preventDefault()
  if (a.hasAttribute('download')) void documento(ruta, 'compartir')
  else if (a.hasAttribute('data-foto') || a.querySelector('img')) pon({ foto: { url: ruta, nombre: a.querySelector('img')?.getAttribute('alt') || a.textContent?.trim() || 'Foto' }, fallo: null })
  else void documento(ruta, 'abrir')
}

function VerFoto({ url, nombre }: { url: string; nombre: string }) {
  const ref = useRef<HTMLDivElement>(null), [cerca, acerca] = useState(false), cerrar = () => pon({ foto: null })
  useAtras(true, cerrar, { nodo: ref, que: 'todo' }); useBarra('oscuro', 2)
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null, tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); cerrar() } }
    document.addEventListener('keydown', tecla, true); ref.current?.focus({ preventScroll: true })
    return () => { document.removeEventListener('keydown', tecla, true); antes?.focus?.({ preventScroll: true }) }
  }, []) // eslint-disable-line
  return <div ref={ref} className="ver-foto" role="dialog" aria-modal="true" aria-label={nombre} tabIndex={-1} data-cerca={cerca}>
    <button type="button" className="ic" aria-label="Cerrar" onClick={cerrar}><Icono n="cerrar" /></button>
    <div className="ver-foto-d"><FotoApi src={url} alt={nombre} draggable={false} onClick={() => acerca((v) => !v)} /></div></div>
}

function Archivos() {
  const v = useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, loVisto)
  return <>{v.foto && <VerFoto key={v.foto.url} {...v.foto} />}
    {(v.abriendo || v.fallo) && <div className="arc-dice aviso-f" role="status">{v.abriendo ? 'Abriendo…' : DICE_FALLO[v.fallo!.f]}{v.fallo?.repite && <button type="button" onClick={v.fallo.repite}>{v.fallo.f === 'sin_visor' ? 'Compartir' : 'Repetir'}</button>}</div>}</>
}

export function atiendeEnlaces() {
  if (!esApp || typeof document === 'undefined') return
  const nodo = document.createElement('div'); nodo.id = 'archivos'; document.body.append(nodo)
  createRoot(nodo).render(<Archivos />)
  // Después de las pantallas: si algo ya atendió el toque, no se toca.
  document.addEventListener('click', alPulsar)
  alNoSalir((f, repite) => { clearTimeout(quita); pon({ fallo: { f, repite } }); quita = setTimeout(() => pon({ fallo: null }), repite ? 8000 : 4000) })
  // Lo abierto era de la cuenta anterior.
  alCambiarSesion(() => { turno++; clearTimeout(quita); if (estado !== NADA) pon(NADA) })
}
