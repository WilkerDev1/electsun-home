import { useLocalSearchParams, useRouter, type Href } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { useSolicitudes, useVisitasEnteras } from '@/datos/cliente'
import { useAlertas, useVisitas } from '@/datos/consultas'
import { fechaCorta, fechaLarga, mayuscula } from '@/formato'
import { useReloj } from '@/reloj/Reloj'
import { diaLocal } from '@/reloj/sol'
import { e, useTema } from '@/tema/Tema'
import { Boton, Dato, ErrorCarga, Etiqueta, Fila, FilaEnlace, Icono, Lista, Pagina, SOLICITUD, Superficie, EsqueletoTarjeta, Texto, Vacio, useCorte, type NombreIcono, type TonoEtiqueta } from '@/ui'
import { equipoDeAlerta, equipoDeHallazgo, EQUIPO, nombreEquipo, useSistemaActual } from './comun'
import { Bloque, Casa, useVolver } from './piezas'

const GARANTIA: Record<Api.EquipoInstalado['garantias'][number]['estado'], { texto: string; tono: TonoEtiqueta }> = {
  vigente: { texto: 'Vigente', tono: 'bien' }, por_vencer: { texto: 'Por vencer', tono: 'atencion' }, vencida: { texto: 'Vencida', tono: 'atencion' },
}

/** La ficha de un equipo: su garantía, sus datos y lo que le ha pasado. */
export function Equipo() {
  const { id: equipoId } = useLocalSearchParams<{ id: string }>(), { id, detalle: s, error, reintentar } = useSistemaActual()
  const volver = useVolver('/sistema'), router = useRouter(), [ancho, setAncho] = useState(0)
  const { corte, ancho: anchoVentana, alto } = useCorte()
  const q = s?.equipos.find((x) => x.id === equipoId)
  if (!q || !s) return (
    <Pagina titulo="Equipo" volver={volver}>
      <Superficie>{error ? <ErrorCarga error={error} reintentar={reintentar} /> : s ? <Vacio icono="caja" titulo="No encontramos ese equipo" accion="Ver mi sistema" alPulsar={() => router.replace('/sistema' as Href)} /> : <EsqueletoTarjeta lineas={5} />}</Superficie>
    </Pagina>
  )
  const porVencer = q.garantias.find((g) => g.estado !== 'vigente')
  const pedir = (tipo: Api.Solicitud['tipo']) => router.push(`/ayuda/${tipo}?equipo=${q.id}&sistema=${id}` as Href)
  const foto = (
    <View onLayout={(ev) => setAncho(Math.round(ev.nativeEvent.layout.width))} style={{ alignItems: 'center' }}>
      {ancho ? <Casa sistema={s} ancho={Math.min(ancho, 560)} foco={EQUIPO[q.tipo].vista} resalta={q.tipo === 'panel' ? 'paneles' : q.tipo === 'bateria' ? 'bateria' : null} suave /> : <View style={{ height: 240 }} />}
    </View>
  )
  const garantia = (
    <Bloque titulo={q.garantias.length === 1 ? 'Garantía' : 'Garantías'}>
      <Superficie style={{ gap: e[5] }}>
        {q.garantias.length ? q.garantias.map((g) => <Garantia key={g.concepto} g={g} desde={q.instalado} />) : <Texto color="tinta2">No tenemos una garantía anotada para este equipo.</Texto>}
      </Superficie>
    </Bloque>
  )
  const ficha = (
    <>
      <Bloque titulo="Ficha">
        <Superficie style={{ paddingVertical: e[2] }}>
          <Lista>
            {q.ficha.map((f) => <Dato key={f.etiqueta} {...f} />)}
            {q.instalado ? <Dato etiqueta="Instalado" valor={fechaCorta(q.instalado)} /> : null}
            {q.serie ? <Dato etiqueta="Número de serie" valor={q.serie} /> : null}
            {q.notas ? <Dato etiqueta="Nota" valor={q.notas} /> : null}
          </Lista>
        </Superficie>
      </Bloque>
      <View style={{ gap: e[2] }}>
        <Boton icono="whatsapp" ancho onPress={() => pedir(porVencer?.estado === 'por_vencer' ? 'garantia' : 'problema')}>{porVencer?.estado === 'por_vencer' ? 'Revisar la garantía' : 'Pedir ayuda con este equipo'}</Boton>
        {porVencer?.estado === 'por_vencer' ? <Boton tono="suave" ancho onPress={() => pedir('problema')}>Tengo un problema</Boton> : null}
      </View>
    </>
  )
  // Una tableta acostada pone el equipo a un lado y lo suyo al otro: apilado, la foto lo tapa todo.
  const columnas = corte !== 'escritorio' && anchoVentana >= 900 && anchoVentana > alto
  return (
    <Pagina titulo={nombreEquipo(q)} detalle={`${q.marca} ${q.modelo}`} volver={volver} lado={columnas ? undefined : ficha}>
      {columnas ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: e[8] }}>
          <View style={{ flex: 1.1, minWidth: 0 }}>{foto}</View>
          <View style={{ flex: 1, minWidth: 0, gap: e[5] }}>{garantia}{ficha}<Historia sistema={s} equipo={q} /></View>
        </View>
      ) : <>{foto}{garantia}<Historia sistema={s} equipo={q} /></>}
    </Pagina>
  )
}

/** Cuánto lleva y cuánto queda, en una sola barra. El estado lo dice el servidor. */
function Garantia({ g, desde }: { g: Api.EquipoInstalado['garantias'][number]; desde: string | null }) {
  const t = useTema(), { jornada } = useReloj(), m = GARANTIA[g.estado]
  const ms = (d: string) => Date.parse(`${d}T12:00:00Z`)
  const parte = desde && ms(g.vence) > ms(desde) ? Math.min(1, Math.max(0, (ms(jornada.dia) - ms(desde)) / (ms(g.vence) - ms(desde)))) : null
  return (
    <View style={{ gap: e[2] }}>
      <Fila style={{ justifyContent: 'space-between', gap: e[3], flexWrap: 'wrap' }}><Texto tipo="textoFuerte">{g.concepto}</Texto><Etiqueta tono={m.tono}>{m.texto}</Etiqueta></Fila>
      {parte === null ? null : (
        <View role="img" aria-label={`Garantía de ${g.concepto.toLowerCase()}: ${m.texto.toLowerCase()}, hasta el ${fechaCorta(g.vence)}`} style={{ height: 8, borderRadius: 4, backgroundColor: t.hundido }}>
          <View style={{ height: 8, borderRadius: 4, width: `${Math.max(3, parte * 100)}%`, backgroundColor: g.estado === 'vigente' ? t.tinta2 : t.atencion }} />
        </View>
      )}
      <Fila style={{ justifyContent: 'space-between', gap: e[3] }}>
        <Texto tipo="minima" color="tinta2">{desde ? `Desde el ${fechaCorta(desde)}` : ''}</Texto>
        <Texto tipo="minima" color="tinta2">{`${g.estado === 'vencida' ? 'Venció' : 'Hasta'} el ${fechaCorta(g.vence)}`}</Texto>
      </Fila>
      {g.condiciones ? <Fila style={{ gap: e[2], alignItems: 'flex-start' }}><Icono n="info" tamano={17} color="tinta2" /><Texto tipo="nota" color="tinta2" style={{ flex: 1 }}>{`Para que valga: ${g.condiciones.charAt(0).toLowerCase()}${g.condiciones.slice(1)}.`}</Texto></Fila> : null}
    </View>
  )
}

interface Hecho { clave: string; dia: string; icono: NombreIcono; titulo: string; detalle?: string; ir?: string }
/** Todo lo que le ha pasado a este equipo: avisos, visitas y solicitudes, lo último primero. */
function Historia({ sistema: s, equipo: q }: { sistema: Api.Sistema; equipo: Api.EquipoInstalado }) {
  const router = useRouter(), { jornada } = useReloj()
  const alertas = useAlertas(s.id).data, visitas = useVisitas(s.id).data, solicitudes = useSolicitudes(s.id).data
  const { visitas: enteras } = useVisitasEnteras((visitas ?? []).filter((v) => v.estado === 'cerrada').map((v) => v.id))
  const dia = (iso: string) => diaLocal(Date.parse(iso), s.zonaHoraria)
  const hechos: Hecho[] = [
    ...(alertas ?? []).filter((a) => equipoDeAlerta(a.asunto) === q.tipo).map((a) => ({ clave: a.id, dia: dia(a.desde), icono: 'aviso' as const, titulo: a.titulo, detalle: a.hasta ? 'Resuelto' : 'Sigue activo', ir: `/sistema/alerta/${a.id}?sistema=${s.id}` })),
    ...enteras.flatMap((v) => [
      ...v.cambios.filter((c) => c.equipoId === q.id).map((c, i) => ({ clave: `${v.id}c${i}`, dia: dia(v.cerrada ?? v.programada), icono: 'cambio' as const, titulo: c.descripcion, ir: `/sistema/visita/${v.id}` })),
      ...v.hallazgos.filter((h) => equipoDeHallazgo(h.tipo) === q.tipo && h.estado !== 'descartado').map((h) => ({ clave: h.id, dia: dia(v.cerrada ?? v.programada), icono: 'llave' as const, titulo: h.titulo, detalle: 'Visto en una visita', ir: `/sistema/visita/${v.id}` })),
    ]),
    ...(solicitudes ?? []).filter((x) => x.equipoId === q.id).map((x) => ({ clave: x.id, dia: dia(x.creada), icono: SOLICITUD[x.tipo].icono, titulo: SOLICITUD[x.tipo].nombre, detalle: x.detalle || 'Lo pediste', ir: '/ayuda' })),
    ...(q.instalado ? [{ clave: 'instalado', dia: q.instalado, icono: 'listo' as const, titulo: 'Instalado' }] : []),
  ].sort((a, b) => b.dia.localeCompare(a.dia))
  const linea = (h: Hecho): ReactNode => <FilaEnlace key={h.clave} icono={h.icono} titulo={h.titulo} detalle={[mayuscula(fechaLarga(h.dia, jornada.dia)), h.detalle].filter(Boolean).join(', ')} alPulsar={h.ir ? () => router.push(h.ir as Href) : undefined} />
  return (
    <Bloque titulo="Lo que le ha pasado">
      <Superficie style={{ paddingVertical: e[2] }}>
        {hechos.length ? <Lista>{hechos.map(linea)}</Lista> : <Vacio compacto icono="listo" titulo="Sin novedades" detalle="Aquí se anota cada aviso, visita o cambio." />}
      </Superficie>
    </Bloque>
  )
}
