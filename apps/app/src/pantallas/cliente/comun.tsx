/** Lo que comparten las pantallas del cliente: qué sistema se mira, su encabezado y los nombres de las cosas. */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useLocalSearchParams } from 'expo-router'
import { useEffect, useRef } from 'react'
import { View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { sistemaDemo } from '@/datos/demo/escenario'
import { useSistema, useSistemaElegido } from '@/datos/consultas'
import type { Tramo } from '@/escena/flujos'
import { useReloj } from '@/reloj/Reloj'
import { AvisoDemo, CambiarSistema, Cuenta, Fila, Titulo, useCorte, useMargenes, type NombreIcono } from '@/ui'

/** El sistema que se está mirando, con su detalle, y el reloj puesto en su lugar. Si la dirección dice `?sistema=`, manda ese. */
export function useSistemaActual() {
  const lista = useSistemaElegido(), { sistema: pedido } = useLocalSearchParams<{ sistema?: string }>()
  const { elegir, data, sistema } = lista
  // Un enlace a una cosa de otro sistema lo deja elegido: así el resto de la app habla del mismo.
  useEffect(() => { if (pedido && data?.some((s) => s.id === pedido)) elegir(pedido) }, [pedido, data, elegir])
  const id = pedido && data?.some((s) => s.id === pedido) ? pedido : sistema?.id
  const resumen = data?.find((s) => s.id === id)
  const detalle = useSistema(id), d = detalle.data, { ponerLugar } = useReloj()
  useEffect(() => { if (d) ponerLugar({ latitud: d.latitud, longitud: d.longitud, zonaHoraria: d.zonaHoraria }) }, [d, ponerLugar])
  const error = lista.error ?? (d ? null : detalle.error)
  return { id, resumen, detalle: d, cargando: !d && !error, error, reintentar: () => { void lista.refetch(); void detalle.refetch() }, varios: (data?.length ?? 0) > 1 }
}

const ELEGIDO = 'electsun.sistema'
/** Al recargar, el cliente sigue en el sistema que estaba mirando. La demostración con `?sistema=aislado` manda sobre lo guardado. */
export function useRecordarSistema() {
  const { data, sistema, elegir } = useSistemaElegido(), listo = useRef(false)
  useEffect(() => {
    if (!data || listo.current) return
    if (sistemaDemo()) { listo.current = true; return }
    void AsyncStorage.getItem(ELEGIDO).then((x) => { if (x && data.some((s) => s.id === x)) elegir(x) }).catch(() => {}).finally(() => { listo.current = true })
  }, [data, elegir])
  useEffect(() => { if (listo.current && sistema) void AsyncStorage.setItem(ELEGIDO, sistema.id).catch(() => {}) }, [sistema?.id]) // eslint-disable-line react-hooks/exhaustive-deps
}

type Origen = 'real' | 'emulado' | 'grabado' | null | undefined
/** El menú ancho dice de qué sistema se habla; el estrecho no, y entonces va junto al título. */
export function JuntoAlTitulo({ origen }: { origen?: Origen }) {
  const { lado } = useCorte(), { menu } = useMargenes()
  return !lado || menu > 150 ? null : <Fila style={{ gap: 12, flexShrink: 1, minWidth: 0 }}><AvisoDemo origen={origen} corto /><View style={{ flexShrink: 1, minWidth: 0 }}><CambiarSistema /></View></Fila>
}
/** Título de las pantallas del cliente que llevan su propio cielo. */
export const Cabecera = ({ titulo, origen }: { titulo: string; origen?: Origen }) => (
  <>
    <Fila style={{ justifyContent: 'space-between', gap: 16, minHeight: 44 }}><Titulo nivel={1}>{titulo}</Titulo><JuntoAlTitulo origen={origen} />{useCorte().lado ? null : <Cuenta />}</Fila>
    <DelSistema origen={origen} />
  </>
)
/** En el teléfono, debajo del título: de qué sistema se habla y si los datos son de ejemplo. */
export function DelSistema({ origen }: { origen?: Origen }) {
  const { lado, ancho, escala } = useCorte()
  if (lado) return null
  return (
    <Fila style={{ justifyContent: 'space-between', gap: 8, minHeight: 44, marginTop: -18, flexWrap: 'wrap' }}>
      <View style={{ flexShrink: 1, maxWidth: '100%' }}><CambiarSistema /></View>
      <AvisoDemo origen={origen} corto={ancho / escala < 350 ? 'mas' : true} />
    </Fila>
  )
}

export const TIPO_SISTEMA: Record<Api.TipoSistema, { nombre: string; dice: string }> = {
  hibrido: { nombre: 'Híbrido', dice: 'Guarda en la batería y tiene la calle de respaldo.' },
  inyeccion: { nombre: 'De inyección', dice: 'Usa el sol y manda a la calle lo que sobra.' },
  aislado: { nombre: 'Aislado', dice: 'Vive de sus paneles y su batería, sin la calle.' },
}

/** `tramo`: el cable que se enciende. `vista`: a dónde se acerca la casa para verlo (los equipos están en la pared). */
export const EQUIPO: Record<Api.EquipoInstalado['tipo'], { nombre: string; varios: string; icono: NombreIcono; tramo: Tramo; vista: Tramo }> = {
  panel: { nombre: 'Panel', varios: 'paneles', icono: 'panel', tramo: 'paneles', vista: 'paneles' }, inversor: { nombre: 'Inversor', varios: 'inversores', icono: 'inversor', tramo: 'casa', vista: 'bateria' },
  bateria: { nombre: 'Batería', varios: 'baterías', icono: 'bateria', tramo: 'bateria', vista: 'bateria' }, monitoreo: { nombre: 'Monitoreo', varios: 'monitoreos', icono: 'monitoreo', tramo: 'casa', vista: 'bateria' },
  otro: { nombre: 'Equipo', varios: 'equipos', icono: 'caja', tramo: 'casa', vista: 'casa' },
}
export const nombreEquipo = (q: Api.EquipoInstalado) => (q.cantidad > 1 ? `${q.cantidad} ${EQUIPO[q.tipo].varios}` : EQUIPO[q.tipo].nombre)

const DE_EQUIPO: Partial<Record<Api.Asunto, Api.EquipoInstalado['tipo']>> = {
  falla_equipo: 'inversor', aviso_equipo: 'inversor', inversor_caliente: 'inversor', bateria_baja: 'bateria', bateria_caliente: 'bateria', bateria_sin_lectura: 'bateria', sin_conexion: 'monitoreo',
}
/** De qué equipo habla una alerta, si habla de alguno. Sale del `asunto`, nunca del texto. */
export const equipoDeAlerta = (asunto: Api.Asunto) => DE_EQUIPO[asunto] ?? null
const HALLAZGO_DE: Partial<Record<Api.Hallazgo['tipo'], Api.EquipoInstalado['tipo']>> = { suciedad: 'panel', sombra: 'panel', aves: 'panel', danio_fisico: 'panel', inversor: 'inversor', bateria: 'bateria', monitoreo: 'monitoreo' }
export const equipoDeHallazgo = (tipo: Api.Hallazgo['tipo']) => HALLAZGO_DE[tipo] ?? null

export const QUE_HACER: Record<Api.Alerta['accion'], string> = {
  ninguna: 'No tienes que hacer nada.', contactar: 'Escríbenos para revisarlo.', revisar_breaker: 'Revisa el interruptor y el internet.', esperar: 'Espera un momento: suele arreglarse solo.',
}
