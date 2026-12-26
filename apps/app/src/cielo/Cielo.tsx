import { StyleSheet, View } from 'react-native'
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg'
import Animated, { useAnimatedStyle } from 'react-native-reanimated'
import { cieloDe, hex } from '@electsun/tokens'
import { useMinutoVisto, useReloj } from '@/reloj/Reloj'
import { alturaEn } from '@/reloj/sol'
import { SIN_ASTROS, type CieloProps } from './tipos'

/** Cielo nativo: degradado que se renueva cada cinco minutos de sol, con el astro encima. En web lo dibuja un shader. */
export function Cielo({ ancho, alto, horizonte, astros, altura }: CieloProps) {
  const { jornada, lugar, modo } = useReloj()
  const visto = useMinutoVisto(5)
  const m = modo === 'auto' ? visto : modo === 'dia' ? (jornada.sale + jornada.pone) / 2 : 22 * 60
  const c = cieloDe(altura ?? alturaEn(jornada, m, lugar))
  const p = (y: number) => String(Math.min(1, y / alto))
  const sol = useAnimatedStyle(() => { const a = astros?.value ?? SIN_ASTROS; return { opacity: a.sol, transform: [{ translateX: a.x - 150 }, { translateY: a.ySol - 150 }] } })
  const luna = useAnimatedStyle(() => { const a = astros?.value ?? SIN_ASTROS; return { opacity: a.luna, transform: [{ translateX: a.x - 12 }, { translateY: a.yLuna - 12 }] } })
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: hex(c.suelo), overflow: 'hidden' }]}>
      <Svg width={ancho} height={alto}>
        <Defs><LinearGradient id="c" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={hex(c.cenit)} /><Stop offset={p(horizonte * 0.55)} stopColor={hex(c.medio)} />
          <Stop offset={p(horizonte)} stopColor={hex(c.horizonte)} /><Stop offset={p(horizonte + (alto - horizonte) * 0.42)} stopColor={hex(c.suelo)} />
        </LinearGradient></Defs>
        <Rect width={ancho} height={alto} fill="url(#c)" />
      </Svg>
      <Animated.View style={[{ position: 'absolute', width: 300, height: 300 }, sol]}>
        <Svg width={300} height={300}>
          <Defs><RadialGradient id="s"><Stop offset="0" stopColor="#FFFDF4" /><Stop offset="0.085" stopColor="#FFE9BE" /><Stop offset="0.095" stopColor={hex(c.halo)} stopOpacity={0.55} /><Stop offset="1" stopColor={hex(c.halo)} stopOpacity={0} /></RadialGradient></Defs>
          <Rect width={300} height={300} fill="url(#s)" />
        </Svg>
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', width: 24, height: 24, borderRadius: 12, backgroundColor: '#F2F5FF' }, luna]} />
    </View>
  )
}
