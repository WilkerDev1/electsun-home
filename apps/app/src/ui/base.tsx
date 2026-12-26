import { useState, type PropsWithChildren, type ReactNode } from 'react'
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewProps, type ViewStyle } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { tokens, type ColorTema, type EstiloTexto } from '@electsun/tokens'
import { e, letra, mov, radio, sombra, useTema } from '@/tema/Tema'
import type { Cifra as CifraT } from '@/formato'
import { AUSENTE } from '@/formato'
import { RELLENOS, TRAZOS, type NombreIcono } from './trazos'

export type { NombreIcono }
export type Corte = 'movil' | 'tableta' | 'escritorio'
export function useCorte() {
  const { width, height } = useWindowDimensions()
  const corte: Corte = width >= tokens.corte.escritorio ? 'escritorio' : width >= tokens.corte.tableta ? 'tableta' : 'movil'
  return { corte, ancho: width, alto: height, amplio: width >= tokens.corte.amplio }
}
export const transicion = (props: string, ms: number = mov.breve) =>
  (Platform.OS === 'web' ? { transitionProperty: props, transitionDuration: `${ms}ms`, transitionTimingFunction: `cubic-bezier(${mov.curva.join(',')})` } : {}) as ViewStyle

export function Texto({ tipo = 'texto', color = 'tinta', centro, tabular, style, ...p }: TextProps & { tipo?: EstiloTexto; color?: ColorTema; centro?: boolean; tabular?: boolean }) {
  const t = useTema()
  return <Text {...p} style={[letra(tipo), { color: t[color] }, centro && { textAlign: 'center' }, tabular && { fontVariant: ['tabular-nums'] }, style]} />
}
export const Titulo = ({ nivel = 2, ...p }: Parameters<typeof Texto>[0] & { nivel?: 1 | 2 | 3 }) => (
  <Texto role="heading" {...({ 'aria-level': nivel } as object)} tipo={nivel === 1 ? 'frase' : nivel === 2 ? 'titulo' : 'subtitulo'} {...p} style={[Platform.OS === 'web' && ({ textWrap: 'balance' } as object), p.style]} />
)

export function Icono({ n, tamano = 22, color = 'tinta', lleno }: { n: NombreIcono; tamano?: number; color?: ColorTema; lleno?: boolean }) {
  const t = useTema()
  const d = lleno && n in RELLENOS ? RELLENOS[n as keyof typeof RELLENOS] : TRAZOS[n]
  return <Svg width={tamano} height={tamano} viewBox="0 0 256 256" aria-hidden><Path d={d} fill={t[color]} /></Svg>
}

/** Plano de apoyo. Sin bordes: se separa del cielo por luz y sombra. */
export function Superficie({ children, style, alta, relleno = e[5], ...p }: PropsWithChildren<ViewProps & { alta?: boolean; relleno?: number }>) {
  const t = useTema()
  return <View {...p} style={[{ backgroundColor: alta ? t.superficieAlta : t.superficie, borderRadius: radio.superficie, padding: relleno, ...sombra(t, alta ? 'flotante' : 'reposo') }, style]}>{children}</View>
}

type Toque = Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children?: ReactNode; hundir?: number; /** No se toca, pero se lee normal. */ inerte?: boolean }
/** Todo lo que se toca responde igual: se hunde un poco al pulsar y se aclara al pasar el puntero. */
export function Tocable({ style, children, hundir = 0.985, disabled, inerte, ...p }: Toque) {
  const [encima, setEncima] = useState(false)
  if (inerte) return <View role={p.role} aria-label={p['aria-label']} style={style}>{children}</View>
  return (
    <Pressable role="button" disabled={disabled} {...p} onHoverIn={() => setEncima(true)} onHoverOut={() => setEncima(false)}
      style={({ pressed }) => [transicion('transform, opacity, background-color', pressed ? mov.pulsar : mov.breve), style, { opacity: disabled ? 0.45 : pressed ? 0.8 : encima ? 0.88 : 1, transform: [{ scale: pressed ? hundir : 1 }] }]}>
      {children}
    </Pressable>
  )
}

export type TonoBoton = 'principal' | 'suave' | 'texto'
export function Boton({ children, tono = 'principal', icono, ocupado, ancho, disabled, ...p }: Omit<Toque, 'children'> & { children: string; tono?: TonoBoton; icono?: NombreIcono; ocupado?: boolean; ancho?: boolean }) {
  const t = useTema()
  const color: ColorTema = tono === 'principal' ? 'sobreAccion' : 'tinta'
  return (
    <Tocable {...p} disabled={disabled || ocupado} aria-busy={ocupado} style={[est.boton, tono === 'principal' ? { backgroundColor: t.accion } : tono === 'suave' ? { backgroundColor: t.hundido } : { paddingHorizontal: e[3] }, ancho && { alignSelf: 'stretch' }, p.style]}>
      {ocupado ? <ActivityIndicator size="small" color={t[color]} /> : icono ? <Icono n={icono} tamano={20} color={color} /> : null}
      <Texto tipo="textoFuerte" color={color} numberOfLines={1}>{children}</Texto>
    </Tocable>
  )
}
export function BotonIcono({ n, etiqueta, plano, punto, ...p }: Omit<Toque, 'children'> & { n: NombreIcono; etiqueta: string; plano?: boolean; punto?: boolean }) {
  const t = useTema()
  return (
    <Tocable aria-label={etiqueta} {...p} hundir={0.94} style={[est.icono, !plano && { backgroundColor: t.superficie, ...sombra(t) }, p.style]}>
      <Icono n={n} />
      {punto && <View style={{ position: 'absolute', top: 10, right: 11, width: 9, height: 9, borderRadius: 5, backgroundColor: t.luz }} />}
    </Tocable>
  )
}

/** Número con su unidad. Ausente = «—» apagado; vieja = apagada. */
export function Cifra({ c, tipo = 'cifra', vieja, style }: { c: CifraT; tipo?: EstiloTexto; vieja?: boolean; style?: StyleProp<TextStyle> }) {
  const no = c.valor === AUSENTE, chica = tokens.tipografia.escala[tipo].tamano
  return (
    <Texto tipo={tipo} color={no || vieja ? 'tinta2' : 'tinta'} aria-label={no ? 'Sin lectura' : `${c.valor}${c.unidad === '%' ? '' : ' '}${c.unidad}`} style={style} numberOfLines={1}>
      {c.valor}
      {c.unidad ? <Texto tipo={tipo} color={no || vieja ? 'tinta2' : 'tinta'} style={{ fontSize: Math.max(13, Math.round(chica * (c.unidad === '%' ? 0.66 : 0.56))), letterSpacing: 0, lineHeight: 12 }}>{c.unidad === '%' ? '%' : `\u00a0${c.unidad}`}</Texto> : null}
    </Texto>
  )
}

export function Separador() { const t = useTema(); return <View style={{ height: 1, backgroundColor: t.linea }} /> }
export const Fila = ({ style, ...p }: ViewProps) => <View {...p} style={[{ flexDirection: 'row', alignItems: 'center' }, style]} />

const est = StyleSheet.create({
  boton: { minHeight: 50, borderRadius: radio.control, paddingHorizontal: e[5], flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: e[2] },
  icono: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
})
