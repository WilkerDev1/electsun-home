/**
 * El unifilar en vivo: el sistema como lo piensa quien lo revisa. Paneles arriba, inversor en medio, batería, casa y calle
 * abajo. Cada cable lleva el color de su energía y corre en su sentido; sin lectura, quieto. Una parte con aviso se marca.
 */
import { useState, type ReactNode } from 'react'
import { Platform, View } from 'react-native'
import Svg, { Line, Path } from 'react-native-svg'
import { tokens, type ColorTema } from '@electsun/tokens'
import { fuentePrincipal, sentido } from '@/escena/flujos'
import { AUSENTE } from '@/formato'
import type { Nodo, Parte, Unifilar as Datos } from '@/pantallas/tecnico/unifilarDatos'
import { e, letra, radio, useTema } from '@/tema/Tema'
import { Fila, Icono, Texto, Tocable, useCorte, type NombreIcono } from './base'

const web = Platform.OS === 'web'
if (web && typeof document !== 'undefined' && !document.getElementById('unifilar')) {
  const s = document.createElement('style')
  s.id = 'unifilar'
  s.textContent = '@keyframes uf-va{to{stroke-dashoffset:-28}}@keyframes uf-viene{to{stroke-dashoffset:28}}@media (prefers-reduced-motion:reduce){[data-unifilar] path{animation:none!important}}'
  document.head.append(s)
}

const ICONO: Record<Parte, NombreIcono> = { strings: 'panel', inversor: 'inversor', bateria: 'bateria', casa: 'casa', calle: 'torre', generador: 'generador' }
const HUECO = 8, ALTO = 30

/** Un cable de `de` (arriba) a `a` (abajo), con su energía: corre hacia abajo si el flujo es positivo. */
interface Hilo { de: number; a: number; flujo: number | null; color: ColorTema }
/** La rayita que corre por un cable; sin flujo, quieta y sin color. */
function corriendo(flujo: number | null) {
  const s = sentido(flujo)
  if (!s) return null
  const seg = Math.max(0.45, 1.7 - Math.log10(1 + Math.abs(flujo!) / 150) * 0.7)
  return { strokeWidth: 4, strokeLinecap: 'round' as const, strokeDasharray: '6 8', ...((web ? { style: { animation: `${s > 0 ? 'uf-va' : 'uf-viene'} ${(seg * 2).toFixed(2)}s linear infinite` } } : {}) as object) }
}
function Cables({ ancho, hilos }: { ancho: number; hilos: Hilo[] }) {
  const t = useTema(), medio = ALTO / 2
  const camino = ({ de, a }: Hilo) => {
    if (Math.abs(a - de) < 1) return `M${de} 0V${ALTO}`
    const r = Math.min(10, Math.abs(a - de) / 2, medio), d = a > de ? 1 : -1
    return `M${de} 0V${medio - r}Q${de} ${medio} ${de + d * r} ${medio}H${a - d * r}Q${a} ${medio} ${a} ${medio + r}V${ALTO}`
  }
  if (!ancho) return <View style={{ height: ALTO }} />
  return (
    <Svg width={ancho} height={ALTO} aria-hidden>
      {hilos.map((h, i) => <Path key={`p${i}`} d={camino(h)} fill="none" stroke={t.linea} strokeWidth={3} strokeLinecap="round" />)}
      {hilos.map((h, i) => { const c = corriendo(h.flujo); return c ? <Path key={`f${i}`} d={camino(h)} fill="none" stroke={t[h.color]} {...c} /> : null })}
    </Svg>
  )
}
/** El tronco que baja por el hueco entre dos tarjetas hasta las de la fila de más allá. */
function Tronco({ centro, hilos }: { centro: number; hilos: Hilo[] }) {
  const t = useTema()
  return (
    <View aria-hidden style={{ position: 'absolute', top: 0, bottom: 0, left: centro - 10, width: 20, pointerEvents: 'none' }}>
      <Svg width={20} height="100%">
        {hilos.map((h, i) => <Line key={`p${i}`} x1={h.de - centro + 10} x2={h.de - centro + 10} y1="0" y2="100%" stroke={t.linea} strokeWidth={3} />)}
        {hilos.map((h, i) => { const c = corriendo(h.flujo); return c ? <Line key={`f${i}`} x1={h.de - centro + 10} x2={h.de - centro + 10} y1="0" y2="100%" stroke={t[h.color]} {...c} /> : null })}
      </Svg>
    </View>
  )
}

/**
 * Las tarjetas de un lado del inversor. Hasta tres van en una fila; desde cuatro (o tres que no caben enteras, con la letra
 * grande), de dos en dos, con los cables pasando por el hueco del medio: ninguna cifra se corta. `abajo`: cuelgan del inversor; si no, lo alimentan.
 */
function Lado({ nodos, ancho, flujos, colores, abajo, caja }: { nodos: Nodo[]; ancho: number; flujos: (number | null)[]; colores: ColorTema[]; abajo?: boolean; caja: (n: Nodo, ancho: number) => ReactNode }) {
  const { escala } = useCorte(), n = nodos.length
  const porFila = n >= 4 || (n === 3 && ancho > 0 && (ancho - 2 * HUECO) / 3 < 92 * escala) ? 2 : Math.max(1, n), hueco = porFila === 2 && n > 2 ? 20 : HUECO, c = ancho / 2
  // `filas[0]` es la pegada al inversor. Arriba se lee de arriba abajo (1, 2…) y la suelta queda lejos, sin cables encima.
  const todos = nodos.map((nodo, i) => ({ nodo, flujo: flujos[i] ?? null, color: colores[i]! })), suelta = abajo ? 0 : n % porFila
  const filas = Array.from({ length: Math.ceil(n / porFila) }, (_, f) => todos.slice(Math.max(0, suelta ? suelta + (f - 1) * porFila : f * porFila), suelta ? suelta + f * porFila : (f + 1) * porFila))
  if (!abajo) filas.reverse()
  const de = (f: number, i: number) => {
    const k = filas[f]!.length, w = (ancho - hueco * (k - 1)) / k
    return { w, x: k === 1 ? c : i * (w + hueco) + w / 2, tronco: k === 1 ? c : c + (i ? 4 : -4), flujo: filas[f]![i]!.flujo, color: filas[f]![i]!.color }
  }
  /** Los cables que siguen de largo hacia las filas de después de `f`. */
  const siguen = (f: number): Hilo[] => filas.slice(f + 1).flatMap((fila, j) => fila.map((_, i) => { const q = de(f + 1 + j, i); return { de: q.tronco, a: q.tronco, flujo: q.flujo, color: q.color } }))
  const cables = (f: number) => <Cables key={`c${f}`} ancho={ancho} hilos={[
    ...filas[f]!.map((_, i) => { const q = de(f, i), centro = f ? q.tronco : c; return { de: abajo ? centro : q.x, a: abajo ? q.x : centro, flujo: q.flujo, color: q.color } }),
    ...siguen(f),
  ]} />
  const fila = (f: number) => (
    <View key={`f${f}`}>
      <Fila style={{ gap: hueco, alignItems: 'stretch' }}>{filas[f]!.map((q, i) => caja(q.nodo, ancho ? de(f, i).w : 0))}</Fila>
      {ancho && f < filas.length - 1 ? <Tronco centro={c} hilos={siguen(f)} /> : null}
    </View>
  )
  const orden = filas.map((_, f) => f)
  return <View>{abajo ? orden.flatMap((f) => [cables(f), fila(f)]) : orden.reverse().flatMap((f) => [fila(f), cables(f)])}</View>
}

/** Cada dato, entero: si no caben en una línea, bajan; nunca se cortan. */
function Dato({ texto }: { texto: string }) {
  return <Fila style={{ flexWrap: 'wrap', columnGap: 8 }}>{texto.split(' · ').map((x, i) => <Texto key={i} tipo="minima" color="tinta2">{x}</Texto>)}</Fila>
}

function Caja({ nodo: q, alTocar, chico, vieja, ancha, hueco }: { nodo: Nodo; alTocar?: (n: Nodo) => void; chico?: boolean; vieja?: boolean; ancha?: boolean; /** Ancho de la tarjeta, para que la cifra quepa entera. */ hueco?: number }) {
  const tipo = chico ? 'cifraChica' : 'cifra', base = tokens.tipografia.escala[tipo].tamano, { escala } = useCorte()
  // Unas 0.6 letras de ancho por cada letra de alto en las cifras de Figtree.
  const cabe = hueco ? Math.min(1, (hueco - (chico ? 16 : 24)) / (q.principal.length * 0.6 * base * escala)) : 1
  const t = useTema(), grave = q.alerta?.gravedad === 'critica', color: ColorTema = grave ? 'critico' : 'atencion', no = q.principal.startsWith(AUSENTE)
  const icono: ColorTema = q.parte === 'strings' ? 'produccion' : q.parte === 'bateria' ? 'bateria' : 'tinta'
  const dicho = `${q.titulo}: ${no ? 'sin lectura' : q.principal}. ${q.datos.join(', ').replaceAll(AUSENTE, 'sin lectura')}${q.alerta ? `. Aviso: ${q.alerta.titulo}` : ''}`
  return (
    <Tocable inerte={!alTocar} onPress={() => alTocar?.(q)} aria-label={dicho} style={{ flex: ancha ? undefined : 1, alignSelf: ancha ? 'center' : 'stretch', width: ancha ? '74%' : undefined, minWidth: 0, borderRadius: radio.control + 4, backgroundColor: q.alerta ? t.superficieAlta : t.superficie, paddingHorizontal: chico ? 8 : e[3], paddingVertical: chico ? 7 : e[3], gap: 2, boxShadow: `inset 0px 1px 0px ${t.canto}`, overflow: 'hidden' }}>
      {q.alerta ? <View aria-hidden style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: t[color], opacity: 0.1, pointerEvents: 'none' }} /> : null}
      <Fila style={{ gap: 5 }}>
        <Icono n={q.alerta ? (grave ? 'critica' : 'aviso') : ICONO[q.parte]} tamano={chico ? 14 : 16} color={q.alerta ? color : icono} />
        <Texto tipo="minima" color="tinta2" style={{ flex: 1 }}>{q.titulo}</Texto>
      </Fila>
      <Texto tipo={tipo} tabular color={no || vieja ? 'tinta2' : 'tinta'} style={cabe < 1 ? letra(tipo, base * cabe) : undefined}>{q.principal}</Texto>
      {chico ? null : q.datos.map((d, i) => <Dato key={i} texto={d} />)}
      {q.alerta ? <Texto tipo="minima" color={color}>{q.alerta.titulo}</Texto> : null}
    </Tocable>
  )
}

export function Unifilar({ datos, vieja, alTocar, chico }: { datos: Datos; /** Lectura vieja: todo apagado y quieto. */ vieja?: boolean; alTocar?: (n: Nodo) => void; chico?: boolean }) {
  const [w, setW] = useState(0), { arriba, inversor, abajo } = datos
  const flujos = (ns: Nodo[]) => ns.map((q) => (vieja ? null : q.flujo))
  const principal = fuentePrincipal({ paneles: arriba.reduce((a, q) => a + (q.flujo ?? 0), 0), bateria: abajo.find((q) => q.parte === 'bateria')?.flujo ?? null, casa: null, calle: abajo.find((q) => q.parte === 'calle')?.flujo ?? null })
  const deCasa: ColorTema = principal === 'paneles' ? 'produccion' : principal === 'bateria' ? 'bateria' : 'calle'
  const color = (q: Nodo): ColorTema => (q.parte === 'bateria' ? 'bateria' : q.parte === 'casa' ? deCasa : q.parte === 'generador' ? 'tinta2' : 'calle')
  const caja = (q: Nodo, ancho: number) => <Caja key={q.clave} nodo={q} alTocar={alTocar} chico={chico} vieja={vieja} hueco={ancho} />
  return (
    <View {...({ dataSet: { unifilar: '' } } as object)} role="group" aria-label="Unifilar en vivo" onLayout={(ev) => setW(ev.nativeEvent.layout.width)} style={{ width: '100%', maxWidth: 680, alignSelf: 'center' }}>
      <Lado nodos={arriba} ancho={w} flujos={flujos(arriba)} colores={arriba.map(() => 'produccion')} caja={caja} />
      <Caja nodo={inversor} alTocar={alTocar} chico={chico} vieja={vieja} ancha />
      <Lado abajo nodos={abajo} ancho={w} flujos={flujos(abajo)} colores={abajo.map(color)} caja={caja} />
    </View>
  )
}
