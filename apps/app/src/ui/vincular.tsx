import { ActivityIndicator, View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { AUSENTE } from '@/formato'
import { e, radio, useTema } from '@/tema/Tema'
import { Fila, Icono, Texto, Tocable, type NombreIcono } from './base'
import { Casilla } from './catalogo'
export { LectorQR } from './LectorQR'

export const METODO: Record<Api.Monitoreo['metodo'], { nombre: string; icono: NombreIcono }> = { qr: { nombre: 'Código QR', icono: 'qr' }, usb: { nombre: 'Cable USB', icono: 'usb' }, wifi: { nombre: 'Wi-Fi', icono: 'wifi' }, bluetooth: { nombre: 'Bluetooth', icono: 'bluetooth' }, manual: { nombre: 'A mano', icono: 'mano' } }

/** Tres barras: cerca, regular, lejos. El dBm no le dice nada a nadie. */
function Senal({ dbm }: { dbm: number | null }) {
  const t = useTema(), n = dbm === null ? 0 : dbm > -60 ? 3 : dbm > -75 ? 2 : 1
  return <Fila aria-label={['Sin señal medida', 'Lejos', 'Señal regular', 'Cerca'][n]} style={{ gap: 3, alignItems: 'flex-end', height: 16 }}>{[1, 2, 3].map((k) => <View key={k} style={{ width: 5, height: 4 + k * 4, borderRadius: 2, backgroundColor: k <= n ? t.tinta : t.linea }} />)}</Fila>
}
/** Equipos Electsun Link a la vista. Mientras se busca, se dice; si no hay, se dice qué revisar. */
export function Cercanos({ links, buscando, alElegir }: { links: readonly Api.LinkCercano[]; buscando?: boolean; alElegir: (l: Api.LinkCercano) => void }) {
  const t = useTema()
  return (
    <View style={{ gap: e[2] }} aria-busy={buscando}>
      {[...links].sort((a, b) => (b.senal ?? -999) - (a.senal ?? -999)).map((l) => (
        <Tocable key={l.linkId} aria-label={`${l.inversor ?? 'Electsun Link'}, ${l.linkId}, por ${METODO[l.metodo].nombre}`} onPress={() => alElegir(l)} style={{ flexDirection: 'row', alignItems: 'center', gap: e[3], minHeight: 64, paddingHorizontal: e[4], paddingVertical: e[2], borderRadius: radio.control + 2, backgroundColor: t.hundido }}>
          <Icono n={METODO[l.metodo].icono} />
          <View style={{ flex: 1, minWidth: 0 }}><Texto tipo="textoFuerte" numberOfLines={1}>{l.inversor ?? 'Inversor sin identificar'}</Texto><Texto tipo="nota" color="tinta2" tabular>{`${l.linkId}${l.simulado ? ', simulado' : ''}`}</Texto></View>
          <Senal dbm={l.senal} />
        </Tocable>
      ))}
      {buscando ? <Fila style={{ gap: e[3], minHeight: 44, justifyContent: 'center' }}><ActivityIndicator size="small" color={t.tinta2} /><Texto tipo="nota" color="tinta2">Buscando equipos cerca…</Texto></Fila>
        : !links.length ? <Texto color="tinta2" centro style={{ paddingVertical: e[4] }}>No aparece ninguno. Revisa que el Link esté encendido y a menos de 10 metros.</Texto> : null}
    </View>
  )
}

export interface Etapa { nombre: string; estado: 'pendiente' | 'en_curso' | 'listo' | 'fallo'; detalle?: string }
/** Buscar, conectar, reconocer, primera lectura. Una avería se queda en su etapa con lo que hay que hacer. */
export function ProgresoVinculo({ etapas }: { etapas: readonly Etapa[] }) {
  const t = useTema()
  return (
    <View role="list" aria-live="polite" style={{ gap: 0 }}>
      {etapas.map((x, i) => (
        <Fila key={x.nombre} role="listitem" aria-label={`${x.nombre}: ${{ pendiente: 'pendiente', en_curso: 'en curso', listo: 'listo', fallo: 'falló' }[x.estado]}${x.detalle ? `. ${x.detalle}` : ''}`} style={{ gap: e[4], alignItems: 'flex-start' }}>
          <View style={{ width: 28, alignItems: 'center', alignSelf: 'stretch' }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: x.estado === 'listo' ? t.accion : t.hundido }}>
              {x.estado === 'en_curso' ? <ActivityIndicator size="small" color={t.tinta} /> : x.estado === 'pendiente' ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.tinta2 }} /> : <Icono n={x.estado === 'fallo' ? 'critica' : 'listo'} tamano={16} color={x.estado === 'fallo' ? 'critico' : 'sobreAccion'} />}
            </View>
            {i < etapas.length - 1 ? <View style={{ width: 2, flex: 1, minHeight: 14, backgroundColor: x.estado === 'listo' ? t.accion : t.linea }} /> : null}
          </View>
          <View style={{ flex: 1, paddingTop: 2, paddingBottom: e[4] }}><Texto tipo={x.estado === 'en_curso' || x.estado === 'fallo' ? 'textoFuerte' : 'texto'} color={x.estado === 'pendiente' ? 'tinta2' : 'tinta'}>{x.nombre}</Texto>{x.detalle ? <Texto tipo="nota" color="tinta2">{x.detalle}</Texto> : null}</View>
        </Fila>
      ))}
    </View>
  )
}

/** Lo que el equipo dice de sí mismo frente a lo que estaba cargado. Solo se marca lo que el servidor deja aplicar. */
export function Detectado({ filas, elegidos, alCambiar }: { filas: Api.Escaneo['deducido']; elegidos: readonly string[]; alCambiar: (campos: string[]) => void }) {
  return (
    <View style={{ gap: 2 }}>
      {filas.map((f) => {
        const si = elegidos.includes(f.campo), estado = f.coincide === null ? 'nuevo' : f.coincide ? 'coincide' : 'no coincide'
        const dentro = <View style={{ flex: 1 }}><Texto tipo="nota" color="tinta2">{f.campo}</Texto><Texto tipo="textoFuerte">{f.valor || AUSENTE}</Texto></View>
        const marca = <Fila style={{ gap: 5 }}><Icono n={f.coincide === null ? 'mas' : f.coincide ? 'listo' : 'aviso'} tamano={16} color={f.coincide === false ? 'atencion' : 'tinta2'} /><Texto tipo="minima" color={f.coincide === false ? 'atencion' : 'tinta2'}>{estado}</Texto></Fila>
        return f.aplicable ? <Casilla key={f.campo} marcada={si} alCambiar={(v) => alCambiar(v ? [...elegidos, f.campo] : elegidos.filter((x) => x !== f.campo))} etiqueta={`Pasar al perfil: ${f.campo}, ${f.valor}`}>{dentro}{marca}</Casilla>
          : <Fila key={f.campo} style={{ gap: e[3], minHeight: 56, paddingLeft: 40 }}>{dentro}{marca}</Fila>
      })}
    </View>
  )
}
