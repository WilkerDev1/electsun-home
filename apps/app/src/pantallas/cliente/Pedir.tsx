import { useLocalSearchParams, useRouter, type Href } from 'expo-router'
import { useState } from 'react'
import { Linking, View } from 'react-native'
import { useAlertas, useSolicitar } from '@/datos/consultas'
import { useReloj } from '@/reloj/Reloj'
import { e, radio, sombra, useTema } from '@/tema/Tema'
import { Boton, Entrada, ErrorCarga, Icono, Fila, Pagina, ResumenSolicitud, Seguimiento, SOLICITUD, Superficie, EsqueletoTarjeta, Texto } from '@/ui'
import { useSistemaActual } from './comun'
import { useVolver } from './piezas'
import { Hablar } from './Soporte'
import { tipoDeSolicitud } from './logica'

const PREGUNTA = { problema: 'Cuéntanos qué pasa', revision: '¿Qué quieres que miremos?', mantenimiento: '¿Algo que debamos saber?', expansion: '¿Qué te gustaría sumar?', garantia: '¿Qué pasó con el equipo?', otro: '¿En qué te ayudamos?' } as const

/** La solicitud antes de salir: lo que escribes, y lo que la app ya sabe y manda por ti. */
export function Pedir() {
  const p = useLocalSearchParams<{ tipo: string; alerta?: string; equipo?: string; detalle?: string }>(), tipo = tipoDeSolicitud(p.tipo)
  const { id, detalle: s, error, reintentar } = useSistemaActual(), router = useRouter(), volver = useVolver('/ayuda'), t = useTema(), { ahora } = useReloj()
  const alertas = useAlertas(id).data, enviar = useSolicitar(id), [texto, setTexto] = useState(p.detalle ?? '')
  // La misma que elegiría el servidor: la que se pidió o, si no, la que está en el titular.
  const alertaId = tipo === 'expansion' ? undefined : p.alerta ?? s?.situacion.alertaId ?? undefined
  const alerta = alertas?.find((a) => a.id === alertaId), equipo = s?.equipos.find((q) => q.id === p.equipo)
  const hecha = enviar.data

  const mandar = () => enviar.mutate({ tipo, detalle: texto.trim(), alertaId: alerta?.id, equipoId: equipo?.id }, {
    onSuccess: (r) => { if (r.whatsapp) void Linking.openURL(r.whatsapp) },
  })

  return (
    <Pagina titulo={SOLICITUD[tipo].nombre} volver={volver}>
      <View style={{ maxWidth: 640, gap: e[5] }}>
        {error && !s ? <><Hablar solo mensaje={`Hola. ${SOLICITUD[tipo].nombre}.`} /><Superficie><ErrorCarga compacto error={error} reintentar={reintentar} /></Superficie></> : !s ? <Superficie><EsqueletoTarjeta /></Superficie> : hecha ? (
          <>
            <Superficie relleno={e[6]} style={{ gap: e[4] }}>
              <Fila style={{ gap: e[3] }}><Icono n="listo" tamano={30} color="bien" /><Texto tipo="subtitulo" style={{ flex: 1 }} {...{ role: 'status' }}>{hecha.whatsapp ? 'Lista. Envíala desde WhatsApp.' : 'Recibimos tu solicitud.'}</Texto></Fila>
              <Seguimiento solicitud={hecha.solicitud} ahora={ahora()} />
              {hecha.whatsapp ? <Boton icono="whatsapp" onPress={() => void Linking.openURL(hecha.whatsapp!)}>Abrir WhatsApp</Boton>
                : <Texto tipo="nota" color="tinta2">En esta demostración no se abre WhatsApp.</Texto>}
            </Superficie>
            <Boton tono="suave" onPress={() => router.replace('/ayuda' as Href)}>Volver a Ayuda</Boton>
          </>
        ) : (
          <>
            <View style={{ alignSelf: 'flex-start', maxWidth: '90%', backgroundColor: t.superficieAlta, borderRadius: radio.superficie - 4, borderBottomLeftRadius: 6, paddingHorizontal: e[5], paddingVertical: e[4], ...sombra(t) }}>
              <Texto tipo="subtitulo">{PREGUNTA[tipo]}</Texto>
            </View>
            <Entrada etiqueta="Tu mensaje" opcional multiline value={texto} onChangeText={setTexto} maxLength={1000} />
            <ResumenSolicitud tipo={tipo} detalle={texto.trim() || undefined} sistema={s.nombre} alerta={alerta} equipo={equipo} />
            {enviar.error ? <Fila style={{ gap: e[2] }}><Icono n="critica" tamano={18} color="critico" /><Texto tipo="nota" role="alert" style={{ flex: 1 }}>{enviar.error instanceof Error ? enviar.error.message : 'No se pudo enviar. Inténtalo otra vez.'}</Texto></Fila> : null}
            <Boton icono="whatsapp" onPress={mandar} ocupado={enviar.isPending}>Enviar por WhatsApp</Boton>
            {enviar.error ? <Hablar solo mensaje={texto.trim() || undefined} /> : <Hablar />}
          </>
        )}
      </View>
    </Pagina>
  )
}
