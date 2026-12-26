import { View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { useSolicitudes } from '@/datos/cliente'
import { useAlertas } from '@/datos/consultas'
import { useReloj } from '@/reloj/Reloj'
import { e, radio, sombra, useTema } from '@/tema/Tema'
import { ErrorCarga, EsqueletoTarjeta, Icono, Lista, Pagina, Seguimiento, Superficie, Texto, Tocable, useCorte, type NombreIcono } from '@/ui'
import { DelSistema, JuntoAlTitulo, useSistemaActual } from './comun'
import { Bloque } from './piezas'
import { Hablar } from './Soporte'

export const SERVICIOS: { tipo: Api.Solicitud['tipo']; icono: NombreIcono; titulo: string; detalle: string }[] = [
  { tipo: 'problema', icono: 'aviso', titulo: 'Tengo un problema', detalle: 'Algo no va bien' },
  { tipo: 'revision', icono: 'buscar', titulo: 'Quiero una revisión', detalle: 'Que miren cómo está' },
  { tipo: 'mantenimiento', icono: 'llave', titulo: 'Quiero un mantenimiento', detalle: 'Limpieza y ajustes' },
  { tipo: 'expansion', icono: 'panel', titulo: 'Quiero ampliar', detalle: 'Más paneles o batería' },
]

/** Pedir algo: como escribir en un chat. Si hay una alerta, ya va puesta. */
export function Ayuda() {
  const t = useTema(), { corte } = useCorte(), { ahora } = useReloj()
  const { id, detalle: s, error, reintentar } = useSistemaActual()
  const alertas = useAlertas(id).data, solicitudes = useSolicitudes(id)
  const activa = alertas?.find((a) => !a.hasta && a.accion === 'contactar')
  const pedir = (tipo: Api.Solicitud['tipo'], q = '') => `/ayuda/${tipo}?sistema=${id ?? ''}${q}`
  const lista = solicitudes.data ?? []

  const mias = (
    <Bloque titulo="Lo que has pedido">
      <Superficie style={{ paddingVertical: e[2] }}>
        {solicitudes.error ? <ErrorCarga compacto error={solicitudes.error} reintentar={() => void solicitudes.refetch()} />
          : !solicitudes.data ? <EsqueletoTarjeta lineas={2} />
            : lista.length ? <Lista>{lista.map((x) => <View key={x.id} style={{ paddingVertical: e[3] }}><Seguimiento solicitud={x} ahora={ahora()} /></View>)}</Lista>
              : <Texto color="tinta2" style={{ paddingVertical: e[3] }}>Todavía nada.</Texto>}
      </Superficie>
    </Bloque>
  )
  return (
    <Pagina titulo="Ayuda" accion={<JuntoAlTitulo origen={s?.monitoreo?.origen} />} lado={corte === 'escritorio' && (s || !error) ? mias : undefined}>
      <DelSistema origen={s?.monitoreo?.origen} />
      {error && !s ? <View style={{ gap: e[5], maxWidth: 720 }}><Hablar solo /><Superficie><ErrorCarga compacto error={error} reintentar={reintentar} /></Superficie></View> : (
        <View style={{ gap: e[5], maxWidth: 720 }}>
          <View style={{ alignSelf: 'flex-start', maxWidth: '90%', backgroundColor: t.superficieAlta, borderRadius: radio.superficie - 4, borderBottomLeftRadius: 6, paddingHorizontal: e[5], paddingVertical: e[4], ...sombra(t) }}>
            <Texto tipo="subtitulo">¿Qué necesitas?</Texto>
          </View>

          {activa ? (
            <Tocable aria-label={`Escribir sobre: ${activa.titulo}`} href={pedir('problema', `&alerta=${activa.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: e[4], minHeight: 72, padding: e[5], borderRadius: radio.superficie, backgroundColor: t.superficie, ...sombra(t) }}>
              <Icono n={activa.gravedad === 'critica' ? 'critica' : 'aviso'} tamano={28} color={activa.gravedad === 'critica' ? 'critico' : 'atencion'} />
              <View style={{ flex: 1 }}><Texto tipo="textoFuerte">{activa.titulo}</Texto><Texto tipo="nota" color="tinta2">Escribir sobre esto</Texto></View>
              <Icono n="derecha" tamano={16} color="tinta2" />
            </Tocable>
          ) : null}

          <View style={{ gap: e[2], alignItems: 'flex-end' }}>
            {SERVICIOS.map((x) => (
              <Tocable key={x.tipo} aria-label={`${x.titulo}: ${x.detalle}`} href={pedir(x.tipo)} style={{ flexDirection: 'row', alignItems: 'center', gap: e[4], minHeight: 72, width: '92%', maxWidth: 460, paddingHorizontal: e[5], paddingVertical: e[3], borderRadius: radio.superficie - 4, borderBottomRightRadius: 6, backgroundColor: t.superficie, ...sombra(t) }}>
                <View style={{ flex: 1 }}><Texto tipo="textoFuerte">{x.titulo}</Texto><Texto tipo="nota" color="tinta2">{x.detalle}</Texto></View>
                <Icono n={x.icono} tamano={26} />
              </Tocable>
            ))}
          </View>
          <Hablar />
          {corte === 'escritorio' ? null : mias}
        </View>
      )}
    </Pagina>
  )
}
