/** Piezas propias de las pantallas del cliente: una pantalla con su cielo, la alerta que lleva a su detalle y el dibujo de la casa. */
import { useRouter, type Href } from 'expo-router'
import { type PropsWithChildren, type ReactNode } from 'react'
import { Platform, View, type ViewStyle } from 'react-native'
import type { Api } from '@electsun/contratos'
import { useAhora, useSesion } from '@/datos/consultas'
import { Escena } from '@/escena/Escena'
import { mayuscula, sitio } from '@/formato'
import { EDIFICIOS } from '@/escena/catalogo'
import { flujosDe, medidasDe, type Tramo } from '@/escena/flujos'
import { encuadre } from '@/escena/paquete'
import { e } from '@/tema/Tema'
import { AlertaFicha, Icono, Texto, Tocable } from '@/ui'

/** Vuelve a la pantalla de antes; si se entró por el enlace, a donde toca. */
export function useVolver(destino: string) {
  const router = useRouter()
  return () => (router.canGoBack() ? router.back() : router.replace(destino as Href))
}

/** Una alerta que se puede abrir. `alPedir` solo sale cuando el servidor dice que hay que escribirnos. */
export function AlertaEnlace({ alerta: a, ahora, sistema, alPedir, alIr }: { alerta: Api.Alerta; ahora: number; sistema: string; alPedir?: () => void; alIr?: () => void }) {
  const router = useRouter()
  return (
    <View>
      <AlertaFicha alerta={a} ahora={ahora} alPedir={alPedir} />
      <Tocable role="link" aria-label={`Ver el detalle: ${a.titulo}`} onPress={() => { alIr?.(); router.push(`/sistema/alerta/${a.id}?sistema=${sistema}` as Href) }} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', minHeight: 44, marginLeft: 34, paddingRight: e[3], marginTop: -e[2] }}>
        <Texto tipo="nota">Ver el detalle</Texto><Icono n="derecha" tamano={14} color="tinta2" />
      </Tocable>
    </View>
  )
}

/** La casa del sistema, con la energía de ahora corriendo por los cables. Con `foco`, la vista se acerca a ese equipo. */
export function Casa({ sistema: s, ancho, foco = null, resalta = foco, suave, quieta, apagada, luces }: {
  sistema: Api.Sistema; ancho: number; foco?: Tramo | null
  /** El cable que queda encendido; por defecto, el de donde se mira. */
  resalta?: Tramo | null
  /** Bordes que se funden, para cuando la vista está acercada. */
  suave?: boolean
  /** Sin energía corriendo por los cables, aunque haya lectura. */
  quieta?: boolean; apagada?: boolean; luces?: boolean
}) {
  const { usuario } = useSesion(), lectura = useAhora(s.id).data, ed = EDIFICIOS[s.escena]
  const viva = !quieta && !!s.monitoreo && !!lectura && !lectura.antigua && s.situacion.casa !== 'apagada'
  const mascara = (suave && Platform.OS === 'web' ? { maskImage: 'radial-gradient(closest-side, #000 62%, transparent 100%)' } : {}) as ViewStyle
  return (
    <View style={[{ width: ancho, height: ancho / ed.proporcion, pointerEvents: 'none' }, mascara]}>
      <Escena escena={s.escena} tipo={s.tipo} ancho={ancho} flujos={viva ? flujosDe(medidasDe(lectura), s.tipo) : null} apagada={apagada ?? !!lectura?.antigua} luces={luces ?? s.situacion.casa !== 'apagada'} nubes={s.situacion.nubosidad ?? 0}
        camara={encuadre(ed, foco, { ancho: 1, alto: 1 })} resaltado={resalta} etiqueta={`${usuario?.rol === 'cliente' ? sitio(s.escena).Suyo : mayuscula(sitio(s.escena).del)} con ${s.tipo === 'inyeccion' ? 'paneles e inversor' : 'paneles, inversor y batería'}`} />
    </View>
  )
}

/** Un bloque con su título fuera de la superficie. */
export const Bloque = ({ titulo, accion, children }: PropsWithChildren<{ titulo: string; accion?: ReactNode }>) => (
  <View style={{ gap: e[3] }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: e[3] }}><Texto role="heading" {...({ 'aria-level': 2 } as object)} tipo="subtitulo" style={{ flexShrink: 1 }}>{titulo}</Texto>{accion}</View>
    {children}
  </View>
)
