/**
 * La ficha de un sistema: lo que está pasando, el unifilar en vivo, lo que hay que atender y todo lo que se sabe de él.
 * De aquí nacen las visitas (desde una alerta, un pedido o un hallazgo) y el escaneo del inversor.
 */
import { useRouter, type Href } from 'expo-router'
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { useCotizaciones, useSolicitudes } from '@/datos/cliente'
import { ErrorDatos } from '@/datos/fuente'
import { useAhora, useAlertas, useSalud, useSesion, useSistema, useVisitas } from '@/datos/consultas'
import { useEnLinea, useHallazgosDe, useMarcarAveria, useSistemaGuardado } from '@/datos/tecnico'
import { dinero, fechaCorta, hace, horaEn, mayuscula } from '@/formato'
import { Energia } from '@/pantallas/comun/Energia'
import { useReloj } from '@/reloj/Reloj'
import { diaLocal } from '@/reloj/sol'
import { e, radio, useTema } from '@/tema/Tema'
import {
  AlertaCampo, AlertaFicha, AvisoDemo, AvisoVieja, Boton, BotonIcono, Contacto, Entrada, ErrorCarga, EsqueletoTarjeta, Etiqueta, EvolucionSalud, FichaEquipo, Fila, FilaEnlace, FilaEquipo, Hoja, Icono, LineaVisitas,
  Lista, METODO, nombreVisita, Seguimiento, SOLICITUD, Superficie, TablaLecturas, TarjetaCotizacion, TarjetaSalud, Texto, Titulo, Tocable, useAviso, Vacio,
} from '@/ui'
import { LETRA_GRANDE, useCorte } from '@/ui/base'
import { Panel, Seccion } from '@/ui/maestro'
import { Unifilar } from '@/ui/unifilar'
import { SinSenal } from './comunes'
import { lecturas } from './lecturas'
import { codigoDe, paraCampo, visitaDe } from './logica'
import { NuevaVisita, type Origen } from './NuevaVisita'
import { Simulacion } from './Simulacion'
import { unifilar, type Parte } from './unifilarDatos'
import { PorCotizar } from './Visita'

const TIPO: Record<Api.TipoSistema, string> = { hibrido: 'Híbrido', inyeccion: 'Inyección', aislado: 'Aislado' }
const COTIZACION: Record<Api.Cotizacion['estado'], string> = { borrador: 'Borrador', enviada: 'Esperando al cliente', aceptada: 'Aceptada', rechazada: 'Rechazada', vencida: 'Vencida' }

export function Ficha({ id }: { id: string }) {
  const q = useSistema(id), guardado = useSistemaGuardado(id), s = q.data ?? guardado.data
  if (!s) {
    return (
      <Panel titulo="Sistema" volver="/clientes">
        <Superficie>{!q.error ? <EsqueletoTarjeta lineas={6} />
          : q.error instanceof ErrorDatos && q.error.estado === 0 ? <Vacio icono="sinConexion" titulo="Sin señal" detalle="Este sistema no estaba guardado en el teléfono. Se abre cuando vuelva." accion="Reintentar" alPulsar={() => void q.refetch()} />
            : <ErrorCarga error={q.error} reintentar={() => void q.refetch()} />}</Superficie>
      </Panel>
    )
  }
  return <Dentro s={s} />
}

function Dentro({ s }: { s: Api.Sistema }) {
  const router = useRouter(), t = useTema(), { usuario } = useSesion(), admin = usuario?.rol === 'administrador', { jornada, ahora: reloj, ponerLugar } = useReloj(), enLinea = useEnLinea(), ahora = reloj()
  const vivo = useAhora(s.monitoreo ? s.id : undefined), l = vivo.data, alertas = useAlertas(s.id), visitas = useVisitas(s.id), solicitudes = useSolicitudes(s.id), salud = useSalud(s.id)
  const hallazgos = useHallazgosDe(visitas.data), cotizaciones = useCotizaciones(s.id, admin)
  const [ancho, setAncho] = useState(0), ancha = ancho >= 720, pantalla = useCorte()
  // En un teléfono estrecho el botón con palabra parte el nombre del sistema en dos.
  const soloIcono = pantalla.ancho < 400 && pantalla.escala < LETRA_GRANDE
  const [nueva, setNueva] = useState<Origen | null>(null), [parte, setParte] = useState<Parte | null>(null), [equipo, setEquipo] = useState<Api.EquipoInstalado | null>(null)
  const [cotizacion, setCotizacion] = useState<Api.Cotizacion | null>(null), [averia, setAveria] = useState(false), [viejas, setViejas] = useState(false), [todas, setTodas] = useState(false)
  useEffect(() => { ponerLugar({ latitud: s.latitud, longitud: s.longitud, zonaHoraria: s.zonaHoraria }) }, [s.latitud, s.longitud, s.zonaHoraria, ponerLugar])

  const activas = (alertas.data ?? []).filter((a) => !a.hasta).sort((a, b) => ({ critica: 0, aviso: 1, info: 2 })[a.gravedad] - ({ critica: 0, aviso: 1, info: 2 })[b.gravedad])
  const pasadas = (alertas.data ?? []).filter((a) => a.hasta)
  const lista = visitas.data ?? [], contacto = s.contacto
  const pedidos = (solicitudes.data ?? []).filter((x) => x.estado !== 'cerrada')
  const porAtender = hallazgos.datos.filter((x) => x.hallazgo.estado === 'abierto' || x.hallazgo.estado === 'en_cotizacion')
  const bloques = lecturas(s, l), codigos = bloques.find((b) => b.parte === 'codigos')
  const abrirVisita = (vid: string) => router.push(`/visitas/${vid}` as Href)
  const hoy = jornada.dia
  /** Si ya hay una visita para esto, se abre; si no, se crea. */
  const paso = (origen: Origen, sePuede = true) => {
    const ya = visitaDe(lista, origen)
    return !ya && !sePuede ? null : ya ? <Boton tono="texto" icono="calendario" href={`/visitas/${ya.id}`} style={{ alignSelf: 'flex-start', paddingHorizontal: 0, minHeight: 44 }}>{ya.estado === 'cerrada' ? 'Ver la visita' : `${origen.hallazgoId ? 'Agendada para el' : 'Visita'} ${fechaCorta(diaLocal(Date.parse(ya.programada), s.zonaHoraria))}`}</Boton>
      : <Boton tono="suave" icono="calendario" onPress={() => setNueva(origen)} style={{ alignSelf: 'flex-start', minHeight: 44 }}>Crear visita</Boton>
  }

  const estado = (
    <View style={{ gap: e[2] }}>
      <Fila style={{ gap: e[2], flexWrap: 'wrap' }}>
        <Etiqueta>{`${TIPO[s.tipo]}${s.potenciaKwp ? `, ${s.potenciaKwp} kWp` : ''}${s.almacenamientoKwh && s.tipo !== 'inyeccion' ? `, ${s.almacenamientoKwh} kWh` : ''}`}</Etiqueta>
        {s.averiado ? <Etiqueta tono="critico" icono="critica">Averiado</Etiqueta> : null}
      </Fila>
      {s.averiado?.motivo || s.monitoreo ? <Titulo nivel={2} tipo="titulo">{s.averiado?.motivo || s.situacion.fraseCampo}</Titulo> : null}
      {s.averiado ? <Texto tipo="nota" color="tinta2">{`Marcado ${hace(ahora - Date.parse(s.averiado.desde))}. ${s.situacion.fraseCampo}`}</Texto> : null}
      <View style={{ alignSelf: 'flex-start' }}><AvisoDemo origen={s.monitoreo?.origen} corto /></View>
      {/* De noche, un inversor dormido no es un dato viejo que avisar. */}
      {l?.antigua && s.situacion.tono !== 'descanso' ? <AvisoVieja desde={hace(ahora - Date.parse(l.ts))} /> : null}
    </View>
  )

  const conexion = !s.monitoreo ? (
    <Superficie><Vacio compacto icono="monitoreo" titulo="Sin monitoreo conectado" detalle="No hay lecturas en vivo de este sistema." accion={enLinea ? 'Vincular' : undefined} alPulsar={() => router.push(`/vincular?sistema=${s.id}` as Href)} /></Superficie>
  ) : (
    <Seccion titulo="En vivo" accion={l ? <Texto tipo="minima" color="tinta2" tabular>{`Leído ${horaEn(l.ts, s.zonaHoraria)}`}</Texto> : null} suelta>
      {vivo.isLoading ? <Superficie><EsqueletoTarjeta lineas={5} /></Superficie> : <Unifilar datos={unifilar(s, l, activas.map(paraCampo))} vieja={l?.antigua} alTocar={(n) => setParte(n.parte)} />}
      {codigos?.filas.some((f) => f.nivel !== 'normal') ? <Seccion><TablaLecturas secciones={[codigos]} /></Seccion> : null}
      <Fila style={{ gap: e[2], flexWrap: 'wrap' }}>
        {/* Apagado no es un enlace: un <a> se abriría igual. */}
        <Boton icono="buscar" disabled={!enLinea || !s.monitoreo.enLinea} href={enLinea && s.monitoreo.enLinea ? `/clientes/${s.id}/escaneo` : undefined} style={{ flexGrow: 1 }}>Escaneo profundo</Boton>
        <Boton tono="suave" icono="tabla" aria-expanded={todas} onPress={() => setTodas(!todas)} style={{ flexGrow: 1 }}>{todas ? 'Ocultar lecturas' : 'Todas las lecturas'}</Boton>
      </Fila>
      {!s.monitoreo.enLinea ? <Texto tipo="nota" color="tinta2">{`El equipo de monitoreo no responde: el escaneo tiene que esperar${s.monitoreo.ultimaLectura ? `. Última señal ${hace(ahora - Date.parse(s.monitoreo.ultimaLectura))}` : ''}.`}</Texto> : null}
      {todas ? <Seccion><TablaLecturas secciones={bloques} /></Seccion> : null}
    </Seccion>
  )

  const avisos = activas.length || pasadas.length ? (
    <Seccion titulo={activas.length ? 'Avisos activos' : 'Avisos'}>
      <Lista>
        {activas.map((a) => <View key={a.id} style={{ paddingVertical: e[1] }}>{codigoDe(a.tecnico) ? <AlertaCampo alerta={a} ahora={ahora} /> : <AlertaFicha alerta={a} ahora={ahora} tecnico />}{a.gravedad !== 'info' ? <View style={{ paddingLeft: 34 }}>{paso({ tipo: 'correctiva', que: paraCampo(a).titulo, alertaId: a.id })}</View> : null}</View>)}
        {!activas.length ? <Fila style={{ gap: e[3], minHeight: 44 }}><Icono n="listo" color="bien" /><Texto>Ninguno activo</Texto></Fila> : null}
      </Lista>
      {pasadas.length ? (
        <>
          <Tocable aria-expanded={viejas} onPress={() => setViejas(!viejas)} style={{ flexDirection: 'row', alignItems: 'center', gap: e[2], minHeight: 44 }}>
            <Texto tipo="nota" color="tinta2" style={{ flex: 1 }}>{`Anteriores, ${pasadas.length}`}</Texto><Icono n={viejas ? 'abajo' : 'derecha'} tamano={16} color="tinta2" />
          </Tocable>
          {viejas ? pasadas.slice(0, 12).map((a) => <AlertaFicha key={a.id} alerta={paraCampo(a)} ahora={ahora} tecnico />) : null}
        </>
      ) : null}
    </Seccion>
  ) : null

  const atender = pedidos.length || porAtender.length ? (
    <Seccion titulo="Por atender">
      <Lista>
        {pedidos.map((x) => (
          <View key={x.id} style={{ gap: e[2], paddingVertical: e[2] }}>
            <Seguimiento solicitud={x} ahora={ahora} />
            {paso({ tipo: x.tipo === 'mantenimiento' ? 'preventiva' : 'correctiva', que: `${SOLICITUD[x.tipo].nombre}${x.detalle ? `: ${x.detalle}` : ''}`, solicitudId: x.id })}
          </View>
        ))}
        {porAtender.map(({ hallazgo: h, visita }) => (
          <View key={h.id} style={{ gap: e[1], paddingVertical: e[2] }}>
            <PorCotizar h={h} href={admin && h.estado === 'abierto' && visita.estado === 'cerrada' ? `/visitas/${visita.id}/cotizar?h=${h.id}` : undefined} />
            <Fila style={{ gap: e[2], flexWrap: 'wrap' }}>
              {h.estado === 'en_cotizacion' && !visitaDe(lista, { hallazgoId: h.id }) ? <Etiqueta icono="recibo">En cotización</Etiqueta> : null}
              <Boton tono="texto" href={`/visitas/${visita.id}`} style={{ paddingHorizontal: 0, minHeight: 40 }}>{`${nombreVisita(visita.tipo)} del ${fechaCorta(diaLocal(Date.parse(visita.programada), s.zonaHoraria))}`}</Boton>
              <View style={{ flex: 1 }} />
              {paso({ tipo: 'correctiva', que: h.titulo, hallazgoId: h.id }, h.estado === 'abierto')}
            </Fila>
          </View>
        ))}
      </Lista>
    </Seccion>
  ) : null

  /** La visita que nació al aceptar. */
  const reparacion = (c: Api.Cotizacion) => (c.estado === 'aceptada' && c.hallazgoId ? visitaDe(lista, { hallazgoId: c.hallazgoId }) : undefined)
  const fechaDe = (v: Api.VisitaResumen) => fechaCorta(diaLocal(Date.parse(v.programada), s.zonaHoraria))
  const rep = cotizacion ? reparacion(cotizacion) : undefined
  const precios = admin && cotizaciones.data?.length ? (
    <Seccion titulo="Cotizaciones">
      <Lista>{cotizaciones.data.map((c) => <FilaEnlace key={c.id} icono="recibo" titulo={c.motivo} detalle={`${c.numero}, ${COTIZACION[c.estado].toLowerCase()}${reparacion(c) ? `, visita ${fechaDe(reparacion(c)!)}` : ''}`} valor={<Texto tipo="nota" tabular>{dinero(c.total, c.moneda)}</Texto>} alPulsar={() => setCotizacion(c)} />)}</Lista>
    </Seccion>
  ) : null

  const historial = (
    <Seccion titulo="Visitas" accion={<Boton tono="texto" icono="mas" onPress={() => setNueva({ tipo: 'preventiva' })} style={{ minHeight: 40, paddingHorizontal: 0 }}>Programar</Boton>}>
      {visitas.isLoading ? <EsqueletoTarjeta /> : lista.length ? <View style={{ paddingTop: e[2], marginBottom: -e[3] }}><LineaVisitas visitas={lista.slice(0, 6)} hoy={hoy} href={(vid) => `/visitas/${vid}`} todas /></View>
        : <Vacio compacto icono="calendario" titulo="Sin visitas todavía" />}
    </Seccion>
  )

  const comoEsta = salud.data ? (
    <Seccion titulo="Salud">
      <View style={{ gap: e[4], paddingVertical: e[1] }}><TarjetaSalud salud={salud.data} /><EvolucionSalud historial={salud.data.historial} /></View>
    </Seccion>
  ) : null

  const panelDe = (id2: string) => s.equipos.find((x) => x.id === id2)
  const instalado = (
    <Seccion titulo="Lo instalado" accion={s.instalado ? <Texto tipo="minima" color="tinta2">{`Desde ${fechaCorta(s.instalado)}`}</Texto> : null}>
      <Lista>
        {s.equipos.map((x) => <FilaEquipo key={x.id} equipo={x} alPulsar={() => setEquipo(x)} />)}
        {s.strings.map((x) => <FilaEnlace key={x.id} icono="panel" titulo={`${x.nombre}, MPPT ${x.mppt}`} detalle={[`${x.enSerie} en serie`, panelDe(x.panelId)?.modelo, x.azimut === null ? null : `azimut ${x.azimut}°`, x.inclinacion === null ? null : `inclinación ${x.inclinacion}°`].filter(Boolean).join(', ')} />)}
        {s.contrato ? <FilaEnlace icono="escudo" titulo={s.contrato.nombre} detalle={`Hasta el ${fechaCorta(s.contrato.vence)}${s.contrato.cubreMantenimiento ? ', cubre mantenimiento' : ''}`} /> : <FilaEnlace icono="escudo" titulo="Sin contrato" />}
      </Lista>
    </Seccion>
  )

  const monitoreo = (
    <Seccion titulo="Monitoreo y lugar">
      <Lista>
        {s.monitoreo ? <FilaEnlace icono={s.monitoreo.enLinea ? 'monitoreo' : 'sinConexion'} titulo={s.monitoreo.inversorDetectado ?? s.monitoreo.linkId} detalle={`${s.monitoreo.linkId}, por ${METODO[s.monitoreo.metodo].nombre.toLowerCase()}, ${s.monitoreo.enLinea ? 'en línea' : 'sin conexión'}`} /> : null}
        <FilaEnlace icono="mapa" titulo={s.sector} detalle={`${s.latitud.toFixed(4)}, ${s.longitud.toFixed(4)}`} />
        <FilaEnlace icono={s.averiado ? 'listo' : 'critica'} titulo={s.averiado ? 'Quitar «averiado»' : 'Marcar como averiado'} alPulsar={() => setAveria(true)} />
      </Lista>
    </Seccion>
  )

  const contactar = contacto ? <Contacto contacto={contacto} /> : null
  const energia = s.monitoreo ? <Seccion titulo="Energía" suelta><Energia sistemaId={s.id} /></Seccion> : null
  const simulacion = s.monitoreo && s.monitoreo.origen !== 'real' ? <Simulacion sistemaId={s.id} zona={s.zonaHoraria} tipo={s.tipo} /> : null
  const columna = (hijos: React.ReactNode, flex: number | undefined) => <View style={{ flex, alignSelf: 'stretch', minWidth: 0, gap: e[5] }}>{hijos}</View>

  return (
    <>
      <Panel titulo={s.nombre} detalle={[s.cliente, s.nombre.includes(s.sector) ? null : s.sector].filter(Boolean).join(', ') || s.sector} volver="/clientes" tope={1120}
        accion={soloIcono ? <BotonIcono n="calendario" etiqueta="Programar una visita" onPress={() => setNueva({ tipo: 'preventiva' })} />
          : <Boton tono="suave" icono="calendario" aria-label="Programar una visita" onPress={() => setNueva({ tipo: 'preventiva' })} style={{ minHeight: 44 }}>Visita</Boton>}>
        <SinSenal />
        {estado}
        <View onLayout={(ev) => setAncho(Math.round(ev.nativeEvent.layout.width))} style={{ flexDirection: ancha ? 'row' : 'column', gap: e[5], alignItems: 'flex-start' }}>
          {ancha ? (
            <>
              {columna(<>{conexion}{energia}{comoEsta}</>, 1.35)}
              {columna(<>{contactar}{avisos}{atender}{precios}{historial}{instalado}{monitoreo}{simulacion}</>, 1)}
            </>
          ) : columna(<>{contactar}{activas.length ? avisos : null}{conexion}{activas.length ? null : avisos}{atender}{precios}{historial}{instalado}{comoEsta}{energia}{monitoreo}{simulacion}</>, undefined)}
        </View>
      </Panel>

      <NuevaVisita sistemaId={s.id} zona={s.zonaHoraria} origen={nueva} alCerrar={() => setNueva(null)} />
      <Hoja abierta={!!parte} alCerrar={() => setParte(null)} titulo={bloques.find((b) => b.parte === parte)?.titulo ?? 'Lecturas'}>
        <TablaLecturas secciones={bloques.filter((b) => b.parte === parte || (parte === 'inversor' && b.parte === 'codigos'))} />
      </Hoja>
      <Hoja abierta={!!equipo} alCerrar={() => setEquipo(null)} titulo="Equipo">{equipo ? <FichaEquipo equipo={equipo} /> : null}</Hoja>
      <Hoja abierta={!!cotizacion} alCerrar={() => setCotizacion(null)} titulo="Cotización">{cotizacion ? <View style={{ gap: e[3] }}><TarjetaCotizacion cotizacion={cotizacion} />{rep ? <Boton tono="suave" icono="calendario" href={`/visitas/${rep.id}`} onPress={() => { setCotizacion(null); abrirVisita(rep.id) }}>{`Reparación del ${fechaDe(rep)}`}</Boton> : null}</View> : null}</Hoja>
      <Averia s={s} abierta={averia} alCerrar={() => setAveria(false)} />
    </>
  )
}

function Averia({ s, abierta, alCerrar }: { s: Api.Sistema; abierta: boolean; alCerrar: () => void }) {
  const marcar = useMarcarAveria(s.id), avisar = useAviso(), enLinea = useEnLinea(), [motivo, setMotivo] = useState(''), [intento, setIntento] = useState(false)
  const poner = !s.averiado, t = useTema()
  const guardar = () => {
    setIntento(true)
    if (poner && !motivo.trim()) return
    if (!enLinea) return avisar({ texto: 'Sin señal. Inténtalo cuando vuelva.', tono: 'critico' })
    marcar.mutate({ averiado: poner, motivo: poner ? motivo.trim() : '' }, {
      onSuccess: () => { alCerrar(); setMotivo(''); setIntento(false); avisar(poner ? 'Marcado como averiado' : 'Ya no está averiado') },
      onError: () => avisar({ texto: 'No se pudo guardar.', tono: 'critico' }),
    })
  }
  return (
    <Hoja abierta={abierta} alCerrar={alCerrar} titulo={poner ? 'Marcar como averiado' : 'Quitar «averiado»'}>
      {poner ? <Entrada etiqueta="Qué le pasa" value={motivo} onChangeText={setMotivo} maxLength={500} multiline ayuda="El cliente lo verá así." error={intento && !motivo.trim() ? 'Escribe el motivo.' : undefined} />
        : <View style={{ backgroundColor: t.hundido, borderRadius: radio.control, padding: e[4] }}><Texto>{mayuscula(s.averiado!.motivo)}</Texto></View>}
      <Boton ocupado={marcar.isPending} onPress={guardar}>{poner ? 'Marcar' : 'Ya está resuelto'}</Boton>
    </Hoja>
  )
}
