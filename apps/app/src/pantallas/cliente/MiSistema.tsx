import { useRouter, type Href } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { ScrollView, View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { Cielo } from '@/cielo/Cielo'
import { useCambiarEscena, useSalud } from '@/datos/consultas'
import { EDIFICIOS } from '@/escena/catalogo'
import type { Tramo } from '@/escena/flujos'
import { fechaCorta, hace, mayuscula, sitio } from '@/formato'
import { useReloj } from '@/reloj/Reloj'
import { e, useTema } from '@/tema/Tema'
import { Cuenta, ErrorCarga, Fila, FilaEnlace, Icono, Lista, saludDe, SelectorEdificio, Superficie, EsqueletoTarjeta, Texto, Titulo, Tocable, useCorte, useMargenes, type NombreIcono } from '@/ui'
import { DelSistema, EQUIPO, nombreEquipo, TIPO_SISTEMA, useSistemaActual } from './comun'
import { Bloque, Casa } from './piezas'

/** «Mi sistema»: la casa, por dónde pasa la energía y cómo está. */
export function MiSistema() {
  const { id, detalle: s, error, reintentar } = useSistemaActual()
  const { ancho, alto, corte, lado } = useCorte(), m = useMargenes(), movil = corte === 'movil', borde = movil ? e[5] : e[10]
  const [foco, setFoco] = useState<Tramo | null>(null), [yCasa, setY] = useState(0)
  // Una tableta acostada también va a dos columnas: apilado, la casa taparía todo lo demás.
  const columnas = corte === 'escritorio' || (ancho >= 900 && ancho > alto), util = ancho - m.menu - borde * 2
  const wCasa = columnas ? Math.min(820, util * 0.58) : Math.min(ancho * (movil ? 1.06 : 0.78), 640, Math.max(300, (alto - (alto < 700 ? 360 : 300)) * EDIFICIOS[s?.escena ?? 'casa'].proporcion))
  const horizonte = yCasa ? yCasa + wCasa / EDIFICIOS[s?.escena ?? 'casa'].proporcion * 0.62 : 420
  return (
    <ScrollView contentContainerStyle={{ minHeight: alto }}>
      <Cielo ancho={ancho} alto={horizonte + 280} horizonte={horizonte} nubes={s?.situacion.nubosidad ?? 0} />
      <View role="main" style={{ paddingLeft: m.menu + borde, paddingRight: borde, paddingTop: m.arriba + (movil ? e[5] : e[8]), paddingBottom: m.abajo, gap: e[5], maxWidth: 1320 + m.menu }}>
        <Fila style={{ justifyContent: 'space-between', gap: e[4], minHeight: 44 }}>
          <Titulo nivel={1}>Mi sistema</Titulo>
          {lado ? null : <Cuenta />}
        </Fila>
        <DelSistema origen={s?.monitoreo?.origen} />
        {error && !s ? <Superficie><ErrorCarga error={error} reintentar={reintentar} /></Superficie> : !s || !id ? <Superficie><EsqueletoTarjeta lineas={5} /></Superficie> : (
          <View onLayout={(ev) => setY(Math.round(ev.nativeEvent.layout.y))} style={{ flexDirection: columnas ? 'row' : 'column', gap: columnas ? e[10] : e[2], alignItems: columnas ? 'flex-start' : 'stretch' }}>
            <View style={{ width: columnas ? wCasa : undefined, alignItems: 'center', gap: e[2] }}>
              <Casa sistema={s} ancho={wCasa} foco={foco} />
              <View style={{ alignItems: 'center', gap: 2, paddingHorizontal: e[4] }}>
                <Texto tipo="subtitulo" centro>{TIPO_SISTEMA[s.tipo].nombre}</Texto>
                <Texto tipo="nota" color="tinta2" centro>{TIPO_SISTEMA[s.tipo].dice}</Texto>
              </View>
            </View>
            <View style={{ flex: columnas ? 1 : undefined, gap: e[6], minWidth: 0, paddingTop: columnas ? 0 : e[4] }}>
              <Circuito sistema={s} alSenalar={setFoco} />
              <Estado sistema={s} />
              <Edificio sistema={s} />
            </View>
          </View>
        )}
      </View>
    </ScrollView>
  )
}

/** Los equipos en el orden en que pasa la energía, unidos por una línea. Cada uno abre su ficha. */
function Circuito({ sistema: s, alSenalar }: { sistema: Api.Sistema; alSenalar: (t: Tramo | null) => void }) {
  const router = useRouter(), t = useTema()
  const orden: Api.EquipoInstalado['tipo'][] = ['panel', 'inversor', 'bateria', 'otro']
  const equipos = s.equipos.filter((q) => q.tipo !== 'monitoreo').sort((a, b) => orden.indexOf(a.tipo) - orden.indexOf(b.tipo))
  const nodos: { clave: string; icono: NombreIcono; titulo: string; detalle: string; tramo: Tramo; aviso?: ReactNode; ir: string }[] = equipos.map((q) => {
    const mala = q.garantias.find((g) => g.estado === 'vencida') ?? q.garantias.find((g) => g.estado === 'por_vencer')
    return { clave: q.id, icono: EQUIPO[q.tipo].icono, titulo: nombreEquipo(q), detalle: `${q.marca} ${q.modelo}`, tramo: EQUIPO[q.tipo].tramo, ir: `/sistema/equipo/${q.id}?sistema=${s.id}`,
      aviso: mala ? <Fila style={{ gap: 5 }}><Icono n="aviso" tamano={15} color="atencion" /><Texto tipo="minima" color="atencion">{mala.estado === 'vencida' ? 'Garantía vencida' : `Garantía por vencer el ${fechaCorta(mala.vence)}`}</Texto></Fila> : null }
  })
  if (s.tipo !== 'aislado') nodos.push({ clave: 'calle', icono: 'torre', titulo: 'La calle', detalle: s.situacion.calle === 'sin_luz' ? 'Ahora no hay luz de la calle' : s.tipo === 'hibrido' ? 'De respaldo, cuando falte' : 'Recibe lo que sobra y da lo que falta', tramo: 'calle', ir: '/energia' })
  return (
    <Superficie relleno={e[3]}>
      <View role="list" aria-label="Equipos, en el orden en que pasa la energía">
        {nodos.map((n, i) => (
          <View key={n.clave} role="listitem" onPointerEnter={() => alSenalar(n.tramo)} onPointerLeave={() => alSenalar(null)}>
            <Tocable role="link" aria-label={`${n.titulo}: ${n.detalle}`} onPress={() => router.push(n.ir as Href)} onFocus={() => alSenalar(n.tramo)} onBlur={() => alSenalar(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: e[3], minHeight: 68, paddingHorizontal: e[2] }}>
              <View style={{ width: 44, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ position: 'absolute', top: 0, height: '50%', width: 2, backgroundColor: i ? t.linea : 'transparent' }} />
                <View style={{ position: 'absolute', bottom: 0, height: '50%', width: 2, backgroundColor: i < nodos.length - 1 ? t.linea : 'transparent' }} />
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.superficieAlta, alignItems: 'center', justifyContent: 'center' }}><Icono n={n.icono} tamano={21} color={n.icono === 'bateria' ? 'bateria' : n.icono === 'panel' ? 'produccion' : n.icono === 'torre' ? 'calle' : 'tinta'} /></View>
              </View>
              <View style={{ flex: 1, minWidth: 0, paddingVertical: e[2] }}>
                <Texto tipo="textoFuerte">{n.titulo}</Texto>
                <Texto tipo="nota" color="tinta2" numberOfLines={2}>{n.detalle}</Texto>
                {n.aviso}
              </View>
              <Icono n="derecha" tamano={16} color="tinta2" />
            </Tocable>
          </View>
        ))}
      </View>
    </Superficie>
  )
}

/** Salud, conexión y contrato. */
function Estado({ sistema: s }: { sistema: Api.Sistema }) {
  const router = useRouter(), salud = useSalud(s.id).data, { ahora, jornada } = useReloj(), estado = salud ? saludDe(salud.estado) : null, mon = s.monitoreo
  const ultima = mon?.ultimaLectura ? hace(ahora() - Date.parse(mon.ultimaLectura)) : null
  return (
    <Superficie style={{ paddingVertical: e[2] }}>
      <Lista>
        <FilaEnlace icono={estado?.icono ?? 'salud'} color={estado?.color === 'bien' ? 'tinta' : estado?.color} titulo={estado ? `Salud: ${estado.texto.toLowerCase()}` : 'Salud'} detalle={salud?.resumen ?? 'Mantenimiento, informes y avisos'} alPulsar={() => router.push('/sistema/salud' as Href)} />
        {mon ? <FilaEnlace icono={mon.enLinea ? 'monitoreo' : 'sinConexion'} color={mon.enLinea ? 'tinta' : 'atencion'} titulo={mon.enLinea ? 'Monitoreo en línea' : 'Monitoreo sin conexión'}
          detalle={ultima ? `Última lectura ${ultima}` : 'Aún sin lecturas'} alPulsar={mon.enLinea ? undefined : () => router.push('/sistema/salud' as Href)} />
          : <FilaEnlace icono="qr" titulo="Sin monitoreo" detalle="Conéctalo para ver tu energía" alPulsar={() => router.push(`/vincular?sistema=${s.id}` as Href)} />}
        {s.contrato ? <FilaEnlace icono="documento" titulo={s.contrato.nombre} detalle={`${s.contrato.cubreMantenimiento ? 'Cubre el mantenimiento' : 'No cubre el mantenimiento'}, ${s.contrato.vence < jornada.dia ? 'venció' : 'hasta'} el ${fechaCorta(s.contrato.vence)}`} />
          : <FilaEnlace icono="documento" titulo="Sin contrato de mantenimiento" detalle="Pregunta por uno" alPulsar={() => router.push(`/ayuda/mantenimiento?sistema=${s.id}` as Href)} />}
        {s.instalado ? <FilaEnlace icono="calendario" titulo="Instalado" detalle={mayuscula(fechaCorta(s.instalado))} /> : null}
      </Lista>
    </Superficie>
  )
}

/** Qué dibujo representa a este sistema. Solo cuando hay más de uno para elegir. */
function Edificio({ sistema: s }: { sistema: Api.Sistema }) {
  const cambiar = useCambiarEscena(s.id)
  if (Object.values(EDIFICIOS).filter((x) => x.listo).length < 2) return null
  return <Bloque titulo={`Cómo se ve ${sitio(s.escena).suyo}`}><SelectorEdificio valor={cambiar.isPending ? cambiar.variables : s.escena} alCambiar={(x) => cambiar.mutate(x)} /></Bloque>
}
