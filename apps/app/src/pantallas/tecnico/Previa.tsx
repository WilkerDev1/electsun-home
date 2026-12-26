/** Antes de empezar: por qué se va, a quién, cómo llegar y qué marca el sistema ahora mismo. */
import { useRouter, type Href } from 'expo-router'
import { useMemo } from 'react'
import { View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { useAhora, useVisitas } from '@/datos/consultas'
import { useHallazgosDe, useSistemaGuardado } from '@/datos/tecnico'
import { hace, horaEn, fechaLarga, mayuscula } from '@/formato'
import { useReloj } from '@/reloj/Reloj'
import { e } from '@/tema/Tema'
import { AccionesFijas, Boton, BotonIcono, Contacto, Etiqueta, Fila, FilaHallazgo, Icono, ICONO_ASUNTO, LETRA_GRANDE, Lista, nombreVisita, SOLICITUD, Texto, Titulo, useCorte, useDia } from '@/ui'
import { Panel, Seccion } from '@/ui/maestro'
import { Unifilar } from '@/ui/unifilar'
import { SinSenal } from './comunes'
import { HiloVisita, useOrigen } from './HiloVisita'
import { codigoDe, paraCampo, precaucionDe } from './logica'
import { unifilar } from './unifilarDatos'

export function Previa({ v, alEmpezar, ocupado, aviso }: { v: Api.Visita; alEmpezar: () => void; ocupado?: boolean; aviso?: string | null }) {
  const router = useRouter(), dia = useDia(), { jornada, lugar, ahora } = useReloj(), o = useOrigen(v), grande = useCorte().escala >= LETRA_GRANDE
  const s = useSistemaGuardado(v.sistemaId), lectura = useAhora(v.sistemaId), visitas = useVisitas(v.sistemaId)
  const anteriores = useHallazgosDe(visitas.data).datos.filter((h) => h.visita.id !== v.id && h.hallazgo.estado === 'abierto')
  const datos = useMemo(() => (s.data ? unifilar(s.data, lectura.data, o.alerta ? [paraCampo(o.alerta)] : []) : null), [s.data, lectura.data, o.alerta])
  const c = v.contacto, curso = v.estado === 'en_curso', d = dia(v.programada)
  // Con una falla del equipo, lo primero es cuál es y si hay riesgo; el motivo escrito, si dice otra cosa.
  const falla = o.alerta ? codigoDe(o.alerta.tecnico) : null, cuidado = falla ? precaucionDe(falla.falla) : null
  const titulo = falla ? paraCampo(o.alerta!).titulo : v.motivo ?? nombreVisita(v.tipo), motivo = falla && v.motivo && v.motivo !== o.alerta!.titulo ? v.motivo : null
  return (
    <Panel titulo={v.sistema} detalle={`${d === jornada.dia ? 'Hoy' : mayuscula(fechaLarga(d, jornada.dia))}, ${horaEn(v.programada, lugar.zonaHoraria)}`} volver="/visitas" sinBarra
      accion={v.tipo === 'correctiva' ? <Etiqueta tono="critico">Reparación</Etiqueta> : null}
      pie={<AccionesFijas aviso={aviso}>
        {grande ? <BotonIcono n="panel" etiqueta="Ver el sistema" href={`/clientes/${v.sistemaId}`} style={{ minWidth: 52, minHeight: 52 }} />
          : <Boton tono="suave" icono="panel" href={`/clientes/${v.sistemaId}`} style={{ flex: 1 }}>Sistema</Boton>}
        <Boton ocupado={ocupado} onPress={alEmpezar} style={{ flex: 2 }}>{curso ? 'Continuar' : 'Empezar'}</Boton>
      </AccionesFijas>}>
      <SinSenal />
      <HiloVisita v={v} />
      <Seccion>
        <View style={{ gap: e[2], paddingVertical: e[1] }}>
          <Fila style={{ gap: e[3], alignItems: 'flex-start' }}>
            <Icono n={o.alerta ? ICONO_ASUNTO[o.alerta.asunto] : v.solicitudId ? 'whatsapp' : v.hallazgoId ? 'llave' : 'calendario'} />
            <View style={{ flex: 1, gap: 2 }}>
              <Titulo nivel={2} tipo="subtitulo">{titulo}</Titulo>
              {cuidado ? <Texto tipo="textoFuerte" color="critico">{cuidado}</Texto> : null}
              {motivo ? <Texto tipo="nota">{motivo}</Texto> : null}
              {o.alerta ? <Texto tipo="nota" color="tinta2">{[o.alerta.detalle, `Empezó ${hace(ahora() - Date.parse(o.alerta.desde))}.`].filter(Boolean).join(' ')}</Texto> : null}
              {o.alerta?.tecnico && !falla ? <Texto tipo="nota" color="tinta2">{o.alerta.tecnico}</Texto> : null}
              {o.solicitud ? <Texto tipo="nota" color="tinta2">{`${SOLICITUD[o.solicitud.tipo].nombre}${o.solicitud.detalle ? `: «${o.solicitud.detalle}»` : ''}`}</Texto> : null}
              {o.hallazgo ? <Texto tipo="nota" color="tinta2">{o.hallazgo.hallazgo.descripcion}</Texto> : null}
            </View>
          </Fila>
        </View>
      </Seccion>
      {c ? (
        <Seccion>
          <View style={{ gap: e[3], paddingVertical: e[1] }}>
            <View><Texto tipo="textoFuerte">{c.nombre}</Texto><Texto tipo="nota" color="tinta2">{c.direccion ?? v.sector}</Texto></View>
            <Contacto contacto={c} />
          </View>
        </Seccion>
      ) : null}
      {datos ? (
        <Seccion titulo={s.data?.monitoreo ? 'Lo que marca ahora' : 'Lo que hay instalado'} suelta accion={s.data?.monitoreo ? null : <Texto tipo="minima" color="tinta2">Sin monitoreo</Texto>}>
          <Unifilar datos={datos} vieja={!!lectura.data?.antigua} chico />
        </Seccion>
      ) : null}
      {anteriores.length ? (
        <Seccion titulo="Quedó pendiente">
          <Lista>{anteriores.map((h) => <FilaHallazgo key={h.hallazgo.id} hallazgo={h.hallazgo} alAbrir={() => router.push(`/visitas/${h.visita.id}` as Href)} />)}</Lista>
        </Seccion>
      ) : null}
    </Panel>
  )
}
