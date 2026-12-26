import { useLocalSearchParams, useRouter, type Href } from 'expo-router'
import { View } from 'react-native'
import type { Api } from '@electsun/contratos'
import type { ColorTema } from '@electsun/tokens'
import { useAlertas } from '@/datos/consultas'
import { fechaLarga, hace, horaEn, mayuscula } from '@/formato'
import { useReloj } from '@/reloj/Reloj'
import { diaLocal } from '@/reloj/sol'
import { e } from '@/tema/Tema'
import { Boton, ErrorCarga, EsqueletoTarjeta, Fila, FilaEnlace, Icono, ICONO_ASUNTO, Lista, Pagina, Superficie, Texto, Titulo, Vacio } from '@/ui'
import { equipoDeAlerta, EQUIPO, QUE_HACER, useSistemaActual } from './comun'
import { useVolver } from './piezas'

const COLOR: Record<Api.Alerta['gravedad'], ColorTema> = { info: 'tinta', aviso: 'atencion', critica: 'critico' }
const NOMBRE: Record<Api.Alerta['gravedad'], string> = { info: 'Para que lo sepas', aviso: 'Aviso', critica: 'Urgente' }

/** Qué pasó, desde cuándo, qué hacer y a dónde ir desde aquí. */
export function Alerta() {
  const { id: alertaId } = useLocalSearchParams<{ id: string }>(), { id, detalle: s, error } = useSistemaActual()
  const q = useAlertas(id), a = q.data?.find((x) => x.id === alertaId), router = useRouter(), volver = useVolver('/sistema/salud'), { ahora, jornada } = useReloj()
  const ir = (r: string) => router.push(r as Href)
  if (!a || !s) return (
    <Pagina titulo="Aviso" volver={volver}>
      <Superficie>{error ?? q.error ? <ErrorCarga error={error ?? q.error} reintentar={() => void q.refetch()} /> : q.data && s ? <Vacio icono="listo" titulo="Ese aviso ya no está" accion="Ver la salud" alPulsar={() => router.replace('/sistema/salud' as Href)} /> : <EsqueletoTarjeta />}</Superficie>
    </Pagina>
  )
  const zona = s.zonaHoraria, desde = Date.parse(a.desde), hasta = a.hasta ? Date.parse(a.hasta) : null, dia = diaLocal(desde, zona)
  const equipo = equipoDeAlerta(a.asunto), q2 = equipo ? s.equipos.find((x) => x.tipo === equipo) : undefined
  const cuando = (t: number) => `${mayuscula(fechaLarga(diaLocal(t, zona), jornada.dia))}, ${horaEn(new Date(t).toISOString(), zona)}`
  const duro = hasta ? Math.max(1, Math.round((hasta - desde) / 60_000)) : null
  const urgente = !a.hasta && a.accion === 'contactar'
  return (
    <Pagina titulo={NOMBRE[a.gravedad]} volver={volver}>
      <View style={{ maxWidth: 720, gap: e[5] }}>
        <Superficie relleno={e[6]} style={{ gap: e[4] }}>
          <Icono n={a.hasta ? 'listo' : ICONO_ASUNTO[a.asunto]} tamano={40} color={a.hasta ? 'tinta2' : COLOR[a.gravedad]} />
          <View style={{ gap: e[2] }}>
            <Titulo nivel={2} tipo="titulo">{a.titulo}</Titulo>
            <Texto>{a.detalle}</Texto>
          </View>
          <View style={{ gap: 2 }}>
            <Texto tipo="nota" color="tinta2">{`Empezó: ${cuando(desde)}`}</Texto>
            <Texto tipo="nota" color="tinta2">{hasta ? `Se resolvió ${hace(ahora() - hasta)}, duró ${duro! < 90 ? `${duro} minutos` : `${Math.round(duro! / 60)} horas`}` : `Sigue así ${hace(ahora() - desde)}`.replace('Sigue así ahora', 'Acaba de empezar')}</Texto>
          </View>
          {/* Cuando hay que escribirnos, el botón ya es la indicación. */}
          {!a.hasta && !urgente ? <Fila style={{ gap: e[3] }}><Icono n={a.accion === 'ninguna' ? 'listo' : 'info'} color={a.accion === 'ninguna' ? 'tinta' : COLOR[a.gravedad]} /><Texto tipo="textoFuerte" style={{ flex: 1 }}>{QUE_HACER[a.accion]}</Texto></Fila> : null}
          {urgente ? <Boton icono="whatsapp" onPress={() => ir(`/ayuda/problema?alerta=${a.id}&sistema=${id}`)}>Escribir a Electsun</Boton> : null}
        </Superficie>
        <Superficie style={{ paddingVertical: e[2] }}>
          <Lista>
            <FilaEnlace icono="energia" titulo="Ver ese día" detalle="Cuánto daba el sol y de dónde salía la luz" alPulsar={() => ir(`/energia?periodo=dia&fecha=${dia}`)} />
            {q2 ? <FilaEnlace icono={EQUIPO[q2.tipo].icono} titulo={`Ver ${q2.tipo === 'monitoreo' ? 'el monitoreo' : q2.tipo === 'bateria' ? 'la batería' : 'el inversor'}`} detalle={`${q2.marca} ${q2.modelo}`} alPulsar={() => ir(`/sistema/equipo/${q2.id}?sistema=${id}`)} /> : null}
            {urgente ? null : <FilaEnlace icono="whatsapp" titulo="Pedir ayuda con esto" alPulsar={() => ir(`/ayuda/problema?alerta=${a.id}&sistema=${id}`)} />}
          </Lista>
        </Superficie>
      </View>
    </Pagina>
  )
}
