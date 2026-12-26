import { router, type Href } from 'expo-router'
import { useId, useMemo, useState, type PropsWithChildren, type ReactNode } from 'react'
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent, type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewProps, type ViewStyle } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { tokens, type ColorTema, type EstiloTexto } from '@electsun/tokens'
import { e, letra, mov, radio, rem, sombra, useTema } from '@/tema/Tema'
import type { Cifra as CifraT } from '@/formato'
import { AUSENTE } from '@/formato'
import { RELLENOS, TRAZOS, type NombreIcono } from './trazos'

export type { NombreIcono }
/** Un nombre para degradados: en la web todos los dibujos comparten los suyos, y dos iguales se pisan. */
export const useIdSvg = () => `d${useId().replace(/\W/g, '')}`
export type Corte = 'movil' | 'tableta' | 'escritorio'
/** Desde aquí la letra es tan grande que lo que iba en una fila se reparte en varias. */
export const LETRA_GRANDE = 1.5
/** Una tableta acostada tiene ancho de sobra y poco alto: el menú va de pie, al lado. */
const ACOSTADA = 900
/** Cuánto ha agrandado la letra quien usa la app (o la pantalla grande): 1 es lo normal. */
const escalaWeb = () => (typeof document === 'undefined' ? 1 : (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16)
export function useCorte() {
  const { width, height, fontScale } = useWindowDimensions()
  const escala = useMemo(() => (Platform.OS === 'web' ? escalaWeb() : fontScale), [width, height, fontScale])
  // Un teléfono acostado, o un portátil muy ampliado: poco alto, así que todo se reparte a lo ancho.
  const bajo = height < 500, ancha = width >= tokens.corte.escritorio
  const corte: Corte = ancha ? 'escritorio' : width >= tokens.corte.tableta && !bajo ? 'tableta' : 'movil'
  return { corte, ancho: width, alto: height, amplio: width >= tokens.corte.amplio, bajo, escala, /** El menú va al lado y no abajo. */ lado: ancha || ((bajo || width >= ACOSTADA) && width > height) }
}
export const transicion = (props: string, ms: number = mov.breve) =>
  (Platform.OS === 'web' ? { transitionProperty: props, transitionDuration: `${ms}ms`, transitionTimingFunction: `cubic-bezier(${mov.curva.join(',')})` } : {}) as ViewStyle

export function Texto({ tipo = 'texto', tamano, color = 'tinta', centro, tabular, style, ...p }: TextProps & { tipo?: EstiloTexto; /** Otro cuerpo para el mismo estilo. */ tamano?: number; color?: ColorTema; centro?: boolean; tabular?: boolean }) {
  const t = useTema()
  return <Text {...p} style={[letra(tipo, tamano), { color: t[color] }, centro && { textAlign: 'center' }, tabular && { fontVariant: ['tabular-nums'] }, style]} />
}
export const Titulo = ({ nivel = 2, ...p }: Parameters<typeof Texto>[0] & { nivel?: 1 | 2 | 3 }) => (
  <Texto role="heading" {...({ 'aria-level': nivel } as object)} tipo={nivel === 1 ? 'frase' : nivel === 2 ? 'titulo' : 'subtitulo'} {...p} style={[Platform.OS === 'web' && ({ textWrap: 'balance' } as object), p.style]} />
)

export function Icono({ n, tamano = 22, color = 'tinta', lleno }: { n: NombreIcono; tamano?: number; color?: ColorTema; lleno?: boolean }) {
  const t = useTema()
  const d = lleno && n in RELLENOS ? RELLENOS[n as keyof typeof RELLENOS] : TRAZOS[n]
  return <Svg width={rem(tamano)} height={rem(tamano)} viewBox="0 0 256 256" aria-hidden><Path d={d} fill={t[color]} /></Svg>
}

/** Plano de apoyo. Sin bordes: se separa del cielo por luz y sombra. */
export function Superficie({ children, style, alta, relleno = e[5], ...p }: PropsWithChildren<ViewProps & { alta?: boolean; relleno?: number }>) {
  const t = useTema()
  return <View {...p} style={[{ backgroundColor: alta ? t.superficieAlta : t.superficie, borderRadius: radio.superficie, padding: relleno, ...sombra(t, alta ? 'flotante' : 'reposo') }, style]}>{children}</View>
}

type Toque = Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children?: ReactNode; hundir?: number; /** No se toca, pero se lee normal. */ inerte?: boolean; /** Lleva a otra pantalla: en la web es un enlace de verdad. `onPress` solo hace falta si además pasa otra cosa. */ href?: string }
type Tecla = { key: string; target: unknown; currentTarget: unknown }
/**
 * Todo lo que se toca responde igual: se hunde un poco al pulsar y se aclara al pasar el puntero.
 * Lo que lleva a otra pantalla va con `href`: Intro lo abre, y el clic medio o con Ctrl, en otra pestaña.
 */
export function Tocable({ style, children, hundir = 0.985, disabled, inerte, href, onPress, ...p }: Toque) {
  const [encima, setEncima] = useState(false), web = Platform.OS === 'web'
  const pulsar = !href ? onPress : (ev: GestureResponderEvent) => {
    const n = ev.nativeEvent as unknown as Partial<MouseEvent> | undefined
    if (web && (n?.ctrlKey || n?.metaKey || n?.shiftKey)) return
    if (web) ev.preventDefault()
    if (onPress) onPress(ev); else router.push(href as Href)
  }
  // Un `role=link` sin dirección no se abre con Intro por sí solo: el navegador solo lo hace con los enlaces de verdad.
  const tecla = (p as { onKeyDown?: (ev: Tecla) => void }).onKeyDown, conIntro = web && !href && p.role === 'link' && !disabled
  const extra = { ...(web && href ? { href } : {}), ...(conIntro ? { onKeyDown: (ev: Tecla) => { tecla?.(ev); if (ev.key === 'Enter' && ev.target === ev.currentTarget) onPress?.(ev as never) } } : {}) } as object
  if (inerte) return <View role={p.role} aria-label={p['aria-label']} style={style}>{children}</View>
  return (
    <Pressable role={href ? 'link' : 'button'} disabled={disabled} {...p} {...extra} onPress={pulsar} onHoverIn={() => setEncima(true)} onHoverOut={() => setEncima(false)}
      style={({ pressed }) => [transicion('transform, opacity, background-color', pressed ? mov.pulsar : mov.breve), style, { opacity: disabled ? 0.45 : pressed ? 0.8 : encima ? 0.88 : 1, transform: [{ scale: pressed ? hundir : 1 }] }]}>
      {children}
    </Pressable>
  )
}

/** Un grupo de opciones es una sola parada del tabulador; dentro se elige con las flechas. */
export function useFlechas<T>(valores: readonly T[], valor: T | null, alElegir: (v: T) => void) {
  const actual = Math.max(0, valores.indexOf(valor as T))
  return (i: number) => (Platform.OS !== 'web' ? {} : {
    tabIndex: i === actual ? 0 : -1,
    onKeyDown: (ev: { key: string; preventDefault: () => void; currentTarget: unknown }) => {
      const d = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : 0
      if (!d) return
      ev.preventDefault()
      const n = (i + d + valores.length) % valores.length
      alElegir(valores[n]!);
      (ev.currentTarget as HTMLElement).closest('[role=radiogroup]')?.querySelectorAll<HTMLElement>('[role=radio]')[n]?.focus()
    },
  }) as object
}

/** Un gris suave que no deja ver lo de atrás: se lee igual sobre el cielo que sobre una tarjeta. Va primero, dentro de algo con ese mismo radio. */
export function Relleno({ radio: r }: { radio: number }) {
  const t = useTema()
  return <View aria-hidden style={[StyleSheet.absoluteFill, { borderRadius: r, backgroundColor: t.superficieAlta, zIndex: -1, pointerEvents: 'none' }]}><View style={{ flex: 1, borderRadius: r, backgroundColor: t.hundido }} /></View>
}

export type TonoBoton = 'principal' | 'suave' | 'texto'
export function Boton({ children, tono = 'principal', icono, ocupado, ancho, disabled, ...p }: Omit<Toque, 'children'> & { children: string; tono?: TonoBoton; icono?: NombreIcono; ocupado?: boolean; ancho?: boolean }) {
  const t = useTema()
  const color: ColorTema = tono === 'principal' ? 'sobreAccion' : 'tinta'
  return (
    <Tocable {...p} disabled={disabled || ocupado} aria-busy={ocupado} style={[est.boton, tono === 'principal' ? { backgroundColor: t.accion } : tono === 'suave' ? null : { paddingHorizontal: e[3] }, ancho && { alignSelf: 'stretch' }, p.style]}>
      {tono === 'suave' ? <Relleno radio={radio.control} /> : null}
      {ocupado ? <ActivityIndicator size="small" color={t[color]} /> : icono ? <Icono n={icono} tamano={20} color={color} /> : null}
      <Texto tipo="textoFuerte" color={color} numberOfLines={2} centro style={{ flexShrink: 1 }}>{children}</Texto>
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
export function Cifra({ c, tipo = 'cifra', tamano, vieja, color, style }: { c: CifraT; tipo?: EstiloTexto; tamano?: number; vieja?: boolean; color?: ColorTema; style?: StyleProp<TextStyle> }) {
  const no = c.valor === AUSENTE, chica = tamano ?? tokens.tipografia.escala[tipo].tamano, tinta = color ?? (no || vieja ? 'tinta2' : 'tinta')
  return (
    <Texto tipo={tipo} tamano={tamano} color={tinta} aria-label={no ? 'Sin lectura' : `${c.valor}${c.unidad === '%' ? '' : ' '}${c.unidad}`} style={style} numberOfLines={1}>
      {c.valor}
      {c.unidad ? <Texto tipo={tipo} color={tinta} style={{ fontSize: rem(Math.max(13, Math.round(chica * (c.unidad === '%' ? 0.66 : 0.56)))), letterSpacing: 0, lineHeight: rem(12) }}>{c.unidad === '%' ? '%' : `\u00a0${c.unidad}`}</Texto> : null}
    </Texto>
  )
}

export function Separador() { const t = useTema(); return <View style={{ height: 1, backgroundColor: t.linea }} /> }
export const Fila = ({ style, ...p }: ViewProps) => <View {...p} style={[{ flexDirection: 'row', alignItems: 'center' }, style]} />

const est = StyleSheet.create({
  boton: { minHeight: 50, borderRadius: radio.control, paddingHorizontal: e[5], flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: e[2] },
  icono: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
})
