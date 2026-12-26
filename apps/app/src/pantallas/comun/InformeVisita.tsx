/**
 * El informe de una visita: qué se hizo, antes y después, lo que se encontró y lo que viene.
 * Lo usan el cliente (`/sistema/visita/[id]`) y el técnico o la administración.
 *
 *   <InformeVisita id={visitaId} />
 *   <InformeVisita id={visitaId} borrador={{ resumen, salud }} />   // cómo quedará al publicarlo
 *
 * No lleva título ni márgenes de página. Los precios solo se piden si quien mira puede verlos.
 */
import { useState, type ReactNode } from 'react'
import { View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { campos, esMala } from '@electsun/contratos/visita'
import { useCotizaciones, useVisita } from '@/datos/cliente'
import { useSesion, useSistema } from '@/datos/consultas'
import { dinero, fechaCorta, fechaLarga, mayuscula } from '@/formato'
import { useReloj } from '@/reloj/Reloj'
import { e, useTema } from '@/tema/Tema'
import {
  AntesDespues, Barra, ErrorCarga, EsqueletoTarjeta, Etiqueta, Fila, FilaEnlace, Fotos, Icono, Lista, nombreVisita, Superficie, Texto, tituloFoto, Titulo, Tocable, useDia,
  type NombreIcono,
} from '@/ui'
import type { ColorTema } from '@electsun/tokens'
import { decir, emparejar, partesRevisadas } from './informe'

const SEVERIDAD: Record<Api.Hallazgo['severidad'], { icono: NombreIcono; color: ColorTema; nombre: string }> = {
  baja: { icono: 'info', color: 'tinta2', nombre: 'Leve' }, media: { icono: 'aviso', color: 'atencion', nombre: 'Importante' }, alta: { icono: 'critica', color: 'critico', nombre: 'Urgente' },
}
const ESTADO_HALLAZGO: Record<Api.Hallazgo['estado'], string | null> = { abierto: null, en_cotizacion: 'Ya tiene cotización', resuelto: 'Resuelto', descartado: 'Descartado' }
const COTIZACION: Record<Api.Cotizacion['estado'], string> = { borrador: 'En preparación', enviada: 'Espera tu respuesta', aceptada: 'Aceptada', rechazada: 'Rechazada', vencida: 'Vencida' }

export function InformeVisita({ id, borrador }: { id: string; borrador?: { resumen: string | null; salud: number | null } }) {
  const q = useVisita(id), v = q.data ? { ...q.data, ...q.data.propuesta, ...borrador } : undefined, dia = useDia(), { jornada } = useReloj(), { usuario } = useSesion()
  const sistema = useSistema(v?.sistemaId), cotizaciones = useCotizaciones(v?.sistemaId, usuario?.rol !== 'tecnico')
  const [ancho, setAncho] = useState(0), ancha = ancho >= 820
  if (q.error && !v) return <ErrorCarga error={q.error} reintentar={() => void q.refetch()} />
  if (!v) return <Superficie><EsqueletoTarjeta lineas={4} /></Superficie>

  const hecha = v.estado === 'cerrada' || v.estado === 'pendiente_validacion', fecha = mayuscula(fechaLarga(dia(v.cerrada ?? v.programada), jornada.dia))
  const cabeza = (
    <View style={{ gap: e[2] }}>
      <Fila style={{ gap: e[2], flexWrap: 'wrap' }}>
        <Titulo nivel={2} tipo="subtitulo">{nombreVisita(v.tipo)}</Titulo>
        {v.estado === 'pendiente_validacion' && !borrador ? <Etiqueta icono="reloj">Por validar</Etiqueta> : null}
      </Fila>
      <Texto tipo="nota" color="tinta2">{[fecha, v.tecnico ? `con ${v.tecnico}` : null].filter(Boolean).join(', ')}</Texto>
    </View>
  )
  if (!hecha) return (
    <Superficie style={{ gap: e[4] }}>
      {cabeza}
      {v.motivo ? <Texto>{v.motivo}</Texto> : null}
      <Fila style={{ gap: e[3] }}><Icono n="reloj" color="tinta2" /><Texto color="tinta2" style={{ flex: 1 }}>El informe aparece aquí cuando termine la visita.</Texto></Fila>
    </Superficie>
  )

  const hallazgos = v.hallazgos.filter((h) => h.estado !== 'descartado')
  const problemas = hallazgos.filter((h) => h.tipo !== 'mejora' && h.tipo !== 'expansion'), mejoras = hallazgos.filter((h) => h.tipo === 'mejora' || h.tipo === 'expansion')
  const { pares, sueltas } = emparejar(v.fotos)

  const hallazgo = (h: Api.Hallazgo, mejora: boolean) => {
    const s = mejora ? { icono: 'crecer' as const, color: 'tinta' as const, nombre: h.tipo === 'expansion' ? 'Ampliación' : 'Mejora' } : SEVERIDAD[h.severidad]
    const fotos = [...h.fotos, ...v.fotos.filter((f) => f.campo === `hallazgo:${h.id}`)]
    const c = cotizaciones.data?.find((x) => x.hallazgoId === h.id)
    return (
      <View key={h.id} style={{ gap: e[2], paddingVertical: e[3] }}>
        <Fila style={{ gap: e[3], alignItems: 'flex-start' }}>
          <View style={{ paddingTop: 1 }}><Icono n={s.icono} color={s.color} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Texto tipo="textoFuerte">{h.titulo}</Texto>
            {h.descripcion ? <Texto tipo="nota" color="tinta2">{h.descripcion}</Texto> : null}
            <Texto tipo="minima" color="tinta2">{[s.nombre, h.estado === 'en_cotizacion' && c ? null : ESTADO_HALLAZGO[h.estado]].filter(Boolean).join(', ')}</Texto>
          </View>
        </Fila>
        {fotos.length ? <Fotos fotos={fotos.map(tituloFoto)} lado={76} /> : null}
        {c ? <FilaEnlace icono="recibo" titulo={c.cubierto ? 'Cubierto, sin costo' : `Cotización por ${dinero(c.total, c.moneda)}`} detalle={usuario?.rol !== 'cliente' && c.estado === 'enviada' ? 'Espera al cliente' : COTIZACION[c.estado]} href={usuario?.rol === 'cliente' ? `/sistema/cotizacion/${c.id}?sistema=${v.sistemaId}` : `/clientes/${v.sistemaId}`} /> : null}
      </View>
    )
  }

  const principal = (
    <>
      <Superficie style={{ gap: e[4] }}>
        {cabeza}
        {v.resumen ? <Texto tipo="titulo" style={{ fontWeight: '400' }}>{v.resumen}</Texto> : v.motivo ? <Texto>{v.motivo}</Texto> : null}
        {v.salud !== null ? (
          <View style={{ gap: e[2] }}>
            <Fila style={{ justifyContent: 'space-between' }}><Texto tipo="nota" color="tinta2">Salud del sistema tras la visita</Texto><Texto tipo="cifraChica" tabular>{Math.round(v.salud)}</Texto></Fila>
            <Barra valor={v.salud} color={v.salud >= 80 ? 'bien' : 'atencion'} etiqueta="Salud del sistema" />
          </View>
        ) : null}
      </Superficie>
      {pares.length ? (
        <Seccion titulo="Antes y después">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: e[4] }}>
            {pares.map(([a, d]) => <View key={d.id} style={{ flexGrow: 1, flexBasis: 280 }}><AntesDespues antes={tituloFoto(a)} despues={tituloFoto(d)} /></View>)}
          </View>
        </Seccion>
      ) : null}
      {sueltas.length ? <Seccion titulo={pares.length ? 'Más fotos' : 'Fotos'}><Fotos fotos={sueltas.map(tituloFoto)} /></Seccion> : null}
      <Revisado visita={v} sistema={sistema.data} cliente={usuario?.rol === 'cliente'} />
    </>
  )
  const lado = (
    <>
      {problemas.length ? <Seccion titulo="Lo que encontramos"><Lista>{problemas.map((h) => hallazgo(h, false))}</Lista></Seccion>
        : <Superficie style={{ paddingVertical: e[3] }}><Fila style={{ gap: e[3], minHeight: 44 }}><Icono n="listo" color="bien" /><Texto style={{ flex: 1 }}>No encontramos averías</Texto></Fila></Superficie>}
      {mejoras.length ? <Seccion titulo="Te recomendamos"><Lista>{mejoras.map((h) => hallazgo(h, true))}</Lista></Seccion> : null}
      {v.cambios.length ? <Seccion titulo="Cambios en tu instalación"><Lista>{v.cambios.map((c, i) => <FilaEnlace key={i} icono="cambio" titulo={c.descripcion} detalle={c.nota ?? undefined} />)}</Lista></Seccion> : null}
      {v.proxima ? <Superficie style={{ paddingVertical: e[2] }}><FilaEnlace icono="calendario" titulo="Próxima visita" detalle={mayuscula(fechaLarga(v.proxima, jornada.dia))} /></Superficie> : null}
    </>
  )

  return (
    <View onLayout={(ev) => setAncho(Math.round(ev.nativeEvent.layout.width))} style={{ flexDirection: ancha ? 'row' : 'column', gap: e[5], alignItems: 'flex-start' }}>
      <View style={{ flex: ancha ? 1.25 : undefined, alignSelf: 'stretch', gap: e[5], minWidth: 0 }}>{principal}</View>
      <View style={{ flex: ancha ? 1 : undefined, alignSelf: 'stretch', gap: e[5], minWidth: 0 }}>{lado}</View>
    </View>
  )
}

const Seccion = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <View style={{ gap: e[3] }}><Titulo nivel={2} tipo="subtitulo">{titulo}</Titulo><Superficie relleno={e[4]} style={{ gap: e[3] }}>{children}</Superficie></View>
)

/** Lo que se revisó: al dueño, una línea por parte; a quien trabaja en ello, la tabla entera paso a paso. */
function Revisado({ visita: v, sistema, cliente }: { visita: Api.Visita; sistema?: Api.Sistema; cliente: boolean }) {
  const [abierto, abrir] = useState(false), t = useTema()
  if (!sistema) return null
  const huecos = campos(v.plantilla, {
    tipo: sistema.tipo, string: sistema.strings.map((s) => ({ id: s.id, nombre: s.nombre })), bateria: sistema.equipos.filter((q) => q.tipo === 'bateria').map((q) => ({ id: q.id, nombre: `${q.marca} ${q.modelo}` })),
  }).filter((h) => h.campo.tipo !== 'foto' && v.respuestas[h.clave] !== undefined && v.respuestas[h.clave] !== null && v.respuestas[h.clave] !== '')
  if (cliente) {
    const partes = partesRevisadas(huecos, v.respuestas, esMala)
    return !partes.length ? null : (
      <Seccion titulo="Lo que revisamos">
        <Lista>
          {partes.map((p) => (
            <Fila key={p.clave} style={{ gap: e[3], minHeight: 48, paddingVertical: e[2] }}>
              <Icono n={p.estado === 'bien' ? 'listo' : p.estado === 'mal' ? 'aviso' : 'info'} tamano={20} color={p.estado === 'bien' ? 'bien' : p.estado === 'mal' ? 'atencion' : 'tinta2'} />
              <View style={{ flex: 1, minWidth: 0 }}><Texto>{p.estado === 'bien' ? `${p.nombre}: bien` : p.estado === 'mal' ? p.nombre : `${p.nombre}: —`}</Texto>{p.dice.map((x) => <Texto key={x} tipo="nota" color="tinta2">{x}</Texto>)}{p.estado === 'sin_medir' ? <Texto tipo="nota" color="tinta2">Esta vez no se midió</Texto> : null}</View>
            </Fila>
          ))}
        </Lista>
      </Seccion>
    )
  }
  const pasos = v.plantilla.pasos.filter((p) => huecos.some((h) => h.paso.id === p.id))
  if (!pasos.length) return null
  return (
    <Superficie style={{ paddingVertical: e[2] }}>
      <Tocable aria-expanded={abierto} onPress={() => abrir(!abierto)} style={{ flexDirection: 'row', alignItems: 'center', gap: e[3], minHeight: 56 }}>
        <Icono n="tabla" />
        <View style={{ flex: 1 }}><Texto tipo="textoFuerte">Todo lo que se revisó</Texto><Texto tipo="nota" color="tinta2">{pasos.map((p) => p.titulo.toLowerCase()).filter((x) => !x.startsWith('fotos')).slice(0, 4).join(', ')}</Texto></View>
        <Icono n={abierto ? 'abajo' : 'derecha'} tamano={16} color="tinta2" />
      </Tocable>
      {abierto ? (
        <View style={{ gap: e[4], paddingBottom: e[3] }}>
          {pasos.map((p) => (
            <View key={p.id} style={{ gap: 2 }}>
              <Titulo nivel={3} tipo="nota" color="tinta2">{p.titulo}</Titulo>
              {huecos.filter((h) => h.paso.id === p.id).map((h) => {
                const r = v.respuestas[h.clave]!, mala = esMala(h.campo, r)
                return (
                  <Fila key={h.clave} style={{ gap: e[3], minHeight: 32, borderTopWidth: 1, borderTopColor: t.linea, paddingVertical: 4 }}>
                    <Texto tipo="nota" color="tinta2" style={{ flex: 1 }}>{h.etiqueta}</Texto>
                    {mala ? <Icono n="aviso" tamano={15} color="atencion" /> : null}
                    <Texto tipo="nota" tabular color={mala ? 'atencion' : 'tinta'} style={{ flexShrink: 1, textAlign: 'right' }}>{decir(h.campo, r)}</Texto>
                  </Fila>
                )
              })}
            </View>
          ))}
        </View>
      ) : null}
    </Superficie>
  )
}
