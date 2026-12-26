import { useState, type ReactNode } from 'react'
import { View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { dinero, fechaCorta, hace, mayuscula } from '@/formato'
import { e, radio, useTema } from '@/tema/Tema'
import { Etiqueta, Confirmar, type TonoEtiqueta } from './avisos'
import { Boton, Fila, Icono, Separador, Superficie, Texto, Titulo, type NombreIcono } from './base'

export const SOLICITUD: Record<Api.Solicitud['tipo'], { nombre: string; icono: NombreIcono }> = {
  problema: { nombre: 'Tengo un problema', icono: 'aviso' }, revision: { nombre: 'Quiero una revisión', icono: 'buscar' }, mantenimiento: { nombre: 'Quiero un mantenimiento', icono: 'llave' },
  expansion: { nombre: 'Quiero ampliar mi sistema', icono: 'panel' }, garantia: { nombre: 'Es por una garantía', icono: 'escudo' }, otro: { nombre: 'Otra cosa', icono: 'ayuda' },
}

/** Lo que va a salir por WhatsApp, antes de mandarlo. Así nadie tiene que explicar qué equipo tiene ni qué falla da. */
export function ResumenSolicitud({ tipo, detalle, sistema, alerta, equipo }: { tipo: Api.Solicitud['tipo']; detalle?: string; sistema: string; alerta?: Pick<Api.Alerta, 'titulo'> | null; equipo?: Pick<Api.EquipoInstalado, 'marca' | 'modelo'> | null }) {
  const t = useTema(), dato = (icono: NombreIcono, x: string) => <Fila style={{ gap: 7, alignItems: 'flex-start' }}><View style={{ paddingTop: 1 }}><Icono n={icono} tamano={17} color="tinta2" /></View><Texto tipo="nota" color="tinta2" style={{ flex: 1 }}>{x}</Texto></Fila>
  return (
    <View role="group" aria-label="Lo que vamos a mandar" style={{ alignSelf: 'flex-end', maxWidth: 420, width: '92%', backgroundColor: t.hundido, borderRadius: radio.superficie - 4, borderBottomRightRadius: 6, padding: e[4], gap: e[2] }}>
      <Texto tipo="textoFuerte">{SOLICITUD[tipo].nombre}</Texto>
      {detalle ? <Texto>{detalle}</Texto> : null}
      <View style={{ gap: 5, paddingTop: 2 }}>{dato('casa', sistema)}{alerta ? dato('aviso', alerta.titulo) : null}{equipo ? dato('caja', `${equipo.marca} ${equipo.modelo}`) : null}</View>
    </View>
  )
}

const ETAPAS: { estado: Api.Solicitud['estado']; nombre: string }[] = [{ estado: 'enviada', nombre: 'Enviada' }, { estado: 'en_proceso', nombre: 'La estamos viendo' }, { estado: 'cerrada', nombre: 'Resuelta' }]
/** Por dónde va lo que se pidió. */
export function Seguimiento({ solicitud: s, ahora }: { solicitud: Api.Solicitud; ahora: number }) {
  const t = useTema(), i = ETAPAS.findIndex((x) => x.estado === s.estado)
  return (
    <View role="group" aria-label={`${SOLICITUD[s.tipo].nombre}: ${ETAPAS[i]!.nombre}`} style={{ gap: e[3] }}>
      <Fila style={{ gap: e[3], alignItems: 'flex-start' }}><Icono n={SOLICITUD[s.tipo].icono} /><View style={{ flex: 1 }}><Titulo nivel={3}>{SOLICITUD[s.tipo].nombre}</Titulo>{s.detalle ? <Texto tipo="nota" color="tinta2">{s.detalle}</Texto> : null}</View><Texto tipo="minima" color="tinta2">{hace(ahora - Date.parse(s.creada))}</Texto></Fila>
      <Fila style={{ gap: 4, alignItems: 'flex-start' }}>{ETAPAS.map((x, k) => <View key={x.estado} style={{ flex: 1, gap: 5 }}><View style={{ height: 5, borderRadius: 3, backgroundColor: k < i ? t.tinta2 : k === i ? (s.estado === 'cerrada' ? t.tinta2 : t.luz) : t.linea }} /><Texto tipo="minima" color={k === i ? 'tinta' : 'tinta2'}>{x.nombre}</Texto></View>)}</Fila>
    </View>
  )
}

const COTIZACION: Record<Api.Cotizacion['estado'], { texto: string; tono: TonoEtiqueta }> = { borrador: { texto: 'Borrador', tono: 'normal' }, enviada: { texto: 'Espera tu respuesta', tono: 'viva' }, aceptada: { texto: 'Aceptada', tono: 'bien' }, rechazada: { texto: 'Rechazada', tono: 'normal' }, vencida: { texto: 'Vencida', tono: 'normal' } }
const FACTURA: Record<Api.Factura['estado'], { texto: string; tono: TonoEtiqueta }> = { pagada: { texto: 'Pagada', tono: 'bien' }, pendiente: { texto: 'Por pagar', tono: 'atencion' }, cubierta: { texto: 'Cubierta', tono: 'bien' } }

/** Líneas y total. Si lo paga el contrato o la garantía se dice con palabras y el total queda en cero. */
function Papel({ titulo, numero, etiqueta, doc: d, cubierto, pie }: { titulo: string; numero: string; etiqueta: { texto: string; tono: TonoEtiqueta }; doc: Pick<Api.Factura, 'moneda' | 'lineas' | 'subtotal' | 'impuesto' | 'total'>; cubierto: string | null; pie: ReactNode }) {
  const m = (n: number) => dinero(n, d.moneda), fila = (k: string, v: string) => <Fila style={{ justifyContent: 'space-between' }}><Texto tipo="nota" color="tinta2">{k}</Texto><Texto tipo="nota" color="tinta2" tabular>{v}</Texto></Fila>
  return (
    <Superficie style={{ gap: e[4] }}>
      <Fila style={{ gap: e[3], alignItems: 'flex-start', flexWrap: 'wrap' }}><View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 190 }}><Titulo nivel={3}>{titulo}</Titulo><Texto tipo="minima" color="tinta2">{numero}</Texto></View><Etiqueta tono={etiqueta.tono}>{etiqueta.texto}</Etiqueta></Fila>
      <View style={{ gap: e[3] }}>
        {d.lineas.map((l, i) => <Fila key={i} style={{ columnGap: e[4], alignItems: 'flex-start', flexWrap: 'wrap' }}><View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 150 }}><Texto>{l.concepto}</Texto>{l.cantidad !== 1 ? <Texto tipo="minima" color="tinta2" tabular>{`${l.cantidad} × ${m(l.precio)}`}</Texto> : null}</View><Texto tabular style={{ marginLeft: 'auto' }}>{m(l.cantidad * l.precio)}</Texto></Fila>)}
      </View>
      <Separador />
      <View style={{ gap: 4 }}>{fila('Subtotal', m(d.subtotal))}{fila('ITBIS', m(d.impuesto))}
        <Fila style={{ justifyContent: 'space-between', alignItems: 'baseline', paddingTop: 4, flexWrap: 'wrap', columnGap: e[3] }}><Texto tipo="textoFuerte">{cubierto ? 'Pagas' : 'Total'}</Texto><Texto tipo="cifra" tabular style={{ marginLeft: 'auto' }}>{m(d.total)}</Texto></Fila></View>
      {cubierto ? <Fila style={{ gap: 7 }}><Icono n="escudo" tamano={19} color="bien" /><Texto tipo="nota" style={{ flex: 1 }}>{cubierto}</Texto></Fila> : null}
      {pie}
    </Superficie>
  )
}
/** Una cotización. Aceptar pide confirmación porque compromete dinero. */
export function TarjetaCotizacion({ cotizacion: c, alResponder, ocupado }: { cotizacion: Api.Cotizacion; alResponder?: (acepta: boolean) => void; ocupado?: boolean }) {
  const [duda, setDuda] = useState<boolean | null>(null)
  return (
    <>
      <Papel titulo={c.motivo} numero={`Cotización ${c.numero}`} etiqueta={COTIZACION[c.estado]} doc={c} cubierto={c.cubierto ? `Lo cubre tu ${c.cubierto}` : null} pie={
        <View style={{ gap: e[3] }}>
          {c.retornoAnios !== null ? <Texto tipo="nota" color="tinta2">{`Se paga solo en unos ${c.retornoAnios} años. Es un cálculo aproximado.`}</Texto> : null}
          {c.estado === 'enviada' ? <Texto tipo="nota" color="tinta2">{`Vale hasta el ${fechaCorta(c.vence)}`}</Texto> : null}
          {c.estado === 'enviada' && alResponder ? <Fila style={{ gap: e[2] }}><Boton onPress={() => setDuda(true)} ocupado={ocupado} style={{ flex: 1 }}>Aceptar</Boton><Boton tono="suave" disabled={ocupado} onPress={() => setDuda(false)} style={{ flex: 1 }}>Rechazar</Boton></Fila> : null}
        </View>} />
      <Confirmar abierta={duda !== null} alCerrar={() => setDuda(null)} alConfirmar={() => { alResponder?.(duda!); setDuda(null) }} titulo={duda ? 'Aceptar la cotización' : 'Rechazar la cotización'} accion={duda ? 'Aceptar' : 'Rechazar'}
        detalle={duda ? `${c.motivo}, por ${dinero(c.total, c.moneda)}. Te escribimos para poner la fecha.` : 'Si cambias de idea, pídela otra vez desde Ayuda.'} />
    </>
  )
}
export const TarjetaFactura = ({ factura: f, alPagar, pagarEn }: { factura: Api.Factura; alPagar?: () => void; pagarEn?: string }) => (
  <Papel titulo={mayuscula(f.lineas[0]?.concepto ?? 'Servicio')} numero={`Factura ${f.numero}, ${fechaCorta(f.emitida)}`} etiqueta={FACTURA[f.estado]} doc={f} cubierto={f.estado === 'cubierta' ? 'Lo cubre tu contrato' : null} pie={f.estado === 'pendiente' && (alPagar || pagarEn) ? <Boton icono="whatsapp" tono="suave" href={pagarEn} onPress={alPagar}>Coordinar el pago</Boton> : null} />
)
