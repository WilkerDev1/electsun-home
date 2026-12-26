import { useEffect } from 'react'
import { View, type ViewStyle } from 'react-native'
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import { e, radio, useTema } from '@/tema/Tema'
import { ErrorDatos } from '@/datos/fuente'
import { Boton, Fila, Icono, Texto, Titulo, type NombreIcono } from './base'

/** Hueco de algo que está llegando. */
export function Esqueleto({ ancho = '100%', alto = 16, style }: { ancho?: ViewStyle['width']; alto?: number; style?: ViewStyle }) {
  const t = useTema(), quieto = useReducedMotion(), o = useSharedValue(1)
  useEffect(() => {
    if (quieto) return
    o.value = withRepeat(withTiming(0.45, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true)
    return () => cancelAnimation(o)
  }, [quieto, o])
  const est = useAnimatedStyle(() => ({ opacity: o.value }))
  return <Animated.View aria-hidden style={[{ width: ancho, height: alto, borderRadius: Math.min(alto / 2, 12), backgroundColor: t.hundido }, est, style]} />
}
export const EsqueletoTarjeta = ({ lineas = 3 }: { lineas?: number }) => (
  <View role="progressbar" aria-label="Cargando" style={{ gap: e[3] }}>
    <Esqueleto ancho="42%" alto={18} />
    {Array.from({ length: lineas }, (_, i) => <Esqueleto key={i} ancho={`${92 - i * 17}%`} />)}
  </View>
)

/** Nada que mostrar todavía: dice por qué y qué hacer. */
export function Vacio({ icono = 'info', titulo, detalle, accion, alPulsar, compacto }: { icono?: NombreIcono; titulo: string; detalle?: string; accion?: string; alPulsar?: () => void; compacto?: boolean }) {
  return (
    <View style={{ alignItems: 'center', gap: e[2], paddingVertical: compacto ? e[4] : e[10], paddingHorizontal: e[5] }}>
      <Icono n={icono} tamano={compacto ? 24 : 32} color="tinta2" />
      <Titulo nivel={3} centro>{titulo}</Titulo>
      {detalle ? <Texto color="tinta2" centro style={{ maxWidth: 340 }}>{detalle}</Texto> : null}
      {accion && alPulsar ? <Boton tono="suave" onPress={alPulsar} style={{ marginTop: e[2] }}>{accion}</Boton> : null}
    </View>
  )
}
export function ErrorCarga({ error, reintentar, ...p }: { error: unknown; reintentar: () => void; compacto?: boolean }) {
  const sinRed = error instanceof ErrorDatos && error.estado === 0
  return (
    <View role="alert">
      <Vacio {...p} icono={sinRed ? 'sinConexion' : 'aviso'} titulo="No pudimos traer tus datos" detalle={sinRed ? 'Revisa tu internet. Esto no apaga tu sistema.' : error instanceof Error ? error.message : undefined} accion="Reintentar" alPulsar={reintentar} />
    </View>
  )
}

/** Aviso corto dentro de una pantalla. */
export function Nota({ icono, children, tono = 'normal', suelta }: { suelta?: boolean; icono?: NombreIcono; children: string; tono?: 'normal' | 'atencion' }) {
  const t = useTema(), color = tono === 'atencion' ? 'atencion' : 'tinta2'
  return (
    <Fila style={{ gap: 6, alignSelf: suelta ? 'center' : 'flex-start', backgroundColor: suelta ? t.pastilla : t.hundido, borderRadius: radio.pildora, paddingLeft: icono ? 8 : 11, paddingRight: 11, paddingVertical: 4 }}>
      {icono ? <Icono n={icono} tamano={16} color={color} /> : null}
      <Texto tipo="minima" color={color}>{children}</Texto>
    </Fila>
  )
}
/** Siempre que los datos no vengan de un equipo real. */
export const AvisoDemo = ({ origen, corto }: { origen: 'real' | 'emulado' | 'grabado' | null | undefined; corto?: boolean | 'mas' }) => (!origen || origen === 'real' ? null
  : <Nota suelta={!!corto} icono={corto ? undefined : 'info'}>{origen === 'grabado' ? (corto === 'mas' ? 'Grabado' : 'Datos grabados') : corto === 'mas' ? 'Demo' : corto ? 'Demostración' : 'Datos de demostración'}</Nota>)
/** La lectura dejó de llegar. */
export const AvisoVieja = ({ desde }: { desde: string }) => <Nota icono="reloj" tono="atencion">{`Última lectura ${desde}`}</Nota>
