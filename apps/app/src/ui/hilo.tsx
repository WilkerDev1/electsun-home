/**
 * El hilo de un problema: de dónde salió, la visita, el informe, la cotización y la reparación. Es una secuencia de verdad,
 * así que se dibuja como una línea; cada eslabón lleva a su pantalla.
 */
import { View } from 'react-native'
import { e, radio, useTema } from '@/tema/Tema'
import { Fila, LETRA_GRANDE, Texto, Tocable, useCorte } from './base'

export interface Eslabon { clave: string; nombre: string; detalle?: string | null; estado: 'hecho' | 'aqui' | 'viene'; alPulsar?: () => void; href?: string }

export function Hilo({ eslabones }: { eslabones: readonly Eslabon[] }) {
  const t = useTema(), grande = useCorte().escala >= LETRA_GRANDE
  if (eslabones.length < 2) return null
  // Con letra grande los nombres no caben lado a lado: la misma línea, de arriba abajo.
  if (grande) return (
    <View role="list" aria-label="Cómo llegó hasta aquí y qué sigue">
      {eslabones.map((x) => (
        <Tocable key={x.clave} inerte={!(x.alPulsar || x.href)} role={x.alPulsar || x.href ? 'link' : 'listitem'} href={x.href} onPress={x.alPulsar} aria-current={x.estado === 'aqui' ? 'step' : undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: e[3], minHeight: 48 }}>
          <View aria-hidden style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: x.estado === 'viene' ? 'transparent' : x.estado === 'aqui' ? t.accion : t.tinta2, boxShadow: x.estado === 'viene' ? `inset 0px 0px 0px 2px ${t.tinta2}` : undefined }} />
          <Texto tipo={x.estado === 'aqui' ? 'textoFuerte' : 'nota'} color={x.estado === 'viene' ? 'tinta2' : 'tinta'} style={{ flex: 1 }}>{[x.nombre, x.detalle].filter(Boolean).join(', ')}</Texto>
        </Tocable>
      ))}
    </View>
  )
  return (
    <Fila role="list" aria-label="Cómo llegó hasta aquí y qué sigue" style={{ alignItems: 'stretch' }}>
      {eslabones.map((x, i) => {
        const punto = x.estado === 'hecho' ? { backgroundColor: t.tinta2, width: 11, height: 11 } : x.estado === 'aqui' ? { backgroundColor: t.accion, width: 15, height: 15, boxShadow: `0px 0px 0px 4px ${t.hundido}` } : { width: 11, height: 11, boxShadow: `inset 0px 0px 0px 2px ${t.tinta2}` }
        const linea = (lado: boolean, lleno: boolean) => <View style={{ flex: 1, height: 2, backgroundColor: !lado ? 'transparent' : lleno ? t.tinta2 : t.linea }} />
        return (
          <Tocable key={x.clave} inerte={!(x.alPulsar || x.href)} role={x.alPulsar || x.href ? 'link' : 'listitem'} href={x.href} onPress={x.alPulsar} aria-current={x.estado === 'aqui' ? 'step' : undefined}
            aria-label={`${x.nombre}${x.detalle ? `, ${x.detalle}` : ''}${x.estado === 'hecho' ? ', hecho' : x.estado === 'aqui' ? ', aquí' : ', falta'}`} style={{ flex: 1, minWidth: 0, minHeight: 52, alignItems: 'center', gap: 4, borderRadius: radio.control }}>
            <Fila aria-hidden style={{ alignSelf: 'stretch', height: 23 }}>
              {linea(i > 0, x.estado !== 'viene')}
              <View style={[{ borderRadius: 8, marginHorizontal: 5 }, punto]} />
              {linea(i < eslabones.length - 1, eslabones[i + 1]?.estado !== 'viene' && x.estado === 'hecho')}
            </Fila>
            <View style={{ alignItems: 'center', paddingHorizontal: e[1] }}>
              <Texto tipo="minima" centro numberOfLines={1} color={x.estado === 'viene' ? 'tinta2' : 'tinta'}>{x.nombre}</Texto>
              {x.detalle ? <Texto tipo="minima" color="tinta2" centro numberOfLines={2}>{x.detalle}</Texto> : null}
            </View>
          </Tocable>
        )
      })}
    </Fila>
  )
}
