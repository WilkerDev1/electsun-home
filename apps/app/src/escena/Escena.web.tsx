import { useEffect, useRef, useState } from 'react'
import { useAnimatedReaction, useReducedMotion } from 'react-native-reanimated'
import { Image } from 'react-native'
import { useReloj } from '@/reloj/Reloj'
import { fraccionDia } from '@/reloj/sol'
import { EscenaFija } from './EscenaFija'
import { abrirLienzo, type Estado, type Lienzo } from './lienzo'
import { EDIFICIOS } from './catalogo'
import { nocturnidad } from './luz'
import { LEJOS } from './paquete'
import { coloresFlujo, type EscenaProps } from './tipos'

/** Metro da la dirección o un objeto con ella, según cómo se exporte. */
const fuenteDe = (r: unknown) => (typeof r === 'string' ? r : typeof r === 'number' ? Image.resolveAssetSource(r)?.uri : (r as { uri: string }).uri)

/** La casa: capas de luz sumadas según la hora, energía por los cables y una paralaje mínima con el puntero. */
export function Escena(p: EscenaProps) {
  const [falla, setFalla] = useState(false)
  return falla ? <EscenaFija {...p} /> : <Visor {...p} alFallar={() => setFalla(true)} />
}

function Visor({ escena, tipo, ancho, flujos, apagada = false, resaltado = null, camara = LEJOS, nubes = 0, luces = true, etiqueta, alFallar }: EscenaProps & { alFallar: () => void }) {
  const { luz, jornada } = useReloj()
  const quieto = useReducedMotion()
  const [foto, ponerFoto] = useState(false), lona = useRef<HTMLCanvasElement>(null), lienzo = useRef<Lienzo>(null)
  const { ruta, proporcion, dia, noche } = EDIFICIOS[escena], clase = `${ruta}/${tipo}`
  // Mientras llegan las capas se ve la imagen fija más parecida a esta hora.
  const [listo, setListo] = useState(''), [previa] = useState(() => nocturnidad(fraccionDia(jornada, luz.value)) > 0.5)
  const estado: Estado = {
    tipo,
    d: fraccionDia(jornada, luz.value), nubes, luces: luces ? 1 : 0, camara, apagada: apagada ? 1 : 0, colores: coloresFlujo(flujos), resaltado, quieto,
    flujos: { paneles: flujos?.paneles ?? null, casa: flujos?.casa ?? null, bateria: tipo === 'inyeccion' ? null : flujos?.bateria ?? null, calle: tipo === 'aislado' ? null : flujos?.calle ?? null },
  }
  const ultimo = useRef(estado); ultimo.current = estado

  useEffect(() => {
    // Un canvas nuevo por edificio: el contexto anterior se libera entero.
    let vivo = true
    abrirLienzo(lona.current!, ruta, ultimo.current, () => setListo(clase), () => vivo && alFallar())
      .then((l) => { if (!vivo) return l.cerrar(); lienzo.current = l; l.poner({ ...ultimo.current, d: fraccionDia(jornada, luz.value) }) })
      .catch((err: unknown) => { console.warn('Escena sin WebGL:', err); if (vivo) alFallar() })
    return () => { vivo = false; lienzo.current?.cerrar(); lienzo.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clase])

  const { d: _, ...resto } = estado
  const clave = JSON.stringify(resto)
  useEffect(() => { const { d: _d, ...r } = ultimo.current; lienzo.current?.poner(r) }, [clave])
  useEffect(() => { lienzo.current?.medir() }, [ancho])
  useAnimatedReaction(() => luz.value, (m) => { lienzo.current?.poner({ d: fraccionDia(jornada, m) }) }, [jornada])

  useEffect(() => {
    if (quieto || !matchMedia('(hover:hover)').matches) return
    const f = (ev: PointerEvent) => lienzo.current?.mirar((ev.clientX / innerWidth - 0.5) * 0.026, (ev.clientY / innerHeight - 0.5) * 0.016)
    addEventListener('pointermove', f, { passive: true })
    return () => removeEventListener('pointermove', f)
  }, [quieto])

  return (
    <div role="img" aria-label={etiqueta} style={{ width: ancho, height: ancho / proporcion, position: 'relative' }}>
      {/* Con mala señal la imagen llega a trozos: se enseña cuando está entera. */}
      <img ref={(i) => { if (i?.complete && i.naturalWidth) ponerFoto(true) }} onLoad={() => ponerFoto(true)} fetchPriority="high" src={fuenteDe(previa ? noche : dia)} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', filter: apagada ? 'saturate(.2)' : undefined, opacity: listo === clase || !foto ? 0 : 1, transition: 'opacity .5s .15s' }} />
      <canvas key={clase} ref={lona} style={{ width: '100%', height: '100%', display: 'block', position: 'relative' }} />
    </div>
  )
}
