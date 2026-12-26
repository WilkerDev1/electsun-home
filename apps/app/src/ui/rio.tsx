import { useMemo } from 'react'
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native'
import { GestureDetector } from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle } from 'react-native-reanimated'
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import type { Api } from '@electsun/contratos'
import { useArrastreDia } from '@/cielo/Arco'
import { enTexto, energia, sitio } from '@/formato'
import { useReloj } from '@/reloj/Reloj'
import type { Jornada } from '@/reloj/sol'
import { useTema } from '@/tema/Tema'
import { Texto, useIdSvg } from './base'
import { trazos } from './graficas'

const DIA = 1440
/** Medias de 15 min de los puntos de 5 del servidor: quita el temblor, no cambia la forma. Sin datos sigue siendo hueco. */
export function cuartos(puntos: readonly Api.Punto[], j: Jornada, k: 'pv' | 'carga'): (number | null)[] {
  const c: { s: number; n: number }[] = Array.from({ length: 96 }, () => ({ s: 0, n: 0 }))
  for (const p of puntos) { const i = Math.floor((Date.parse(p.ts) - j.inicio) / 900_000), v = p[k]; if (v !== null && c[i]) { c[i].s += v; c[i].n++ } }
  return c.map((x) => (x.n ? x.s / x.n : null))
}

/**
 * «Hoy» como un río: lo que dio el sol crece hacia arriba y lo que gastó la casa hacia abajo, a la misma escala.
 * Va de orilla a orilla y con la misma medida que el cielo: el sol está siempre justo encima de su hora.
 */
export function RioDia({ puntos, escena, totales, jornada: j, ancho, alto = 168, sinLuz = [], x = 0 }: { puntos: readonly Api.Punto[]; escena?: Api.Escena; totales?: Api.Historia['totales']; jornada: Jornada; ancho: number; alto?: number; /** Tramos sin luz de la calle, en minutos. */ sinLuz?: readonly [number, number][]; x?: number }) {
  const t = useTema(), id = useIdSvg(), { vista } = useReloj(), pan = useArrastreDia(ancho)
  const eje = Math.round(alto * 0.52)
  const { pv, carga } = useMemo(() => {
    const a = cuartos(puntos, j, 'pv'), b = cuartos(puntos, j, 'carga'), tope = Math.max(500, ...a.map((v) => v ?? 0), ...b.map((v) => v ?? 0))
    const px = (i: number) => ((i + 0.5) / 96) * ancho, k = (eje - 12) / tope
    return { pv: trazos(a, px, (v) => eje - 1 - v * k, eje - 1), carga: trazos(b, px, (v) => eje + 1 + v * k, eje + 1) }
  }, [puntos, j, ancho, eje])
  const cursor = useAnimatedStyle(() => ({ transform: [{ translateX: (vista.value / DIA) * ancho }] }))
  const orilla = (Platform.OS === 'web' ? { maskImage: 'linear-gradient(90deg,transparent,#000 5%,#000 95%,transparent)' } : {}) as ViewStyle
  const texto = totales ? `Hoy: el sol te dio ${enTexto(energia(totales.pv))} y ${sitio(escena).suyo} gastó ${enTexto(energia(totales.carga))}` : 'Hoy'
  return (
    <GestureDetector gesture={pan} touchAction="pan-y" userSelect="none">
      <View collapsable={false} role="img" aria-label={`${texto}${sinLuz.length ? '. Hubo ratos sin luz de la calle' : ''}`} style={{ marginLeft: x, width: ancho, height: alto + 22 }}>
        <View style={[{ height: alto }, orilla]}>
          <Svg width={ancho} height={alto} style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id={`${id}-sol`} x1="0" y1="0" x2="0" y2={eje} gradientUnits="userSpaceOnUse"><Stop offset="0" stopColor={t.luz} stopOpacity={0.75} /><Stop offset="1" stopColor={t.luz} stopOpacity={0.3} /></LinearGradient>
              <LinearGradient id={`${id}-casa`} x1="0" y1={eje} x2="0" y2={alto} gradientUnits="userSpaceOnUse"><Stop offset="0" stopColor={t.calle} stopOpacity={0.34} /><Stop offset="1" stopColor={t.calle} stopOpacity={0.1} /></LinearGradient>
            </Defs>
            <Path d={pv.area} fill={`url(#${id}-sol)`} /><Path d={pv.linea} fill="none" stroke={t.produccion} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
            <Path d={carga.area} fill={`url(#${id}-casa)`} /><Path d={carga.linea} fill="none" stroke={t.calle} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
            <Line x1={0} x2={ancho} y1={eje} y2={eje} stroke={t.linea} strokeWidth={1} />
            {sinLuz.map(([a, b]) => <Rect key={a} x={(a / DIA) * ancho} width={Math.max(5, ((b + 5 - a) / DIA) * ancho)} y={eje - 2.5} height={5} rx={2.5} fill={t.tinta} />)}
          </Svg>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: -1, top: 0, width: 2, height: alto, borderRadius: 1, backgroundColor: t.tinta2, opacity: 0.7 }, cursor]} />
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: -5, top: eje - 5, width: 10, height: 10, borderRadius: 5, backgroundColor: t.tinta }, cursor]} />
        </View>
        {([[360, '6 am'], [720, '12 pm'], [1080, '6 pm']] as const).map(([m, n]) => <Texto key={m} aria-hidden tipo="minima" color="tinta2" centro style={{ position: 'absolute', top: alto + 2, left: (m / DIA) * ancho - 50, width: 100 }}>{n}</Texto>)}
      </View>
    </GestureDetector>
  )
}
