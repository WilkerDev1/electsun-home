import { useEffect, useRef } from 'react'
import { cieloDe, esOscura, rgb } from '@electsun/tokens'
import type { Astros } from '@/cielo/tipos'
import { alturaEn } from '@/reloj/sol'
import { useAnimatedReaction, useReducedMotion, type SharedValue } from '../base/animado'
import { useReloj } from '../base/reloj'
import { TINTAS } from '../ui/tema'
import { abrirAgua, type Agua } from './agua'
import type { Corrientes } from './corrientes'
import type { PlanoSala } from './plano'

/** Los ríos y la tierra. Se dibujan aparte de React: solo se le dice hacia dónde ir. */
export function Rios({ c, plano, astros, nubes, corre }: { c: Corrientes; plano: PlanoSala; astros: SharedValue<Astros>; nubes: number; corre: boolean }) {
  const lona = useRef<HTMLCanvasElement>(null), agua = useRef<Agua | null>(null), quieto = useReducedMotion()
  const { luz, jornada, lugar, fase } = useReloj()
  const clave = JSON.stringify(c, (_, x: unknown) => (typeof x === 'number' ? Number(x.toPrecision(3)) : x)), ref = useRef({ c, plano })
  ref.current = { c, plano }
  useEffect(() => { agua.current = abrirAgua(lona.current!, quieto); return () => { agua.current?.cerrar(); agua.current = null } }, [quieto])
  const ambiente = useRef<(m: number, x: number) => void>(() => {})
  ambiente.current = (m, x) => {
    const h = alturaEn(jornada, m, lugar), cielo = cieloDe(h), oscura = esOscura(fase), t = oscura ? TINTAS.noche : TINTAS.dia, raiz = document.documentElement.style
    const hondo = oscura ? [0.5, 0.54, 0.62] : [0.8, 0.845, 0.9] // el mismo fondo al que llega la tierra dibujada
    raiz.setProperty('--suelo', `rgb(${cielo.suelo.map(Math.round).join()})`)
    raiz.setProperty('--hondo', `rgb(${cielo.suelo.map((n, i) => Math.round(n * hondo[i]!)).join()})`)
    agua.current?.ambiente({ suelo: cielo.suelo, halo: cielo.halo, sol: rgb(t.sol), bateria: rgb(t.bateria), calle: rgb(oscura ? '#C3CFE6' : '#7C8AA6'), noche: oscura ? 1 : 0, solX: x, brillo: Math.max(0, Math.min(1, (h + 2) / 14)) * (1 - 0.7 * nubes) })
  }
  useEffect(() => { ambiente.current(luz.value, astros.value.x); agua.current?.poner(ref.current.c, ref.current.plano) }, [clave, plano, fase, quieto, nubes, luz, astros])
  useEffect(() => agua.current?.correr(corre), [corre, quieto])
  useAnimatedReaction(() => ({ m: luz.value, x: astros.value.x }), ({ m, x }) => ambiente.current(m, x), [astros, luz])
  return <canvas ref={lona} aria-hidden style={{ position: 'absolute', left: 0, top: 0, width: plano.ancho, height: plano.alto }} />
}
