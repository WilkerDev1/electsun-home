import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react'
import { AppState } from 'react-native'
import { Easing, useAnimatedReaction, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { faseDe, type Fase } from '@electsun/tokens'
import { TemaRaiz, mov } from '@/tema/Tema'
import { horaFijada } from '@/datos/demo/escenario'
import { alturaEn, diaLocal, jornadaDe, minutoLocal, SANTO_DOMINGO, type Jornada, type Lugar } from './sol'

export type Modo = 'auto' | 'dia' | 'noche'
export interface Reloj {
  lugar: Lugar
  jornada: Jornada
  /** Minuto local de ahora. Cambia cada medio minuto. */
  minuto: number
  /** El minuto que se está mirando: el presente, o el que marque el dedo al arrastrar el sol. */
  vista: SharedValue<number>
  /** El minuto que ilumina tema, cielo y casa. Igual a `vista` salvo que el usuario fije día o noche. */
  luz: SharedValue<number>
  explorando: boolean
  modo: Modo
  fase: Fase
  ahora: () => number
  ponerModo: (m: Modo) => void
  /** Un único reloj: el del sistema que se está viendo. */
  ponerLugar: (l: Lugar) => void
  explorar: (minuto: number) => void
  soltar: () => void
}
const Ctx = createContext<Reloj | null>(null)
/** Para dar otro reloj a las mismas piezas: la consola del emulador pone el de la planta. */
export { Ctx as CtxReloj }
export const useReloj = () => useContext(Ctx)!

const GUARDADO = 'electsun.tema'
/** En la demostración se puede fijar la hora (`?hora=18:20`); corre desde ahí. */
const arranque = Date.now()
function instanteDe(lugar: Lugar) {
  const real = Date.now(), f = horaFijada()
  if (f === null) return real
  return jornadaDe(diaLocal(arranque, lugar.zonaHoraria), lugar).inicio + f * 60_000 + (real - arranque)
}
const curva = Easing.bezier(...(mov.curvaRegreso as [number, number, number, number]))

export function RelojSolar({ children }: PropsWithChildren) {
  const [lugar, setLugar] = useState(SANTO_DOMINGO)
  const [modo, setModo] = useState<Modo>('auto')
  const [explorando, setExplorando] = useState(false)
  const quieto = useReducedMotion()
  const ahora = useCallback(() => instanteDe(lugar), [lugar])
  const [ms, setMs] = useState(ahora)

  const dia = diaLocal(ms, lugar.zonaHoraria)
  const jornada = useMemo(() => jornadaDe(dia, lugar), [dia, lugar])
  const minuto = minutoLocal(ms, lugar.zonaHoraria)
  const fijo = modo === 'dia' ? (jornada.sale + jornada.pone) / 2 : modo === 'noche' ? 22 * 60 : null

  const vista = useSharedValue(minuto)
  const luz = useSharedValue(minuto)
  const estado = useRef({ minuto, fijo, explorando })
  estado.current = { minuto, fijo, explorando }

  useEffect(() => { void AsyncStorage.getItem(GUARDADO).then((m) => { if (m === 'dia' || m === 'noche') setModo(m) }).catch(() => {}) }, [])
  useEffect(() => {
    const mirar = () => setMs(ahora())
    mirar()
    const t = setInterval(mirar, 30_000)
    const s = AppState.addEventListener('change', (a) => { if (a === 'active') mirar() })
    return () => { clearInterval(t); s.remove() }
  }, [ahora])

  const primera = useRef(true)
  useEffect(() => {
    if (estado.current.explorando) return
    // El paso normal del tiempo no se anima: medio minuto no se nota y animarlo gastaría cuadros.
    const d = primera.current || quieto || Math.abs((fijo ?? minuto) - luz.value) < 2 ? 0 : mov.fase
    primera.current = false
    vista.value = withTiming(minuto, { duration: d, easing: curva })
    luz.value = withTiming(fijo ?? minuto, { duration: d, easing: curva })
  }, [minuto, fijo, quieto, vista, luz])

  const explorar = useCallback((m: number) => {
    setExplorando(true)
    const x = Math.min(estado.current.minuto, Math.max(0, m))
    vista.value = x
    if (estado.current.fijo === null) luz.value = x
  }, [vista, luz])
  const soltar = useCallback(() => {
    setExplorando(false)
    const { minuto: m, fijo: f } = estado.current
    const o = { duration: quieto ? 0 : mov.regreso, easing: curva }
    vista.value = withTiming(m, o)
    luz.value = withTiming(f ?? m, o)
  }, [vista, luz, quieto])

  // Al recorrer el día la tinta cambia deprisa, para no quedarse atrás del cielo.
  useEffect(() => { if (typeof document !== 'undefined') document.documentElement.toggleAttribute('data-arrastre', explorando) }, [explorando])

  // La fase del tema sale del mismo minuto que ilumina la casa.
  const faseEn = useMemo(() => Array.from({ length: 289 }, (_, i) => faseDe(alturaEn(jornada, i * 5, lugar))), [jornada, lugar])
  const [fase, setFase] = useState<Fase>(() => faseDe(alturaEn(jornada, fijo ?? minuto, lugar)))
  useAnimatedReaction(
    () => faseEn[Math.min(288, Math.max(0, Math.round(luz.value / 5)))]!,
    (f, previa) => { if (f !== previa) scheduleOnRN(setFase, f) },
    [faseEn],
  )

  const ponerModo = useCallback((m: Modo) => { setModo(m); void AsyncStorage.setItem(GUARDADO, m).catch(() => {}) }, [])
  const ponerLugar = useCallback((l: Lugar) => setLugar((a) => (a.latitud === l.latitud && a.longitud === l.longitud && a.zonaHoraria === l.zonaHoraria ? a : l)), [])

  const valor = useMemo<Reloj>(() => ({ lugar, jornada, minuto, vista, luz, explorando, modo, fase, ahora, ponerModo, ponerLugar, explorar, soltar }),
    [lugar, jornada, minuto, vista, luz, explorando, modo, fase, ahora, ponerModo, ponerLugar, explorar, soltar])
  return <Ctx value={valor}><TemaRaiz fase={fase}>{children}</TemaRaiz></Ctx>
}

/** El minuto que se está mirando, redondeado, para cifras y textos. No vuelve a pintar más que al cambiar de tramo. */
export function useMinutoVisto(paso = 5): number {
  const { vista, minuto } = useReloj()
  const [m, setM] = useState(() => Math.floor(minuto / paso) * paso)
  useAnimatedReaction(() => Math.floor(vista.value / paso) * paso, (n, a) => { if (n !== a) scheduleOnRN(setM, n) }, [paso])
  return m
}
