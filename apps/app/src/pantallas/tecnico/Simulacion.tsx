/** Mandos de la planta emulada. No tocan ningún equipo: solo cambian lo que inventa la simulación. */
import { View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { useAjustarEmulador, useEmulador } from '@/datos/tecnico'
import { horaEn } from '@/formato'
import { e, radio, useTema } from '@/tema/Tema'
import { Boton, Casilla, Fila, Icono, Segmentos, Texto, Titulo, useAviso } from '@/ui'

type Falla = NonNullable<Api.EstadoEmulador['fallas']>[number]
const FALLAS: { valor: string; etiqueta: string }[] = [
  { valor: 'string_caido', etiqueta: 'Un string deja de producir' }, { valor: 'aislamiento', etiqueta: 'Falla de aislamiento' }, { valor: 'sobretemperatura', etiqueta: 'Inversor muy caliente' },
  { valor: 'bms_sin_comunicacion', etiqueta: 'La batería no responde' }, { valor: 'panel_sucio', etiqueta: 'Paneles sucios' },
]

export function Simulacion({ sistemaId, zona, tipo }: { sistemaId: string; zona: string; tipo: Api.TipoSistema }) {
  const q = useEmulador(sistemaId), ajustar = useAjustarEmulador(sistemaId), avisar = useAviso(), t = useTema(), x = q.data
  if (!x) return null
  const mandar = (e2: Parameters<typeof ajustar.mutate>[0]) => ajustar.mutate(e2, { onError: () => avisar({ texto: 'La simulación no respondió.', tono: 'critico' }) })
  const nubes = x.nubes < 0.35 ? '0' : x.nubes < 0.75 ? '0.6' : '1'
  const hora = x.velocidad === 1 && !x.pausado ? 'real' : null
  return (
    <View role="group" aria-label="Simulación" style={{ gap: e[4], borderRadius: radio.superficie, backgroundColor: t.hundido, padding: e[4] }}>
      <Fila style={{ gap: e[3] }}>
        <Icono n="info" />
        <View style={{ flex: 1 }}><Titulo nivel={3}>Simulación</Titulo><Texto tipo="nota" color="tinta2">{`Planta inventada, ${horaEn(x.horaSimulada, zona)}. No toca ningún equipo real.`}</Texto></View>
      </Fila>
      {tipo !== 'aislado' ? <Boton tono="suave" icono={x.redPresente ? 'torre' : 'listo'} onPress={() => mandar({ redPresente: !x.redPresente })}>{x.redPresente ? 'Cortar la luz de la calle' : 'Devolver la luz'}</Boton> : null}
      <Segmentos etiqueta="Cielo" valor={nubes} alCambiar={(n) => mandar({ nubes: Number(n) })} opciones={[{ valor: '0', etiqueta: 'Despejado' }, { valor: '0.6', etiqueta: 'Nublado' }, { valor: '1', etiqueta: 'Cubierto' }]} />
      <Segmentos etiqueta="Hora" valor={hora} alCambiar={(h) => mandar(h === 'real' ? { hora: null } : { hora: horaDeHoy(x.horaSimulada, zona, h === 'mediodia' ? 12 : 21), velocidad: 1 })} opciones={[{ valor: 'real', etiqueta: 'La de ahora' }, { valor: 'mediodia', etiqueta: 'Mediodía' }, { valor: 'noche', etiqueta: 'Noche' }]} />
      <View>
        {FALLAS.filter((f) => tipo !== 'inyeccion' || f.valor !== 'bms_sin_comunicacion').map((f) => {
          const si = x.fallas.includes(f.valor)
          return <Casilla key={f.valor} etiqueta={f.etiqueta} marcada={si} alCambiar={(v) => mandar({ fallas: (v ? [...x.fallas, f.valor] : x.fallas.filter((k) => k !== f.valor)) as Falla[] as never })} />
        })}
      </View>
    </View>
  )
}
/** Esa hora, el mismo día en el lugar del sistema. República Dominicana no cambia de horario. */
const horaDeHoy = (iso: string, zona: string, h: number) => {
  const dia = new Date(iso).toLocaleDateString('en-CA', { timeZone: zona })
  return new Date(Date.parse(`${dia}T${String(h).padStart(2, '0')}:00:00-04:00`)).toISOString()
}
