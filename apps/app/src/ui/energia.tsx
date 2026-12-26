import { useMemo, useState } from 'react'
import { View } from 'react-native'
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg'
import type { Api } from '@electsun/contratos'
import { comparar, dinero, inicioPeriodo, moverPeriodo, nombrePeriodo } from '@/formato'
import { e, radio, useTema } from '@/tema/Tema'
import { BotonIcono, Fila, Icono, Texto, Titulo, useIdSvg } from './base'

/** Anterior y siguiente, sin pasar de hoy ni de antes de que hubiera sistema. */
export function NavegarPeriodo({ periodo, fecha, hoy, desde, alCambiar }: { periodo: Api.Periodo; fecha: string; hoy: string; /** Primer día con sistema. */ desde?: string | null; alCambiar: (fecha: string) => void }) {
  const antes = moverPeriodo(periodo, fecha, -1), luego = moverPeriodo(periodo, fecha, 1)
  return (
    <Fila style={{ justifyContent: 'space-between' }}>
      <BotonIcono plano n="izquierda" etiqueta="Anterior" disabled={!!desde && antes < inicioPeriodo(periodo, desde)} onPress={() => alCambiar(antes)} style={{ marginLeft: -10 }} />
      <Titulo nivel={2} tipo="subtitulo" centro aria-live="polite" style={{ flex: 1 }}>{nombrePeriodo(periodo, fecha, hoy)}</Titulo>
      <BotonIcono plano n="derecha" etiqueta="Siguiente" disabled={luego > hoy} onPress={() => alCambiar(luego)} style={{ marginRight: -10 }} />
    </Fila>
  )
}

/** «12% más que el mes pasado». Sin verde ni rojo: gastar más no siempre es malo y el sol no es mérito de nadie. */
export function Comparacion({ valor, antes, que, compacta }: { valor: number | null; antes: number | null; /** «que el mes pasado». */ que: string; /** Dos cifras lado a lado en un teléfono. */ compacta?: boolean }) {
  const c = comparar(valor, antes)
  if (!c) return null
  return <Fila style={{ gap: compacta ? 4 : 5 }}><Icono n={c.sentido > 0 ? 'crecer' : c.sentido < 0 ? 'baja' : 'igual'} tamano={compacta ? 13 : 16} color="tinta2" /><Texto tipo={compacta ? 'minima' : 'nota'} color="tinta2" style={{ flexShrink: 1 }}>{`${c.texto} ${que}`}</Texto></Fila>
}

/** Lo que no hubo que comprarle a la calle, en dinero. Siempre dicho como cálculo. */
export function Ahorro({ monto, tarifa, campo }: { monto: number | null; tarifa?: number | null; /** Lo lee el administrador, no quien paga. */ campo?: boolean }) {
  return (
    <Fila style={{ gap: e[3] }}>
      <Icono n="dinero" tamano={26} color="tinta2" />
      <View style={{ flex: 1 }}><Fila style={{ gap: 6, alignItems: 'baseline', flexWrap: 'wrap' }}><Texto tipo="titulo" tabular color={monto === null ? 'tinta2' : 'tinta'}>{dinero(monto)}</Texto><Texto tipo="nota" color="tinta2">{campo ? 'de ahorro' : 'que no pagaste'}</Texto></Fila>
        <Texto tipo="minima" color="tinta2">{tarifa ? `Calculado a ${`RD$${tarifa}`} por kWh` : 'Falta tu tarifa para calcularlo'}</Texto></View>
    </Fila>
  )
}

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
/** Cómo ha ido la salud. La franja de fondo es «bien»: el número suelto no diría nada. */
export function EvolucionSalud({ historial }: { historial: Api.Salud['historial'] }) {
  const t = useTema(), id = useIdSvg(), [w, setW] = useState(0), H = 96, n = historial.length
  // El suelo baja con el peor mes: sin meses malos no queda media gráfica vacía.
  const suelo = Math.max(0, Math.min(70, ...historial.map((h) => h.puntaje - 10))), alturaDe = (v: number) => 8 + (1 - (v - suelo) / (100 - suelo)) * (H - 16)
  const { linea, puntos, meses } = useMemo(() => {
    const x = (i: number) => 24 + (i / Math.max(1, n - 1)) * (w - 72), y = (v: number) => alturaDe(v)
    const p = historial.map((h, i) => [x(i), y(h.puntaje)] as const)
    // Un rótulo por mes, no por punto: el índice puede anotarse varias veces en el mismo. Manda lo último.
    const meses: { i: number; x: number }[] = []
    for (let i = n - 1; i >= 0; i--) if ((i === 0 || historial[i - 1]!.fecha.slice(0, 7) !== historial[i]!.fecha.slice(0, 7)) && !meses.some((m) => Math.abs(m.x - x(i)) < 42)) meses.push({ i, x: x(i) })
    return { meses, puntos: p, linea: p.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`).join('') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historial, w, n])
  if (n < 2) return <Texto tipo="nota" color="tinta2">Aún no hay historia. Se anota una vez al mes.</Texto>
  const u = historial[n - 1]!, a = historial[0]!, y80 = alturaDe(80)
  return (
    <View role="img" aria-label={`Salud de ${MES[+a.fecha.slice(5, 7) - 1]} a ${MES[+u.fecha.slice(5, 7) - 1]}: de ${Math.round(a.puntaje)} a ${Math.round(u.puntaje)}. Desde 80 está bien.`} onLayout={(ev) => setW(ev.nativeEvent.layout.width)} style={{ height: H + 22 }}>
      {w > 0 ? <>
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: y80, borderRadius: radio.control, backgroundColor: t.hundido }} />
        <Texto tipo="minima" color="tinta2" style={{ position: 'absolute', left: 2, top: y80 + 3 }}>arriba, bien</Texto>
        <Svg width={w} height={H}>
          <Defs>{/* En píxeles: medido sobre la caja del trazo, una línea recta no tiene alto y desaparece. */}<LinearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={w} y2={0}><Stop offset="0" stopColor={t.tinta2} stopOpacity={0.35} /><Stop offset="1" stopColor={t.tinta} /></LinearGradient></Defs>
          <Line x1={0} x2={w} y1={H - 0.5} y2={H - 0.5} stroke={t.linea} />
          <Path d={linea} fill="none" stroke={`url(#${id})`} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
          {puntos.map(([x, y], i) => (i === n - 1 ? <Circle key={i} cx={x} cy={y} r={5.5} fill={t.tinta} /> : n > 12 ? null : <Circle key={i} cx={x} cy={y} r={2.5} fill={t.tinta2} />))}
        </Svg>
        <Texto tipo="cifraChica" tabular style={{ position: 'absolute', left: w - 38, width: 38, top: puntos[n - 1]![1], transform: [{ translateY: '-50%' }] }}>{Math.round(u.puntaje)}</Texto>
        {meses.map((m) => <Texto key={m.i} tipo="minima" color="tinta2" centro style={{ position: 'absolute', top: H + 3, left: Math.min(w - 48, Math.max(0, m.x - 24)), width: 48 }}>{MES[+historial[m.i]!.fecha.slice(5, 7) - 1]}</Texto>)}
      </> : null}
    </View>
  )
}
