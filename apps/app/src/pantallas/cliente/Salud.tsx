import { View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { useCotizaciones, useFacturas, useVisita } from '@/datos/cliente'
import { useAlertas, useSalud, useVisitas } from '@/datos/consultas'
import { dinero, fechaLarga, mayuscula } from '@/formato'
import { useReloj } from '@/reloj/Reloj'
import { e, useTema } from '@/tema/Tema'
import {
  Barra, Boton, ErrorCarga, EsqueletoTarjeta, EvolucionSalud, Fila, FilaEnlace, Fotos, Icono, LineaVisitas, Lista, nombreVisita, Pagina, saludDe, Superficie, TarjetaFactura, Texto, tituloFoto, Titulo, useCorte, useDia, Vacio,
} from '@/ui'
import { useSistemaActual } from './comun'
import { AlertaEnlace, Bloque, Plegado, useVolver } from './piezas'

/** Salud y mantenimiento: cómo está, qué espera respuesta, qué viene y qué dijo la última visita. Lo demás, plegado. */
export function Salud() {
  const volver = useVolver('/sistema'), { corte } = useCorte(), escritorio = corte === 'escritorio'
  const { id, detalle: s, error, reintentar } = useSistemaActual()
  const salud = useSalud(id), alertas = useAlertas(id), visitas = useVisitas(id), cotizaciones = useCotizaciones(id), facturas = useFacturas(id)
  const { ahora, jornada } = useReloj()
  const cerradas = visitas.data?.filter((v) => v.estado === 'cerrada') ?? [], ultima = cerradas[0], entera = useVisita(ultima?.id)
  const fallo = error ?? (salud.data ? null : salud.error)
  if (fallo) return <Pagina titulo="Salud" volver={volver}><Superficie><ErrorCarga error={fallo} reintentar={() => { reintentar(); void salud.refetch() }} /></Superficie></Pagina>
  // Todo entra a la vez: si cada parte llegara por su cuenta, la pantalla iría dando saltos.
  if (!s || !id || !salud.data || [alertas, visitas, cotizaciones, facturas, entera].some((q) => q.isLoading)) return (
    <Pagina titulo="Salud" detalle={s?.nombre ?? '\u00a0'} volver={volver} lado={escritorio ? <Hueco /> : undefined}>
      <Superficie relleno={e[6]} style={{ minHeight: 138 }}><EsqueletoTarjeta lineas={2} /></Superficie>
      {escritorio ? null : <Hueco />}
    </Pagina>
  )
  const activas = alertas.data?.filter((a) => !a.hasta) ?? [], pasadas = alertas.data?.filter((a) => a.hasta) ?? []
  const proxima = visitas.data?.filter((v) => v.estado === 'programada').sort((a, b) => a.programada.localeCompare(b.programada))[0]
  const porResponder = cotizaciones.data?.filter((c) => c.estado === 'enviada') ?? []
  const otrasCot = cotizaciones.data?.filter((c) => c.estado !== 'enviada' && c.estado !== 'borrador') ?? []
  // La factura solo interesa cuando hay que pagarla o ya se pagó: lo cubierto no es una cuenta.
  const pagos = facturas.data?.filter((f) => f.estado !== 'cubierta') ?? [], porPagar = pagos.filter((f) => f.estado === 'pendiente')
  const pedir = (tipo: Api.Solicitud['tipo'], q = '') => `/ayuda/${tipo}?sistema=${id}${q}`
  const pagar = (f: Api.Factura) => pedir('otro', `&detalle=${encodeURIComponent(`Quiero coordinar el pago de la factura ${f.numero}.`)}`)
  const partes = salud.data.componentes, flojas = partes.filter((c) => c.puntaje !== null && c.puntaje < BIEN), historial = salud.data.historial

  const lado = (
    <>
      <Bloque titulo="Próxima visita">
        <Superficie style={{ gap: e[3] }}>
          {proxima ? <Proxima visita={proxima} hoy={jornada.dia} /> : <>
            <Fila style={{ gap: e[3] }}><Icono n="calendario" color="tinta2" /><Texto style={{ flex: 1 }}>No hay ninguna programada</Texto></Fila>
            <Boton tono="suave" icono="whatsapp" href={pedir('mantenimiento')}>Pedir un mantenimiento</Boton>
          </>}
        </Superficie>
      </Bloque>
      {ultima ? <Destacado visita={ultima} entera={entera.data} hoy={jornada.dia} /> : <Superficie><Vacio compacto icono="documento" titulo="Todavía sin informes" detalle="Después de cada visita aparece aquí, con fotos." /></Superficie>}
    </>
  )
  const mas = [
    partes.length ? <Plegado key="partes" icono="tabla" titulo="Cómo está cada parte" detalle={flojas.length ? `Por mirar: ${flojas.map((c) => c.etiqueta.toLowerCase()).join(', ')}` : undefined}><View style={{ gap: e[4] }}>{partes.map((c) => <Parte key={c.clave} c={c} />)}</View></Plegado> : null,
    historial.length > 1 ? <Plegado key="meses" icono="salud" titulo="En los últimos meses"><EvolucionSalud historial={historial} /></Plegado> : null,
    cerradas.length > 1 ? <Plegado key="visitas" icono="llave" titulo="Visitas anteriores" detalle={cuantos(cerradas.length - 1, 'visita')}><LineaVisitas visitas={cerradas.slice(1)} hoy={jornada.dia} href={(v) => `/sistema/visita/${v}`} /></Plegado> : null,
    pasadas.length ? <Plegado key="avisos" icono="reloj" titulo="Avisos resueltos" detalle={cuantos(pasadas.length, 'aviso')}><Lista>{pasadas.map((a) => <AlertaEnlace key={a.id} alerta={a} ahora={ahora()} sistema={id} />)}</Lista></Plegado> : null,
    otrasCot.length ? <Plegado key="cotizaciones" icono="recibo" titulo="Cotizaciones anteriores" detalle={cuantos(otrasCot.length, 'cotización', 'cotizaciones')}>
      <Lista>{otrasCot.map((c) => <FilaEnlace key={c.id} icono="recibo" titulo={c.motivo} detalle={`${{ aceptada: 'Aceptada', rechazada: 'Rechazada', vencida: 'Vencida', enviada: '', borrador: '' }[c.estado]}, ${c.cubierto ? 'sin costo' : dinero(c.total, c.moneda)}`} href={`/sistema/cotizacion/${c.id}?sistema=${id}`} />)}</Lista>
    </Plegado> : null,
    pagos.length ? <Plegado key="pagos" icono="dinero" titulo="Facturas" detalle={porPagar.length ? `${porPagar.length} por pagar` : cuantos(pagos.length, 'pagada')}><View style={{ gap: e[3] }}>{pagos.map((f) => <TarjetaFactura key={f.id} factura={f} pagarEn={pagar(f)} />)}</View></Plegado> : null,
  ].filter(Boolean)

  return (
    <Pagina titulo="Salud" detalle={s.nombre} volver={volver} lado={escritorio ? lado : undefined}>
      {/* Si un aviso ya pide escribirnos, el botón va con él y no se repite arriba. */}
      <Cabeza salud={salud.data} pedirEn={activas.some((a) => a.accion === 'contactar') ? undefined : pedir('problema')} conectarEn={s.monitoreo ? undefined : `/vincular?sistema=${id}`} />
      {activas.length ? (
        <Bloque titulo={activas.length === 1 ? 'Ahora mismo' : `Ahora mismo, ${activas.length} avisos`}>
          <Superficie style={{ paddingVertical: e[2] }}><Lista>{activas.map((a) => <AlertaEnlace key={a.id} alerta={a} ahora={ahora()} sistema={id} pedirEn={pedir('problema', `&alerta=${a.id}`)} />)}</Lista></Superficie>
        </Bloque>
      ) : null}
      {porResponder.length || porPagar.length ? (
        <Bloque titulo="Espera tu respuesta">
          <Superficie style={{ paddingVertical: e[2] }}>
            <Lista>
              {porResponder.map((c) => <FilaEnlace key={c.id} icono="recibo" titulo={`Cotización por ${dinero(c.total, c.moneda)}`} detalle={c.motivo} href={`/sistema/cotizacion/${c.id}?sistema=${id}`} />)}
              {porPagar.map((f) => <FilaEnlace key={f.id} icono="dinero" titulo={`Factura por ${dinero(f.total, f.moneda)}`} detalle="Coordinar el pago" href={pagar(f)} />)}
            </Lista>
          </Superficie>
        </Bloque>
      ) : null}
      {escritorio ? null : lado}
      {mas.length ? <Superficie style={{ paddingVertical: e[2] }}><Lista>{mas}</Lista></Superficie> : null}
    </Pagina>
  )
}

/** Desde aquí una parte está bien. */
const BIEN = 80
const cuantos = (n: number, uno: string, varios = `${uno}s`) => `${n} ${n === 1 ? uno : varios}`

/** El sitio de la próxima visita y del último informe mientras llegan. */
const Hueco = () => (
  <>
    <Bloque titulo="Próxima visita"><Superficie style={{ minHeight: 104 }}><EsqueletoTarjeta lineas={1} /></Superficie></Bloque>
    <Bloque titulo="Último informe"><Superficie style={{ minHeight: 316 }}><EsqueletoTarjeta lineas={4} /></Superficie></Bloque>
  </>
)

/** El estado en una palabra grande, el porqué en una frase y el número, pequeño. */
function Cabeza({ salud, pedirEn, conectarEn }: { salud: Api.Salud; pedirEn?: string; conectarEn?: string }) {
  const m = saludDe(salud.estado)
  return (
    <Superficie relleno={e[6]} style={{ gap: e[4] }}>
      <Fila style={{ gap: e[4], alignItems: 'flex-start' }}>
        <View style={{ paddingTop: 4 }}><Icono n={m.icono} tamano={40} color={m.color} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Titulo nivel={2} tipo="frase">{m.texto}</Titulo>
          <Texto>{salud.resumen}</Texto>
          {salud.puntaje !== null ? <Texto tipo="nota" color="tinta2">{`${Math.round(salud.puntaje)} de 100`}</Texto> : null}
        </View>
      </Fila>
      {pedirEn && (salud.estado === 'averiado' || salud.estado === 'revisar') ? <Boton icono="whatsapp" href={pedirEn}>Escribir a Electsun</Boton> : null}
      {conectarEn ? <Boton tono="suave" icono="qr" href={conectarEn}>Conectar el monitoreo</Boton> : null}
    </Superficie>
  )
}

function Parte({ c }: { c: Api.Salud['componentes'][number] }) {
  const bien = c.puntaje !== null && c.puntaje >= BIEN
  return (
    <View style={{ gap: 6 }}>
      <Fila style={{ gap: e[3] }}>
        <Icono n={c.puntaje === null ? 'info' : bien ? 'listo' : 'aviso'} tamano={20} color={c.puntaje === null ? 'tinta2' : bien ? 'bien' : 'atencion'} />
        <View style={{ flex: 1 }}><Texto tipo="textoFuerte">{c.etiqueta}</Texto><Texto tipo="nota" color="tinta2">{c.explicacion}</Texto></View>
      </Fila>
      <View style={{ marginLeft: 32 }}><Barra valor={c.puntaje} color={bien ? 'bien' : 'atencion'} alto={6} etiqueta={c.etiqueta} /></View>
    </View>
  )
}

function Proxima({ visita: v, hoy }: { visita: Api.VisitaResumen; hoy: string }) {
  const dia = useDia()(v.programada), t = useTema()
  return (
    <Fila style={{ gap: e[4] }}>
      <View aria-hidden style={{ width: 64, height: 64, borderRadius: 18, backgroundColor: t.hundido, alignItems: 'center', justifyContent: 'center' }}>
        <Texto tipo="cifra" tabular>{Number(dia.slice(8))}</Texto>
        <Texto tipo="minima" color="tinta2">{['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][Number(dia.slice(5, 7)) - 1]}</Texto>
      </View>
      <View style={{ flex: 1 }}><Texto tipo="textoFuerte">{mayuscula(fechaLarga(dia, hoy))}</Texto><Texto tipo="nota" color="tinta2">{v.motivo ?? nombreVisita(v.tipo)}</Texto></View>
    </Fila>
  )
}

/** El último informe, con sus fotos a la vista. */
function Destacado({ visita: v, entera, hoy }: { visita: Api.VisitaResumen; entera?: Api.Visita; hoy: string }) {
  const dia = useDia()
  const fotos = entera?.fotos.filter((f) => !f.campo?.startsWith('hallazgo:')).slice(-4) ?? []
  const vistas = entera?.hallazgos.filter((h) => h.estado !== 'descartado' && h.tipo !== 'mejora' && h.tipo !== 'expansion').length ?? 0
  return (
    <Bloque titulo="Último informe">
      <Superficie style={{ gap: e[3] }}>
        <Fila style={{ gap: e[3], alignItems: 'flex-start' }}>
          <Icono n="documento" tamano={26} />
          <View style={{ flex: 1 }}><Titulo nivel={3}>{nombreVisita(v.tipo)}</Titulo><Texto tipo="nota" color="tinta2">{mayuscula(fechaLarga(dia(v.cerrada ?? v.programada), hoy))}</Texto></View>
        </Fila>
        {v.resumen ? <Texto>{v.resumen}</Texto> : null}
        {fotos.length ? <Fotos fotos={fotos.map(tituloFoto)} lado={72} /> : null}
        {vistas ? <Fila style={{ gap: e[2] }}><Icono n="aviso" tamano={17} color="atencion" /><Texto tipo="nota">{vistas === 1 ? 'Encontramos una cosa que mirar' : `Encontramos ${vistas} cosas que mirar`}</Texto></Fila> : null}
        <Boton tono="suave" href={`/sistema/visita/${v.id}`}>Ver el informe</Boton>
      </Superficie>
    </Bloque>
  )
}
