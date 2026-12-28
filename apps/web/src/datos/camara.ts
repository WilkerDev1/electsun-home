/**
 * La cámara del aparato. En la web, la del navegador; si no deja (sin https, sin permiso o sin cámara), el selector de archivos, que en el teléfono abre la suya.
 * Todas las fotos salen con la misma proporción, 4:3: lo que se marca encima cae siempre en el mismo punto.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { enUrl, llena } from '../fuentes/real/imagen.ts'
import { camara, esApp } from '../nativo/puente.ts'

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

/** `activa`: falso si no hay para qué abrirla. */
export function useCamara(activa = true): CamaraV {
  const video = useRef<HTMLVideoElement>(null), pista = useRef<MediaStreamTrack | null>(null), [estado, poner] = useState<CamaraV['estado']>('abriendo'), [linterna, hay] = useState(false)
  useEffect(() => {
    if (!activa) return
    // `dormida`: se soltó al dejar de verse y hay que abrirla al volver. `fallo`: no se pudo abrir.
    let vale = true, abriendo = false, dormida = false, fallo = false, flujo: MediaStream | null = null; const suelta = () => { flujo?.getTracks().forEach((t) => t.stop()); flujo = null; pista.current = null }
    const va = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return poner('archivo')
      if (abriendo) return
      abriendo = true; fallo = false; poner('abriendo')
      try {
        const f = await abre(); if (!vale) return f.getTracks().forEach((t) => t.stop())
        // En la app, sin verse no se usa la cámara: el punto verde de Android se apaga.
        if (esApp && document.hidden) { dormida = true; return f.getTracks().forEach((t) => t.stop()) }
        flujo = f; pista.current = f.getVideoTracks()[0] ?? null; hay(!!(pista.current?.getCapabilities?.() as ConLuz | undefined)?.torch)
        const v = video.current; if (v) { v.srcObject = f; await v.play().catch(() => {}) } if (vale) poner('lista')
      } catch { if (vale) { fallo = true; poner('archivo') } } finally { abriendo = false }
    }
    void va()
    // Al bloquear la tableta el sistema corta la cámara: al volver se abre otra vez.
    const cambia = () => {
      if (document.hidden) { if (esApp && flujo) { suelta(); dormida = true; poner('abriendo') } return }
      if (dormida || pista.current?.readyState === 'ended') { dormida = false; suelta(); void va() }
      // Se vuelve de dar el permiso en los ajustes: se prueba sola. Solo si ya está dado, para no preguntar otra vez.
      else if (esApp && fallo) void camara.estado().then((e) => { if (vale && e === 'dado') void va() })
    }; document.addEventListener('visibilitychange', cambia)
    return () => { vale = false; document.removeEventListener('visibilitychange', cambia); suelta() }
  }, [activa])
  const luz = useCallback((si: boolean) => { void pista.current?.applyConstraints({ advanced: [{ torch: si } as MediaTrackConstraintSet] }).catch(() => {}) }, [])
  const toma = useCallback(async () => { const v = video.current; return v?.videoWidth ? recorta(v, v.videoWidth, v.videoHeight).catch(() => null) : null }, [])
  return { video, estado, linterna, luz, toma, deArchivo }
}

interface Detector { detect: (v: HTMLVideoElement | ImageBitmap | ImageData) => Promise<{ rawValue: string }[]> }
type Clase = (new () => Detector) | undefined
const nativo = () => (globalThis as { BarcodeDetector?: Clase }).BarcodeDetector
/** Lector de QR para los aparatos que no traen el suyo (iPhone, Firefox). Solo lee QR, y se baja cuando hace falta. */
const lectorQr = async () => (await import('qr/decode.js')).BarcodeDetector as unknown as NonNullable<Clase>
/*
 * En la app, los QR los lee siempre el lector propio. El de Android (`BarcodeDetector`) depende de Google Play Services, que
 * baja su lector la primera vez: en un techo sin señal, o en un teléfono sin él, no lee nada y no avisa.
 */
/** Lo más ancho que se le da al lector propio: más tarda mucho y no lee más lejos. */
const LADO = 960
/** Un trozo de la imagen, encogido hasta `tope` si es más grande. */
function trozo(c: HTMLCanvasElement, de: CanvasImageSource, x: number, y: number, w: number, h: number, tope: number): ImageData {
  const k = Math.min(1, tope / Math.max(w, h)); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k))
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(de, x, y, w, h, 0, 0, c.width, c.height); return g.getImageData(0, 0, c.width, c.height)
}
/**
 * El lector propio sobre el vídeo, por turnos: el centro sin encoger (es a donde se apunta: lee igual de lejos que el cuadro
 * entero, con un tercio de los puntos) y el cuadro entero en pequeño, para un código grande o a un lado.
 */
function porTurnos(qr: Detector): Detector {
  const c = document.createElement('canvas'); let n = 0
  return { detect: (v) => {
    const { videoWidth: w, videoHeight: h } = v as HTMLVideoElement; if (!w || !h) return Promise.resolve([])
    const l = Math.min(w, h, LADO)
    return qr.detect(n++ % 2 ? trozo(c, v as HTMLVideoElement, 0, 0, w, h, LADO) : trozo(c, v as HTMLVideoElement, (w - l) / 2, (h - l) / 2, l, l, LADO))
  } }
}
/** El código QR que sale en una foto. Nulo si no se ve ninguno. */
export async function qrDeFoto(f: File): Promise<string | null> {
  let i: ImageBitmap | null = null
  try {
    i = await createImageBitmap(f, { imageOrientation: 'from-image' })
    const lee = async (D: NonNullable<Clase>, q: ImageBitmap | ImageData = i!) => (await new D().detect(q).catch(() => []))[0]?.rawValue.trim() || null
    if (esApp) {
      // Una foto de 12 megapíxeles ahogaría al lector: se encoge, y si no sale, más.
      const c = document.createElement('canvas'), Q = await lectorQr()
      return (await lee(Q, trozo(c, i, 0, 0, i.width, i.height, 1600))) ?? (await lee(Q, trozo(c, i, 0, 0, i.width, i.height, LADO)))
    }
    const N = nativo(); return (N ? await lee(N) : null) ?? (await lee(await lectorQr()))
  } catch { return null } finally { i?.close() }
}
/** Primero el de Android, que lee las barras; si no ve nada (o no tiene con qué), el propio. */
const losDos = (a: Detector, b: Detector): Detector => ({ detect: async (v) => { const L = await a.detect(v).catch(() => []); return L.length ? L : b.detect(v) } })
/**
 * Lee un código de barras o QR con la cámara. `no`: este aparato no sabe leerlos y la serie se escribe.
 * `soloQr`: si solo interesa un QR, se lee también donde el navegador no trae lector.
 */
export function useEscaner(hecho: (serie: string) => void, largo = 60, soloQr = false): { video: RefObject<HTMLVideoElement | null>; estado: 'abriendo' | 'busca' | 'leida' | 'no' } {
  // En el navegador, el suyo si lo trae. En la app, para un QR el propio; para una serie, el de Android (barras) y el propio (QR).
  const [D, ponD] = useState<(() => Detector) | undefined>(() => { const N = esApp ? undefined : nativo(); return N && (() => new N()) }), [sin, ponSin] = useState(!soloQr && !nativo()), c = useCamara(!(esApp && sin)), [leida, poner] = useState(false), vivo = useRef(hecho); vivo.current = hecho
  useEffect(() => {
    if (D || sin) return; let vale = true
    lectorQr().then((Q) => { if (!vale) return; const N = nativo(); ponD(() => () => (!esApp ? new Q() : soloQr || !N ? porTurnos(new Q()) : losDos(new N(), porTurnos(new Q())))) }, () => { if (vale) ponSin(true) })
    return () => { vale = false }
  }, [D, sin, soloQr])
  useEffect(() => {
    if (!D || c.estado !== 'lista' || leida) return
    let vale = true, t: ReturnType<typeof setTimeout> | undefined, d: Detector; try { d = D() } catch { return }
    const mira = async () => { const v = c.video.current, L = v ? await d.detect(v).catch(() => []) : []; if (!vale) return; const s = L[0]?.rawValue.trim(); if (s) { poner(true); setTimeout(() => vivo.current(s.slice(0, largo)), 500) } else t = setTimeout(() => void mira(), 200) }
    void mira(); return () => { vale = false; clearTimeout(t) }
  }, [D, c.estado, leida]) // eslint-disable-line
  return { video: c.video, estado: sin || c.estado === 'archivo' ? 'no' : leida ? 'leida' : c.estado === 'lista' && D ? 'busca' : 'abriendo' }
}
