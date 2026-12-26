/**
 * El armazón de las pantallas del técnico y el administrador. En escritorio, lista a la izquierda y detalle a la derecha,
 * cada uno con su propio desplazamiento; en el teléfono, una pantalla a la vez, con lo que se toca con el pulgar abajo.
 */
import { createContext, useContext, type ComponentRef, type PropsWithChildren, type ReactNode, type Ref } from 'react'
import { ScrollView, View, type ViewStyle } from 'react-native'
import { useRouter, type Href } from 'expo-router'
import { Cielo } from '@/cielo/Cielo'
import { e, radio, useTema } from '@/tema/Tema'
import { Encabezado } from './avisos'
import { Fila, LETRA_GRANDE, Texto, Titulo, useCorte } from './base'
import { Cuenta, useMargenes } from './estructura'
import { useSinBarra } from './sinBarra'

/** Verdadero en la columna de la derecha del escritorio: allí no hace falta «volver». */
const AlLado = createContext(false)
export const useAlLado = () => useContext(AlLado)

/** Si hay sitio para lista y detalle a la vez. */
export const useDosColumnas = () => { const { corte, alto } = useCorte(); return corte === 'escritorio' && alto >= 500 }

export function Maestro({ lista, children, ancho = 400 }: PropsWithChildren<{ lista: ReactNode; ancho?: number }>) {
  const { ancho: w, escala } = useCorte(), m = useMargenes(), t = useTema(), dos = useDosColumnas()
  return (
    <View style={{ flex: 1, height: '100%', overflow: 'hidden' }}>
      <Cielo ancho={w} alto={360} horizonte={250} />
      {dos ? (
        <View style={{ flex: 1, flexDirection: 'row', paddingLeft: m.menu }}>
          <View role="complementary" aria-label="Lista" style={{ width: Math.min(ancho * Math.min(escala, 1.3), (w - m.menu) * 0.42), backgroundColor: t.pastilla, borderRightWidth: 1, borderRightColor: t.linea }}>{lista}</View>
          <View style={{ flex: 1, minWidth: 0 }}><AlLado value>{children}</AlLado></View>
        </View>
      ) : <View style={{ flex: 1, paddingLeft: m.menu }}>{children}</View>}
    </View>
  )
}

interface Props {
  titulo: string
  detalle?: string | null
  /** A dónde volver si no hay historia (al recargar un detalle). */
  volver?: string
  accion?: ReactNode
  /** Lo que se queda arriba sin desplazarse (buscador, filtros, progreso). */
  cabeza?: ReactNode
  /** El encabezado no se desplaza: en un formulario largo, dónde estoy no se pierde. */
  fijo?: ReactNode
  /** Lo que se queda abajo, al alcance del pulgar. */
  pie?: ReactNode
  /** La pantalla ocupa todo y la barra de navegación se esconde: hay que dejar su sitio. */
  sinBarra?: boolean
  /** Ancho del contenido en escritorio. */
  tope?: number
  /** Cabecera de una lista: título grande y la cuenta. */
  lista?: boolean
  rollo?: Ref<ComponentRef<typeof ScrollView>>
  estilo?: ViewStyle
}
export function Panel({ titulo, detalle, volver, accion, cabeza, fijo, pie, sinBarra, tope = 760, lista, rollo, estilo, children }: PropsWithChildren<Props>) {
  const { corte, lado, escala } = useCorte(), m = useMargenes(), al = useAlLado(), router = useRouter(), dos = useDosColumnas(), grande = escala >= LETRA_GRANDE
  const movil = corte === 'movil', borde = movil ? e[4] : e[8]
  const conVolver = !!volver && !al
  useSinBarra(!!sinBarra)
  const caja: ViewStyle = { width: '100%', maxWidth: tope + borde * 2, alignSelf: al || (lista && dos) ? 'flex-start' : 'center', paddingHorizontal: borde }
  // Con letra grande, el título ocupa todo el ancho y los botones van en su propia fila.
  const botones = <>{accion}{lista && !lado && !conVolver ? <Cuenta /> : null}</>, aparte = grande && (!!accion || (lista && !lado))
  const titular = conVolver
    ? <Encabezado titulo={titulo} detalle={detalle ?? undefined} accion={aparte ? undefined : accion} alVolver={() => (router.canGoBack() ? router.back() : router.replace(volver as Href))} />
    : (
      <Fila style={{ gap: e[3], minHeight: 44, alignItems: detalle ? 'flex-start' : 'center' }}>
        <View style={{ flex: 1 }}><Titulo nivel={lista ? 1 : 2} tipo={lista ? 'frase' : 'titulo'}>{titulo}</Titulo>{detalle ? <Texto tipo="nota" color="tinta2">{detalle}</Texto> : null}</View>
        {aparte ? null : botones}
      </Fila>
    )
  const encabezado = aparte ? <View style={{ gap: e[2] }}><Fila style={{ gap: e[3], justifyContent: 'flex-end', flexWrap: 'wrap' }}>{botones}</Fila>{titular}</View> : titular
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      {fijo ? <View style={[caja, { paddingTop: m.arriba + (movil ? e[2] : e[6]), gap: e[2], paddingBottom: e[2] }]}>{encabezado}{fijo}</View> : null}
      <ScrollView ref={rollo} keyboardShouldPersistTaps="handled" style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: pie || sinBarra ? e[8] : lado ? e[8] : m.abajo + e[4], flexGrow: 1 }}>
        <View role={lista && dos ? undefined : 'main'} style={[caja, { paddingTop: fijo ? e[1] : m.arriba + (movil ? e[3] : e[8]), gap: e[5] }, estilo]}>
          {fijo ? null : encabezado}
          {cabeza}
          {children}
        </View>
      </ScrollView>
      {pie ? <View style={{ paddingBottom: sinBarra || lado ? 0 : m.barra + m.pie }}>{pie}</View> : null}
    </View>
  )
}

/** Un apartado con su nombre. El contenido va en la superficie o suelto. */
export function Seccion({ titulo, accion, suelta, children, id }: PropsWithChildren<{ titulo?: string; accion?: ReactNode; suelta?: boolean; id?: string }>) {
  const t = useTema()
  return (
    <View nativeID={id} style={{ gap: e[2] }}>
      {titulo ? <Fila style={{ gap: e[3], minHeight: 32, paddingHorizontal: 2 }}><Titulo nivel={3} style={{ flex: 1 }}>{titulo}</Titulo>{accion}</Fila> : null}
      {suelta ? children : <View style={{ backgroundColor: t.superficie, borderRadius: radio.superficie, paddingHorizontal: e[4], paddingVertical: e[3] }}>{children}</View>}
    </View>
  )
}
