import { useEffect, type PropsWithChildren } from 'react'
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { e, mov, radio, sombra, TemaFijo, useFase, useTema } from '@/tema/Tema'
import { BotonIcono, Fila, Titulo, useCorte } from './base'

/** Hoja que sube en móvil y diálogo centrado en escritorio. Se cierra con Esc, tocando fuera o con la equis. */
export function Hoja({ abierta, alCerrar, titulo, children }: PropsWithChildren<{ abierta: boolean; alCerrar: () => void; titulo: string }>) {
  const fase = useFase()
  // El Modal se dibuja fuera del árbol: se le vuelve a dar la fase.
  return (
    <Modal visible={abierta} transparent animationType="none" onRequestClose={alCerrar} aria-label={titulo}>
      <TemaFijo fase={fase} style={StyleSheet.absoluteFill}><Dentro {...{ alCerrar, titulo }}>{children}</Dentro></TemaFijo>
    </Modal>
  )
}

function Dentro({ alCerrar, titulo, children }: PropsWithChildren<{ alCerrar: () => void; titulo: string }>) {
  const t = useTema(), { corte, alto } = useCorte(), borde = useSafeAreaInsets(), quieto = useReducedMotion()
  const k = useSharedValue(quieto ? 1 : 0), movil = corte === 'movil'
  useEffect(() => { k.value = withTiming(1, { duration: quieto ? 0 : mov.media, easing: Easing.bezier(...(mov.curva as [number, number, number, number])) }) }, [k, quieto])
  const velo = useAnimatedStyle(() => ({ opacity: k.value }))
  const hoja = useAnimatedStyle(() => ({ opacity: movil ? 1 : k.value, transform: [{ translateY: (1 - k.value) * (movil ? 420 : 18) }] }))
  return (
    <View style={{ flex: 1, justifyContent: movil ? 'flex-end' : 'center', alignItems: 'center', padding: movil ? 0 : e[6] }}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: t.velo }, velo]}><Pressable {...(Platform.OS === 'web' ? { tabIndex: -1 as const } : {})} aria-label="Cerrar" onPress={alCerrar} style={StyleSheet.absoluteFill} /></Animated.View>
      <Animated.View style={[{ width: '100%', maxWidth: movil ? undefined : 480, maxHeight: alto * (movil ? 0.88 : 0.84), backgroundColor: t.superficieAlta, borderTopLeftRadius: radio.hoja, borderTopRightRadius: radio.hoja, borderBottomLeftRadius: movil ? 0 : radio.hoja, borderBottomRightRadius: movil ? 0 : radio.hoja, ...sombra(t, 'flotante') }, hoja]}>
        <Fila style={{ justifyContent: 'space-between', paddingLeft: e[6], paddingRight: e[4], paddingTop: e[4], paddingBottom: e[2] }}>
          <Titulo>{titulo}</Titulo>
          <BotonIcono n="cerrar" etiqueta="Cerrar" plano onPress={alCerrar} />
        </Fila>
        <ScrollView contentContainerStyle={{ paddingHorizontal: e[6], paddingBottom: e[6] + (movil ? borde.bottom : 0), gap: e[4] }}>{children}</ScrollView>
      </Animated.View>
    </View>
  )
}
