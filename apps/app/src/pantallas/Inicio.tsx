import { useRouter, type Href } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { ScrollView, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Api } from '@electsun/contratos'
import { ArcoCurva, ArcoMando, useAstros, type Marco } from '@/cielo/Arco'
import { Cielo } from '@/cielo/Cielo'
import { curvasDe, puntoEn } from '@/cielo/serie'
import { useAhora, useAlertas, useHistoria, useSalud, useSistema, useSistemaElegido, useVisitas } from '@/datos/consultas'
import { Escena } from '@/escena/Escena'
import { flujosDe, medidasDe, type Tramo } from '@/escena/flujos'
import { EDIFICIOS } from '@/escena/catalogo'
import { energia, enTexto, fechaCorta, fechaLarga, horaDe, mayuscula, porciento, potencia } from '@/formato'
import { useMinutoVisto, useReloj } from '@/reloj/Reloj'
import { minutoLocal } from '@/reloj/sol'
import { e } from '@/tema/Tema'
import {
  AlertaFicha, AvisoDemo, BarraOrigen, Boton, CambiarSistema, Cifra, Cuenta, Esqueleto, EsqueletoTarjeta, Fila, FilaEnlace, Icono, Lista, saludDe, Superficie, Texto, Titulo, Tocable,
  useCorte, useDia, useMargenes, type NombreIcono, type Parte,
} from '@/ui'
import type { Cifra as CifraT } from '@/formato'
import type { ColorTema } from '@electsun/tokens'

const SIN_PUNTOS: Api.Punto[] = []

/** Dónde va cada cosa. Todo cuelga del alto de la ventana para que la primera vista se lea entera. */
function usePlano(escena: Api.Escena) {
  const { corte, ancho, alto, amplio } = useCorte(), m = useMargenes()
  return useMemo(() => {
    const movil = corte === 'movil', escritorio = corte === 'escritorio'
    const borde = movil ? e[5] : e[10], columna = escritorio ? (amplio ? 420 : 372) : 0
    const x = m.menu, w = ancho - x - (escritorio ? columna + borde : 0)
    // En móvil la barra tapa el pie: el contenido acaba antes y la primera tarjeta asoma por debajo.
    const pie = escritorio ? 0 : m.abajo - e[5], util = Math.max(movil ? 590 : 680, alto - pie), heroe = util + (escritorio ? 0 : pie - 10)
    const cifras = movil ? 104 : 116
    // La casa llena el ancho en móvil (sus orillas se disuelven) y se limita por alto en pantallas anchas.
    const { proporcion, alero } = EDIFICIOS[escena]
    const hCasa = Math.min((w * (movil ? 1.2 : 1.0)) / proporcion, util * (movil ? 0.5 : 0.62)), wCasa = hCasa * proporcion
    const yCasa = util - cifras - hCasa * (movil ? 0.9 : 0.93)
    // La curva nace a la altura del alero: la casa queda delante sin taparla.
    const base = yCasa + hCasa * alero
    const cima = m.arriba + (movil ? 212 : escritorio ? 196 : 236)
    const marco: Marco = { x, ancho: w, base, alto: Math.max(90, Math.min(base - cima, w * 0.44)) }
    return { movil, escritorio, borde, columna, x, w, heroe, util, cifras, hCasa, wCasa, yCasa, xCasa: x + (w - wCasa) / 2 + wCasa * 0.045, marco, arriba: m.arriba, abajo: m.abajo }
  }, [corte, ancho, alto, amplio, m.menu, m.abajo, m.arriba, escena])
}

export function Inicio() {
  const { ancho } = useCorte(), router = useRouter()
  const { lugar, jornada, minuto, explorando, ahora, ponerLugar } = useReloj()
  const lista = useSistemaElegido(), id = lista.sistema?.id
  const detalle = useSistema(id), vivo = useAhora(id), dia = useHistoria(id, 'dia'), salud = useSalud(id), alertas = useAlertas(id), visitas = useVisitas(id)
  const s = detalle.data ?? lista.sistema
  const d = detalle.data
  const casa = useUltimaCasa(s), p = usePlano(casa?.escena ?? 'casa')
  useEffect(() => { if (d) ponerLugar({ latitud: d.latitud, longitud: d.longitud, zonaHoraria: d.zonaHoraria }) }, [d, ponerLugar])

  // Sin monitoreo no hay día que recorrer, aunque quede historia de antes.
  const conectado = !!s?.monitoreo, puntos = (conectado && dia.data?.puntos) || SIN_PUNTOS
  const curvas = useMemo(() => curvasDe(puntos, jornada, s?.potenciaKwp ?? null), [puntos, jornada, s?.potenciaKwp])
  const astros = useAstros(p.marco, curvas)
  const visto = useMinutoVisto(5), pista = usePista(explorando)

  const [foco, setFoco] = useState<Tramo | null>(null), [altoColumna, setAltoColumna] = useState(0)
  useEffect(() => { if (!foco) return; const t = setTimeout(() => setFoco(null), 3200); return () => clearTimeout(t) }, [foco])

  const falla = lista.error ?? (d ? null : detalle.error), cargando = !s && !falla
  const lectura = vivo.data, vieja = !!lectura?.antigua && !explorando
  const activas = alertas.data?.filter((a) => !a.hasta) ?? []
  // Con batería propia y casa conectada a la calle, trabajar en isla es que se fue la luz.
  const estado = lectura?.valores['inversor.estado'], sinLuz = !explorando && !vieja && s?.tipo !== 'aislado' && (estado === 'respaldo' || estado === 'aislado')
  const corte = activas.find((a) => a.codigo.startsWith('red.'))

  // Lo que se está mirando: la lectura de ahora o el punto del día bajo el dedo. Ambos vienen del servidor.
  const punto = explorando ? puntoEn(puntos, jornada, visto) : null
  const medidas = explorando ? { pv: punto?.pv ?? null, carga: punto?.carga ?? null, bateria: punto?.bateria ?? null, red: punto?.red ?? null } : medidasDe(lectura)
  const soc = explorando ? punto?.soc ?? null : typeof lectura?.valores['bateria.soc'] === 'number' ? (lectura.valores['bateria.soc'] as number) : null
  const flujos = s && conectado && !vieja ? flujosDe(medidas, s.tipo) : null

  const titulo = explorando ? horaDe(visto) : s?.frase ?? ''
  const linea = explorando ? (punto ? 'Así estaba tu casa' : 'Sin datos a esta hora') : sinLuz && corte ? `Desde las ${horaDe(minutoLocal(Date.parse(corte.desde), lugar.zonaHoraria))}` : vieja && conectado ? 'Lo último que supimos' : horaDe(minuto)
  const voz = `${horaDe(visto)}. Paneles ${enTexto(potencia(medidas.pv))}, casa ${enTexto(potencia(medidas.carga))}${s?.tipo !== 'inyeccion' ? `, batería ${enTexto(porciento(soc))}` : ''}`

  const columna = (
    <Lateral {...{ s, d, conectado, activas, salud: salud.data, visitas: visitas.data, dia: dia.data, cargando: cargando || (!!s && dia.isPending), ahora: ahora(), hoy: jornada.dia, ir: (r: string) => router.push(r as Href) }} />
  )

  return (
    <ScrollView role="main" contentContainerStyle={{ minHeight: '100%' }}>
      <Cielo ancho={ancho} alto={p.heroe} horizonte={p.marco.base} astros={astros} />
      <View style={{ height: Math.max(p.heroe, p.escritorio ? altoColumna : 0) }}>
        <ArcoCurva marco={p.marco} curvas={curvas} astros={astros} />
        {casa ? (
          <View style={{ position: 'absolute', left: p.xCasa, top: p.yCasa, pointerEvents: 'none' }}>
            <Escena escena={casa.escena} tipo={casa.tipo} ancho={p.wCasa} flujos={flujos} apagada={vieja || !!falla} resaltado={foco} etiqueta={s ? `Tu ${s.escena} con ${s.tipo === 'inyeccion' ? 'paneles e inversor' : 'paneles, inversor y batería'}. ${s.frase}` : 'Tu casa'} />
          </View>
        ) : null}
        {!cargando && !falla ? <ArcoMando marco={p.marco} astros={astros} alto={{ desde: p.arriba + (p.movil ? 164 : 160), hasta: p.util - p.cifras - e[2] }} etiqueta="Recorrer el día" texto={voz}
          valor={visto < jornada.sale || visto > jornada.pone ? (soc === null ? undefined : `${porciento(soc).valor}%`) : medidas.pv === null ? undefined : enTexto(potencia(medidas.pv))} pista={pista && conectado && !vieja && puntos.length > 24 ? (minuto < jornada.sale - 25 || minuto > jornada.pone + 35 ? 'Arrastra la luna' : minuto > jornada.sale + 40 && minuto < jornada.pone - 70 ? 'Arrastra el sol' : undefined) : undefined} /> : null}

        <View style={{ position: 'absolute', left: p.x, width: p.w, top: p.arriba + (p.movil ? e[2] : e[8]), paddingHorizontal: p.borde, pointerEvents: 'box-none' }}>
          {p.escritorio ? null : <Fila style={{ justifyContent: 'space-between', minHeight: 44, marginBottom: e[3] }}>{s ? <CambiarSistema /> : <Esqueleto ancho={150} alto={18} />}<Cuenta /></Fila>}
          {cargando ? <View role="progressbar" aria-label="Cargando" style={{ gap: e[3], paddingTop: 4 }}><Esqueleto ancho={p.movil ? '86%' : 420} alto={p.movil ? 28 : 40} /><Esqueleto ancho={p.movil ? '52%' : 260} alto={p.movil ? 28 : 40} /></View> : null}
          {falla ? <Titulo nivel={1} tipo={p.movil ? 'frase' : 'fraseGrande'}>No pudimos traer tus datos</Titulo> : null}
          {s ? (
            <View style={{ gap: e[2], maxWidth: p.movil ? 360 : 620, pointerEvents: 'none' }}>
              <Titulo nivel={1} tipo={p.movil ? 'frase' : 'fraseGrande'} tabular={explorando} aria-live={explorando ? 'off' : 'polite'}>{titulo}</Titulo>
              <Fila style={{ gap: e[3], minHeight: 26, flexWrap: 'wrap', rowGap: 6 }}>
                <Texto tipo="textoFuerte" color="tinta2" tabular>{linea}</Texto>
                {explorando ? null : <AvisoDemo origen={s.monitoreo?.origen} />}
              </Fila>
            </View>
          ) : null}
        </View>

        <View style={{ position: 'absolute', left: p.x, width: p.w, top: p.util - p.cifras, height: p.cifras, paddingHorizontal: p.movil ? e[4] : p.borde, justifyContent: 'center' }}>
          {falla ? <Fila style={{ gap: e[4], justifyContent: 'space-between' }}><Texto color="tinta2" style={{ flex: 1, maxWidth: 380 }}>Revisa tu internet. Tu sistema sigue trabajando.</Texto><Boton icono="reintentar" onPress={() => { void lista.refetch(); void detalle.refetch() }}>Reintentar</Boton></Fila>
            : cargando ? <Fila style={{ gap: e[4] }}>{[0, 1, 2, 3].map((i) => <View key={i} style={{ flex: 1, gap: 8 }}><Esqueleto ancho="70%" alto={14} /><Esqueleto ancho="90%" alto={26} /></View>)}</Fila>
            : s && !conectado ? <Fila style={{ gap: e[4], justifyContent: 'space-between' }}><Texto color="tinta2" style={{ flex: 1, maxWidth: 380 }}>Conéctalo y verás aquí tu energía en vivo.</Texto><Boton icono="qr" onPress={() => router.push('/vincular' as Href)}>Conectar</Boton></Fila>
            : s ? <Cifras tipo={s.tipo} {...{ medidas, soc, vieja, sinLuz, foco }} alTocar={(k) => setFoco(foco === k ? null : k)} movil={p.movil} /> : null}
        </View>
        {p.escritorio ? <View style={{ position: 'absolute', right: p.borde, top: e[8], width: p.columna }} onLayout={(ev) => setAltoColumna(ev.nativeEvent.layout.height + e[8] * 2)}>{falla ? null : columna}</View> : null}
      </View>
      {p.escritorio ? null : <View style={{ paddingHorizontal: p.movil ? e[4] : p.borde, paddingBottom: p.abajo, paddingTop: e[2] }}>{falla ? null : columna}</View>}
    </ScrollView>
  )
}

/** Las cuatro cosas que importan ahora. Tocar una ilumina su cable en la casa. */
function Cifras({ tipo, medidas: m, soc, vieja, sinLuz, foco, alTocar, movil }: { tipo: Api.TipoSistema; medidas: ReturnType<typeof medidasDe>; soc: number | null; vieja: boolean; sinLuz: boolean; foco: Tramo | null; alTocar: (t: Tramo) => void; movil: boolean }) {
  const haz = (w: number | null, mas: string, menos: string, nada: string) => (w === null ? '' : w > 40 ? mas : w < -40 ? menos : nada)
  const filas: { k: Tramo; nombre: string; icono: NombreIcono; color: ColorTema; c: CifraT; que: string; nivel?: number | null }[] = [
    { k: 'paneles', nombre: 'Paneles', icono: 'sol', color: 'produccion', c: potencia(m.pv), que: haz(m.pv, 'produciendo', '', 'en reposo') },
    { k: 'casa', nombre: 'Casa', icono: 'casa', color: 'tinta', c: potencia(m.carga), que: haz(m.carga, 'usando', '', 'sin consumo') },
    ...(tipo === 'inyeccion' ? [] : [{ k: 'bateria' as const, nombre: 'Batería', icono: 'bateria' as const, color: 'bateria' as const, c: porciento(soc), que: haz(m.bateria, 'en uso', 'cargando', 'en reposo'), nivel: soc }]),
    ...(tipo === 'aislado' ? [] : [{ k: 'calle' as const, nombre: 'La calle', icono: 'torre' as const, color: 'calle' as const, c: sinLuz ? { valor: 'Sin luz', unidad: '' } : potencia(m.red), que: sinLuz ? 'se fue' : haz(m.red, 'comprando', 'exportando', 'sin uso') }]),
  ]
  return (
    <Fila style={{ alignItems: 'flex-start', gap: movil ? 2 : e[6], maxWidth: 820 }}>
      {filas.map((f) => (
        <Tocable key={f.k} aria-pressed={foco === f.k} aria-label={`${f.nombre}: ${enTexto(f.c)}, ${f.que || 'sin lectura'}. Ver en la casa`} onPress={() => alTocar(f.k)} style={{ flex: 1, minWidth: 0, minHeight: 80, paddingHorizontal: movil ? 4 : 0, paddingVertical: 4 }}>
          <Fila style={{ gap: 5 }}><Icono n={f.icono} tamano={movil ? 16 : 19} color={f.color} /><Texto tipo={movil ? 'minima' : 'nota'} color="tinta2" numberOfLines={1}>{f.nombre}</Texto></Fila>
          <Cifra c={f.c} tipo={movil ? 'cifra' : 'cifraGrande'} vieja={vieja} style={movil ? { fontSize: f.c.valor === 'Sin luz' ? 20 : 24 } : f.c.valor === 'Sin luz' ? { fontSize: 30 } : undefined} />
          <Texto tipo="minima" color="tinta2" numberOfLines={1}>{vieja ? 'antes' : f.que}</Texto>
        </Tocable>
      ))}
    </Fila>
  )
}

const CASA = 'electsun.casa'
type Casa = Pick<Api.SistemaResumen, 'escena' | 'tipo'>
/** La casa de la última vez, para que esté ahí desde el primer instante y también si falla la conexión. */
function useUltimaCasa(s: Casa | undefined): Casa | null {
  const [previa, setPrevia] = useState<Casa | null>(null)
  useEffect(() => { void AsyncStorage.getItem(CASA).then((v) => { if (v) setPrevia(JSON.parse(v) as Casa) }).catch(() => {}) }, [])
  const { escena, tipo } = s ?? {}
  useEffect(() => { if (escena && tipo) void AsyncStorage.setItem(CASA, JSON.stringify({ escena, tipo })).catch(() => {}) }, [escena, tipo])
  return s ?? previa
}

const VISTA = 'electsun.pista-sol'
/** Enseña que el sol se arrastra, hasta que se arrastra una vez. */
function usePista(explorando: boolean) {
  const [ver, setVer] = useState(false)
  useEffect(() => { void AsyncStorage.getItem(VISTA).then((v) => setVer(!v)).catch(() => {}) }, [])
  useEffect(() => { if (explorando && ver) { setVer(false); void AsyncStorage.setItem(VISTA, '1').catch(() => {}) } }, [explorando, ver])
  return ver
}

function Lateral({ s, d, conectado, activas, salud, visitas, dia, cargando, ahora, hoy, ir }: {
  s?: Api.SistemaResumen; d?: Api.Sistema; conectado: boolean; activas: Api.Alerta[]; salud?: Api.Salud; visitas?: Api.VisitaResumen[]; dia?: Api.Historia; cargando: boolean; ahora: number; hoy: string; ir: (r: string) => void
}) {
  const fecha = useDia()
  if (cargando || !s) return <View style={{ gap: e[4] }}><Superficie><EsqueletoTarjeta /></Superficie><Superficie><EsqueletoTarjeta lineas={4} /></Superficie></View>
  const o = dia?.origenConsumo
  const partes: Parte[] = o ? [
    { clave: 'solar', etiqueta: 'Sol', color: 'produccion' as const, kwh: o.solar },
    ...(s.tipo === 'inyeccion' ? [] : [{ clave: 'bateria', etiqueta: 'Batería', color: 'bateria' as const, kwh: o.bateria }]),
    ...(s.tipo === 'aislado' ? [] : [{ clave: 'red', etiqueta: 'La calle', color: 'calle' as const, kwh: o.red }]),
  ] : []
  const proxima = visitas?.find((v) => v.estado === 'programada'), ultima = visitas?.find((v) => v.estado === 'cerrada')
  const garantias = d?.equipos.flatMap((q) => q.garantias.filter((g) => g.estado !== 'vigente').map((g) => ({ q, g }))) ?? []
  const m = salud ? saludDe(salud.estado) : null
  const avisos = (as: Api.Alerta[]) => as.length ? <Superficie style={{ paddingVertical: e[3] }}><Lista>{as.map((a) => <AlertaFicha key={a.id} alerta={a} ahora={ahora} alPedir={() => ir('/ayuda')} />)}</Lista></Superficie> : null
  return (
    <View style={{ gap: e[4] }}>
      {avisos(activas.filter((a) => a.gravedad !== 'info'))}
      {conectado && dia ? (
        <Superficie style={{ gap: e[5] }}>
          <Tocable role="link" aria-label="Hoy. Ver tu energía" onPress={() => ir('/energia')} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44, marginVertical: -10 }}><Titulo nivel={2} tipo="subtitulo">Hoy</Titulo><Icono n="derecha" tamano={16} color="tinta2" /></Tocable>
          <Fila style={{ gap: e[4] }}>
            {([['Produjo', dia.totales.pv], ['Consumió', dia.totales.carga]] as const).map(([k, v]) => <View key={k} style={{ flex: 1 }}><Texto tipo="nota" color="tinta2">{k}</Texto><Cifra c={energia(v)} tipo="cifraGrande" style={{ fontSize: 34 }} /></View>)}
          </Fila>
          {o ? <View style={{ gap: e[3] }}><Texto tipo="nota" color="tinta2">De dónde salió lo consumido</Texto><BarraOrigen titulo="De dónde salió lo consumido" partes={partes} /></View> : null}
          {dia.cobertura < 0.9 ? <Texto tipo="minima" color="tinta2">Faltan datos de una parte del día.</Texto> : null}
        </Superficie>
      ) : null}
      {avisos(activas.filter((a) => a.gravedad === 'info'))}
      <Superficie style={{ paddingVertical: e[2] }}>
        <Lista>
          {salud && m ? <FilaEnlace icono={m.icono} color={m.color} titulo={salud.estado === 'desconocida' ? 'Salud sin calcular' : `Salud: ${m.texto.toLowerCase()}`} detalle={salud.resumen} valor={salud.puntaje === null ? undefined : <Texto tipo="cifraChica" tabular>{Math.round(salud.puntaje)}</Texto>} alPulsar={() => ir('/sistema')} /> : null}
          {garantias[0] ? <FilaEnlace icono="escudo" color="atencion" titulo={garantias[0].g.estado === 'vencida' ? 'Garantía vencida' : 'Garantía por vencer'} detalle={`${garantias[0].q.tipo === 'bateria' ? 'Batería' : mayuscula(garantias[0].q.tipo)}, ${fechaCorta(garantias[0].g.vence)}`} alPulsar={() => ir('/sistema')} /> : null}
          {proxima ? <FilaEnlace icono="calendario" titulo="Próxima visita" detalle={mayuscula(fechaLarga(fecha(proxima.programada), hoy))} alPulsar={() => ir('/sistema')} /> : null}
          {ultima ? <FilaEnlace icono="documento" titulo="Último informe" detalle={mayuscula(fechaLarga(fecha(ultima.cerrada ?? ultima.programada), hoy))} alPulsar={() => ir('/sistema')} /> : null}
          <FilaEnlace icono="whatsapp" titulo="Pedir ayuda" alPulsar={() => ir('/ayuda')} />
        </Lista>
      </Superficie>
    </View>
  )
}
