/**
 * La energía como un paisaje: el sol sube sobre el horizonte y la casa se refleja debajo, a la misma escala.
 * En un día, el reflejo se tiñe de lo que la alimentó (sol, batería o calle). En una semana, un mes o un año, cada columna es un día o un mes.
 * Lo que no se leyó es un hueco, nunca un cero.
 */
import { Fragment, useMemo, useRef } from 'react'
import { RUIDO_W } from '@/formato'
import { Platform, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import type { Api } from '@electsun/contratos'
import { useTema } from '@/tema/Tema'
import { Texto, useCorte, useIdSvg } from './base'
import { trazos } from './graficas'
import type { Cuartos } from './cuartos'

const DIA = 1440, TRAMO = 15, N = DIA / TRAMO
const f = (n: number) => n.toFixed(1)

/** Dónde queda el horizonte y cuántos píxeles vale un vatio: la misma escala arriba y abajo. */
export function escalaPaisaje(arriba: readonly (number | null)[], abajo: readonly (number | null)[], alto: number, minimo: number) {
  const a = Math.max(minimo, ...arriba.map((v) => v ?? 0)), b = Math.max(minimo, ...abajo.map((v) => v ?? 0))
  // El horizonte se acomoda a quién pesa más, sin irse a los bordes.
  const h0 = Math.round(alto * Math.min(0.66, Math.max(0.46, a / (a + b))))
  return { h0, k: Math.min((h0 - 18) / a, (alto - h0 - 8) / b), maximo: Math.max(a, b) }
}
const REDONDOS = [1, 2, 3, 4, 5, 8, 10, 15, 20, 30, 50, 80, 100, 150, 200, 300, 500, 800, 1000, 1500, 2000, 3000, 5000, 8000, 10000, 20000, 50000]
/** El valor de la única raya de referencia: redondo y holgado. */
export const rayaDe = (maximo: number, factor: number) => [...REDONDOS].reverse().find((v) => v * factor <= maximo * 0.82) ?? null

/** Área entre dos curvas, cortada donde falta cualquiera de las dos. */
function franja(de: readonly (number | null)[], a: readonly (number | null)[], x: (i: number) => number, y: (v: number) => number) {
  let d = '', ini = -1
  const cerrar = (fin: number) => {
    if (ini < 0) return
    for (let i = ini; i <= fin; i++) d += `${i === ini ? 'M' : 'L'}${f(x(i))} ${f(y(a[i]!))}`
    for (let i = fin; i >= ini; i--) d += `L${f(x(i))} ${f(y(de[i]!))}`
    d += 'Z'; ini = -1
  }
  a.forEach((v, i) => { if (v === null || de[i] === null) cerrar(i - 1); else if (ini < 0) ini = i })
  cerrar(a.length - 1)
  return d
}
const suma = (a: readonly (number | null)[], b: readonly (number | null)[]) => a.map((v, i) => (v === null || b[i] === null ? null : v + b[i]!))

export type Quien = 'dedo' | 'raton'
interface Mando { /** `quien`: el ratón solo señala; el dedo y el teclado recorren el día. */ alLeer: (minuto: number, quien: Quien) => void; alSoltar: () => void }

/** Ratón, dedo y teclado sobre una gráfica: el mismo trato que la curva del inicio. */
function useMando(ancho: number, posiciones: number, leer: (i: number, quien: Quien) => void, soltar: () => void, actual: number | null, saltos: { corto: number; largo: number }, alEntrar?: () => void) {
  const fija = useRef<number | null>(null)
  const de = (px: number) => Math.min(posiciones - 1, Math.max(0, Math.floor((px / Math.max(1, ancho)) * posiciones)))
  const arrastre = Gesture.Pan().runOnJS(true).activeOffsetX([-4, 4]).failOffsetY([-14, 14])
    .onStart((g) => { fija.current = null; leer(de(g.x), 'dedo') }).onUpdate((g) => leer(de(g.x), 'dedo')).onEnd(() => soltar())
  const toque = Gesture.Tap().runOnJS(true).onEnd((g) => {
    const i = de(g.x)
    // Tocar otra vez lo mismo lo suelta.
    if (fija.current !== null && Math.abs(fija.current - i) <= Math.max(1, posiciones / 40)) { fija.current = null; if (alEntrar) { alEntrar(); return } soltar(); return }
    fija.current = i; leer(i, 'dedo')
  })
  const web = Platform.OS === 'web' ? {
    tabIndex: 0,
    onPointerMove: (ev: { nativeEvent: { offsetX: number; pointerType: string; buttons: number } }) => { if (ev.nativeEvent.pointerType === 'mouse' && !ev.nativeEvent.buttons && fija.current === null) leer(de(ev.nativeEvent.offsetX), 'raton') },
    onPointerLeave: () => { if (fija.current === null) soltar() },
    onBlur: () => { fija.current = null; soltar() },
    onKeyDown: (ev: { key: string; preventDefault: () => void }) => {
      const d = ({ ArrowLeft: -saltos.corto, ArrowRight: saltos.corto, ArrowDown: -saltos.corto, ArrowUp: saltos.corto, PageDown: -saltos.largo, PageUp: saltos.largo, Home: -posiciones, End: posiciones } as Record<string, number>)[ev.key]
      if (ev.key === 'Escape') { fija.current = null; soltar() } else if (ev.key === 'Enter' && alEntrar) alEntrar()
      else if (d !== undefined) { ev.preventDefault(); const i = Math.min(posiciones - 1, Math.max(0, (actual ?? (d > 0 ? -1 : posiciones)) + d)); fija.current = i; leer(i, 'dedo') }
    },
  } : {}
  return { gesto: Gesture.Race(arrastre, toque), web: web as object }
}

export function PaisajeDia({ cuartos, ancho, alto, cursor, marca, sinLuz, etiqueta, voz, alLeer, alSoltar }: Mando & {
  cuartos: Cuartos; ancho: number; alto: number
  /** Minuto que se está leyendo, o nulo. */
  cursor: number | null
  /** Dónde va el sol y el punto de la casa: el minuto y sus lecturas. */
  marca: { minuto: number; pv: number | null; carga: number | null } | null
  /** Ratos sin luz de la calle, en minutos. */
  sinLuz: readonly [number, number][]
  etiqueta: string; voz: string
}) {
  const t = useTema(), id = useIdSvg()
  const { h0, k, maximo } = useMemo(() => escalaPaisaje(cuartos.pv, cuartos.carga, alto, 1000), [cuartos, alto])
  const rayaW = rayaDe(maximo / 1000, 1), raya = rayaW ? rayaW * 1000 : null
  const x = (i: number) => ((i + 0.5) / N) * ancho, arriba = (v: number) => h0 - 1 - v * k, abajo = (v: number) => h0 + 1 + v * k
  const trazado = useMemo(() => {
    const cero = cuartos.carga.map((v) => (v === null ? null : 0)), a = suma(cuartos.sol, cuartos.bateria), b = suma(a, cuartos.calle)
    return {
      sol: trazos(cuartos.pv, x, arriba, h0 - 1),
      casa: trazos(cuartos.carga, x, abajo, h0 + 1),
      deSol: franja(cero, cuartos.sol, x, abajo), deBateria: franja(cuartos.sol, a, x, abajo), deCalle: franja(a, b, x, abajo),
    }
    // Las funciones de posición salen de estas cuatro medidas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cuartos, ancho, h0, k])
  const { gesto, web } = useMando(ancho, DIA / 5, (i, q) => alLeer(i * 5, q), alSoltar, cursor === null ? null : Math.round(cursor / 5), { corto: 3, largo: 12 })
  const xm = marca ? (marca.minuto / DIA) * ancho : null
  return (
    <View>
      <GestureDetector gesture={gesto} touchAction="pan-y" userSelect="none">
        <View collapsable={false} {...web} role="slider" aria-label={etiqueta} aria-valuetext={voz} aria-valuemin={0} aria-valuemax={DIA - 1} aria-valuenow={Math.round(cursor ?? marca?.minuto ?? DIA - 1)} style={{ width: ancho, height: alto }}>
          <Svg width={ancho} height={alto} style={{ pointerEvents: 'none' }}>
            <Defs>
              <LinearGradient id={`${id}-s`} x1="0" y1="0" x2="0" y2={h0} gradientUnits="userSpaceOnUse"><Stop offset="0" stopColor={t.luz} stopOpacity={0.72} /><Stop offset="1" stopColor={t.luz} stopOpacity={0.24} /></LinearGradient>
            </Defs>
            {raya ? <>
              <Line x1={0} x2={ancho} y1={arriba(raya)} y2={arriba(raya)} stroke={t.linea} strokeWidth={1} strokeDasharray={[2, 5]} />
              {abajo(raya) < alto - 2 ? <Line x1={0} x2={ancho} y1={abajo(raya)} y2={abajo(raya)} stroke={t.linea} strokeWidth={1} strokeDasharray={[2, 5]} /> : null}
            </> : null}
            <Path d={trazado.sol.area} fill={`url(#${id}-s)`} /><Path d={trazado.sol.linea} fill="none" stroke={t.produccion} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
            <Path d={trazado.deSol} fill={t.luz} fillOpacity={0.2} />
            <Path d={trazado.deBateria} fill={t.bateria} fillOpacity={0.5} />
            <Path d={trazado.deCalle} fill={t.calle} fillOpacity={0.42} />
            <Path d={trazado.casa.linea} fill="none" stroke={t.tinta} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
            <Line x1={0} x2={ancho} y1={h0} y2={h0} stroke={t.linea} strokeWidth={1} />
            {sinLuz.map(([a, b]) => { const de = (a / DIA) * ancho, w = Math.max(8, ((b + 5 - a) / DIA) * ancho); return <Fragment key={a}><Rect x={de} width={w} y={2} height={alto - 4} rx={4} fill={t.tinta} fillOpacity={0.1} /><Rect x={de} width={w} y={h0 - 3} height={6} rx={3} fill={t.tinta} /></Fragment> })}
            {cursor !== null && xm !== null ? <Line x1={xm} x2={xm} y1={2} y2={alto - 2} stroke={t.tinta2} strokeWidth={1.25} /> : null}
            {marca && xm !== null && marca.carga !== null ? <Circle cx={xm} cy={abajo(marca.carga)} r={4.5} fill={t.tinta} /> : null}
            {marca && xm !== null && marca.pv !== null && marca.pv >= RUIDO_W ? <><Circle cx={xm} cy={arriba(Math.max(0, marca.pv))} r={11} fill={t.luz} fillOpacity={0.3} /><Circle cx={xm} cy={arriba(Math.max(0, marca.pv))} r={6} fill={t.luz} stroke={t.superficieAlta} strokeWidth={2} /></> : null}
          </Svg>
        </View>
      </GestureDetector>
      {raya ? <Rotulo y={arriba(raya)}>{`${rayaW} kW`}</Rotulo> : null}
      <Horas ancho={ancho} />
    </View>
  )
}

/** El valor de la raya de referencia, legible aunque pase una columna por debajo. */
function Rotulo({ y, children }: { y: number; children: string }) {
  const t = useTema()
  return <View aria-hidden style={{ position: 'absolute', left: 0, top: y - 21, paddingHorizontal: 6, borderRadius: 8, backgroundColor: t.superficie, pointerEvents: 'none' }}><Texto tipo="minima" color="tinta2" tabular>{children}</Texto></View>
}

function Horas({ ancho }: { ancho: number }) {
  return (
    <View aria-hidden style={{ height: 24 }}>
      {([[360, '6 am'], [720, '12 pm'], [1080, '6 pm']] as const).map(([m, n]) => <Texto key={m} tipo="minima" color="tinta2" centro style={{ position: 'absolute', top: 4, left: (m / DIA) * ancho - 50, width: 100 }}>{n}</Texto>)}
    </View>
  )
}

export interface Columna { clave: string; /** La que se escribe bajo la gráfica; nulo si no toca. */ corta: string | null; pv: number | null; carga: number | null; /** Minutos sin luz de la calle, según el servidor. */ sinLuzMin?: number | null; /** Aún no ha llegado: se ve su hueco, no se elige. */ futura?: boolean }

/** Sitio a la izquierda para el número del eje: encima de una barra no se leería. */
const EJE = 44
export function PaisajeColumnas({ columnas, ancho: todo, alto, elegida, etiqueta, voz, alElegir, alSoltar, alAbrir }: {
  columnas: readonly Columna[]; ancho: number; alto: number; elegida: number | null; etiqueta: string; voz: string
  alElegir: (i: number) => void; alSoltar: () => void; alAbrir?: () => void
}) {
  const { escala } = useCorte(), t = useTema(), eje = EJE * Math.min(escala, 1.6), ancho = todo - eje, n = Math.max(1, columnas.length), w = ancho / n, barra = Math.min(34, Math.max(3, w * 0.62))
  const { h0, k, maximo } = useMemo(() => escalaPaisaje(columnas.map((c) => c.pv), columnas.map((c) => c.carga), alto, 1), [columnas, alto])
  const raya = rayaDe(maximo, 1)
  // Si los rótulos no caben uno al lado del otro, se salta los que haga falta.
  const rotulos = columnas.flatMap((c, i) => (c.corta ? [i] : [])), largo = Math.max(0, ...columnas.map((c) => c.corta?.length ?? 0)) * 5.6 * escala + 13
  const salto = Math.max(1, Math.ceil((largo * rotulos.length) / ancho)), conRotulo = new Set(rotulos.filter((_, j) => j % salto === 0))
  const ultima = columnas.reduce((u, c, i) => (c.futura ? u : i), 0)
  const { gesto, web } = useMando(ancho, n, (i) => alElegir(Math.min(i, ultima)), alSoltar, elegida, { corto: 1, largo: 7 }, alAbrir)
  const col = (i: number, v: number, hacia: 1 | -1) => {
    const h = Math.max(v > 0 ? 2 : 0, v * k), x = i * w + (w - barra) / 2, r = Math.min(6, barra / 2, h), y0 = h0 + hacia * 2, y1 = y0 + hacia * h
    return `M${f(x)} ${y0}L${f(x)} ${f(y1 - hacia * r)}Q${f(x)} ${f(y1)} ${f(x + r)} ${f(y1)}L${f(x + barra - r)} ${f(y1)}Q${f(x + barra)} ${f(y1)} ${f(x + barra)} ${f(y1 - hacia * r)}L${f(x + barra)} ${y0}Z`
  }
  return (
    <View style={{ marginLeft: eje }}>
      <GestureDetector gesture={gesto} touchAction="pan-y" userSelect="none">
        <View collapsable={false} {...web} role="slider" aria-label={etiqueta} aria-valuetext={voz} aria-valuemin={1} aria-valuemax={ultima + 1} aria-valuenow={(elegida ?? ultima) + 1} style={{ width: ancho, height: alto }}>
          <Svg width={ancho} height={alto} style={{ pointerEvents: 'none' }}>
            {elegida !== null ? <Rect x={elegida * w} width={w} y={0} height={alto} rx={Math.min(10, w / 2)} fill={t.hundido} /> : null}
            {raya ? <>
              <Line x1={0} x2={ancho} y1={h0 - 2 - raya * k} y2={h0 - 2 - raya * k} stroke={t.linea} strokeWidth={1} strokeDasharray={[2, 5]} />
              {h0 + 2 + raya * k < alto - 2 ? <Line x1={0} x2={ancho} y1={h0 + 2 + raya * k} y2={h0 + 2 + raya * k} stroke={t.linea} strokeWidth={1} strokeDasharray={[2, 5]} /> : null}
            </> : null}
            {columnas.map((c, i) => (
              <Path key={`s${c.clave}`} d={c.pv === null ? '' : col(i, c.pv, -1)} fill={t.luz} fillOpacity={elegida === null || elegida === i ? 0.95 : 0.55} />
            ))}
            {columnas.map((c, i) => (
              <Path key={`c${c.clave}`} d={c.carga === null ? '' : col(i, c.carga, 1)} fill={t.tinta} fillOpacity={elegida === null || elegida === i ? 0.55 : 0.28} />
            ))}
            <Line x1={0} x2={ancho} y1={h0} y2={h0} stroke={t.linea} strokeWidth={1} />
            {columnas.map((c, i) => (c.sinLuzMin ? <Rect key={`l${c.clave}`} x={i * w + (w - barra) / 2} width={barra} y={h0 - 3} height={6} rx={3} fill={t.tinta} /> : null))}
          </Svg>
        </View>
      </GestureDetector>
      {raya ? <View aria-hidden style={{ position: 'absolute', left: -eje, width: eje - 6, top: h0 - 2 - raya * k, transform: [{ translateY: '-50%' }], pointerEvents: 'none' }}><Texto tipo="minima" color="tinta2" tabular style={{ textAlign: 'right' }}>{raya.toLocaleString('en-US')}</Texto><Texto tipo="minima" color="tinta2" style={{ textAlign: 'right' }}>kWh</Texto></View> : null}
      <View aria-hidden style={{ height: 24 }}>
        {columnas.map((c, i) => (conRotulo.has(i) ? <Texto key={c.clave} tipo="minima" color={elegida === i ? 'tinta' : 'tinta2'} centro numberOfLines={1} style={{ position: 'absolute', top: 4, left: i * w + w / 2 - 40, width: 80 }}>{c.corta}</Texto> : null))}
      </View>
    </View>
  )
}

/** Qué es cada color del paisaje. `linea` para la casa: es un trazo, no una franja. */
export function Leyenda({ partes }: { partes: readonly { nombre: string; color: 'luz' | 'tinta' | 'bateria' | 'calle'; forma?: 'linea' }[] }) {
  const t = useTema()
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 16, rowGap: 4 }}>
      {partes.map((p) => (
        <View key={p.nombre} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View aria-hidden style={{ width: 11, height: p.forma ? 3 : 11, borderRadius: p.forma ? 2 : 3, backgroundColor: t[p.color] }} />
          <Texto tipo="minima" color="tinta2">{p.nombre}</Texto>
        </View>
      ))}
    </View>
  )
}
