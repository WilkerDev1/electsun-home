import { useState, type ReactNode } from 'react'
import { ScrollView, View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { cieloDe, FASES, hex, tokens, type EstiloTexto, type Fase } from '@electsun/tokens'
import { useDatosMuestra } from '@/datos/demo/muestra'
import { EscenaMini } from '@/escena/EscenaFija'
import { energia, porciento, potencia } from '@/formato'
import { useReloj } from '@/reloj/Reloj'
import { e, radio, TemaFijo, useTema } from '@/tema/Tema'
import * as U from '@/ui'
import { PiezasServicio } from './MuestrarioServicio'

/** Página interna con todas las piezas, de día y de noche. Solo datos ficticios. */
export function Muestrario() {
  const { corte } = U.useCorte(), ancho = corte === 'escritorio'
  return (
    <ScrollView role="main" horizontal={false} contentContainerStyle={{ flexDirection: ancho ? 'row' : 'column' }}>
      {(['dia', 'noche'] as const).map((f) => <Lado key={f} fase={f} />)}
    </ScrollView>
  )
}

const ALTURA: Record<Fase, number> = { dia: 45, dorada: 2, crepusculo: -4, noche: -30 }
function Lado({ fase }: { fase: Fase }) {
  const c = cieloDe(ALTURA[fase]), { corte } = U.useCorte()
  return (
    <TemaFijo fase={fase} style={{ flex: corte === 'escritorio' ? 1 : undefined, minWidth: 0, backgroundColor: hex(c.suelo), padding: corte === 'movil' ? e[4] : e[10], gap: e[10] }}>
      <Piezas fase={fase} />
    </TemaFijo>
  )
}

export const Bloque = ({ titulo, children, suelto }: { titulo: string; children: ReactNode; suelto?: boolean }) => (
  <View style={{ gap: e[3] }}><U.Titulo nivel={2} tipo="subtitulo" color="tinta2">{titulo}</U.Titulo>{suelto ? children : <U.Superficie style={{ gap: e[5] }}>{children}</U.Superficie>}</View>
)

function Piezas({ fase }: { fase: Fase }) {
  const t = useTema(), { jornada, ahora } = useReloj(), m = useDatosMuestra()
  const [texto, setTexto] = useState(''), [seg, setSeg] = useState<Api.Periodo>('semana'), [sn, setSn] = useState<'si' | 'no' | null>('si'), [op, setOp] = useState<'problema' | 'mantenimiento'>('problema')
  const [n, setN] = useState(12), [hoja, setHoja] = useState(false), [ed, setEd] = useState<Api.Escena>('casa'), [paso, setPaso] = useState(2)
  const nada = () => {}
  const horas = m.dia.puntos.map((_, i) => { const h = Math.floor(i / 12); return i % 12 ? '' : h === 0 || h === 24 ? '12 am' : h < 12 ? `${h} am` : h === 12 ? '12 pm' : `${h - 12} pm` })
  const col = (k: 'pv' | 'carga') => m.dia.puntos.map((p, i) => (i > 190 && i < 206 ? null : p[k]))
  return (
    <>
      <U.Titulo nivel={1}>{fase === 'dia' ? 'De día' : 'De noche'}</U.Titulo>

      <Bloque titulo="Color">
        <U.Fila style={{ flexWrap: 'wrap', gap: e[3] }}>
          {(['tinta', 'tinta2', 'accion', 'produccion', 'luz', 'bateria', 'calle', 'bien', 'atencion', 'critico'] as const).map((k) => <View key={k} style={{ width: 74, gap: 4 }}><View style={{ height: 44, borderRadius: radio.control, backgroundColor: t[k] }} /><U.Texto tipo="minima" color="tinta2" numberOfLines={1}>{k}</U.Texto></View>)}
        </U.Fila>
        <View style={{ gap: e[2] }}><U.Texto tipo="nota">El cielo según la altura del sol</U.Texto>
          <U.Fila style={{ borderRadius: radio.control, overflow: 'hidden' }}>{[-20, -8, -4, -2, 0, 4, 10, 30, 70].map((a) => { const c = cieloDe(a); return <View key={a} style={{ flex: 1 }}>{[c.cenit, c.medio, c.horizonte, c.suelo].map((x, i) => <View key={i} style={{ height: 24, backgroundColor: hex(x) }} />)}</View> })}</U.Fila>
          <U.Texto tipo="minima" color="tinta2">{`Fases: ${FASES.map((f) => `${f} desde ${tokens.fases[f].desde}°`).join(', ')}`}</U.Texto>
        </View>
      </Bloque>

      <Bloque titulo="Tipografía">
        {(['cifraEnorme', 'fraseGrande', 'frase', 'titulo', 'subtitulo', 'texto', 'nota', 'minima'] as EstiloTexto[]).map((k) => <View key={k}><U.Texto tipo={k} numberOfLines={1}>{k.startsWith('cifra') ? '18.4 kWh' : 'Tu casa va con el sol'}</U.Texto><U.Texto tipo="minima" color="tinta2">{`${k}, ${tokens.tipografia.escala[k].tamano}/${tokens.tipografia.escala[k].linea}`}</U.Texto></View>)}
      </Bloque>

      <Bloque titulo="Cifras">
        <U.Fila style={{ gap: e[6], flexWrap: 'wrap', alignItems: 'flex-end' }}><U.Cifra c={potencia(4210)} tipo="cifraEnorme" /><U.Cifra c={energia(18.4)} tipo="cifraGrande" /><U.Cifra c={porciento(82)} /><U.Cifra c={potencia(null)} tipo="cifraGrande" /><U.Cifra c={potencia(1840)} vieja /></U.Fila>
        <U.Fila style={{ gap: e[2], flexWrap: 'wrap' }}><U.AvisoDemo origen="emulado" /><U.AvisoDemo origen="grabado" /><U.AvisoVieja desde="a las 2:10 pm" /></U.Fila>
      </Bloque>

      <Bloque titulo="Botones">
        <U.Fila style={{ gap: e[3], flexWrap: 'wrap' }}><U.Boton onPress={nada}>Pedir visita</U.Boton><U.Boton tono="suave" icono="camara" onPress={nada}>Tomar foto</U.Boton><U.Boton tono="texto" onPress={nada}>Ahora no</U.Boton><U.Boton ocupado>Guardando</U.Boton><U.Boton disabled>Enviar</U.Boton></U.Fila>
        <U.Fila style={{ gap: e[2] }}><U.BotonIcono n="campana" etiqueta="Alertas" punto /><U.BotonIcono n="reintentar" etiqueta="Actualizar" /><U.BotonIcono n="editar" etiqueta="Editar" plano /></U.Fila>
        <U.Boton tono="suave" onPress={() => setHoja(true)} style={{ alignSelf: 'flex-start' }}>Abrir una hoja</U.Boton>
        <U.Hoja abierta={hoja} alCerrar={() => setHoja(false)} titulo="¿Qué necesitas?">
          <U.Opciones etiqueta="Tipo de ayuda" valor={op} alCambiar={setOp} opciones={[{ valor: 'problema', etiqueta: 'Tengo un problema', icono: 'aviso' }, { valor: 'mantenimiento', etiqueta: 'Quiero un mantenimiento', icono: 'llave' }]} />
          <U.Boton icono="whatsapp" onPress={() => setHoja(false)}>Seguir por WhatsApp</U.Boton>
        </U.Hoja>
      </Bloque>

      <Bloque titulo="Formulario">
        <U.Pasos actual={paso} alIr={setPaso} pasos={[{ titulo: 'Llegada', listo: true }, { titulo: 'Paneles', listo: true, falta: true }, { titulo: 'Corriente por string', listo: false }, { titulo: 'Inversor', listo: false }, { titulo: 'Cierre', listo: false }]} />
        <U.Entrada etiqueta="Nombre del sistema" value={texto} onChangeText={setTexto} placeholder="Casa Arroyo Hondo" />
        <U.Entrada etiqueta="Corriente del string 1" unidad="A" inputMode="decimal" defaultValue="13.2" error="Está por encima de lo que da el panel. Mide otra vez o agrega una foto." />
        <U.Entrada etiqueta="Clave" clave defaultValue="ejemplo" />
        <U.Entrada etiqueta="Notas" multiline opcional ayuda="Lo que el próximo técnico deba saber." />
        <U.CampoSegmentos etiqueta="¿Hay sombra a esta hora?" opciones={U.SI_NO} valor={sn} alCambiar={setSn} />
        <U.Contador etiqueta="Cantidad de paneles" valor={n} alCambiar={setN} />
        <U.Opciones etiqueta="Ayuda" valor={op} alCambiar={setOp} opciones={[{ valor: 'problema', etiqueta: 'Tengo un problema', ayuda: 'Algo no funciona como antes', icono: 'aviso' }, { valor: 'mantenimiento', etiqueta: 'Quiero un mantenimiento', ayuda: 'Limpieza y revisión', icono: 'llave' }]} />
      </Bloque>

      <Bloque titulo="Edificio"><U.SelectorEdificio todos valor={ed} alCambiar={setEd} /></Bloque>

      <Bloque titulo="Gráficas">
        <U.GraficaArea titulo="Potencia de hoy" unidad="W" etiquetas={horas} cada={48} series={[{ clave: `pv${fase}`, etiqueta: 'Sol', color: 'produccion', valores: col('pv') }, { clave: `c${fase}`, etiqueta: 'Casa', color: 'tinta', valores: col('carga'), forma: 'linea' }]} />
        <U.Segmentos etiqueta="Periodo" opciones={[{ valor: 'dia', etiqueta: 'Día' }, { valor: 'semana', etiqueta: 'Semana' }, { valor: 'mes', etiqueta: 'Mes' }, { valor: 'anio', etiqueta: 'Año' }]} valor={seg} alCambiar={setSeg} />
        <U.GraficaBarras titulo="Energía de la semana" unidad="kWh" etiquetas={['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']} series={[{ clave: 'p', etiqueta: 'Produjo', color: 'produccion', valores: [28.1, 30.4, null, 26.2, 31.8, 13.1, null] }, { clave: 'q', etiqueta: 'Consumió', color: 'calle', valores: [24, 25.3, null, 27.8, 22.4, 13.5, null] }]} />
        <U.BarraOrigen titulo="De dónde salió tu luz" partes={[{ clave: 's', etiqueta: 'Sol', color: 'produccion', kwh: 9.1 }, { clave: 'b', etiqueta: 'Batería', color: 'bateria', kwh: 6.4 }, { clave: 'r', etiqueta: 'La calle', color: 'calle', kwh: 2.2 }]} />
      </Bloque>

      <Bloque titulo="Batería"><U.MedidorBateria carga={82} estado="cargando" /><U.MedidorBateria carga={18} baja estado="en_uso" detalle="Te alcanza hasta las 9:40 pm" /><U.MedidorBateria carga={null} estado="sin_dato" /></Bloque>
      <Bloque titulo="Salud"><U.TarjetaSalud salud={m.salud} /></Bloque>
      <Bloque titulo="Alertas"><U.Lista>{m.alertas.map((a) => <U.AlertaFicha key={a.id} alerta={a} ahora={ahora()} alPedir={nada} />)}</U.Lista></Bloque>
      <Bloque titulo="Equipos"><U.Lista>{m.equipos.map((q) => <U.FilaEquipo key={q.id} equipo={q} alPulsar={nada} />)}</U.Lista></Bloque>
      <Bloque titulo="Ficha de equipo"><U.FichaEquipo equipo={m.equipos[2]!} /></Bloque>
      <Bloque titulo="Visitas"><U.LineaVisitas visitas={m.visitas} hoy={jornada.dia} alAbrir={nada} /></Bloque>
      <Bloque titulo="Informe" suelto><U.TarjetaInforme visita={m.visitas[1]!} hoy={jornada.dia} alAbrir={nada} /></Bloque>
      <PiezasServicio />
      <Bloque titulo="Cargando"><U.EsqueletoTarjeta /></Bloque>
      <Bloque titulo="Vacío"><U.Vacio icono="calendario" titulo="Sin visitas todavía" detalle="Aquí verás cada mantenimiento con su informe." accion="Pedir una visita" alPulsar={nada} /></Bloque>
      <Bloque titulo="Error"><U.ErrorCarga compacto error={null} reintentar={nada} /></Bloque>
      <Bloque titulo="Edificio en pequeño"><U.Fila style={{ gap: e[4] }}><EscenaMini escena="casa" ancho={120} noche={fase === 'noche'} /><EscenaMini escena="villa" ancho={72} noche={fase === 'noche'} /></U.Fila></Bloque>
    </>
  )
}
