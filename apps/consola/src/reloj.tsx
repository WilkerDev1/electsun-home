import { useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react'
import { esOscura, faseDe, tokens, type Fase } from '@electsun/tokens'
import type { Reloj } from '@/reloj/Reloj'
import { alturaEn, diaLocal, jornadaDe, SANTO_DOMINGO } from '@/reloj/sol'
import { cancelAnimation, Easing, useAnimatedReaction, useReducedMotion, useSharedValue, withTiming } from './base/animado'
import { CtxReloj } from './base/reloj'
import type { Detalle } from './datos'

const mov = tokens.movimiento
const MIN = 60_000, NADA = () => {}
const curva = Easing.bezier(...(mov.curvaRegreso as [number, number, number, number]))
/** Mientras se arrastra el sol, la planta va detrás del dedo: tantas veces por segundo como esto permita. */
const CADA = 110

/** Cada cuánto se mueve el sol: lo justo para que avance un píxel, así una planta a velocidad normal casi no dibuja. */
export const pasoReloj = (velocidad: number, ancho = 1440) => Math.min(1000, Math.max(33, (60_000 * 1440) / (velocidad * ancho)))

/**
 * El reloj de la planta emulada, puesto donde la app tiene el suyo: el cielo, la casa y la curva del día no notan la diferencia.
 * Arrastrar el sol cambia la hora de la planta de verdad, hacia atrás y hacia delante, y al soltarlo ahí se queda.
 */
export function RelojEmulado({ detalle: d, alMover, children }: PropsWithChildren<{ detalle: Pick<Detalle, 'nombre' | 'lugar' | 'hora' | 'velocidad' | 'pausado'> | null; alMover: (iso: string) => void | Promise<void> }>) {
  const quieto = useReducedMotion()
  const { latitud, longitud, zonaHoraria } = d?.lugar ?? SANTO_DOMINGO
  const lugar = useMemo(() => ({ latitud, longitud, zonaHoraria }), [latitud, longitud, zonaHoraria])
  const primera = d ? Date.parse(d.hora) : Date.now()
  const [dia, ponerDia] = useState(() => diaLocal(primera, zonaHoraria))
  const jornada = useMemo(() => jornadaDe(dia, lugar), [dia, lugar])
  const [explorando, ponerExplorando] = useState(false)
  const inicial = (primera - jornada.inicio) / MIN
  const vista = useSharedValue(inicial), luz = useSharedValue(inicial)
  const [minuto, ponerMinuto] = useState(Math.floor(inicial))
  const ref = useRef({ base: primera, real: performance.now(), v: 1, dicho: primera, agarrado: false, hasta: 0 })

  const velocidad = d?.velocidad ?? 1, pausado = d?.pausado ?? true
  useEffect(() => {
    if (!d) return
    const r = ref.current
    if (r.agarrado) return
    r.base = Date.parse(d.hora); r.real = performance.now(); r.v = pausado ? 0 : velocidad
  }, [d, pausado, velocidad])

  useEffect(() => {
    const r = ref.current
    const poner = (ms: number, suave: boolean) => {
      const hoy = diaLocal(ms, zonaHoraria)
      if (hoy !== dia) ponerDia(hoy)
      const m = (ms - jornadaDe(hoy, lugar).inicio) / MIN
      if (suave && hoy === dia) {
        r.hasta = performance.now() + mov.fase
        for (const x of [vista, luz]) x.value = withTiming(m, { duration: mov.fase, easing: curva })
      } else if (Math.abs(m - vista.value) > (r.v > 5 ? 0.02 : 0.25)) for (const x of [vista, luz]) { cancelAnimation(x); x.value = m }
      ponerMinuto(Math.floor(m))
    }
    const paso = () => {
      const ahora = performance.now()
      if (r.agarrado || ahora < r.hasta || document.hidden) return
      const meta = r.base + (ahora - r.real) * r.v, falta = meta - r.dicho
      // Un salto (otra hora, volver a ahora) se recorre; el retraso de un envío se absorbe sin tirones.
      const salto = Math.abs(falta) > Math.max(4 * MIN, r.v * 1600)
      r.dicho = salto || r.v <= 5 ? meta : r.dicho + falta * 0.35
      poner(r.dicho, salto && !quieto)
    }
    paso()
    const t = setInterval(paso, pausado ? 1000 : pasoReloj(velocidad, innerWidth))
    return () => clearInterval(t)
  }, [d?.nombre, d?.pausado, pausado, velocidad, dia, lugar, zonaHoraria, quieto, vista, luz, jornada])

  // Un cambio con la planta en pausa se ve enseguida, sin esperar al siguiente segundo.
  const hora = d?.hora
  useEffect(() => {
    const r = ref.current
    if (!hora || r.agarrado || !pausado) return
    const ms = Date.parse(hora), m = (ms - jornada.inicio) / MIN
    if (m >= 0 && m < 1440 && Math.abs(m - vista.value) > 0.25) { r.dicho = ms; r.hasta = performance.now() + mov.fase; for (const x of [vista, luz]) x.value = withTiming(m, { duration: quieto || Math.abs(m - x.value) < 3 ? 0 : mov.fase, easing: curva }); ponerMinuto(Math.floor(m)) }
  }, [hora, pausado, jornada, quieto, vista, luz])

  // ── Arrastrar ──
  const envio = useRef<{ t?: ReturnType<typeof setTimeout>; antes: number; m: number }>({ antes: 0, m: 0 })
  const mandar = useCallback(() => { const s = envio.current; s.t = undefined; s.antes = performance.now(); return alMover(new Date(jornada.inicio + s.m * MIN).toISOString()) }, [alMover, jornada])
  const explorar = useCallback((m: number) => {
    const x = Math.min(1438, Math.max(1, m)), s = envio.current
    ref.current.agarrado = true
    ponerExplorando(true)
    for (const v of [vista, luz]) { cancelAnimation(v); v.value = x }
    ponerMinuto(Math.floor(x))
    s.m = x
    s.t ??= setTimeout(() => void mandar(), Math.max(0, CADA - (performance.now() - s.antes)))
  }, [vista, luz, mandar])
  const soltar = useCallback(() => {
    clearTimeout(envio.current.t)
    void Promise.resolve(mandar()).finally(() => {
      const r = ref.current
      r.base = r.dicho = jornada.inicio + envio.current.m * MIN; r.real = performance.now(); r.agarrado = false
      ponerExplorando(false)
    })
  }, [mandar, jornada])
  useEffect(() => { document.documentElement.toggleAttribute('data-arrastre', explorando || velocidad >= 600) }, [explorando, velocidad])

  const faseEn = useMemo(() => Array.from({ length: 289 }, (_, i) => faseDe(alturaEn(jornada, i * 5, lugar))), [jornada, lugar])
  const [fase, ponerFase] = useState<Fase>(() => faseDe(alturaEn(jornada, inicial, lugar)))
  useAnimatedReaction(() => faseEn[Math.min(288, Math.max(0, Math.round(luz.value / 5)))]!, (f, antes) => { if (f !== antes) ponerFase(f) }, [faseEn])

  useEffect(() => { document.documentElement.toggleAttribute('data-noche', esOscura(fase)) }, [fase])
  const valor = useMemo(() => ({ lugar, jornada, minuto, vista, luz, explorando, modo: 'auto', fase, ahora: () => ref.current.dicho, ponerModo: NADA, ponerLugar: NADA, explorar, soltar }) as unknown as Reloj,
    [lugar, jornada, minuto, vista, luz, explorando, fase, explorar, soltar])
  return <CtxReloj value={valor}>{children}</CtxReloj>
}
