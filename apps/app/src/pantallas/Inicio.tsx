import { useEffect, useMemo, useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Api } from '@electsun/contratos'
import type { ColorTema } from '@electsun/tokens'
import { ArcoCurva, ArcoMando, useAstros, usePuntosAstro, type Pista } from '@/cielo/Arco'
import { Cielo } from '@/cielo/Cielo'
import { curvasDe, puntoEn, tramosDe } from '@/cielo/serie'
import { useAhora, useAlertas, useHistoria, useSistema, useSistemaElegido, useVisitas } from '@/datos/consultas'
import { Escena } from '@/escena/Escena'
import { flujosDe, medidasDe, type Tramo } from '@/escena/flujos'
import { EDIFICIOS } from '@/escena/catalogo'
import { encuadre } from '@/escena/paquete'
import { BATERIA, energia, enTexto, fechaLarga, hace, haciendo, horaDe, mayuscula, porciento, potencia, potencias, RUIDO_W, sitio, type Cifra as CifraT } from '@/formato'
import { useMinutoVisto, useReloj } from '@/reloj/Reloj'
import { e, radio, rem, useTema } from '@/tema/Tema'
import {
  AvisoDemo, BarraOrigen, Boton, CambiarSistema, Cifra, Cuenta, Esqueleto, Fila, FilaEnlace, Icono, Lista, renglonDe, RenglonEstado, RioDia, Superficie, Texto, Titulo, Tocable,
  transicion, useCorte, useDia, useMargenes, type NombreIcono, type Parte,
} from '@/ui'
import { AlertaEnlace } from './cliente/piezas'
import { copaEn, planoDe, type Forma } from './plano'

const SIN_PUNTOS: Api.Punto[] = [], SIN_LUZ_NUNCA: [number, number][] = []

/** Medidas que no dependen de los datos. Las palabras se miden aparte y empujan al día. */
function useReparto() {
  const { corte, ancho, alto, amplio, bajo, escala, lado } = useCorte(), m = useMargenes()
  const forma: Forma = lado ? 'columna' : 'pila', movil = corte === 'movil', justo = alto < 700, k = Math.min(escala, 1.5)
  const borde = movil ? 20 : e[10], x = m.menu + (lado && movil ? 6 : borde), hueco = movil ? 12 : e[8]
  const columna = forma === 'pila' ? ancho - borde * 2 : bajo ? Math.min(330, Math.max(236, ancho * 0.31)) * Math.min(escala, 1.25) : (ancho >= 1800 ? 460 : amplio ? 400 : ancho > 1360 ? 348 : 300) * Math.min(escala, 1.3)
  const cuadro = forma === 'columna' || escala >= 1.3
  // En escritorio las cifras se reparten el alto de la casa; `renglon` es lo menos que ocupa cada fila.
  const conNombre = m.menu < 150, repartida = forma === 'columna' && !bajo, cifra = !repartida ? undefined : ((ancho >= 1800 ? 68 : amplio ? 58 : ancho > 1360 ? 48 : 40) * Math.min(escala, 1.3)) / escala
  const cuerpo = forma === 'pila' ? (movil ? (ancho < 350 || alto < 600 ? 27 : justo ? 29 : 32) : 46) : bajo ? 25 : amplio ? 44 : 38
  return {
    forma, movil, bajo, justo, escala, ancho, alto, borde, x, columna, cuadro, m, conNombre, repartida, cifra, renglon: 112 * k, frase: (cuerpo * k) / escala,
    arriba: m.arriba + (forma === 'pila' ? (justo ? 2 : e[2]) : bajo ? 10 : conNombre ? e[5] : e[12]),
    cifras: (cuadro ? 2 : 1) * (justo || bajo ? 74 : 84) * k + 8,
    rio: Math.round((bajo ? 130 : movil ? 168 : 148) * Math.min(escala, 1.4)),
    etapa: forma === 'pila' ? { x: 0, ancho } : { x: x + columna + hueco, ancho: ancho - x - columna - hueco },
  }
}

export function Inicio() {
  const r = useReparto(), pedir = (alerta?: string) => (alerta ? `/ayuda/problema?alerta=${alerta}&sistema=${id}` : '/ayuda')
  const { jornada, minuto, explorando, ahora, ponerLugar, modo } = useReloj()
  const lista = useSistemaElegido(), id = lista.sistema?.id
  const detalle = useSistema(id), vivo = useAhora(id), dia = useHistoria(id, 'dia'), alertas = useAlertas(id), visitas = useVisitas(id)
  const s = detalle.data ?? lista.sistema, d = detalle.data, casa = useUltimaCasa(s), ed = EDIFICIOS[casa?.escena ?? 'casa']
  useEffect(() => { if (d) ponerLugar({ latitud: d.latitud, longitud: d.longitud, zonaHoraria: d.zonaHoraria }) }, [d, ponerLugar])
  const [foco, setFoco] = useState<Tramo | null>(null)
  useEffect(() => { if (explorando) setFoco(null) }, [explorando])

  // ── Lo que se está mirando: ahora, o el momento del día bajo el dedo. Las dos cosas vienen decididas del servidor. ──
  const falla = lista.error ?? (d ? null : detalle.error), cargando = !s && !falla
  const conectado = !!s?.monitoreo, puntos = (conectado && dia.data?.puntos) || SIN_PUNTOS
  const lectura = vivo.data, duerme = s?.situacion.tono === 'descanso', vieja = !!lectura?.antigua && !explorando, visto = useMinutoVisto(5)
  const punto = explorando ? puntoEn(puntos, jornada, visto) : null, sit = explorando ? punto?.situacion ?? null : s?.situacion ?? null
  const medidas = explorando ? { pv: punto?.pv ?? null, carga: punto?.carga ?? null, bateria: punto?.bateria ?? null, red: punto?.red ?? null } : medidasDe(lectura)
  const soc = explorando ? punto?.soc ?? null : typeof lectura?.valores['bateria.soc'] === 'number' ? (lectura.valores['bateria.soc'] as number) : null
  const flujos = s && conectado && !vieja && sit?.casa !== 'apagada' ? flujosDe(medidas, s.tipo) : null
  const activas = alertas.data?.filter((a) => !a.hasta) ?? [], manda = activas.find((a) => a.id === s?.situacion.alertaId)
  const deNoche = visto < jornada.sale || visto > jornada.pone
  const nubes = useRef(0); if (!explorando) nubes.current = s?.situacion.nubosidad ?? 0

  const renglon = s ? renglonDe(s.situacion, manda, s.averiado?.motivo ?? null, manda && hace(ahora() - Date.parse(manda.desde)), s.escena) : null

  // ── Dónde va cada cosa ──
  const texto = useMedida(explorando), cabeza = r.forma === 'pila' ? 44 + (r.justo ? 4 : e[3]) : 0
  const palabras = (r.repartida || r.forma === 'pila' ? texto.palabras : texto.todo) ?? (r.frase * 1.13 * r.escala * Math.ceil(((s?.situacion.frase.length ?? 34) * 0.5 * r.frase * r.escala) / Math.min(r.columna, 620)) + 56)
  const palabrasCol = palabras + (r.repartida && r.conNombre ? 44 + e[3] : 0)
  const p = useMemo(() => planoDe({
    forma: r.forma, ed, x: r.etapa.x, ancho: r.etapa.ancho, margen: r.movil ? 10 : e[6], entera: r.forma === 'columna' && !r.bajo,
    texto: r.forma === 'pila' ? r.arriba + cabeza + palabras + 6 : r.m.arriba + (r.bajo ? 0 : e[4]),
    hasta: r.forma === 'pila' ? r.alto - r.m.abajo - r.cifras : Math.max(r.alto - (r.bajo ? 8 : r.rio + 78), r.arriba + palabrasCol + (r.repartida ? e[8] + r.renglon * 2 + e[6] : 8)),
  }), [ed, r.forma, r.etapa.x, r.etapa.ancho, r.movil, r.arriba, cabeza, palabras, r.m.arriba, r.m.abajo, r.bajo, r.alto, r.cifras, r.rio, r.repartida, r.renglon, palabrasCol])

  const curvas = useMemo(() => curvasDe(puntos, jornada, s?.potenciaKwp ?? null), [puntos, jornada, s?.potenciaKwp])
  const sinLuz = useMemo(() => (puntos.length ? tramosDe(puntos, jornada, (q) => q.situacion?.calle === 'sin_luz') : SIN_LUZ_NUNCA), [puntos, jornada])
  const alturas = usePuntosAstro(p.marco, curvas), astros = useAstros(p.marco, alturas)
  const camara = useMemo(() => encuadre(ed, foco, { ancho: Math.min(1, r.etapa.ancho / p.casa.ancho), alto: 1 }), [ed, foco, r.etapa.ancho, p.casa.ancho])

  // La pista del gesto solo sale si cabe entre las palabras y lo que haya pintado debajo.
  const nueva = usePista(explorando), pista = useMemo((): Pista | undefined => {
    if (!nueva || !conectado || vieja || foco || puntos.length < 24 || s?.situacion.tono === 'urgente') return undefined
    const i = Math.min(288, Math.round(minuto / 5)), luna = alturas.luna[i]! > alturas.sol[i]!, y = (luna ? alturas.yLuna : alturas.ySol)[i]!, x = p.marco.x + (minuto / 1440) * p.marco.ancho, m = minuto / 1440
    if (Math.max(alturas.luna[i]!, alturas.sol[i]!) < 0.9) return undefined
    const [a, b] = m > 0.76 ? [x - 130, x + 24] : m < 0.24 ? [x - 24, x + 130] : [x - 70, x + 70]
    // Encima del astro o, si por ahí pasa la línea de la batería o de los paneles, debajo.
    const recorrido = luna ? alturas.yLuna : alturas.ySol, cruza = (y1: number, y2: number) => recorrido.some((v, j) => { const px = x - ((i - j) / 180) * p.marco.ancho; return j <= i && px > a && px < x - 8 && v > y1 && v < y2 })
    const libre = (y1: number, y2: number) => y1 > p.etapa.desde && copaEn(p, ed.copas, a, b) > y2 && !cruza(y1, y2)
    const abajo = !libre(y - 56, y - 26) && libre(y + 24, y + 56)
    return abajo || libre(y - 56, y - 26) ? { abajo, texto: (modo === 'auto' ? luna : modo === 'noche') ? 'Arrastra la luna' : 'Arrastra el sol' } : undefined
  }, [nueva, conectado, vieja, foco, puntos.length, s?.situacion.tono, minuto, alturas, p, ed.copas, modo])

  const voz = `${horaDe(visto)}. Paneles ${enTexto(potencia(medidas.pv))}, ${sitio(casa?.escena).nombre.toLowerCase()} ${sit?.casa === 'apagada' ? 'sin luz' : enTexto(potencia(medidas.carga))}${s?.tipo !== 'inyeccion' ? `, batería ${enTexto(porciento(soc))}` : ''}${sit?.calle === 'sin_luz' ? ', sin luz de la calle' : ''}`
  const rotulo = deNoche ? (soc === null ? undefined : `Batería ${porciento(soc).valor}%`) : medidas.pv === null ? undefined : `Paneles ${enTexto(potencia(medidas.pv))}`
  const enfoque: Tramo | null = explorando ? (deNoche ? 'bateria' : 'paneles') : foco

  const altoColumna = p.alto - r.arriba - e[6], alturaFila = r.repartida ? Math.round(Math.min(196, Math.max(r.renglon, (altoColumna - palabrasCol - e[8]) / 2))) : undefined
  const bloqueCifras = falla ? <Accion texto="Revisa tu internet. Esto no apaga tu sistema." icono="reintentar" boton="Reintentar" hacer={() => { void lista.refetch(); void detalle.refetch() }} />
    : cargando ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: e[4] }}>{[0, 1, 2, 3].map((i) => <View key={i} style={{ width: r.cuadro ? '50%' : '25%', gap: 8, paddingRight: e[4] }}><Esqueleto ancho="60%" alto={14} /><Esqueleto ancho="90%" alto={26} /></View>)}</View>
    : s && !conectado ? <Accion texto="Conéctalo y verás aquí tu energía en vivo." icono="qr" boton="Conectar" href={`/vincular?sistema=${id}`} />
    : s ? <Cifras tipo={s.tipo} escena={s.escena} baja={!explorando && activas.some((a) => a.asunto === 'bateria_baja')} {...{ medidas, soc, sit, vieja, deNoche, foco: enfoque, cuadro: r.cuadro, movil: r.movil, chico: r.ancho < 350, cuerpo: r.cifra, fila: alturaFila }} alTocar={(k) => setFoco(foco === k ? null : k)} /> : null

  const bloquePalabras = (
    <View onLayout={texto.medir} style={{ gap: r.justo || r.bajo ? 4 : e[2], pointerEvents: 'box-none' }}>
      {cargando ? <View role="progressbar" aria-label="Cargando" style={{ gap: e[3], paddingVertical: 4 }}><Esqueleto ancho="86%" alto={r.frase * 0.85} /><Esqueleto ancho="52%" alto={r.frase * 0.85} /></View> : null}
      {falla ? <Titulo nivel={1} tamano={r.frase}>No pudimos traer tus datos</Titulo> : null}
      {s ? (
        <>
          <View style={{ pointerEvents: 'none', maxWidth: 640 }}><Titulo nivel={1} tamano={r.frase} tabular={explorando} aria-live={explorando ? 'off' : 'polite'}>{explorando ? horaDe(visto) : s.situacion.frase}</Titulo></View>
          {explorando ? <Texto style={{ minHeight: 44, paddingVertical: 9, pointerEvents: 'none' }}>{sit?.frase ?? 'Sin datos a esta hora'}</Texto>
            : renglon ? <RenglonEstado renglon={renglon} estrecho={r.justo || r.bajo} href={manda ? `/sistema/alerta/${manda.id}?sistema=${id}` : renglon.clase === 'calmado' ? '/sistema/salud' : undefined} pedirEn={pedir(manda?.id)} /> : null}
        </>
      ) : null}
    </View>
  )
  const hoy = conectado && !falla ? <Hoy {...{ dia: dia.data, puntos, sinLuz, r, tipo: s!.tipo, escena: s!.escena }} jornada={jornada} /> : null
  const pie = s && !falla ? <DeAhora sistema={s.id} otras={activas.filter((a) => a.id !== manda?.id)} visitas={visitas.data} ahora={ahora()} hoy={jornada.dia} pedir={pedir} /> : null

  return (
    <ScrollView role="main" contentContainerStyle={{ minHeight: '100%', paddingBottom: r.m.abajo }}>
      <Cielo ancho={r.ancho} alto={p.alto + (r.forma === 'pila' ? r.cifras : 60)} horizonte={p.marco.base} astros={astros} nubes={nubes.current} />
      <View style={{ height: p.alto }}>
        <ArcoCurva marco={p.marco} curvas={curvas} astros={astros} />
        {casa ? (
          <View style={{ position: 'absolute', left: p.casa.x, top: p.casa.y, pointerEvents: 'none' }}>
            <Escena escena={casa.escena} tipo={casa.tipo} ancho={p.casa.ancho} flujos={flujos} apagada={(vieja && !duerme) || !!falla} luces={sit?.casa !== 'apagada'} nubes={nubes.current} camara={camara} resaltado={foco} etiqueta={s ? `${sitio(s.escena).Suyo} con ${s.tipo === 'inyeccion' ? 'paneles e inversor' : 'paneles, inversor y batería'}` : sitio(casa.escena).Suyo} />
          </View>
        ) : null}
        {!cargando && !falla && puntos.length ? <ArcoMando marco={p.marco} astros={astros} alto={{ desde: p.etapa.desde, hasta: p.etapa.hasta }} etiqueta="Recorrer el día" texto={voz} valor={rotulo} pista={pista}
          alTocarCasa={() => setFoco(foco ? null : s?.tipo === 'inyeccion' ? 'casa' : 'bateria')} /> : null}
        <View style={{ position: 'absolute', left: r.x, width: r.columna, top: r.arriba, pointerEvents: 'box-none' }}>
          {r.conNombre ? (
            <Fila style={{ gap: e[2], minHeight: 44, marginBottom: r.forma === 'pila' ? cabeza - 44 : r.repartida ? e[3] : 0 }}>
              <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-start' }}>{s ? <CambiarSistema /> : <Esqueleto ancho={150} alto={18} />}</View>
              <AvisoDemo origen={s?.monitoreo?.origen} corto={r.ancho / r.escala < 350 ? 'mas' : true} />
              {r.forma === 'pila' ? <Cuenta /> : null}
            </Fila>
          ) : null}
          {r.forma === 'pila' ? bloquePalabras : <View onLayout={texto.medir2} style={{ gap: r.bajo ? 6 : e[8], pointerEvents: 'box-none', ...(r.repartida ? { height: altoColumna - (palabrasCol - palabras), justifyContent: 'space-between' } : {}) }}>{bloquePalabras}{bloqueCifras}</View>}
        </View>
      </View>
      {r.forma === 'pila' ? <View style={{ paddingHorizontal: r.movil && !r.cuadro && conectado && !falla ? 12 : r.borde, minHeight: r.cifras, justifyContent: 'center' }}>{bloqueCifras}</View> : null}
      {hoy}
      <View style={{ paddingLeft: r.x, paddingRight: r.borde, paddingTop: e[6] }}><View style={{ maxWidth: 620 }}>{pie}</View></View>
    </ScrollView>
  )
}

/** Alto de las palabras. Al recorrer el día no se vuelve a medir: la curva no puede moverse bajo el dedo. */
function useMedida(quieta: boolean) {
  const [alto, poner] = useState<number>(), q = useRef(quieta); q.current = quieta
  const [total, ponerTotal] = useState<number>()
  const medir = (f: typeof poner) => (ev: { nativeEvent: { layout: { height: number } } }) => { const h = Math.ceil(ev.nativeEvent.layout.height); if (!q.current) f((a) => (a !== undefined && Math.abs(a - h) < 2 ? a : h)) }
  return { palabras: alto, todo: total, medir: medir(poner), medir2: medir(ponerTotal) }
}

const Accion = ({ texto, icono, boton, hacer, href }: { texto: string; icono: NombreIcono; boton: string; hacer?: () => void; href?: string }) => (
  <Fila style={{ gap: e[4], justifyContent: 'space-between', flexWrap: 'wrap', rowGap: e[2] }}><Texto color="tinta2" style={{ flexGrow: 1, flexShrink: 1, flexBasis: 170, maxWidth: 380 }}>{texto}</Texto><Boton icono={icono} href={href} onPress={hacer}>{boton}</Boton></Fila>
)

/** Las cuatro cosas que importan ahora. Tocar una acerca la casa a esa parte y enciende su cable. */
export function Cifras({ tipo, escena, medidas: m, baja, soc, sit, vieja, deNoche, foco, alTocar, cuadro, movil, chico, cuerpo: grande, fila }: {
  tipo: Api.TipoSistema; escena: Api.Escena; medidas: ReturnType<typeof medidasDe>; /** Lo dice la alerta del servidor, no un umbral de aquí. */ baja: boolean; soc: number | null; sit: Pick<Api.Situacion, 'calle' | 'casa' | 'bateria'> | null; vieja: boolean; deNoche: boolean; foco: Tramo | null; alTocar: (t: Tramo) => void; cuadro: boolean; movil: boolean; chico: boolean; /** Tamaño de la cifra y alto de cada fila, donde sobra sitio. */ cuerpo?: number; fila?: number
}) {
  const t = useTema(), [pv, carga, red] = potencias([m.pv, m.carga, m.red]) as [CifraT, CifraT, CifraT], NO: CifraT = { valor: 'Sin luz', unidad: '' }
  const apagada = sit?.casa === 'apagada', sinCalle = sit?.calle === 'sin_luz', poca = baja && !vieja && sit?.bateria !== 'cargando', di = (h: { ahora: string; antes: string }) => (vieja ? h.antes : h.ahora)
  const filas: { k: Tramo; nombre: string; icono: NombreIcono; color: ColorTema; c: CifraT; que: string; aviso?: boolean }[] = [
    { k: 'paneles', nombre: 'Paneles', icono: 'sol', color: 'produccion', c: pv, que: apagada && !deNoche ? 'esperan' : di(haciendo('paneles', m.pv, deNoche)) },
    { k: 'casa', nombre: sitio(escena).nombre, icono: 'casa', color: 'tinta', c: apagada ? NO : carga, que: apagada ? 'sin energía' : di(haciendo('casa', m.carga)) },
    ...(tipo === 'inyeccion' ? [] : [{ k: 'bateria' as const, nombre: 'Batería', icono: poca ? ('aviso' as const) : ('bateria' as const), color: poca ? ('atencion' as const) : ('bateria' as const), c: porciento(soc), que: poca ? 'queda poca' : di(vieja || !sit ? haciendoBateria(m.bateria) : BATERIA[sit.bateria]), aviso: poca }]),
    ...(tipo === 'aislado' ? [] : [{ k: 'calle' as const, nombre: 'La calle', icono: 'torre' as const, color: 'calle' as const, c: sinCalle ? NO : red, que: sinCalle ? 'se fue' : di(haciendo('calle', m.red)) }]),
  ]
  return (
    <View style={{ flexDirection: 'row', flexWrap: cuadro ? 'wrap' : 'nowrap', maxWidth: cuadro ? undefined : 860, marginHorizontal: cuadro ? -10 : 0 }}>
      {filas.map((f) => {
        const si = foco === f.k, palabra = f.c.valor === 'Sin luz', cuerpo = grande ?? (movil ? (chico ? 21 : 24) : 36)
        return (
          <Tocable key={f.k} aria-pressed={si} aria-label={`${f.nombre}: ${palabra ? 'sin luz' : enTexto(f.c)}, ${f.que}${vieja ? ', según la última lectura' : ''}. Ver en ${sitio(escena).del}`} onPress={() => alTocar(f.k)}
            {...({ onKeyDown: (ev: { key: string }) => { if (ev.key === 'Escape' && si) alTocar(f.k) } } as object)}
            style={[{ minWidth: 0, minHeight: movil ? 66 : 80, justifyContent: 'center', paddingHorizontal: cuadro ? 10 : chico ? 2 : movil ? 6 : e[3], paddingVertical: 4, borderRadius: radio.control + 2, backgroundColor: si ? t.superficie : 'transparent' }, cuadro ? { width: '50%' } : { flex: 1 }, fila ? { height: fila, gap: 2 } : null, transicion('background-color')]}>
            <Fila style={{ gap: chico ? 3 : 5 }}><Icono n={f.icono} tamano={chico ? 14 : movil ? 16 : grande ? 22 : 18} color={f.color} /><Texto tipo={movil ? 'minima' : grande ? 'texto' : 'nota'} color="tinta2" numberOfLines={1}>{f.nombre}</Texto></Fila>
            <Cifra c={f.c} tipo={movil ? 'cifra' : 'cifraGrande'} vieja={vieja} tamano={palabra ? cuerpo * 0.82 : cuerpo} style={palabra ? { lineHeight: rem(cuerpo * (movil ? 1.154 : 1.1)) } : undefined} />
            <Texto tipo={grande ? 'nota' : 'minima'} color="tinta2" numberOfLines={1}>{f.que}</Texto>
          </Tocable>
        )
      })}
    </View>
  )
}
const haciendoBateria = (w: number | null) => BATERIA[w === null ? 'sin_dato' : w <= -RUIDO_W ? 'cargando' : w >= RUIDO_W ? 'en_uso' : 'en_reposo']

/** El día entero, como continuación del cielo: sin tarjeta y con la misma hora debajo del mismo sol. */
function Hoy({ dia, puntos, sinLuz, jornada, r, tipo, escena }: { dia?: Api.Historia; puntos: readonly Api.Punto[]; sinLuz: [number, number][]; jornada: ReturnType<typeof useReloj>['jornada']; r: ReturnType<typeof useReparto>; tipo: Api.TipoSistema; escena: Api.Escena }) {
  const t = useTema(), lado = r.forma === 'columna' && !r.bajo, o = dia?.origenConsumo
  const partes: Parte[] = o ? [
    { clave: 'solar', etiqueta: 'Sol', color: 'produccion' as const, kwh: o.solar },
    ...(tipo === 'inyeccion' ? [] : [{ clave: 'bateria', etiqueta: 'Batería', color: 'bateria' as const, kwh: o.bateria }]),
    ...(tipo === 'aislado' ? [] : [{ clave: 'red', etiqueta: 'La calle', color: 'calle' as const, kwh: o.red }]),
    ...(o.generador ? [{ clave: 'planta', etiqueta: 'Planta', color: 'tinta2' as const, kwh: o.generador }] : []),
    ...(o.sinOrigen ? [{ clave: 'nadie', etiqueta: 'Sin saber', color: 'linea' as const, kwh: o.sinOrigen }] : []),
  ] : []
  const total = (v: number | null | undefined, que: string, color: ColorTema) => (
    <View style={{ flex: 1, gap: 1 }}><Cifra c={energia(v)} tipo="cifra" /><Fila style={{ gap: 6 }}><View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: t[color] }} /><Texto tipo="nota" color="tinta2" style={{ flexShrink: 1 }}>{que}</Texto></Fila></View>
  )
  const resumen = (
    <View style={{ gap: lado ? e[2] : e[3] }}>
      <Tocable aria-label="Hoy. Ver tu energía" href="/energia" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start', paddingRight: e[3] }}><Titulo nivel={2}>Hoy</Titulo><Icono n="derecha" tamano={16} color="tinta2" /></Tocable>
      <Fila style={{ gap: e[4], alignItems: 'flex-start' }}>{total(dia?.totales.pv, 'te dio el sol', 'produccion')}{total(dia?.totales.carga, `gastó ${sitio(escena).suyo}`, 'calle')}</Fila>
      {dia && dia.cobertura < 0.9 ? <Texto tipo="minima" color="tinta2">Faltan datos de una parte del día.</Texto> : null}
    </View>
  )
  const origen = o ? <View style={{ gap: e[3], maxWidth: 620 }}><Texto tipo="nota" color="tinta2">De dónde salió tu luz</Texto><BarraOrigen titulo="De dónde salió tu luz" partes={partes} /></View> : null
  const rio = <RioDia puntos={puntos} escena={escena} totales={dia?.totales} jornada={jornada} ancho={r.etapa.ancho} alto={r.rio} sinLuz={sinLuz} />
  if (lado) return <><Fila style={{ alignItems: 'flex-end', paddingTop: e[2] }}><View style={{ marginLeft: r.x, width: r.columna, paddingBottom: 22 }}>{resumen}</View><View style={{ position: 'absolute', left: r.etapa.x, bottom: 0 }}>{rio}</View></Fila><View style={{ paddingLeft: r.x, paddingRight: r.borde, paddingTop: e[8] }}>{origen}</View></>
  return (
    // La primera vista acaba en las cifras: bajo la barra no asoma nada a medias.
    <View style={{ paddingTop: r.m.abajo - 6, gap: e[3] }}>
      <View style={{ paddingLeft: r.x, paddingRight: r.borde }}>{resumen}</View>
      <View style={{ marginLeft: r.etapa.x }}>{rio}</View>
      <View style={{ paddingLeft: r.x, paddingRight: r.borde, paddingTop: e[2] }}>{origen}</View>
    </View>
  )
}

/** Solo lo que es de ahora: avisos que siguen vivos, la visita que viene y pedir ayuda. Lo archivado vive en Mi sistema. */
function DeAhora({ sistema, otras, visitas, ahora, hoy, pedir }: { sistema: string; otras: Api.Alerta[]; visitas?: Api.VisitaResumen[]; ahora: number; hoy: string; pedir: (alerta: string) => string }) {
  const fecha = useDia(), proxima = visitas?.filter((v) => v.estado === 'programada').sort((a, b) => a.programada.localeCompare(b.programada))[0]
  const pronto = proxima && Date.parse(proxima.programada) - ahora < 30 * 86_400_000
  return (
    <Superficie style={{ paddingVertical: e[2] }}>
      <Lista>
        {otras.map((a) => <AlertaEnlace key={a.id} alerta={a} ahora={ahora} sistema={sistema} pedirEn={pedir(a.id)} />)}
        {pronto ? <FilaEnlace icono="calendario" titulo="Próxima visita" detalle={mayuscula(fechaLarga(fecha(proxima.programada), hoy))} href="/sistema/salud" /> : null}
        <FilaEnlace icono="whatsapp" titulo="Pedir ayuda" href="/ayuda" />
      </Lista>
    </Superficie>
  )
}

const CASA = 'electsun.casa'
type Casa = Pick<Api.SistemaResumen, 'escena' | 'tipo'>
/** La casa de la última vez, para que esté ahí desde el primer instante y también si falla la conexión. */
export function useUltimaCasa(s: Casa | undefined): Casa | null {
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
