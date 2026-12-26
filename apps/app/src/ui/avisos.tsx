import { useRouter } from 'expo-router'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren, type ReactNode } from 'react'
import { View } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ColorTema } from '@electsun/tokens'
import { e, mov, radio, sombra, useTema } from '@/tema/Tema'
import { Boton, BotonIcono, Fila, Icono, Relleno, Texto, Titulo, useCorte, type NombreIcono } from './base'
import { Hoja } from './hoja'

/** Encabezado de una pantalla a la que se entra desde otra. Volver siempre arriba a la izquierda. */
export function Encabezado({ titulo, detalle, accion, alVolver }: { titulo: string; detalle?: string; accion?: ReactNode; alVolver?: () => void }) {
  const router = useRouter(), { corte } = useCorte()
  return (
    <Fila style={{ gap: e[2], minHeight: 48, marginLeft: -10, alignItems: 'flex-start' }}>
      <BotonIcono plano n="izquierda" etiqueta="Volver" onPress={alVolver ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))} />
      <View style={{ flex: 1, paddingTop: corte === 'movil' ? 8 : 5 }}><Titulo nivel={1} tipo="titulo" tamano={corte === 'movil' ? 22 : 28}>{titulo}</Titulo>{detalle ? <Texto tipo="nota" color="tinta2">{detalle}</Texto> : null}</View>
      {accion}
    </Fila>
  )
}

export type TonoEtiqueta = 'normal' | 'bien' | 'atencion' | 'critico' | 'viva'
const TONO: Record<TonoEtiqueta, { color: ColorTema; icono?: NombreIcono }> = { normal: { color: 'tinta2' }, bien: { color: 'bien', icono: 'listo' }, atencion: { color: 'atencion', icono: 'aviso' }, critico: { color: 'critico', icono: 'critica' }, viva: { color: 'tinta' } }
/** Estado en una palabra. Nunca solo el color: los que avisan llevan icono y «en curso», un punto de luz. */
export function Etiqueta({ children, tono = 'normal', icono }: { children: string; tono?: TonoEtiqueta; icono?: NombreIcono }) {
  const t = useTema(), m = TONO[tono], n = icono ?? m.icono
  return (
    <Fila style={{ gap: 5, alignSelf: 'flex-start', minHeight: 26, borderRadius: radio.pildora, paddingHorizontal: 10 }}>
      <Relleno radio={13} />
      {tono === 'viva' ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.luz }} /> : n ? <Icono n={n} tamano={14} color={m.color} /> : null}
      <Texto tipo="minima" color={m.color} numberOfLines={1}>{children}</Texto>
    </Fila>
  )
}

// ── Aviso breve ────────────────────────────────────────────────────────────
interface Brindis { texto: string; tono?: 'bien' | 'critico'; accion?: { texto: string; hacer: () => void } }
const Ctx = createContext<(b: Brindis | string) => void>(() => {})
/** `const avisar = useAviso(); avisar('Guardado')`. Se va solo; con acción («Deshacer») dura más. */
export const useAviso = () => useContext(Ctx)
export function Avisos({ children }: PropsWithChildren) {
  const [b, setB] = useState<(Brindis & { k: number }) | null>(null), t = useRef<ReturnType<typeof setTimeout>>(undefined)
  const avisar = useCallback((x: Brindis | string) => {
    const n = typeof x === 'string' ? { texto: x } : x
    clearTimeout(t.current); setB({ ...n, k: Date.now() }); t.current = setTimeout(() => setB(null), n.accion ? 6000 : 2600)
  }, [])
  return <Ctx value={avisar}>{children}<View pointerEvents="box-none" role="status" aria-live="polite" style={{ position: 'absolute', left: 0, right: 0, top: 0, alignItems: 'center' }}>{b ? <Pastilla key={b.k} b={b} cerrar={() => setB(null)} /> : null}</View></Ctx>
}
export function Pastilla({ b, cerrar, quieta }: { b: Brindis; cerrar?: () => void; /** Para el muestrario. */ quieta?: boolean }) {
  const t = useTema(), borde = useSafeAreaInsets(), quieto = useReducedMotion(), k = useSharedValue(quieto || quieta ? 1 : 0)
  useEffect(() => { k.value = withTiming(1, { duration: quieto ? 0 : mov.breve }) }, [k, quieto])
  const est = useAnimatedStyle(() => ({ opacity: k.value, transform: [{ translateY: (k.value - 1) * 24 }] }))
  return (
    <Animated.View style={[{ marginTop: quieta ? 0 : borde.top + e[3], maxWidth: 420, flexDirection: 'row', alignItems: 'center', gap: e[2], minHeight: 48, paddingLeft: e[4], paddingRight: b.accion ? 6 : e[5], borderRadius: radio.pildora, backgroundColor: t.superficieAlta, ...sombra(t, 'flotante') }, est]}>
      <Icono n={b.tono === 'critico' ? 'critica' : 'listo'} tamano={20} color={b.tono === 'critico' ? 'critico' : 'bien'} /><Texto tipo="nota" style={{ flexShrink: 1 }}>{b.texto}</Texto>
      {b.accion ? <Boton tono="texto" onPress={() => { b.accion!.hacer(); cerrar?.() }} style={{ minHeight: 44 }}>{b.accion.texto}</Boton> : null}
    </Animated.View>
  )
}

/** Para lo que no se deshace. El botón dice lo que pasa, nunca «Aceptar». */
export function Confirmar({ abierta, titulo, detalle, accion, alConfirmar, alCerrar, ocupado }: { abierta: boolean; titulo: string; detalle: string; accion: string; alConfirmar: () => void; alCerrar: () => void; ocupado?: boolean }) {
  return (
    <Hoja abierta={abierta} alCerrar={alCerrar} titulo={titulo}>
      <Texto color="tinta2">{detalle}</Texto>
      <View style={{ gap: e[2] }}><Boton ancho ocupado={ocupado} onPress={alConfirmar}>{accion}</Boton><Boton ancho tono="suave" onPress={alCerrar}>Volver</Boton></View>
    </Hoja>
  )
}
