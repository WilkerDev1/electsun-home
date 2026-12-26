import { useLocalSearchParams, useRouter, type Href } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import type { Api } from '@electsun/contratos'
import { useLinksCercanos, useVincular } from '@/datos/cliente'
import { useAhora, useSesion, useSistema, useSistemaElegido } from '@/datos/consultas'
import { useReloj } from '@/reloj/Reloj'
import { e } from '@/tema/Tema'
import {
  Boton, CambiarSistema, Cercanos, Entrada, ErrorCarga, EsqueletoTarjeta, Fila, Icono, LectorQR, Nota, Pagina, ProgresoVinculo, Segmentos, Superficie, Texto, useCorte, type Etapa,
} from '@/ui'
import { Conectada } from './Conectada'
import { escribirLink, leerCodigo } from './logica'
import { useVolver } from './piezas'

type Via = 'qr' | 'wifi' | 'bluetooth' | 'usb' | 'manual'
const VIAS: { valor: Via; etiqueta: string }[] = [{ valor: 'qr', etiqueta: 'Código QR' }, { valor: 'wifi', etiqueta: 'Wi-Fi' }, { valor: 'bluetooth', etiqueta: 'Bluetooth' }, { valor: 'usb', etiqueta: 'USB' }]
interface Elegido { linkId: string; codigo: string; metodo: Api.Monitoreo['metodo'] }

/** Conectar el monitoreo: elegir cómo, el código, y la casa cobrando vida. La usan el cliente y el técnico. */
export function Vincular() {
  const p = useLocalSearchParams<{ sistema?: string; metodo?: string; l?: string; c?: string }>()
  // `?sistema=` es el identificador. La demostración usa el mismo nombre para elegir el tipo (`?sistema=aislado`): eso no es un identificador.
  const pedido = /^[0-9a-f]{8}-/.test(p.sistema ?? '') ? p.sistema : undefined
  const lista = useSistemaElegido(), id = pedido ?? lista.sistema?.id, detalle = useSistema(id), s = detalle.data
  const { usuario } = useSesion(), cliente = usuario?.rol === 'cliente', router = useRouter(), volver = useVolver(cliente ? '/sistema' : pedido ? `/clientes/${pedido}` : '/clientes'), { ponerLugar } = useReloj()
  useEffect(() => { if (s) ponerLugar({ latitud: s.latitud, longitud: s.longitud, zonaHoraria: s.zonaHoraria }) }, [s, ponerLugar])
  const vincular = useVincular(id), [via, setVia] = useState<Via>(VIAS.some((v) => v.valor === p.metodo) || p.metodo === 'manual' ? (p.metodo as Via) : 'qr')
  // Quien llega desde la cámara del teléfono ya trae el código puesto en la dirección.
  const delEnlace = p.l ? leerCodigo(`${p.l} ${p.c ?? ''}`) : null
  const [link, setLink] = useState<{ linkId: string; metodo: Api.Monitoreo['metodo']; inversor?: string | null } | null>(delEnlace ? { linkId: delEnlace.linkId, metodo: 'qr' } : null)
  const [codigo, setCodigo] = useState(delEnlace?.codigo ?? ''), [enviado, setEnviado] = useState(false)

  const conectar = (x: Elegido) => { setEnviado(true); vincular.mutate(x) }
  const otraVez = () => { setEnviado(false); vincular.reset(); setCodigo('') }
  const olvidar = () => { otraVez(); setLink(null) }

  const fallo = detalle.error ?? lista.error
  const [logrado, setLogrado] = useState(false), alLograr = useCallback(() => setLogrado(true), [])
  const terminar = () => router.replace((cliente ? '/inicio' : `/clientes/${id}`) as Href)
  if (logrado && s) return <Conectada sistema={s} alTerminar={terminar} />
  return (
    <Pagina titulo="Conectar" volver={volver}>
      <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', gap: e[5] }}>
        {!s || !id ? <Superficie>{fallo ? <ErrorCarga error={fallo} reintentar={() => void detalle.refetch()} /> : <EsqueletoTarjeta lineas={5} />}</Superficie>
          : enviado ? <Conectando sistema={s} linkId={link?.linkId ?? ''} vincular={vincular} alCorregir={otraVez} alTerminar={terminar} alLograr={alLograr} />
            : (
              <>
                <Fila style={{ justifyContent: 'space-between', gap: e[3], flexWrap: 'wrap' }}>
                  {cliente && !pedido && (lista.data?.length ?? 0) > 1 ? <CambiarSistema /> : <Texto tipo="subtitulo">{s.nombre}</Texto>}
                </Fila>
                {s.monitoreo ? <Nota icono="info">{`Ya tiene conectado el equipo ${s.monitoreo.linkId}. Si conectas otro, lo reemplaza.`}</Nota> : null}
                {link ? (
                  <Codigo link={link} valor={codigo} alCambiar={setCodigo} alConectar={() => conectar({ linkId: link.linkId, codigo, metodo: link.metodo })} alCancelar={olvidar} />
                ) : (
                  <>
                    <Segmentos suelto etiqueta="Cómo conectar" opciones={VIAS} valor={via === 'manual' ? 'qr' : via} alCambiar={setVia} compacto />
                    {via === 'qr' ? <PorQR alLeer={(x) => { setLink({ linkId: x.linkId, metodo: 'qr' }); if (x.codigo) { setCodigo(x.codigo); conectar({ linkId: x.linkId, codigo: x.codigo, metodo: 'qr' }) } }} alEscribir={() => setVia('manual')} />
                      : via === 'manual' ? <AMano codigo={codigo} alCambiarCodigo={setCodigo} alConectar={(linkId) => { setLink({ linkId, metodo: 'manual' }); conectar({ linkId, codigo, metodo: 'manual' }) }} alVolver={() => setVia('qr')} />
                        : via === 'wifi' ? <PorWifi alElegir={(l) => setLink({ linkId: l.linkId, metodo: l.metodo, inversor: l.inversor })} />
                          : <AunNo via={via} alQR={() => setVia('qr')} alWifi={() => setVia('wifi')} />}
                  </>
                )}
              </>
            )}
      </View>
    </Pagina>
  )
}

function PorQR({ alLeer, alEscribir }: { alLeer: (x: { linkId: string; codigo: string | null }) => void; alEscribir: () => void }) {
  const { alto, lado } = useCorte()
  return (
    // En un teléfono corto el visor se achica para que «Escribir el código» quede a la vista.
    <View style={{ gap: e[3], width: '100%', maxWidth: lado ? 420 : Math.max(240, Math.min(420, alto - 390)), alignSelf: 'center' }}>
      <LectorQR alLeer={(texto) => { const x = leerCodigo(texto); if (x) alLeer(x); return !!x }} />
      <Boton tono="texto" icono="mano" onPress={alEscribir}>Escribir el código</Boton>
    </View>
  )
}

function PorWifi({ alElegir }: { alElegir: (l: Api.LinkCercano) => void }) {
  const q = useLinksCercanos(true)
  if (q.error) return <Superficie><ErrorCarga error={q.error} reintentar={() => void q.refetch()} /></Superficie>
  return <Superficie relleno={e[4]}><Cercanos links={(q.data ?? []).filter((l) => l.metodo === 'wifi')} buscando={!q.data} alElegir={alElegir} /></Superficie>
}

/** Lo que el navegador todavía no hace: se dice y se ofrece lo que sí funciona. */
function AunNo({ via, alQR, alWifi }: { via: 'bluetooth' | 'usb'; alQR: () => void; alWifi: () => void }) {
  return (
    <Superficie relleno={e[6]} style={{ gap: e[4], alignItems: 'center' }}>
      <Icono n={via} tamano={44} color="tinta2" />
      <Texto tipo="subtitulo" centro>{via === 'usb' ? 'Por cable todavía no se puede' : 'Por Bluetooth todavía no se puede'}</Texto>
      <Texto color="tinta2" centro style={{ maxWidth: 340 }}>Usa el código de la caja, o búscalo en tu Wi-Fi.</Texto>
      <View style={{ alignSelf: 'stretch', gap: e[2] }}>
        <Boton icono="qr" onPress={alQR}>Usar el código QR</Boton>
        <Boton tono="suave" icono="wifi" onPress={alWifi}>Buscar por Wi-Fi</Boton>
      </View>
    </Superficie>
  )
}

const SeisNumeros = ({ valor, alCambiar, alEnviar }: { valor: string; alCambiar: (x: string) => void; alEnviar: () => void }) => (
  <Entrada etiqueta="Código de 6 números" value={valor} onChangeText={(x) => alCambiar(x.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" keyboardType="number-pad" autoComplete="off" maxLength={6} onSubmitEditing={alEnviar} />
)

/** El equipo ya está elegido; falta demostrar que se tiene delante. */
function Codigo({ link, valor, alCambiar, alConectar, alCancelar }: { link: { linkId: string; inversor?: string | null }; valor: string; alCambiar: (x: string) => void; alConectar: () => void; alCancelar: () => void }) {
  const listo = valor.length === 6
  return (
    <Superficie relleno={e[5]} style={{ gap: e[4] }}>
      <Fila style={{ gap: e[3] }}>
        <Icono n="monitoreo" tamano={30} />
        <View style={{ flex: 1 }}><Texto tipo="textoFuerte">{link.inversor ?? 'Equipo encontrado'}</Texto><Texto tipo="nota" color="tinta2" tabular>{link.linkId}</Texto></View>
      </Fila>
      <SeisNumeros valor={valor} alCambiar={alCambiar} alEnviar={() => { if (listo) alConectar() }} />
      <Boton onPress={alConectar} disabled={!listo}>Conectar</Boton>
      <Boton tono="texto" onPress={alCancelar}>No es este</Boton>
    </Superficie>
  )
}

function AMano({ codigo, alCambiarCodigo, alConectar, alVolver }: { codigo: string; alCambiarCodigo: (x: string) => void; alConectar: (linkId: string) => void; alVolver: () => void }) {
  const [texto, setTexto] = useState(''), x = leerCodigo(texto), listo = !!x && codigo.length === 6
  return (
    <Superficie relleno={e[5]} style={{ gap: e[4] }}>
      <Entrada etiqueta="Número del equipo" ayuda="Empieza por EL y está en la etiqueta." value={texto} onChangeText={(v) => setTexto(escribirLink(v))} autoCapitalize="characters" autoCorrect={false} autoComplete="off" />
      <SeisNumeros valor={codigo} alCambiar={alCambiarCodigo} alEnviar={() => { if (listo) alConectar(x!.linkId) }} />
      <Boton onPress={() => alConectar(x!.linkId)} disabled={!listo}>Conectar</Boton>
      <Boton tono="texto" icono="camara" onPress={alVolver}>Leer el código con la cámara</Boton>
    </Superficie>
  )
}

/** Las etapas. Cuando llega la primera lectura, deja un momento para leer que todo salió bien y pasa a la casa. */
function Conectando({ sistema: s, linkId, vincular, alCorregir, alTerminar, alLograr }: { sistema: Api.Sistema; linkId: string; vincular: ReturnType<typeof useVincular>; alCorregir: () => void; alTerminar: () => void; alLograr: () => void }) {
  const hecho = vincular.data, lectura = useAhora(s.id).data, quieto = useReducedMotion()
  const leyo = !!hecho && !!lectura && !lectura.antigua && !!s.monitoreo
  useEffect(() => { if (!leyo) return; const r = setTimeout(alLograr, quieto ? 0 : 1100); return () => clearTimeout(r) }, [leyo, quieto, alLograr])
  const mal = vincular.error instanceof Error ? vincular.error.message : vincular.error ? 'No se pudo conectar.' : null
  const etapas: Etapa[] = [
    { nombre: 'Equipo encontrado', estado: 'listo', detalle: linkId },
    { nombre: 'Conectando', estado: mal ? 'fallo' : hecho ? 'listo' : 'en_curso', detalle: mal ?? undefined },
    { nombre: 'Reconociendo el inversor', estado: hecho ? 'listo' : 'pendiente', detalle: hecho ? hecho.inversorDetectado ?? 'Lo identificará un técnico' : undefined },
    { nombre: 'Primera lectura', estado: leyo ? 'listo' : hecho ? 'en_curso' : 'pendiente', detalle: hecho && !leyo ? 'Puede tardar un minuto' : undefined },
  ]
  return (
    <Superficie relleno={e[6]} style={{ gap: e[4] }}>
      <ProgresoVinculo etapas={etapas} />
      {mal ? <Boton onPress={alCorregir}>Probar otra vez</Boton> : hecho && !leyo ? <Boton tono="suave" onPress={alTerminar}>Seguir sin esperar</Boton> : null}
    </Superficie>
  )
}
