/**
 * La cámara del aparato. En la web, la del navegador; si no deja (sin https, sin permiso o sin cámara), el selector de archivos, que en el teléfono abre la suya.
 * Todas las fotos salen con la misma proporción, 4:3: lo que se marca encima cae siempre en el mismo punto.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { enUrl, llena } from '../fuentes/real/imagen.ts'

/** Hay cámara de verdad: las vistas no dibujan una de ejemplo. */
export const CAMARA = true
const ANCHO = 1600, ALTO = 1200
type ConLuz = MediaTrackCapabilities & { torch?: boolean }
export interface CamaraV {
  video: RefObject<HTMLVideoElement | null>
  /** `archivo`: no se pudo abrir y se elige una foto. */
  estado: 'abriendo' | 'lista' | 'archivo'
  linterna: boolean
  luz: (si: boolean) => void
  /** Lo que se ve ahora, ya recortado. Nulo si aún no hay imagen. */
  toma: () => Promise<string | null>
  /** Una foto elegida, con el mismo recorte. Nulo si no es una imagen. */
  deArchivo: (f: File) => Promise<string | null>
}
const recorta = async (i: CanvasImageSource, w: number, h: number) => { const c = document.createElement('canvas'); c.width = ANCHO; c.height = ALTO; llena(c.getContext('2d')!, i, w, h); return enUrl(c) }
const abre = () => navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } })

/** Una foto elegida, con el mismo recorte. Nulo si no es una imagen. */
export async function deArchivo(f: File): Promise<string | null> { try { const i = await createImageBitmap(f, { imageOrientation: 'from-image' }), r = await recorta(i, i.width, i.height); i.close(); return r } catch { return null } }

export function useCamara(): CamaraV {
  const video = useRef<HTMLVideoElement>(null), pista = useRef<MediaStreamTrack | null>(null), [estado, poner] = useState<CamaraV['estado']>('abriendo'), [linterna, hay] = useState(false)
  useEffect(() => {
    let vale = true, flujo: MediaStream | null = null; const suelta = () => { flujo?.getTracks().forEach((t) => t.stop()); flujo = null; pista.current = null }
    const va = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return poner('archivo')
      try {
        const f = await abre(); if (!vale) return f.getTracks().forEach((t) => t.stop())
        flujo = f; pista.current = f.getVideoTracks()[0] ?? null; hay(!!(pista.current?.getCapabilities?.() as ConLuz | undefined)?.torch)
        const v = video.current; if (v) { v.srcObject = f; await v.play().catch(() => {}) } if (vale) poner('lista')
      } catch { if (vale) poner('archivo') }
    }
    void va()
    // Al bloquear la tableta el sistema corta la cámara: al volver se abre otra vez.
    const vuelve = () => { if (!document.hidden && pista.current?.readyState === 'ended') { suelta(); void va() } }; document.addEventListener('visibilitychange', vuelve)
    return () => { vale = false; document.removeEventListener('visibilitychange', vuelve); suelta() }
  }, [])
  const luz = useCallback((si: boolean) => { void pista.current?.applyConstraints({ advanced: [{ torch: si } as MediaTrackConstraintSet] }).catch(() => {}) }, [])
  const toma = useCallback(async () => { const v = video.current; return v?.videoWidth ? recorta(v, v.videoWidth, v.videoHeight).catch(() => null) : null }, [])
  return { video, estado, linterna, luz, toma, deArchivo }
}

interface Detector { detect: (v: HTMLVideoElement | ImageBitmap) => Promise<{ rawValue: string }[]> }
type Clase = (new () => Detector) | undefined
const nativo = () => (globalThis as { BarcodeDetector?: Clase }).BarcodeDetector
/** Lector de QR para los aparatos que no traen el suyo (iPhone, Firefox). Solo lee QR, y se baja cuando hace falta. */
const lectorQr = async () => (await import('qr/decode.js')).BarcodeDetector as unknown as NonNullable<Clase>
/** El código QR que sale en una foto. Nulo si no se ve ninguno. */
export async function qrDeFoto(f: File): Promise<string | null> {
  let i: ImageBitmap | null = null
  try {
    i = await createImageBitmap(f, { imageOrientation: 'from-image' })
    const lee = async (D: NonNullable<Clase>) => (await new D().detect(i!).catch(() => []))[0]?.rawValue.trim() || null
    const N = nativo(); return (N ? await lee(N) : null) ?? (await lee(await lectorQr()))
  } catch { return null } finally { i?.close() }
}
/**
 * Lee un código de barras o QR con la cámara. `no`: este aparato no sabe leerlos y la serie se escribe.
 * `soloQr`: si solo interesa un QR, se lee también donde el navegador no trae lector.
 */
export function useEscaner(hecho: (serie: string) => void, largo = 60, soloQr = false): { video: RefObject<HTMLVideoElement | null>; estado: 'abriendo' | 'busca' | 'leida' | 'no' } {
  const [D, ponD] = useState<Clase>(() => nativo()), [sin, ponSin] = useState(!D && !soloQr), c = useCamara(), [leida, poner] = useState(false), vivo = useRef(hecho); vivo.current = hecho
  useEffect(() => { if (D || !soloQr) return; let vale = true; lectorQr().then((q) => { if (vale) ponD(() => q) }, () => { if (vale) ponSin(true) }); return () => { vale = false } }, [D, soloQr])
  useEffect(() => {
    if (!D || c.estado !== 'lista' || leida) return
    let vale = true, t: ReturnType<typeof setTimeout> | undefined, d: Detector; try { d = new D() } catch { return }
    const mira = async () => { const v = c.video.current, L = v ? await d.detect(v).catch(() => []) : []; if (!vale) return; const s = L[0]?.rawValue.trim(); if (s) { poner(true); setTimeout(() => vivo.current(s.slice(0, largo)), 500) } else t = setTimeout(() => void mira(), 200) }
    void mira(); return () => { vale = false; clearTimeout(t) }
  }, [D, c.estado, leida]) // eslint-disable-line
  return { video: c.video, estado: sin || c.estado === 'archivo' ? 'no' : leida ? 'leida' : c.estado === 'lista' && D ? 'busca' : 'abriendo' }
}
