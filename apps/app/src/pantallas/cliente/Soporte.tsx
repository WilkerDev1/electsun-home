/** Hablar con Electsun sin depender de que lleguen los datos: es cuando más falta hace. */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useState } from 'react'
import { Linking, View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { useSoporteServidor } from '@/datos/cliente'
import { e } from '@/tema/Tema'
import { Boton, Fila, Icono, Superficie, Texto } from '@/ui'

const GUARDADO = 'electsun.soporte'
/** El que se puso al exportar la app, si se puso: por si nunca se ha hablado con el servidor. */
const DE_LA_APP: Api.Soporte = { whatsapp: process.env.EXPO_PUBLIC_WHATSAPP?.replace(/\D/g, '') || null, telefono: null }

/** Lo que dice el servidor; si no contesta, lo último que dijo en este equipo. `undefined` mientras se mira. */
export function useSoporte(): Api.Soporte | undefined {
  const { data } = useSoporteServidor(), [guardado, poner] = useState<Api.Soporte | undefined>()
  useEffect(() => { void AsyncStorage.getItem(GUARDADO).then((x) => poner(x ? (JSON.parse(x) as Api.Soporte) : DE_LA_APP)).catch(() => poner(DE_LA_APP)) }, [])
  useEffect(() => { if (data) void AsyncStorage.setItem(GUARDADO, JSON.stringify(data)).catch(() => {}) }, [data])
  const x = data ?? guardado
  return x && { whatsapp: x.whatsapp ?? DE_LA_APP.whatsapp, telefono: x.telefono }
}

/** WhatsApp y llamada. `solo`: no hay otra forma de pedir ayuda en la pantalla, así que si falta el número se dice. */
export function Hablar({ solo, mensaje = 'Hola, necesito ayuda con mi sistema.' }: { solo?: boolean; mensaje?: string }) {
  const x = useSoporte()
  if (!x || (!x.whatsapp && !x.telefono)) return !solo || !x ? null : (
    <Superficie><Fila style={{ gap: e[3] }}><Icono n="info" color="tinta2" /><Texto style={{ flex: 1 }}>Este equipo no tiene guardado el número de Electsun.</Texto></Fila></Superficie>
  )
  const wa = x.whatsapp && `https://wa.me/${x.whatsapp}?text=${encodeURIComponent(mensaje)}`, tel = x.telefono && `tel:+${x.telefono}`
  return (
    <Superficie style={{ gap: e[3] }}>
      <Texto tipo="textoFuerte">{solo ? 'Habla con Electsun' : 'O habla con nosotros'}</Texto>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: e[2] }}>
        {wa ? <Boton tono={solo ? 'principal' : 'suave'} icono="whatsapp" href={wa} onPress={() => void Linking.openURL(wa)} style={{ flexGrow: 1 }}>WhatsApp</Boton> : null}
        {tel ? <Boton tono="suave" icono="telefono" href={tel} onPress={() => void Linking.openURL(tel)} style={{ flexGrow: 1 }}>Llamar</Boton> : null}
      </View>
    </Superficie>
  )
}
