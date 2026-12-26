/**
 * El unifilar en vivo: el sistema como lo piensa quien lo revisa. Paneles arriba, inversor en medio, batería, casa y calle
 * abajo. Cada cable lleva el color de su energía y corre en su sentido; sin lectura, quieto. Una parte con aviso se marca.
 */
import { useState } from 'react'
import { Platform, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import type { ColorTema } from '@electsun/tokens'
import { fuentePrincipal, sentido } from '@/escena/flujos'
import { AUSENTE } from '@/formato'
import type { Nodo, Parte, Unifilar as Datos } from '@/pantallas/tecnico/unifilarDatos'
import { e, radio, useTema } from '@/tema/Tema'
import { Fila, Icono, Texto, Tocable, type NombreIcono } from './base'

const web = Platform.OS === 'web'
if (web && typeof document !== 'undefined' && !document.getElementById('unifilar')) {
  const s = document.createElement('style')
  s.id = 'unifilar'
  s.textContent = '@keyframes uf-va{to{stroke-dashoffset:-28}}@keyframes uf-viene{to{stroke-dashoffset:28}}@media (prefers-reduced-motion:reduce){[data-unifilar] path{animation:none!important}}'
  document.head.append(s)
}

const ICONO: Record<Parte, NombreIcono> = { strings: 'panel', inversor: 'inversor', bateria: 'bateria', casa: 'casa', calle: 'torre', generador: 'generador' }
const HUECO = 8, ALTO = 30

function Cables({ n, ancho, flujos, colores, abajo }: { n: number; ancho: number; flujos: (number | null)[]; colores: ColorTema[]; /** Sale del centro hacia cada uno; si no, cada uno entra al centro. */ abajo?: boolean }) {
  const t = useTema(), c = ancho / 2, w = (ancho - HUECO * (n - 1)) / n, medio = ALTO / 2
  const x = (i: number) => (n === 1 ? c : i * (w + HUECO) + w / 2)
  const camino = (i: number) => {
    const a = x(i), r = Math.min(10, Math.abs(a - c) / 2, medio), d = a < c ? 1 : -1
    if (Math.abs(a - c) < 1) return `M${c} 0V${ALTO}`
    return abajo ? `M${c} 0V${medio - r}Q${c} ${medio} ${c - d * r} ${medio}H${a + d * r}Q${a} ${medio} ${a} ${medio + r}V${ALTO}`
      : `M${a} 0V${medio - r}Q${a} ${medio} ${a + d * r} ${medio}H${c - d * r}Q${c} ${medio} ${c} ${medio + r}V${ALTO}`
  }
  if (!ancho) return <View style={{ height: ALTO }} />
  return (
    <Svg width={ancho} height={ALTO} aria-hidden>
      {flujos.map((_, i) => <Path key={`p${i}`} d={camino(i)} fill="none" stroke={t.linea} strokeWidth={3} strokeLinecap="round" />)}
      {flujos.map((f, i) => {
        const s = sentido(f)
        if (!s) return null
        const seg = Math.max(0.45, 1.7 - Math.log10(1 + Math.abs(f!) / 150) * 0.7)
        return <Path key={`f${i}`} d={camino(i)} fill="none" stroke={t[colores[i]!]} strokeWidth={4} strokeLinecap="round" strokeDasharray="6 8" {...((web ? { style: { animation: `${s > 0 ? 'uf-va' : 'uf-viene'} ${(seg * 2).toFixed(2)}s linear infinite` } } : {}) as object)} />
      })}
    </Svg>
  )
}

function Caja({ nodo: q, alTocar, chico, vieja, ancha }: { nodo: Nodo; alTocar?: (n: Nodo) => void; chico?: boolean; vieja?: boolean; ancha?: boolean }) {
  const t = useTema(), grave = q.alerta?.gravedad === 'critica', color: ColorTema = grave ? 'critico' : 'atencion', no = q.principal.startsWith(AUSENTE)
  const icono: ColorTema = q.parte === 'strings' ? 'produccion' : q.parte === 'bateria' ? 'bateria' : 'tinta'
  const dicho = `${q.titulo}: ${no ? 'sin lectura' : q.principal}. ${q.datos.join(', ').replaceAll(AUSENTE, 'sin lectura')}${q.alerta ? `. Aviso: ${q.alerta.titulo}` : ''}`
  return (
    <Tocable inerte={!alTocar} onPress={() => alTocar?.(q)} aria-label={dicho} style={{ flex: ancha ? undefined : 1, alignSelf: ancha ? 'center' : 'stretch', width: ancha ? '74%' : undefined, minWidth: 0, borderRadius: radio.control + 4, backgroundColor: q.alerta ? t.superficieAlta : t.superficie, paddingHorizontal: chico ? 8 : e[3], paddingVertical: chico ? 7 : e[3], gap: 2, boxShadow: q.alerta ? `inset 0px 0px 0px 1.5px ${t[color]}` : `inset 0px 1px 0px ${t.canto}` }}>
      <Fila style={{ gap: 5 }}>
        <Icono n={q.alerta ? (grave ? 'critica' : 'aviso') : ICONO[q.parte]} tamano={chico ? 14 : 16} color={q.alerta ? color : icono} />
        <Texto tipo="minima" color="tinta2" numberOfLines={1} style={{ flex: 1 }}>{q.titulo}</Texto>
      </Fila>
      <Texto tipo={chico ? 'cifraChica' : 'cifra'} tabular color={no || vieja ? 'tinta2' : 'tinta'} numberOfLines={1}>{q.principal}</Texto>
      {chico ? null : q.datos.map((d, i) => <Texto key={i} tipo="minima" color="tinta2" numberOfLines={2}>{d}</Texto>)}
      {q.alerta ? <Texto tipo="minima" color={color} numberOfLines={3}>{q.alerta.titulo}</Texto> : null}
    </Tocable>
  )
}

export function Unifilar({ datos, vieja, alTocar, chico }: { datos: Datos; /** Lectura vieja: todo apagado y quieto. */ vieja?: boolean; alTocar?: (n: Nodo) => void; chico?: boolean }) {
  const [w, setW] = useState(0), { arriba, inversor, abajo } = datos
  const flujos = (ns: Nodo[]) => ns.map((q) => (vieja ? null : q.flujo))
  const principal = fuentePrincipal({ paneles: arriba.reduce((a, q) => a + (q.flujo ?? 0), 0), bateria: abajo.find((q) => q.parte === 'bateria')?.flujo ?? null, casa: null, calle: abajo.find((q) => q.parte === 'calle')?.flujo ?? null })
  const deCasa: ColorTema = principal === 'paneles' ? 'produccion' : principal === 'bateria' ? 'bateria' : 'calle'
  const color = (q: Nodo): ColorTema => (q.parte === 'bateria' ? 'bateria' : q.parte === 'casa' ? deCasa : q.parte === 'generador' ? 'tinta2' : 'calle')
  return (
    <View {...({ dataSet: { unifilar: '' } } as object)} role="group" aria-label="Unifilar en vivo" onLayout={(ev) => setW(ev.nativeEvent.layout.width)} style={{ width: '100%', maxWidth: 680, alignSelf: 'center' }}>
      <Fila style={{ gap: HUECO, alignItems: 'stretch' }}>{arriba.map((q) => <Caja key={q.clave} nodo={q} alTocar={alTocar} chico={chico} vieja={vieja} />)}</Fila>
      <Cables n={arriba.length} ancho={w} flujos={flujos(arriba)} colores={arriba.map(() => 'produccion')} />
      <Caja nodo={inversor} alTocar={alTocar} chico={chico} vieja={vieja} ancha />
      <Cables abajo n={abajo.length} ancho={w} flujos={flujos(abajo)} colores={abajo.map(color)} />
      <Fila style={{ gap: HUECO, alignItems: 'stretch' }}>{abajo.map((q) => <Caja key={q.clave} nodo={q} alTocar={alTocar} chico={chico} vieja={vieja} />)}</Fila>
    </View>
  )
}
