import { useMemo, useState } from 'react'
import { Platform, View, type LayoutChangeEvent } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import type { ColorTema } from '@electsun/tokens'
import { enTexto, energia, potencia, type Cifra } from '@/formato'
import { e, useTema } from '@/tema/Tema'
import { Fila, Texto, useIdSvg } from './base'

export interface Serie { clave: string; etiqueta: string; color: ColorTema; valores: readonly (number | null)[]; /** `area` rellena; `linea` solo traza. */ forma?: 'area' | 'linea' }
interface Comun { etiquetas: readonly string[]; unidad: 'W' | 'kWh'; alto?: number; titulo: string; /** Cada cuántas etiquetas se escribe una. */ cada?: number }
const cifra = (v: number | null, u: 'W' | 'kWh'): Cifra => (u === 'W' ? potencia(v) : energia(v))

/** Tope redondo para el eje. */
export function topeRedondo(m: number): number {
  if (m <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(m)), k = m / p
  return ([1, 1.5, 2, 3, 4, 5, 6, 8].find((x) => k <= x) ?? 10) * p
}
/** Trazos separados por los huecos: lo que falta no se une ni se pinta en cero. */
export function trazos(v: readonly (number | null)[], x: (i: number) => number, y: (v: number) => number, base: number) {
  let linea = '', area = '', ini = -1
  const f = (n: number) => n.toFixed(1)
  v.forEach((q, i) => {
    if (q === null) { if (ini >= 0) area += `L${f(x(i - 1))} ${f(base)}Z`; ini = -1; return }
    const p = `${f(x(i))} ${f(y(q))}`
    if (ini < 0) { ini = i; linea += `M${p}`; area += `M${f(x(i))} ${f(base)}L${p}` } else { linea += `L${p}`; area += `L${p}` }
  })
  if (ini >= 0) area += `L${f(x(v.length - 1))} ${f(base)}Z`
  return { linea, area }
}

/** Marco común: ejes discretos, cursor que se arrastra o se mueve con flechas, leyenda con el valor elegido y tabla para lectores de pantalla. */
function Marco({ series, etiquetas, unidad, alto = 200, titulo, cada, barras }: Comun & { series: readonly Serie[]; barras: boolean }) {
  const t = useTema(), id = useIdSvg(), [w, setW] = useState(0), [sel, setSel] = useState<number | null>(null)
  const n = etiquetas.length, pie = 26, lado = 40, H = alto - pie, W = Math.max(0, w - lado)
  const tope = topeRedondo(Math.max(1e-6, ...series.flatMap((s) => s.valores.map((v) => v ?? 0))))
  const banda = W / Math.max(1, n), x = (i: number) => (barras ? (i + 0.5) * banda : (i / Math.max(1, n - 1)) * W), y = (v: number) => H - (v / tope) * (H - 10)
  // `cada` manda mientras quepa: en estrecho se saltan etiquetas antes que juntarlas.
  const paso = cada ? cada * Math.max(1, Math.ceil(60 / Math.max(1, x(cada) - x(0)))) : Math.max(1, Math.ceil(n / Math.max(1, Math.floor(W / 52))))
  const elegir = (px: number) => setSel(Math.min(n - 1, Math.max(0, barras ? Math.floor(px / banda) : Math.round((px / W) * (n - 1)))))
  const gesto = Gesture.Pan().runOnJS(true).activeOffsetX([-4, 4]).failOffsetY([-12, 12]).onStart((g) => elegir(g.x)).onUpdate((g) => elegir(g.x)).onFinalize(() => setSel(null))
  const toque = Gesture.Tap().runOnJS(true).onEnd((g) => elegir(g.x))
  const ancho = Math.min(24, Math.max(3, (banda - 4) / series.length - 2))
  const web = Platform.OS === 'web' ? {
    tabIndex: 0, onBlur: () => setSel(null), onPointerMove: (ev: { nativeEvent: { offsetX: number; pointerType: string } }) => { if (ev.nativeEvent.pointerType === 'mouse') elegir(ev.nativeEvent.offsetX) }, onPointerLeave: () => setSel(null),
    onKeyDown: (ev: { key: string; preventDefault: () => void }) => { const d = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0; if (d) { ev.preventDefault(); setSel((s) => Math.min(n - 1, Math.max(0, (s ?? (d > 0 ? -1 : n)) + d))) } },
  } : {}
  const texto = sel === null ? titulo : `${etiquetas[sel]}: ${series.map((s) => `${s.etiqueta} ${enTexto(cifra(s.valores[sel] ?? null, unidad))}`).join(', ')}`
  return (
    <View style={{ gap: e[3] }}>
      <Fila style={{ flexWrap: 'wrap', columnGap: e[5], rowGap: 4, minHeight: 24 }}>
        {series.map((s) => (
          <Fila key={s.clave} style={{ gap: 7 }}>
            <View style={{ width: 12, height: s.forma === 'linea' ? 3 : 10, borderRadius: s.forma === 'linea' ? 2 : 3, backgroundColor: t[s.color] }} />
            <Texto tipo="nota" color="tinta2">{s.etiqueta}</Texto>
            {sel !== null ? <Texto tipo="nota" tabular>{(() => { const c = cifra(s.valores[sel] ?? null, unidad); return `${c.valor}${c.unidad ? ` ${c.unidad}` : ''}` })()}</Texto> : null}
          </Fila>
        ))}
        {sel !== null ? <Texto tipo="nota" color="tinta2" style={{ marginLeft: 'auto' }}>{etiquetas[sel]}</Texto> : null}
      </Fila>
      <View onLayout={(ev: LayoutChangeEvent) => setW(ev.nativeEvent.layout.width)} style={{ height: alto }}>
        {w > 0 ? (
          <>
            {[0, 0.5, 1].map((k) => <Texto key={k} aria-hidden tipo="minima" color="tinta2" tabular style={{ position: 'absolute', right: 0, top: y(tope * k) - 9, width: lado - 8, textAlign: 'right' }}>{+((tope * k) / (unidad === 'W' ? 1000 : 1)).toFixed(2)}</Texto>)}
            <Texto aria-hidden tipo="minima" color="tinta2" style={{ position: 'absolute', right: 0, top: H + 7 }}>{unidad === 'W' ? 'kW' : 'kWh'}</Texto>
            <GestureDetector gesture={Gesture.Race(gesto, toque)} touchAction="pan-y">
              <View collapsable={false} {...(web as object)} role="slider" aria-label={titulo} aria-valuetext={texto} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={sel ?? n - 1} style={{ width: W, height: H, borderRadius: 6 }}>
                <Svg width={W} height={H} style={{ pointerEvents: 'none' }}>
                  <Defs>{series.map((s) => <LinearGradient key={s.clave} id={`${id}-${s.clave}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={t[s.color]} stopOpacity={0.28} /><Stop offset="1" stopColor={t[s.color]} stopOpacity={0.03} /></LinearGradient>)}</Defs>
                  {[0, 0.5, 1].map((k) => <Line key={k} x1={0} x2={W} y1={y(tope * k) - (k ? 0 : 0.5)} y2={y(tope * k) - (k ? 0 : 0.5)} stroke={t.linea} strokeWidth={1} />)}
                  {barras ? series.flatMap((s, j) => s.valores.map((v, i) => {
                    if (v === null) return null
                    const h = Math.max(v > 0 ? 2 : 0, H - y(v)), bx = x(i) + (j - series.length / 2) * (ancho + 2) + 1, r = Math.min(4, h, ancho / 2)
                    return <Path key={`${s.clave}${i}`} opacity={sel === null || sel === i ? 1 : 0.35} fill={t[s.color]} d={`M${bx} ${H}V${H - h + r}Q${bx} ${H - h} ${bx + r} ${H - h}H${bx + ancho - r}Q${bx + ancho} ${H - h} ${bx + ancho} ${H - h + r}V${H}Z`} />
                  })) : series.map((s) => { const p = trazos(s.valores, x, y, H); return [s.forma !== 'linea' && <Path key="a" d={p.area} fill={`url(#${id}-${s.clave})`} />, <Path key="l" d={p.linea} fill="none" stroke={t[s.color]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />] })}
                  {sel !== null && !barras ? <>
                    <Line x1={x(sel)} x2={x(sel)} y1={0} y2={H} stroke={t.tinta2} strokeWidth={1} />
                    {series.map((s) => (s.valores[sel] == null ? null : <Rect key={s.clave} x={x(sel) - 5} y={y(s.valores[sel]!) - 5} width={10} height={10} rx={5} fill={t[s.color]} stroke={t.superficieAlta} strokeWidth={2} />))}
                  </> : null}
                </Svg>
              </View>
            </GestureDetector>
            {etiquetas.map((q, i) => (i % paso || (n - 1 - i < paso * 0.5 && i !== n - 1 && n > 12) ? null : <Texto key={q + i} aria-hidden tipo="minima" color="tinta2" style={{ position: 'absolute', top: H + 7, left: Math.min(W - 26, Math.max(0, x(i) - 30)), width: 60, textAlign: !barras && i === 0 ? 'left' : 'center' }} numberOfLines={1}>{q}</Texto>))}
          </>
        ) : null}
      </View>
    </View>
  )
}
/** Potencia a lo largo del día (kW). */
export const GraficaArea = (p: Comun & { series: readonly Serie[] }) => <Marco {...p} barras={false} />
/** Energía por día o por mes (kWh). */
export const GraficaBarras = (p: Comun & { series: readonly Serie[] }) => <Marco {...p} barras />

export interface Parte { clave: string; etiqueta: string; color: ColorTema; kwh: number }
/** De dónde salió lo consumido. Las partes vienen del servidor; aquí solo se reparte el ancho. */
export function BarraOrigen({ partes, titulo, enKwh }: { partes: readonly Parte[]; titulo: string; /** Cuánto, en vez de qué parte. */ enKwh?: boolean }) {
  const t = useTema(), total = useMemo(() => partes.reduce((s, p) => s + p.kwh, 0), [partes])
  const pc = (k: number) => (total > 0 ? Math.round((k / total) * 100) : 0)
  return (
    <View role="group" aria-label={`${titulo}: ${partes.map((p) => `${p.etiqueta} ${pc(p.kwh)}%, ${enTexto(energia(p.kwh))}`).join('; ')}`} style={{ gap: e[3] }}>
      <Fila aria-hidden style={{ height: 14, gap: 2, borderRadius: 7, overflow: 'hidden', backgroundColor: total > 0 ? undefined : t.hundido }}>
        {partes.filter((p) => p.kwh > 0).map((p) => <View key={p.clave} style={{ flex: p.kwh, minWidth: 4, height: 14, borderRadius: 3, backgroundColor: t[p.color] }} />)}
      </Fila>
      <Fila aria-hidden style={{ gap: e[4], flexWrap: 'wrap', rowGap: 6 }}>
        {partes.map((p) => (
          <Fila key={p.clave} style={{ gap: 7 }}><View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: t[p.color] }} /><Texto tipo="nota" color="tinta2">{p.etiqueta}</Texto><Texto tipo="nota" tabular>{enKwh ? enTexto(energia(p.kwh)) : total > 0 ? `${pc(p.kwh)}%` : '—'}</Texto></Fila>
        ))}
      </Fila>
    </View>
  )
}
