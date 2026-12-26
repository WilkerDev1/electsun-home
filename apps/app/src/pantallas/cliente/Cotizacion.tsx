import { useLocalSearchParams, useRouter, type Href } from 'expo-router'
import { View } from 'react-native'
import { useCotizaciones, useResponderCotizacion, useVisita } from '@/datos/cliente'
import { fechaLarga, mayuscula } from '@/formato'
import { useReloj } from '@/reloj/Reloj'
import { e } from '@/tema/Tema'
import { ErrorCarga, EsqueletoTarjeta, FilaEnlace, Pagina, Superficie, TarjetaCotizacion, useAviso, useDia, Vacio } from '@/ui'
import { useSistemaActual } from './comun'
import { useVolver } from './piezas'

/** Una cotización: qué es, cuánto cuesta y de qué visita salió. Aceptar pide confirmación. */
export function Cotizacion() {
  const { id: cotizacion } = useLocalSearchParams<{ id: string }>(), { id } = useSistemaActual()
  const q = useCotizaciones(id), c = q.data?.find((x) => x.id === cotizacion), visita = useVisita(c?.visitaId ?? undefined).data
  const responder = useResponderCotizacion(), avisar = useAviso(), router = useRouter(), volver = useVolver('/sistema/salud'), dia = useDia(), { jornada } = useReloj()
  return (
    <Pagina titulo="Cotización" volver={volver}>
      <View style={{ maxWidth: 640, gap: e[5] }}>
        {c ? (
          <>
            <TarjetaCotizacion cotizacion={c} ocupado={responder.isPending} alResponder={(acepta) => responder.mutate({ id: c.id, acepta }, {
              onSuccess: () => avisar(acepta ? 'Cotización aceptada. Te escribimos para la fecha.' : 'Cotización rechazada'),
              onError: (x) => avisar({ texto: x instanceof Error ? x.message : 'No se pudo enviar tu respuesta', tono: 'critico' }),
            })} />
            {visita ? (
              <Superficie style={{ paddingVertical: e[2] }}>
                <FilaEnlace icono="documento" titulo="Salió de este informe" detalle={mayuscula(fechaLarga(dia(visita.cerrada ?? visita.programada), jornada.dia))} alPulsar={() => router.push(`/sistema/visita/${visita.id}` as Href)} />
              </Superficie>
            ) : null}
          </>
        ) : <Superficie>{q.error ? <ErrorCarga error={q.error} reintentar={() => void q.refetch()} /> : q.data ? <Vacio icono="recibo" titulo="No encontramos esa cotización" accion="Ver la salud" alPulsar={() => router.replace('/sistema/salud' as Href)} /> : <EsqueletoTarjeta />}</Superficie>}
      </View>
    </Pagina>
  )
}
