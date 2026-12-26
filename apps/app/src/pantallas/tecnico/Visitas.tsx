/** Visitas: lo que quedó a medias primero, la ruta de hoy y lo que viene. Para el administrador, además, lo que espera validación. */
import { useRouter, type Href } from 'expo-router'
import { View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { useSesion } from '@/datos/consultas'
import { useEnLinea, usePendientes, usePrecargar } from '@/datos/tecnico'
import { fechaLarga, mayuscula } from '@/formato'
import { useReloj } from '@/reloj/Reloj'
import { diaLocal } from '@/reloj/sol'
import { e, radio, useTema } from '@/tema/Tema'
import { Fila, Icono, Texto, Titulo, Vacio, VisitaDelDia } from '@/ui'
import { Panel, useDosColumnas } from '@/ui/maestro'
import { Carga, SinSenal } from './comunes'
import { agendar, paraLlevar, type Agenda } from './logica'

export function useAgenda() {
  const q = usePendientes(), { jornada, lugar } = useReloj()
  const dia = (iso: string) => diaLocal(Date.parse(iso), lugar.zonaHoraria)
  return { q, hoy: jornada.dia, agenda: agendar(q.data ?? [], jornada.dia, dia) }
}
/** La que toca ahora: la avería que urge; si no, para validar (administrador), a medias, atrasada, de hoy o la siguiente. */
export const laQueToca = (a: Agenda, admin: boolean) => a.urgentes[0] ?? (admin ? a.validar[0] : undefined) ?? a.aMedias[0] ?? a.atrasadas[0] ?? a.hoy[0] ?? a.proximas[0]?.visitas[0] ?? a.validar[0]

export function ListaVisitas({ elegida }: { elegida?: string }) {
  const router = useRouter(), dos = useDosColumnas(), enLinea = useEnLinea(), { usuario } = useSesion(), admin = usuario?.rol === 'administrador'
  const { q, hoy, agenda: a } = useAgenda()
  usePrecargar(paraLlevar(a))
  const toca = laQueToca(a, admin)
  const abrir = (id: string) => router.push(`/visitas/${id}` as Href)
  const manana = a.proximas[0]?.dia === sumar(hoy, 1)
  const grupos: { nombre: string; visitas: Api.VisitaResumen[] }[] = [
    { nombre: 'Urgente', visitas: a.urgentes },
    ...(admin ? [{ nombre: 'Por validar', visitas: a.validar }] : []),
    { nombre: 'A medias', visitas: a.aMedias },
    { nombre: 'Atrasadas', visitas: a.atrasadas },
    { nombre: 'Hoy', visitas: a.hoy },
    ...a.proximas.map((p, i) => ({ nombre: i === 0 && manana ? 'Mañana' : mayuscula(fechaLarga(p.dia, hoy)), visitas: p.visitas })),
  ].filter((g) => g.visitas.length)
  return (
    <Panel lista titulo="Visitas" detalle={mayuscula(fechaLarga(hoy, hoy))} tope={640}>
      <SinSenal />
      <Carga q={q}>
        {() => (!grupos.length
          ? <Vacio icono="calendario" titulo="Nada pendiente" detalle="Las visitas se crean desde cada sistema, o cuando un cliente pide una." accion="Ver sistemas" alPulsar={() => router.push('/clientes' as Href)} />
          : (
            <View style={{ gap: e[5] }}>
              {grupos.map((g) => (
                <View key={g.nombre} role="list" aria-label={g.nombre} style={{ gap: e[2] }}>
                  <Fila style={{ gap: e[2], paddingHorizontal: 2 }}><Titulo nivel={2} tipo="subtitulo">{g.nombre}</Titulo>{g.visitas.length > 1 ? <Texto tipo="nota" color="tinta2" tabular>{g.visitas.length}</Texto> : null}</Fila>
                  <View>
                    {g.visitas.map((v, i) => (
                      <Parada key={v.id} primera={i === 0 || (!dos && g.visitas[i - 1]!.id === toca?.id)} ultima={i === g.visitas.length - 1} grande={!dos && v.id === toca?.id} elegida={dos && v.id === elegida}>
                        <VisitaDelDia visita={v} destacada={!dos && v.id === toca?.id} alEmpezar={() => abrir(v.id)} href={`/visitas/${v.id}`} />
                      </Parada>
                    ))}
                  </View>
                </View>
              ))}
              {enLinea && paraLlevar(a).length ? <Fila style={{ gap: 8, justifyContent: 'center' }}><Icono n="nubeLista" tamano={18} color="tinta2" /><Texto tipo="minima" color="tinta2">Las de hoy quedan en el teléfono por si no hay señal</Texto></Fila> : null}
            </View>
          ))}
      </Carga>
    </Panel>
  )
}

/** La ruta del día como una línea: cada parada en su sitio. La que toca va en grande y ya trae sus botones. */
function Parada({ children, primera, ultima, grande, elegida }: { children: React.ReactNode; primera: boolean; ultima: boolean; grande?: boolean; elegida?: boolean }) {
  const t = useTema()
  if (grande) return <View role="listitem" style={{ paddingBottom: ultima ? 0 : e[2] }}>{children}</View>
  return (
    <View role="listitem" aria-current={elegida ? 'true' : undefined} style={{ flexDirection: 'row', alignItems: 'stretch', borderRadius: radio.superficie - 6, backgroundColor: elegida ? t.superficie : 'transparent' }}>
      <View aria-hidden style={{ width: 26, alignItems: 'center' }}>
        <View style={{ width: 2, height: 20, backgroundColor: primera ? 'transparent' : t.linea }} />
        <View style={{ width: 10, height: 10, borderRadius: 5, boxShadow: `inset 0px 0px 0px 2px ${t.tinta2}`, backgroundColor: elegida ? t.tinta : 'transparent' }} />
        <View style={{ width: 2, flex: 1, backgroundColor: ultima ? 'transparent' : t.linea }} />
      </View>
      <View style={{ flex: 1, minWidth: 0, paddingRight: e[2] }}>{children}</View>
    </View>
  )
}
const sumar = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
