/** Programar una visita. Si nace de una alerta, un pedido o un hallazgo, ya lo sabe: solo falta cuándo. */
import { useRouter, type Href } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { ErrorDatos } from '@/datos/fuente'
import { useCrearVisita, useEnLinea } from '@/datos/tecnico'
import { useReloj } from '@/reloj/Reloj'
import { diaLocal, inicioDe } from '@/reloj/sol'
import { e, radio, useTema } from '@/tema/Tema'
import { Boton, Entrada, EntradaFecha, Fila, Hoja, Icono, nombreVisita, Segmentos, Texto, Tocable, useAviso, useFlechas } from '@/ui'

export interface Origen { tipo: Api.VisitaResumen['tipo']; que?: string; alertaId?: string; solicitudId?: string; hallazgoId?: string }

/** Los nombres son largos para tres casillas iguales: pastillas que bajan de línea. */
function Tipos({ valor, alCambiar }: { valor: Api.VisitaResumen['tipo']; alCambiar: (v: Api.VisitaResumen['tipo']) => void }) {
  const t = useTema(), valores = ['correctiva', 'preventiva', 'puesta_en_marcha'] as const, flechas = useFlechas(valores, valor, alCambiar)
  return (
    <Fila role="radiogroup" aria-label="Tipo de visita" style={{ flexWrap: 'wrap', gap: 6 }}>
      {valores.map((v, i) => <Tocable key={v} {...flechas(i)} role="radio" aria-checked={v === valor} onPress={() => alCambiar(v)} style={{ minHeight: 48, paddingHorizontal: e[4], justifyContent: 'center', borderRadius: radio.control, backgroundColor: v === valor ? t.accion : t.hundido }}><Texto tipo="nota" color={v === valor ? 'sobreAccion' : 'tinta'}>{nombreVisita(v)}</Texto></Tocable>)}
    </Fila>
  )
}

const HORAS = [{ valor: '8', etiqueta: '8 am' }, { valor: '10', etiqueta: '10 am' }, { valor: '14', etiqueta: '2 pm' }, { valor: '16', etiqueta: '4 pm' }] as const
type Cuando = 'hoy' | 'manana' | 'otro'

export function NuevaVisita({ sistemaId, zona, origen, alCerrar }: { sistemaId: string; zona: string; origen: Origen | null; alCerrar: () => void }) {
  return (
    <Hoja abierta={!!origen} alCerrar={alCerrar} titulo="Nueva visita">
      {origen ? <Forma key={origen.alertaId ?? origen.solicitudId ?? origen.hallazgoId ?? 'libre'} sistemaId={sistemaId} zona={zona} origen={origen} alCerrar={alCerrar} /> : null}
    </Hoja>
  )
}

function Forma({ sistemaId, zona, origen, alCerrar }: { sistemaId: string; zona: string; origen: Origen; alCerrar: () => void }) {
  const ahora = useReloj().ahora(), router = useRouter(), avisar = useAviso(), crear = useCrearVisita(), enLinea = useEnLinea()
  const hoy = diaLocal(ahora, zona), manana = diaLocal(ahora + 86_400_000, zona)
  const [tipo, setTipo] = useState(origen.tipo), [cuando, setCuando] = useState<Cuando>(origen.alertaId ? 'hoy' : 'manana'), [otro, setOtro] = useState<string | null>(null)
  const [hora, setHora] = useState<(typeof HORAS)[number]['valor']>('10'), [motivo, setMotivo] = useState(''), [intento, setIntento] = useState(false)
  const dia = cuando === 'hoy' ? hoy : cuando === 'manana' ? manana : otro
  const pasada = !!dia && dia < hoy
  const guardar = () => {
    setIntento(true)
    if (!dia || pasada) return
    if (!enLinea) return avisar({ texto: 'Sin señal. Programa la visita cuando vuelva.', tono: 'critico' })
    const { alertaId, solicitudId, hallazgoId } = origen
    crear.mutate({ sistemaId, tipo, programada: new Date(inicioDe(dia, zona) + Number(hora) * 3_600_000).toISOString(), motivo: motivo.trim() || undefined, alertaId, solicitudId, hallazgoId }, {
      onSuccess: (v) => { alCerrar(); avisar('Visita programada'); router.push(`/visitas/${v.id}` as Href) },
      onError: (x) => avisar({ texto: x instanceof ErrorDatos ? x.message : 'No se pudo programar.', tono: 'critico' }),
    })
  }
  return (
    <View style={{ gap: e[4] }}>
      {origen.que ? <Fila style={{ gap: e[3] }}><Icono n={origen.alertaId ? 'aviso' : origen.solicitudId ? 'ayuda' : 'llave'} color="tinta2" /><Texto style={{ flex: 1 }}>{origen.que}</Texto></Fila> : null}
      <Tipos valor={tipo} alCambiar={setTipo} />
      <Segmentos etiqueta="Qué día" valor={cuando} alCambiar={setCuando} opciones={[{ valor: 'hoy', etiqueta: 'Hoy' }, { valor: 'manana', etiqueta: 'Mañana' }, { valor: 'otro', etiqueta: 'Otro día' }]} />
      {cuando === 'otro' ? <EntradaFecha etiqueta="Fecha" hoy={hoy} valor={otro} alCambiar={setOtro} /> : null}
      {(intento && !dia) || pasada ? <Texto role="alert" tipo="nota" color="critico">{pasada ? 'Esa fecha ya pasó.' : 'Escribe la fecha.'}</Texto> : null}
      <Segmentos etiqueta="A qué hora" valor={hora} alCambiar={setHora} opciones={HORAS} />
      <Entrada etiqueta={origen.que ? 'Algo más que deba saber' : 'Para qué'} opcional value={motivo} onChangeText={setMotivo} maxLength={500} />
      <Boton ocupado={crear.isPending} onPress={guardar}>Programar</Boton>
    </View>
  )
}
