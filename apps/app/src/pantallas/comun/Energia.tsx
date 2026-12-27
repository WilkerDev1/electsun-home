/**
 * La energía de un sistema: día, semana, mes y año. La usan el cliente (`/energia`) y el técnico dentro de un sistema.
 *
 *   <Energia sistemaId={id} />                                   recuerda él solo el periodo y la fecha
 *   <Energia sistemaId={id} periodo={p} fecha={f} alCambiar={…}/>  los manda quien la usa (p. ej. desde la dirección)
 *
 * No lleva título ni márgenes de página. Todas las cifras de un periodo vienen del servidor.
 */
import { useRouter, type Href } from 'expo-router'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { View, type LayoutChangeEvent } from 'react-native'
import type { SharedValue } from 'react-native-reanimated'
import type { Api } from '@electsun/contratos'
import { puntoEn, tramosDe } from '@/cielo/serie'
import type { Astros } from '@/cielo/tipos'
import { useHistoriaSuave } from '@/datos/cliente'
import { useAhora, useSesion, useSistema } from '@/datos/consultas'
import { repartoSol } from './sol'
import { BATERIA, contraElAnterior, energia, enTexto, haciendo, horaDe, horaEn, inicioPeriodo, mayuscula, moverPeriodo, nombrePeriodo, porciento, potencias, rato, RUIDO_W, type Cifra as CifraT, sitio } from '@/formato'
import { useReloj } from '@/reloj/Reloj'
import { alturaEn, diaLocal, jornadaDe } from '@/reloj/sol'
import { e, rem, useTema } from '@/tema/Tema'
import {
  Ahorro, AvisoDemo, AvisoVieja, BarraOrigen, Boton, Cifra, Comparacion, cuartosDia, ErrorCarga, escalaPaisaje, Esqueleto, Fila, Icono, Leyenda, NavegarPeriodo, Nota,
  PaisajeColumnas, PaisajeDia, Segmentos, Texto, Titulo, Vacio, useCorte, type Columna, type NombreIcono, type Parte, type Quien,
} from '@/ui'

const PERIODOS = [{ valor: 'dia', etiqueta: 'Día' }, { valor: 'semana', etiqueta: 'Semana' }, { valor: 'mes', etiqueta: 'Mes' }, { valor: 'anio', etiqueta: 'Año' }] as const
const DIA_CORTO = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

export interface CieloDeEnergia {
  astros: SharedValue<Astros>
  /** Dónde queda este componente dentro de lo que ocupa el cielo, en píxeles. */
  x: number; y: number
  /** Dónde cae el horizonte de la gráfica, medido desde arriba del componente. */
  alHorizonte: (y: number) => void
}

export interface EnergiaProps {
  sistemaId: string
  periodo?: Api.Periodo
  fecha?: string
  /** `entrar` es verdadero al abrir un día o un mes desde una columna: conviene que «atrás» regrese. */
  alCambiar?: (periodo: Api.Periodo, fecha: string | undefined, entrar?: boolean) => void
  /** Para que el cielo de la página tenga su horizonte donde la gráfica, con el sol sobre la curva. */
  cielo?: CieloDeEnergia
}

export function Energia({ sistemaId, periodo: fuera, fecha: fechaFuera, alCambiar, cielo }: EnergiaProps) {
  const router = useRouter(), reloj = useReloj(), { alto: altoVentana, bajo } = useCorte(), { usuario } = useSesion()
  const [dentro, ponerDentro] = useState<{ periodo: Api.Periodo; fecha?: string }>({ periodo: 'dia' })
  const periodo = alCambiar ? fuera ?? 'dia' : dentro.periodo, pedida = alCambiar ? fechaFuera : dentro.fecha
  const cambiar = (p: Api.Periodo, f: string | undefined, entrar?: boolean) => (alCambiar ? alCambiar(p, f, entrar) : ponerDentro({ periodo: p, fecha: f }))

  const detalle = useSistema(sistemaId), d = detalle.data, { ponerLugar } = reloj
  useEffect(() => { if (d) ponerLugar({ latitud: d.latitud, longitud: d.longitud, zonaHoraria: d.zonaHoraria }) }, [d, ponerLugar])
  const hoy = reloj.jornada.dia, dia = pedida && /^\d{4}-\d{2}-\d{2}$/.test(pedida) && pedida < hoy ? pedida : hoy
  const actual = inicioPeriodo(periodo, dia) === inicioPeriodo(periodo, hoy)
  const q = useHistoriaSuave(sistemaId, periodo, actual ? undefined : dia)
  const historia = q.data?.periodo === periodo ? q.data : undefined
  // Comparar un periodo a medias con uno entero engaña: solo se compara lo ya cerrado.
  const antes = useHistoriaSuave(actual ? undefined : sistemaId, periodo, actual ? undefined : moverPeriodo(periodo, dia, -1))
  const previa = !actual && antes.data?.periodo === periodo && !antes.isPlaceholderData ? antes.data : undefined
  const vivo = useAhora(periodo === 'dia' && actual ? sistemaId : undefined)
  const tipo = d?.tipo
  // Al dueño se le tutea; el técnico y el administrador hablan del sitio.
  const campo = !!usuario && usuario.rol !== 'cliente', L = sitio(d?.escena), elSitio = campo ? L.del : L.suyo

  const [ancho, setAncho] = useState(0), [yCuerpo, setYCuerpo] = useState(0), [yDentro, setYDentro] = useState(0), yGrafica = yCuerpo && yDentro ? yCuerpo + yDentro : 0
  const ancha = ancho >= 860
  const altoGrafica = Math.round(Math.max(bajo ? 190 : altoVentana < 700 ? 170 : 230, Math.min(ancha ? 370 : 340, altoVentana - (ancha ? 430 : 500))))

  // ── Lo que se está leyendo ──
  const [minuto, setMinuto] = useState<number | null>(null), [columna, setColumna] = useState<number | null>(null)
  useEffect(() => { setMinuto(null); setColumna(null) }, [periodo, dia, sistemaId])
  const explorando = useRef(false), { explorar, soltar } = reloj
  const dejar = () => { if (explorando.current) { explorando.current = false; soltar() } }
  useEffect(() => () => { if (explorando.current) soltar() }, [soltar])
  const alLeer = (m: number, quien: Quien) => {
    setMinuto(m)
    // Con el dedo, hoy, el cielo entero viaja a esa hora, como en el inicio.
    if (actual && quien === 'dedo') { explorando.current = true; explorar(Math.min(m, reloj.minuto)) }
  }
  const alSoltar = () => { setMinuto(null); dejar() }

  const puntos = historia?.puntos
  const jornada = useMemo(() => jornadaDe(dia, reloj.lugar), [dia, reloj.lugar])
  const enDia = periodo === 'dia'
  const cuartos = useMemo(() => (enDia && puntos ? cuartosDia(puntos, jornada.inicio) : null), [enDia, puntos, jornada.inicio])
  const sinLuz = useMemo(() => (enDia && puntos ? tramosDe(puntos, jornada, (p) => !!p.sinLuzMin) : []), [enDia, puntos, jornada])
  const ultimo = useMemo(() => (enDia && puntos ? [...puntos].reverse().find((p) => p.pv !== null || p.carga !== null) : undefined), [enDia, puntos])
  const minUltimo = ultimo ? Math.round((Date.parse(ultimo.ts) - jornada.inicio) / 60_000) : null
  const punto = enDia && minuto !== null ? puntoEn(puntos, jornada, minuto) : null
  const marca = !enDia ? null : minuto !== null ? { minuto, pv: punto?.pv ?? null, carga: punto?.carga ?? null } : actual && ultimo && minUltimo !== null ? { minuto: minUltimo, pv: ultimo.pv, carga: ultimo.carga } : null

  // ── Columnas de una semana, un mes o un año ──
  const columnas = useMemo<(Columna & { dia: string; nombre: string })[]>(() => {
    if (enDia || !puntos || !d) return []
    return puntos.map((p, i) => {
      const x = diaLocal(Date.parse(p.ts), d.zonaHoraria), n = +x.slice(8, 10), semana = new Date(`${x}T12:00:00Z`).getUTCDay()
      const corta = periodo === 'semana' ? `${DIA_CORTO[semana]} ${n}` : periodo === 'anio' ? MES_CORTO[+x.slice(5, 7) - 1]! : i % 7 === 0 ? String(n) : null
      return { clave: p.ts, dia: x, corta, pv: p.pv, carga: p.carga, nombre: nombrePeriodo(periodo === 'anio' ? 'mes' : 'dia', x, hoy), sinLuzMin: p.sinLuzMin, futura: x > hoy }
    })
  }, [enDia, puntos, d, periodo, hoy])
  const elegida = columna !== null ? columnas[columna] : undefined
  const abrir = elegida && (elegida.pv !== null || elegida.carga !== null) ? () => cambiar(periodo === 'anio' ? 'mes' : 'dia', inicioPeriodo(periodo === 'anio' ? 'mes' : 'dia', elegida.dia) === inicioPeriodo(periodo === 'anio' ? 'mes' : 'dia', hoy) ? undefined : elegida.dia, true) : undefined

  // ── El sol del cielo, sobre la curva ──
  const conDatos = !!puntos?.some((p) => p.pv !== null || p.carga !== null)
  const escala = useMemo(() => (cuartos ? escalaPaisaje(cuartos.pv, cuartos.carga, altoGrafica, 1000) : escalaPaisaje(columnas.map((c) => c.pv), columnas.map((c) => c.carga), altoGrafica, 1)), [cuartos, columnas, altoGrafica])
  const horizonte = yGrafica + escala.h0
  useEffect(() => { if (cielo && yGrafica) cielo.alHorizonte(horizonte) }, [cielo?.alHorizonte, horizonte, yGrafica]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!cielo || !ancho) return
    // Solo hoy: el cielo es el de ahora, y en otro día el sol no estaría donde dice.
    // Con la lectura vieja no hay sol que dibujar: estaría donde estaba, no donde está.
    const m = marca?.minuto ?? reloj.minuto, arriba = alturaEn(jornada, minuto ?? reloj.minuto, reloj.lugar) > -3
    const hay = enDia && actual && !!marca && (minuto !== null || Math.abs(marca.minuto - reloj.minuto) <= 30)
    cielo.astros.value = { x: cielo.x + (m / 1440) * ancho, ySol: cielo.y + horizonte - Math.max(0, marca?.pv ?? 0) * escala.k, yLuna: cielo.y + yGrafica + escala.h0 * 0.42, sol: hay && arriba ? 1 : 0, luna: hay && !arriba ? 1 : 0 }
  }, [cielo, ancho, marca?.minuto, marca?.pv, minuto, reloj.minuto, jornada, reloj.lugar, enDia, actual, horizonte, escala.k, escala.h0, yGrafica])

  const falla = (detalle.error && !d) || (q.error && !historia) ? q.error ?? detalle.error : null
  if (falla) return <ErrorCarga error={falla} reintentar={() => { void detalle.refetch(); void q.refetch() }} />
  if (d && !d.monitoreo && historia && !conDatos) return (
    <Vacio icono="qr" titulo="Sin monitoreo todavía" detalle={campo ? 'Al conectarlo aparece aquí su energía.' : 'Conéctalo y verás aquí tu energía.'} accion="Conectar" alPulsar={() => router.push(`/vincular?sistema=${d.id}` as Href)} />
  )

  const o = historia?.origenConsumo, totales = historia?.totales
  const partes: Parte[] = o ? [
    { clave: 'solar', etiqueta: 'Sol', color: 'produccion', kwh: o.solar },
    ...(tipo === 'inyeccion' ? [] : [{ clave: 'bateria', etiqueta: 'Batería', color: 'bateria' as const, kwh: o.bateria }]),
    ...(tipo === 'aislado' ? [] : [{ clave: 'red', etiqueta: 'La calle', color: 'calle' as const, kwh: o.red }]),
    ...(o.generador ? [{ clave: 'planta', etiqueta: 'Planta', color: 'tinta2' as const, kwh: o.generador }] : []),
    ...(o.sinOrigen ? [{ clave: 'nadie', etiqueta: 'Sin saber', color: 'linea' as const, kwh: o.sinOrigen }] : []),
  ] : []
  // Lo que el sol dio de más no se pierde de vista: a la batería o a la calle. «No se aprovechó» no lo mide nadie, así que no se dice.
  const fue = historia ? repartoSol(historia) : null, mandado = totales?.exportada ?? 0
  const destinos: Parte[] = fue && fue.bateria + fue.calle > 0.05 ? [
    { clave: 'casa', etiqueta: L.nombre, color: 'produccion', kwh: fue.casa },
    ...(tipo === 'inyeccion' ? [] : [{ clave: 'bateria', etiqueta: 'Batería', color: 'bateria' as const, kwh: fue.bateria }]),
    ...(tipo === 'aislado' ? [] : [{ clave: 'calle', etiqueta: 'La calle', color: 'calle' as const, kwh: fue.calle }]),
  ] : []
  const nombre = nombrePeriodo(periodo, dia, hoy)
  const resumen = totales ? `${nombre}: el sol ${campo ? 'dio' : 'te dio'} ${enTexto(energia(totales.pv))} y ${elSitio} gastó ${enTexto(energia(totales.carga))}` : nombre
  const voz = minuto !== null ? vozPunto(minuto, punto, L.nombre, campo, tipo) : resumen
  const vieja = enDia && actual && vivo.data?.antigua && d && d.situacion.tono !== 'descanso' ? vivo.data.ts : null
  const incompleto = !!historia && conDatos && historia.cobertura < 0.9

  return (
    <View onLayout={(ev: LayoutChangeEvent) => setAncho(Math.round(ev.nativeEvent.layout.width))} style={{ gap: e[4] }}>
      <View style={{ flexDirection: ancha ? 'row' : 'column', gap: ancha ? e[8] : e[2], alignItems: ancha ? 'center' : 'stretch' }}>
        <View style={{ width: ancha ? 380 : undefined }}><Segmentos suelto etiqueta="Periodo" opciones={PERIODOS} valor={periodo} alCambiar={(p) => cambiar(p, actual ? undefined : dia)} /></View>
        <View style={{ width: ancha ? 360 : undefined }}><NavegarPeriodo periodo={periodo} fecha={dia} hoy={hoy} desde={d?.instalado} alCambiar={(f) => cambiar(periodo, inicioPeriodo(periodo, f) === inicioPeriodo(periodo, hoy) ? undefined : f)} /></View>
      </View>

      {!historia ? <Cargando alto={altoGrafica} /> : (
        <View onLayout={(ev) => setYCuerpo(Math.round(ev.nativeEvent.layout.y))} style={{ gap: e[3], opacity: q.isPlaceholderData ? 0.55 : 1 }}>
          <View style={{ minHeight: rem(88) as number, justifyContent: 'flex-end' }}>
            {minuto !== null ? <LecturaHora minuto={minuto} punto={punto} tipo={tipo} nombre={L.nombre} campo={campo} />
              : elegida ? <LecturaColumna c={elegida} alAbrir={abrir} abrir={periodo === 'anio' ? 'Ver el mes' : 'Ver el día'} />
              : (
                <Fila style={{ columnGap: ancha ? e[8] : e[4], rowGap: e[3], alignItems: 'flex-start', flexWrap: 'wrap' }}>
                  <Total kwh={totales!.pv} que={campo ? 'dio el sol' : 'te dio el sol'} color="luz" ancha={ancha} ancho={ancho}>{previa ? <Comparacion compacta={!ancha} valor={totales!.pv} antes={previa.totales.pv} que={contraElAnterior(periodo, dia)} /> : null}</Total>
                  <Total kwh={totales!.carga} que={`gastó ${elSitio}`} color="tinta" ancha={ancha} ancho={ancho}>{previa ? <Comparacion compacta={!ancha} valor={totales!.carga} antes={previa.totales.carga} que={contraElAnterior(periodo, dia)} /> : null}</Total>
                </Fila>
              )}
          </View>

          {vieja || incompleto || sinLuz.length ? (
            <View style={{ gap: e[2] }}>
              {vieja ? <AvisoVieja desde={`a las ${horaEn(vieja, reloj.lugar.zonaHoraria)}`} /> : null}
              {sinLuz.map(([a, b]) => <SinLuz key={a} desde={a} hasta={actual && minUltimo !== null && b >= minUltimo - 5 ? null : b + 5} />)}
              {incompleto ? <Nota icono="info">{enDia ? 'Faltan datos de una parte del día' : 'Faltan datos de una parte del periodo'}</Nota> : null}
            </View>
          ) : null}

          <View onLayout={(ev) => setYDentro(Math.round(ev.nativeEvent.layout.y))} style={{ marginTop: e[2] }}>
            {ancho ? (enDia
              ? <PaisajeDia cuartos={cuartos!} ancho={ancho} alto={altoGrafica} cursor={minuto} marca={marca} sinLuz={sinLuz} etiqueta={`Energía de ${nombre.toLowerCase()}, hora por hora`} voz={voz} alLeer={alLeer} alSoltar={alSoltar} />
              : <PaisajeColumnas columnas={columnas} ancho={ancho} alto={altoGrafica} elegida={columna} etiqueta={`Energía: ${nombre.toLowerCase()}`} voz={elegida ? `${elegida.nombre}: el sol ${enTexto(energia(elegida.pv))}, ${elSitio} ${enTexto(energia(elegida.carga))}${elegida.sinLuzMin ? `, ${rato(elegida.sinLuzMin)} sin luz de la calle` : ''}` : resumen} alElegir={setColumna} alSoltar={() => setColumna(null)} alAbrir={abrir} />
            ) : <View style={{ height: altoGrafica + 24 }} />}
            {!conDatos ? <View style={{ position: 'absolute', left: 0, right: 0, top: altoGrafica * 0.2, alignItems: 'center', pointerEvents: 'none' }}><Nota suelta>Sin datos de este periodo</Nota></View> : null}
          </View>
          {enDia ? <Leyenda partes={[
            { nombre: 'Paneles', color: 'luz' }, { nombre: L.nombre, color: 'tinta', forma: 'linea' },
            ...(tipo === 'inyeccion' ? [] : [{ nombre: 'De la batería', color: 'bateria' as const }]),
            ...(tipo === 'aislado' ? [] : [{ nombre: 'De la calle', color: 'calle' as const }]),
          ]} /> : columnas.some((c) => c.sinLuzMin) ? <Leyenda partes={[{ nombre: 'Se fue la luz de la calle', color: 'tinta', forma: 'linea' }]} /> : null}
          <View style={{ gap: e[5], paddingTop: e[4], maxWidth: 720 }}>
            {o && partes.some((p) => p.kwh > 0) ? (
              <View style={{ gap: e[3] }}>
                <Titulo nivel={2} tipo="subtitulo">{campo ? 'De dónde salió la luz' : 'De dónde salió tu luz'}</Titulo>
                <BarraOrigen titulo={campo ? 'De dónde salió la luz' : 'De dónde salió tu luz'} partes={partes} />
              </View>
            ) : null}
            {destinos.length ? (
              <View style={{ gap: e[3] }}>
                <Titulo nivel={2} tipo="subtitulo">A dónde fue el sol</Titulo>
                <BarraOrigen enKwh titulo="A dónde fue el sol" partes={destinos} />
              </View>
            ) : mandado > 0.05 ? (
              <Fila style={{ gap: e[3] }}><Icono n="torre" color="calle" /><Texto style={{ flex: 1 }}>{`${campo ? 'Se mandaron' : 'Mandaste'} ${enTexto(energia(mandado))} a la calle`}</Texto></Fila>
            ) : null}
            {/* El técnico no ve dinero en ninguna parte. */}
            {tipo !== 'aislado' && usuario?.rol !== 'tecnico' && totales && totales.ahorroEstimado !== null ? <Ahorro monto={totales.ahorroEstimado} tarifa={d?.tarifaKwh} campo={campo} /> : null}
          </View>
          {/* El cliente ya lo ve arriba o en el menú. */}
          {usuario?.rol === 'cliente' ? null : <AvisoDemo origen={historia.origen} />}
        </View>
      )}
    </View>
  )
}

function Total({ kwh, que, color, ancha, ancho, children }: { /** El de la pantalla: las dos cifras se lo reparten. */ ancho: number; kwh: number | null; que: string; color: 'luz' | 'tinta'; ancha: boolean; children?: ReactNode }) {
  const t = useTema(), { escala } = useCorte(), c = energia(kwh)
  // Un año son cinco cifras: antes que cortarlas, se achican.
  const cabe = Math.max(132 * escala, (ancho - e[4]) / 2) / (c.valor.length * 0.5 + 1.15) / escala
  return (
    // En el teléfono se parten el ancho a la mitad; con letra grande no caben y se apilan.
    <View style={{ gap: 2, minWidth: 132 * escala, ...(ancha ? { flexShrink: 1 } : { flexGrow: 1, flexBasis: 0 }) }}>
      <Cifra c={c} tipo="cifraGrande" tamano={ancha || !ancho ? undefined : Math.min(40, Math.floor(cabe))} />
      <Fila style={{ gap: 7 }}><View aria-hidden style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color === 'luz' ? t.luz : t.tinta, opacity: color === 'tinta' ? 0.55 : 1 }} /><Texto tipo="nota" color="tinta2">{que}</Texto></Fila>
      {children}
    </View>
  )
}

const Lado = ({ icono, color, c, que }: { icono: NombreIcono; color: 'produccion' | 'tinta' | 'bateria' | 'calle'; c: CifraT; que: string }) => (
  <Fila style={{ gap: 6 }}><Icono n={icono} tamano={17} color={color} /><Cifra c={c} tipo="cifraChica" /><Texto tipo="minima" color="tinta2">{que}</Texto></Fila>
)

/** Lo que había a esa hora, con la frase que el servidor dijo para ese momento. */
function LecturaHora({ minuto, punto, tipo, nombre, campo }: { minuto: number; punto: Api.Punto | null; tipo?: Api.TipoSistema; nombre: string; campo: boolean }) {
  const s = punto?.situacion, apagada = s?.casa === 'apagada'
  const [pv, carga, red] = potencias([punto?.pv, punto?.carga, punto?.red]) as [CifraT, CifraT, CifraT]
  return (
    <View aria-hidden style={{ gap: 4 }}>
      <Fila style={{ gap: e[3], alignItems: 'center' }}><Texto tipo="cifra" tabular>{horaDe(minuto)}</Texto><Texto tipo="nota" color="tinta2" numberOfLines={2} style={{ flex: 1 }}>{/* La frase de cada momento solo viene en la voz del dueño: en el campo bastan las cifras. */}{!punto ? 'Sin datos a esta hora' : campo ? '' : (s?.frase ?? '')}</Texto></Fila>
      <Fila style={{ flexWrap: 'wrap', columnGap: e[4], rowGap: 2, minHeight: 24 }}>
        {punto ? <>
          <Lado icono="sol" color="produccion" c={pv} que="paneles" />
          <Lado icono="casa" color="tinta" c={apagada ? { valor: 'Sin luz', unidad: '' } : carga} que={nombre.toLowerCase()} />
          {tipo === 'inyeccion' ? null : <Lado icono="bateria" color="bateria" c={porciento(punto.soc)} que={s ? BATERIA[s.bateria].ahora : 'batería'} />}
          {tipo === 'aislado' || s?.calle === 'sin_luz' ? null : <Lado icono="torre" color="calle" c={red} que={punto.red === null || Math.abs(punto.red) < RUIDO_W ? 'calle' : haciendo('calle', punto.red).ahora} />}
        </> : null}
      </Fila>
    </View>
  )
}
const vozPunto = (minuto: number, p: Api.Punto | null, nombre: string, campo: boolean, tipo?: Api.TipoSistema) => {
  if (!p) return `${horaDe(minuto)}: sin datos`
  const [pv, carga] = potencias([p.pv, p.carga]) as [CifraT, CifraT]
  return `${horaDe(minuto)}.${p.situacion?.frase ? ` ${campo ? p.situacion.fraseCampo : p.situacion.frase}.` : ''} Paneles ${enTexto(pv)}, ${nombre.toLowerCase()} ${enTexto(carga)}${tipo === 'inyeccion' ? '' : `, batería ${enTexto(porciento(p.soc))}`}`
}

function LecturaColumna({ c, alAbrir, abrir }: { c: Columna & { nombre: string }; alAbrir?: () => void; abrir: string }) {
  const t = useTema()
  const par = (color: string, x: CifraT, alfa = 1) => <Fila style={{ gap: 6 }}><View aria-hidden style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color, opacity: alfa }} /><Cifra c={x} tipo="cifra" /></Fila>
  return (
    <Fila style={{ gap: e[3], alignItems: 'flex-end', flexWrap: 'wrap', rowGap: e[2] }}>
      <View style={{ flexGrow: 1, gap: 2 }}>
        <Titulo nivel={2} tipo="subtitulo">{mayuscula(c.nombre)}</Titulo>
        <Fila style={{ gap: e[5] }}>{par(t.luz, energia(c.pv))}{par(t.tinta, energia(c.carga), 0.55)}</Fila>
        {c.sinLuzMin ? <Fila style={{ gap: 5 }}><Icono n="torre" tamano={14} color="tinta2" /><Texto tipo="minima" color="tinta2">{`${rato(c.sinLuzMin)} sin luz de la calle`}</Texto></Fila> : null}
      </View>
      {alAbrir ? <Boton tono="suave" onPress={alAbrir}>{abrir}</Boton> : null}
    </Fila>
  )
}

/** «la 1:10 pm», «las 2:30 pm». */
const laHora = (m: number) => `${horaDe(m).startsWith('1:') ? 'la' : 'las'} ${horaDe(m)}`
/** Un rato sin luz de la calle, en palabras. */
const SinLuz = ({ desde, hasta }: { desde: number; hasta: number | null }) => (
  <Fila style={{ gap: e[2] }}><Icono n="torre" tamano={18} color="tinta2" /><Texto tipo="nota" style={{ flex: 1 }}>{hasta === null ? `Sin luz de la calle desde ${laHora(desde)}` : `Sin luz de la calle de ${horaDe(desde)} a ${horaDe(hasta)}`}</Texto></Fila>
)

const Cargando = ({ alto }: { alto: number }) => (
  <View role="progressbar" aria-label="Cargando" style={{ gap: e[5] }}>
    <Fila style={{ gap: e[8] }}>{[0, 1].map((i) => <View key={i} style={{ gap: 8 }}><Esqueleto ancho={120} alto={36} /><Esqueleto ancho={90} alto={14} /></View>)}</Fila>
    <Esqueleto alto={alto * 0.6} /><Esqueleto alto={alto * 0.3} />
  </View>
)
