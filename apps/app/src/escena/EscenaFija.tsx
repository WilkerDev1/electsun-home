import { Image } from 'expo-image'
import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { Easing, cancelAnimation, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import type { Api } from '@electsun/contratos'
import { useReloj } from '@/reloj/Reloj'
import { fraccionDia } from '@/reloj/sol'
import { nocturnidad } from './luz'
import { sentido, velocidad, type Tramo } from './flujos'
import { EDIFICIOS } from './catalogo'
import { suavizar } from './paquete'
import { colorCss, coloresFlujo, type EscenaProps } from './tipos'

const Trazo = Animated.createAnimatedComponent(Path)
/** Dos imágenes y trazos: para nativo y para navegadores sin WebGL. */
export function EscenaFija({ escena, tipo, ancho, flujos, apagada, etiqueta, resaltado }: EscenaProps) {
  const { luz, jornada } = useReloj()
  const ed = EDIFICIOS[escena], alto = ancho / ed.proporcion
  const noche = Array.from({ length: 97 }, (_, i) => nocturnidad(fraccionDia(jornada, i * 15)))
  const estilo = useAnimatedStyle(() => { const v = luz.value / 15, i = Math.min(95, Math.max(0, Math.floor(v))); return { opacity: noche[i]! + (noche[i + 1]! - noche[i]!) * (v - i) } })
  const colores = coloresFlujo(flujos)
  return (
    <View role="img" aria-label={etiqueta} style={{ width: ancho, height: alto, opacity: apagada ? 0.6 : 1 }}>
      <Image source={ed.dia} style={StyleSheet.absoluteFill} contentFit="contain" />
      <Animated.View style={[StyleSheet.absoluteFill, estilo]}><Image source={ed.noche} style={StyleSheet.absoluteFill} contentFit="contain" /></Animated.View>
      <Svg width={ancho} height={alto} style={StyleSheet.absoluteFill}>
        {(Object.keys(ed.cables) as Tramo[]).map((k) => {
          const w = flujos?.[k] ?? null
          if (!sentido(w) || (k === 'bateria' && tipo === 'inyeccion') || (k === 'calle' && tipo === 'aislado')) return null
          const p = suavizar(ed.cables[k]!)
          return <Cable key={k} d={(sentido(w) > 0 ? p : [...p].reverse()).map((q, i) => `${i ? 'L' : 'M'}${(q[0] * ancho).toFixed(1)} ${(q[1] * alto).toFixed(1)}`).join('')} color={colorCss(colores[k])} v={velocidad(w) * ancho} grosor={ancho / 210} fuerza={resaltado && resaltado !== k ? 0.25 : 1} />
        })}
      </Svg>
    </View>
  )
}

function Cable({ d, color, v, grosor, fuerza }: { d: string; color: string; v: number; grosor: number; fuerza: number }) {
  const quieto = useReducedMotion(), x = useSharedValue(0), paso = grosor * 24
  useEffect(() => {
    if (quieto) return
    x.value = 0
    x.value = withRepeat(withTiming(-paso, { duration: (paso / v) * 1000, easing: Easing.linear }), -1)
    return () => cancelAnimation(x)
  }, [quieto, paso, v, x])
  const props = useAnimatedProps(() => ({ strokeDashoffset: x.value }))
  return (
    <>
      <Path d={d} stroke={color} strokeOpacity={0.35 * fuerza} strokeWidth={grosor} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Trazo d={d} animatedProps={props} stroke={color} strokeOpacity={fuerza} strokeWidth={grosor * 1.5} strokeDasharray={[grosor * 5, paso - grosor * 5]} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  )
}

/** Edificio en pequeño, para tarjetas y para el selector: de día o de noche según el tema. */
export function EscenaMini({ escena, ancho, noche }: { escena: Api.Escena; ancho: number; noche: boolean }) {
  const ed = EDIFICIOS[escena]
  return <Image source={noche ? ed.noche : ed.dia} transition={400} contentFit="contain" accessible={false} style={{ width: ancho, height: ancho / ed.proporcion }} />
}
