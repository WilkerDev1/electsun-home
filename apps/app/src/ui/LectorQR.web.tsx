import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator } from 'react-native'
import { Boton } from './base'
import { MarcoQR, type LectorProps } from './lectorComun'

type Detector = { detect: (o: CanvasImageSource) => Promise<{ rawValue: string }[]> }
/** El del navegador si lo hay; si no, jsQR, que se baja solo al abrir la cámara. */
async function lector(): Promise<(o: CanvasImageSource, w: number, h: number) => Promise<string | null>> {
  const B = (globalThis as { BarcodeDetector?: { new (o: object): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector
  if (B && (await B.getSupportedFormats?.().catch((): string[] => []))?.includes('qr_code')) { const d = new B({ formats: ['qr_code'] }); return async (o) => (await d.detect(o).catch(() => []))[0]?.rawValue ?? null }
  const jsQR = (await import('jsqr')).default, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true })!
  return async (o, w, h) => { const k = Math.min(1, 640 / Math.max(w, h)); c.width = w * k; c.height = h * k; x.drawImage(o, 0, 0, c.width, c.height); return jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data ?? null }
}

/**
 * Cámara en el navegador. Solo existe en una dirección segura (https o localhost); fuera de ahí se ofrece
 * tomar una foto del código, que siempre se puede.
 */
export function LectorQR({ alLeer }: LectorProps) {
  const video = useRef<HTMLVideoElement>(null), archivo = useRef<HTMLInputElement>(null), leer = useRef(alLeer); leer.current = alLeer
  const directa = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
  const [modo, setModo] = useState<'espera' | 'abriendo' | 'viendo' | 'negada'>('espera'), [nota, setNota] = useState<string | null>(null), [luz, setLuz] = useState<boolean | null>(null), pista = useRef<MediaStreamTrack>(undefined)

  useEffect(() => {
    if (modo !== 'abriendo') return
    let vivo = true, reloj: ReturnType<typeof setTimeout>, flujo: MediaStream | undefined
    void (async () => {
      try {
        const [f, q] = await Promise.all([navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } }), lector()])
        flujo = f
        if (!vivo) return f.getTracks().forEach((t) => t.stop())
        const v = video.current!; v.srcObject = f; await v.play(); setModo('viendo')
        pista.current = f.getVideoTracks()[0]; if ((pista.current?.getCapabilities?.() as { torch?: boolean })?.torch) setLuz(false)
        const mirar = async () => { if (!vivo) return; const s = v.videoWidth ? await q(v, v.videoWidth, v.videoHeight) : null; if (vivo && !(s && leer.current(s))) reloj = setTimeout(() => void mirar(), 180) }
        void mirar()
      } catch { if (vivo) setModo('negada') }
    })()
    parar.current = () => { vivo = false; clearTimeout(reloj); flujo?.getTracks().forEach((t) => t.stop()) }
    // Se cierra al salir de la pantalla, no al pasar de «abriendo» a «viendo».
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo])
  const parar = useRef<() => void>(undefined)
  useEffect(() => () => parar.current?.(), [])

  const deFoto = async (f: File | undefined) => {
    if (!f) return
    const b = await createImageBitmap(f), s = await (await lector())(b, b.width, b.height)
    setNota(s && leer.current(s) ? null : 'No se ve un código en la foto. Acércate y prueba otra vez.')
  }
  const viendo = modo === 'viendo' || modo === 'abriendo'
  return (
    <MarcoQR luz={!!luz} alLuz={luz === null ? undefined : () => { void pista.current?.applyConstraints({ advanced: [{ torch: !luz } as MediaTrackConstraintSet] }); setLuz(!luz) }}
      mensaje={viendo ? undefined : nota ?? (modo === 'negada' ? 'No pudimos abrir la cámara. Toma una foto del código o escríbelo.' : directa ? 'Apunta al código que trae la caja o el equipo.' : 'Toma una foto del código que trae la caja o el equipo.')}>
      {viendo ? <video ref={video} muted playsInline aria-label="Cámara" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
      {modo === 'abriendo' ? <ActivityIndicator color="#FFFFFF" /> : null}
      {viendo ? null : directa && modo !== 'negada' ? <Boton icono="camara" onPress={() => setModo('abriendo')}>Abrir la cámara</Boton> : <Boton icono="camara" onPress={() => archivo.current?.click()}>Tomar una foto</Boton>}
      <input ref={archivo} type="file" accept="image/*" capture="environment" hidden onChange={(ev) => { void deFoto(ev.target.files?.[0]); ev.target.value = '' }} />
    </MarcoQR>
  )
}
