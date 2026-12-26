/** Hallazgo → cobertura → cotización. Antes de poner un precio se ve si el contrato o la garantía ya lo cubren. */
import { useRouter, type Href } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { importesDe, ITBIS, type Api } from '@electsun/contratos'
import { useCotizaciones } from '@/datos/cliente'
import { ErrorDatos } from '@/datos/fuente'
import { useCobertura, useCotizar, useEnLinea } from '@/datos/tecnico'
import { useVisitaActiva } from '@/datos/visita'
import { dinero } from '@/formato'
import { e, useTema } from '@/tema/Tema'
import { AccionesFijas, aNumero, Boton, BotonIcono, Confirmar, Entrada, ErrorCarga, EsqueletoTarjeta, Fila, FilaHallazgo, Fotos, Icono, Segmentos, Separador, Superficie, TarjetaCotizacion, Texto, Titulo, tituloFoto, useAviso, Vacio } from '@/ui'
import { Panel, Seccion } from '@/ui/maestro'
import { SinSenal } from './comunes'
import { aMonto } from './logica'

interface Linea { concepto: string; cantidad: string; precio: string }
const NUEVA: Linea = { concepto: '', cantidad: '1', precio: '' }

export function Cotizar({ visitaId, hallazgoId }: { visitaId: string; hallazgoId: string }) {
  const router = useRouter(), activa = useVisitaActiva(visitaId), v = activa.visita, h = v?.hallazgos.find((x) => x.id === hallazgoId)
  const cobertura = useCobertura(h?.id), cotizaciones = useCotizaciones(v?.sistemaId), cotizar = useCotizar(), avisar = useAviso(), enLinea = useEnLinea()
  const [lineas, setLineas] = useState<Linea[]>([NUEVA]), [moneda, setMoneda] = useState<'DOP' | 'USD'>('DOP'), [intento, setIntento] = useState(false), [duda, setDuda] = useState(false)
  const volver = `/visitas/${visitaId}`
  if (!v || !h) {
    return (
      <Panel titulo="Cotizar" volver={volver}>
        <Superficie>{activa.error ? <ErrorCarga error={activa.error} reintentar={() => void activa.refetch()} /> : v ? <Vacio icono="buscar" titulo="Ese hallazgo no está en esta visita" /> : <EsqueletoTarjeta />}</Superficie>
      </Panel>
    )
  }
  const hecha = cotizaciones.data?.find((c) => c.hallazgoId === h.id && c.estado !== 'rechazada' && c.estado !== 'vencida')
  const leidas = lineas.map((l) => ({ concepto: l.concepto.trim(), cantidad: aNumero(l.cantidad), precio: aMonto(l.precio) }))
  const buena = (l: (typeof leidas)[number]): l is { concepto: string; cantidad: number; precio: number } => !!l.concepto && typeof l.cantidad === 'number' && l.cantidad > 0 && l.precio !== null
  // La misma cuenta que hará el servidor: se ve el total antes de enviarlo.
  const cubierto = !!cobertura.data?.cubierto, importes = leidas.every(buena) ? importesDe(leidas.filter(buena), cubierto) : null
  const cambiar = (i: number, x: Partial<Linea>) => setLineas((a) => a.map((l, k) => (k === i ? { ...l, ...x } : l)))
  const revisar = () => {
    setIntento(true)
    if (!leidas.every(buena)) return avisar({ texto: 'Completa cada línea', tono: 'critico' })
    if (!enLinea) return avisar({ texto: 'Sin señal. Se envía cuando vuelva.', tono: 'critico' })
    setDuda(true)
  }
  const enviar = () => cotizar.mutate({ hallazgoId: h.id, entrada: { moneda, lineas: leidas.filter(buena) } }, {
    onSuccess: (c) => { setDuda(false); avisar(`Cotización ${c.numero} enviada`); router.replace(volver as Href) },
    onError: (x) => { setDuda(false); avisar({ texto: x instanceof ErrorDatos ? x.message : 'No se pudo cotizar.', tono: 'critico' }) },
  })
  return (
    <>
      <Panel titulo="Cotizar" detalle={v.sistema} volver={volver} sinBarra={!hecha} tope={700}
        pie={hecha ? undefined : <AccionesFijas><Boton ocupado={cotizar.isPending} onPress={revisar} style={{ flex: 1 }}>Enviar al cliente</Boton></AccionesFijas>}>
        <SinSenal />
        <Seccion>
          <FilaHallazgo hallazgo={h} />
          {h.fotos.length ? <View style={{ paddingBottom: e[2] }}><Fotos fotos={h.fotos.map(tituloFoto)} lado={76} /></View> : null}
        </Seccion>
        <Cubierto c={cobertura.data} fallo={cobertura.isError} />
        {hecha ? <TarjetaCotizacion cotizacion={hecha} /> : (
          <Seccion titulo="Líneas" accion={<Segmentos compacto etiqueta="Moneda" valor={moneda} alCambiar={setMoneda} opciones={[{ valor: 'DOP', etiqueta: 'RD$' }, { valor: 'USD', etiqueta: 'US$' }]} />}>
            <View style={{ gap: e[4], paddingVertical: e[2] }}>
              {lineas.map((l, i) => {
                const q = leidas[i]!
                return (
                  <View key={i} style={{ gap: e[2] }}>
                    {i ? <Separador /> : null}
                    <Fila style={{ gap: e[2], alignItems: 'flex-end' }}>
                      <View style={{ flex: 1 }}><Entrada etiqueta={lineas.length > 1 ? `Concepto ${i + 1}` : 'Concepto'} value={l.concepto} onChangeText={(x) => cambiar(i, { concepto: x })} error={intento && !q.concepto ? 'Qué se cobra' : undefined} /></View>
                      {lineas.length > 1 ? <BotonIcono plano n="basura" etiqueta={`Quitar la línea ${i + 1}`} onPress={() => setLineas((a) => a.filter((_, k) => k !== i))} style={{ marginBottom: 4 }} /> : null}
                    </Fila>
                    <Fila style={{ gap: e[2], alignItems: 'flex-start' }}>
                      <View style={{ width: 96 }}><Entrada etiqueta="Cantidad" value={l.cantidad} onChangeText={(x) => cambiar(i, { cantidad: x })} inputMode="decimal" error={intento && !(typeof q.cantidad === 'number' && q.cantidad > 0) ? 'Cuántos' : undefined} /></View>
                      <View style={{ flex: 1 }}><Entrada etiqueta="Precio de cada uno" value={l.precio} onChangeText={(x) => cambiar(i, { precio: x })} inputMode="decimal" unidad={moneda === 'DOP' ? 'RD$' : 'US$'} error={intento && q.precio === null ? 'Un número' : undefined} /></View>
                    </Fila>
                  </View>
                )
              })}
              <Boton tono="texto" icono="mas" onPress={() => setLineas((a) => [...a, NUEVA])} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}>Otra línea</Boton>
              <Separador />
              <View style={{ gap: 2 }}>
                <Importe etiqueta="Subtotal" valor={dinero(importes?.subtotal, moneda)} tachado={cubierto && !!importes} />
                {cubierto ? <Importe etiqueta="Cubierto: no se le cobra" valor="" /> : <Importe etiqueta={`ITBIS ${Math.round(ITBIS * 100)} %`} valor={dinero(importes?.impuesto, moneda)} />}
                <Importe etiqueta="Total" valor={dinero(importes?.total, moneda)} total />
              </View>
            </View>
          </Seccion>
        )}
      </Panel>
      <Confirmar abierta={duda} alCerrar={() => setDuda(false)} alConfirmar={enviar} ocupado={cotizar.isPending} titulo="Enviar la cotización" accion="Enviar"
        detalle={cubierto ? `${h.titulo}. Sin costo. Si acepta, la reparación se agenda sola.` : `${h.titulo}. Total ${dinero(importes?.total, moneda)}, con ITBIS. Si acepta, la reparación se agenda sola.`} />
    </>
  )
}

function Importe({ etiqueta, valor, total, tachado }: { etiqueta: string; valor: string; total?: boolean; tachado?: boolean }) {
  return (
    <Fila style={{ justifyContent: 'space-between', alignItems: 'baseline', gap: e[3], minHeight: total ? 36 : 24 }}>
      <Texto tipo={total ? 'textoFuerte' : 'nota'} color={total ? 'tinta' : 'tinta2'} style={{ flex: 1 }}>{etiqueta}</Texto>
      <Texto tipo={total ? 'cifra' : 'nota'} tabular color={tachado ? 'tinta2' : 'tinta'} style={tachado ? { textDecorationLine: 'line-through' } : undefined}>{valor}</Texto>
    </Fila>
  )
}

function Cubierto({ c, fallo }: { c?: Api.Cobertura; fallo: boolean }) {
  const t = useTema()
  return (
    <Fila role="status" style={{ gap: e[3], alignItems: 'flex-start', padding: e[4], borderRadius: 20, backgroundColor: t.superficie }}>
      <Icono n={c ? (c.cubierto ? 'escudo' : 'dinero') : 'reloj'} tamano={28} color={c?.cubierto ? 'bien' : 'tinta'} />
      <View style={{ flex: 1, gap: 2 }}>
        <Titulo nivel={2} tipo="subtitulo">{c ? (c.cubierto ? `Lo cubre ${c.cubierto === 'contrato' ? 'el contrato' : 'la garantía'}` : 'Lo paga el cliente') : fallo ? 'No se pudo consultar' : 'Consultando cobertura…'}</Titulo>
        {c ? <Texto tipo="nota" color="tinta2">{c.explicacion}</Texto> : null}
      </View>
    </Fila>
  )
}
