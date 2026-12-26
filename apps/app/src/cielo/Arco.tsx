import { useEffect, useMemo, useRef, useState } from 'react'
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated'
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg'
import { scheduleOnRN } from 'react-native-worklets'
import { mov, useTema } from '@/tema/Tema'
import { useMinutoVisto, useReloj } from '@/reloj/Reloj'
import { Texto } from '@/ui/base'
import { alturaEn } from '@/reloj/sol'
import type { Curvas } from './serie'
import { caminoSol } from './serie'
import type { Astros } from './tipos'

/** El día completo son 24 h; en pantalla caben 15. El sol cruza la pantalla de lado a lado en un día y la curva pasa detrás, más despacio. */
const DIA = 1440, VENTANA = 900
export interface Marco { x: number; ancho: number; base: number; alto: number }

export function usePuntosAstro(m: Marco, curvas: Curvas) {
  const { jornada, lugar } = useReloj()
  return useMemo(() => {
    const camino = caminoSol(jornada, lugar), noche = DIA - jornada.pone + jornada.sale
    const paso = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
    const ySol: number[] = [], yLuna: number[] = [], sol: number[] = [], luna: number[] = []
    for (let i = 0; i < 289; i++) {
      const h = alturaEn(jornada, i * 5, lugar), pv = curvas.pv[i], soc = curvas.soc[i]
      const libre = Math.max(0, camino[i]!) * 0.82
      // Sin lectura, el sol sigue su camino; al borde de los datos se pasa de uno a otro sin salto.
      const cerca = curvas.ultimo >= 0 ? paso(curvas.ultimo + 8, curvas.ultimo, i) : 0
      const ult = curvas.ultimo >= 0 ? (curvas.pv[curvas.ultimo] ?? 0) / curvas.tope : 0
      const f = pv != null ? Math.max(0, pv) / curvas.tope : ult * cerca + libre * (1 - cerca)
      ySol.push(m.base - f * m.alto + (h < 0 ? Math.min(26, -h * 7) : 0))
      const n = ((i * 5 >= jornada.pone ? i * 5 - jornada.pone : i * 5 + DIA - jornada.pone) / noche)
      yLuna.push(m.base - m.alto * (soc != null ? (soc / 100) * 0.92 : 0.45 + 0.3 * Math.sin(Math.PI * Math.min(1, Math.max(0, n)))))
      sol.push(paso(-5.5, -0.5, h)); luna.push(paso(-5, -8.5, h))
    }
    return { ySol, yLuna, sol, luna }
  }, [jornada, lugar, curvas, m.base, m.alto])
}

/** Mantiene al día la posición del sol y la luna para el cielo y el mando. */
export function useAstros(m: Marco, curvas: Curvas): SharedValue<Astros> {
  const { vista } = useReloj()
  const p = usePuntosAstro(m, curvas)
  const astros = useSharedValue<Astros>({ x: 0, ySol: 0, yLuna: 0, sol: 0, luna: 0 })
  useAnimatedReaction(() => vista.value, (v) => {
    const i = Math.min(287, Math.max(0, Math.floor(v / 5))), k = Math.min(1, Math.max(0, v / 5 - i))
    const de = (a: number[]) => a[i]! + (a[i + 1]! - a[i]!) * k
    astros.value = { x: m.x + (v / DIA) * m.ancho, ySol: de(p.ySol), yLuna: de(p.yLuna), sol: de(p.sol), luna: de(p.luna) }
  }, [p, m.x, m.ancho])
  return astros
}

/** La curva del día, detrás de la casa: de día lo que producen los paneles, de noche la carga de la batería. */
export function ArcoCurva({ marco: m, curvas, astros }: { marco: Marco; curvas: Curvas; astros: SharedValue<Astros> }) {
  const t = useTema()
  const { vista, jornada } = useReloj()
  const W = (m.ancho * DIA) / VENTANA, H = m.alto + 4
  const { linea, area, bateria } = useMemo(() => {
    const x = (i: number) => ((i / 288) * W).toFixed(1), y = (f: number) => (H - 2 - f * m.alto).toFixed(1)
    let linea = '', area = '', bateria = '', abierto = -1, ant = false
    const cerrar = (i: number) => { if (abierto >= 0) area += `L${x(i)} ${H - 2}L${x(abierto)} ${H - 2}Z`; abierto = -1 }
    curvas.pv.forEach((v, i) => {
      const min = i * 5, dentro = v != null && min >= jornada.sale - 10 && min <= jornada.pone + 10
      if (!dentro) return cerrar(i - 1)
      const p = `${x(i)} ${y(Math.max(0, v) / curvas.tope)}`
      if (abierto < 0) { abierto = i; linea += `M${p}`; area += `M${p}` } else { linea += `L${p}`; area += `L${p}` }
    })
    cerrar(Math.max(0, curvas.ultimo))
    curvas.soc.forEach((s, i) => {
      const min = i * 5, de = s != null && (min < jornada.sale - 20 || min > jornada.pone + 20)
      if (de) bateria += `${ant ? 'L' : 'M'}${x(i)} ${y((s / 100) * 0.92)}`
      ant = de
    })
    return { linea, area, bateria }
  }, [curvas, jornada, W, H, m.alto])

  const antes = useAnimatedStyle(() => ({ transform: [{ translateX: (vista.value / DIA - 1) * m.ancho }] }))
  const antesDentro = useAnimatedStyle(() => ({ transform: [{ translateX: -(vista.value / DIA - 1) * m.ancho - ((vista.value * (DIA - VENTANA)) / DIA / VENTANA) * m.ancho }] }))
  const luego = useAnimatedStyle(() => ({ transform: [{ translateX: (vista.value / DIA) * m.ancho }] }))
  const luegoDentro = useAnimatedStyle(() => ({ transform: [{ translateX: -(vista.value / DIA) * m.ancho - ((vista.value * (DIA - VENTANA)) / DIA / VENTANA) * m.ancho }] }))

  // La línea de la batería es de la noche: aparece con la luna.
  const lunar = useAnimatedStyle(() => ({ opacity: astros.value.luna }))
  const dibujo = (id: string) => (<>
    <Svg width={W} height={H}>
      <Defs><LinearGradient id={id} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={t.luz} stopOpacity={0.62} /><Stop offset="0.55" stopColor={t.luz} stopOpacity={0.24} /><Stop offset="1" stopColor={t.luz} stopOpacity={0.02} /></LinearGradient></Defs>
      <Path d={area} fill={`url(#${id})`} />
      <Path d={linea} fill="none" stroke={t.produccion} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
    <Animated.View style={[StyleSheet.absoluteFill, lunar]}><Svg width={W} height={H}><Path d={bateria} fill="none" stroke={t.bateria} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /></Svg></Animated.View>
  </>)
  const orilla = (Platform.OS === 'web' ? { maskImage: 'linear-gradient(90deg,transparent,#000 9%,#000 91%,transparent)' } : {}) as ViewStyle
  const hoja: ViewStyle = { position: 'absolute', left: 0, top: 0, width: m.ancho, height: H, overflow: 'hidden' }
  return (
    <View pointerEvents="none" aria-hidden style={[{ position: 'absolute', left: m.x, top: m.base - m.alto - 2, width: m.ancho, height: H, overflow: 'hidden' }, orilla]}>
      <Animated.View style={[hoja, antes]}><Animated.View style={antesDentro}>{dibujo('antes')}</Animated.View></Animated.View>
      <Animated.View style={[hoja, { opacity: 0.32 }, luego]}><Animated.View style={luegoDentro}>{dibujo('luego')}</Animated.View></Animated.View>
    </View>
  )
}

const PUNTOS = Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * 2 * Math.PI; return [40 + 27 * Math.cos(a), 40 + 27 * Math.sin(a)] as const })

/**
 * El mando del día. Se arrastra desde cualquier parte del cielo; al soltar vuelve al presente.
 * Teclado: flechas 15 min, Re Pág y Av Pág 1 h, Inicio, Fin o Esc para volver.
 */
export function ArcoMando({ marco: m, astros, alto, texto, etiqueta, valor, pista }: { marco: Marco; astros: SharedValue<Astros>; /** Zona que responde al dedo. */ alto: { desde: number; hasta: number }; texto: string; etiqueta: string; /** Lo que marca el sol o la luna mientras se arrastra. */ valor?: string; pista?: string }) {
  const t = useTema()
  const { vista, minuto, explorar, soltar, explorando } = useReloj()
  const quieto = useReducedMotion()
  const inicio = useSharedValue(0), corona = useSharedValue(0)
  const [foco, setFoco] = useState(false)
  useEffect(() => { corona.value = withTiming(explorando || foco ? 1 : 0, { duration: quieto ? 0 : mov.breve }) }, [explorando, foco, quieto, corona])

  // El rótulo va encima, donde el dedo no lo tapa, y se arrima al llegar a las orillas.
  const donde = useMinutoVisto(15) / DIA, lado = donde > 0.76 ? 'right' : donde < 0.24 ? 'left' : 'center'
  const rotulo = [est.rotulo, { textAlign: lado, left: lado === 'left' ? 16 : lado === 'right' ? -126 : -55 } as const]
  const tope = useRef(minuto); tope.current = minuto
  const pan = useMemo(() => Gesture.Pan().activeOffsetX([-3, 3]).failOffsetY([-14, 14])
    .onStart(() => { inicio.value = vista.value; scheduleOnRN(explorar, vista.value) })
    .onUpdate((g) => { scheduleOnRN(explorar, inicio.value + (g.translationX / m.ancho) * DIA) })
    .onFinalize((_, bien) => { if (bien) scheduleOnRN(soltar) }), [m.ancho, explorar, soltar, vista, inicio])

  const lugar = useAnimatedStyle(() => { const a = astros.value; return { transform: [{ translateX: a.x - m.x - 40 }, { translateY: (a.luna > a.sol ? a.yLuna : a.ySol) - alto.desde - 40 }] } })
  const rayos = useAnimatedStyle(() => ({ opacity: corona.value, transform: [{ scale: 0.72 + 0.28 * corona.value }, { rotate: `${(vista.value / DIA) * 180}deg` }] }))

  const teclas = (ev: { key: string; shiftKey: boolean; preventDefault: () => void }) => {
    const d = ({ ArrowLeft: -15, ArrowDown: -15, ArrowRight: 15, ArrowUp: 15, PageDown: -60, PageUp: 60 } as Record<string, number>)[ev.key]
    if (d !== undefined) { ev.preventDefault(); const n = vista.value + d; if (n >= tope.current) soltar(); else explorar(n) }
    else if (ev.key === 'Home') { ev.preventDefault(); explorar(0) }
    else if (ev.key === 'End' || ev.key === 'Escape') { ev.preventDefault(); soltar() }
  }
  const web = Platform.OS === 'web' ? { tabIndex: 0, onKeyDown: teclas, onFocus: () => setFoco(true), onBlur: () => { setFoco(false); if (explorando) soltar() } } : {}
  return (
    <GestureDetector gesture={pan} touchAction="pan-y" userSelect="none">
      <View collapsable={false} style={[{ position: 'absolute', left: m.x, top: alto.desde, width: m.ancho, height: alto.hasta - alto.desde }, Platform.OS === 'web' && ({ cursor: explorando ? 'grabbing' : 'grab' } as unknown as ViewStyle)]}>
        <Animated.View style={[est.astro, lugar]}>
          <View {...(web as object)} role="slider" aria-label={etiqueta} aria-valuemin={0} aria-valuemax={Math.round(minuto)} aria-valuenow={Math.round(vista.value)} aria-valuetext={texto}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={(a) => explorar(vista.value + (a.nativeEvent.actionName === 'increment' ? 30 : -30))}
            style={{ width: 48, height: 48, margin: 16, borderRadius: 24 }} />
          {pista && !explorando ? <Texto tipo="nota" color="tinta2" style={[rotulo, donde > 0.7 && { bottom: undefined, top: 66 }]}>{pista}</Texto> : null}
          {explorando && valor ? <Texto tipo="titulo" tabular aria-hidden style={rotulo}>{valor}</Texto> : null}
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, rayos]}>
            <Svg width={80} height={80}>{PUNTOS.map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={2.7} fill={t.luz} />)}</Svg>
          </Animated.View>
        </Animated.View>
      </View>
    </GestureDetector>
  )
}
const est = StyleSheet.create({
  astro: { position: 'absolute', left: 0, top: 0, width: 80, height: 80 },
  rotulo: { position: 'absolute', bottom: 72, width: 190, pointerEvents: 'none' },
})
