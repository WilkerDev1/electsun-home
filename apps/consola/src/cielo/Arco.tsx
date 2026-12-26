import { useEffect, useMemo, useRef } from 'react'
import { caminoSol, type Curvas } from '@/cielo/serie'
import type { Astros } from '@/cielo/tipos'
import type { Marco } from '@/pantallas/plano'
import { alturaEn } from '@/reloj/sol'
import { useAnimatedReaction, useSharedValue, type SharedValue } from '../base/animado'
import { useReloj } from '../base/reloj'

const DIA = 1440
const paso = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Dónde están el sol y la luna a cada hora: cruzan el cielo en un día. El sol sube con lo que dan los paneles; la luna, con la carga de la batería. */
export function useAstros(m: Marco, curvas: Curvas): SharedValue<Astros> {
  const { jornada, lugar, vista } = useReloj()
  const p = useMemo(() => {
    const camino = caminoSol(jornada, lugar), noche = DIA - jornada.pone + jornada.sale, cima = m.base - m.alto, ySol: number[] = [], yLuna: number[] = [], sol: number[] = [], luna: number[] = []
    // Donde aún no hay lectura el sol sigue su camino, y se pasa de uno a otro sin salto.
    const lejos = curvas.pv.map(() => ({ d: 99, v: 0 }))
    for (const [ini, fin, k] of [[0, 289, 1], [288, -1, -1]] as const) for (let i: number = ini, d = 99, v = 0; i !== fin; i += k) { const q = curvas.pv[i]; if (q != null) { d = 0; v = Math.max(0, q) / curvas.tope } else d++; if (d < lejos[i]!.d) lejos[i] = { d, v } }
    for (let i = 0; i < 289; i++) {
      const h = alturaEn(jornada, i * 5, lugar), soc = curvas.soc[i], { d, v } = lejos[i]!, cerca = paso(8, 0, d), f = v * cerca + Math.max(0, camino[i]!) * 0.82 * (1 - cerca)
      ySol.push(m.base - f * m.alto + (h < 0 ? Math.min(26, -h * 7) : 0))
      const n = (i * 5 >= jornada.pone ? i * 5 - jornada.pone : i * 5 + DIA - jornada.pone) / noche
      yLuna.push(m.baseLuna - (m.baseLuna - cima) * (soc != null ? (soc / 100) * 0.92 : 0.45 + 0.3 * Math.sin(Math.PI * Math.min(1, Math.max(0, n)))))
      sol.push(paso(-5.5, -0.5, h)); luna.push(paso(-5, -8.5, h))
    }
    return { ySol, yLuna, sol, luna }
  }, [jornada, lugar, curvas, m.base, m.alto, m.baseLuna])
  const astros = useSharedValue<Astros>({ x: 0, ySol: 0, yLuna: 0, sol: 0, luna: 0 })
  useAnimatedReaction(() => vista.value, (v) => {
    const en = (a: number[]) => { const i = Math.min(287, Math.max(0, Math.floor(v / 5))), k = Math.min(1, Math.max(0, v / 5 - i)); return a[i]! + (a[i + 1]! - a[i]!) * k }
    astros.value = { x: m.x + (v / DIA) * m.ancho, ySol: en(p.ySol), yLuna: en(p.yLuna), sol: en(p.sol), luna: en(p.luna) }
  }, [p, m.x, m.ancho])
  return astros
}

/** Lo que han dado los paneles hoy, detrás de la casa: el sol va por su cresta. Lo que aún no ha pasado, si se sabe, queda en sombra. */
export function Arco({ marco: m, curvas }: { marco: Marco; curvas: Curvas }) {
  const { vista, jornada } = useReloj(), corte = useRef<SVGRectElement>(null)
  const { linea, area } = useMemo(() => {
    const x = (i: number) => ((i / 288) * m.ancho).toFixed(1), y = (f: number) => (m.alto + 2 - f * m.alto).toFixed(1)
    let linea = '', area = '', abierto = -1
    const cerrar = (i: number) => { if (abierto >= 0) area += `L${x(i)} ${m.alto + 2}L${x(abierto)} ${m.alto + 2}Z`; abierto = -1 }
    curvas.pv.forEach((v, i) => {
      if (v == null || i * 5 < jornada.sale - 10 || i * 5 > jornada.pone + 10) return cerrar(i - 1)
      const p = `${x(i)} ${y(Math.max(0, v) / curvas.tope)}`, c = abierto < 0 ? 'M' : 'L'
      if (abierto < 0) abierto = i
      linea += c + p; area += c + p
    })
    cerrar(Math.max(0, curvas.ultimo))
    return { linea, area }
  }, [curvas, jornada, m.ancho, m.alto])
  useAnimatedReaction(() => vista.value, (v) => corte.current?.setAttribute('width', String((v / DIA) * m.ancho)), [m.ancho])
  useEffect(() => { corte.current?.setAttribute('width', String((vista.value / DIA) * m.ancho)) }, [linea, vista, m.ancho])
  return (
    <svg className="arco" aria-hidden width={m.ancho} height={m.alto + 4} style={{ left: m.x, top: m.base - m.alto - 2 }}>
      <defs>
        <linearGradient id="arco" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--sol)" stopOpacity=".6" /><stop offset=".6" stopColor="var(--sol)" stopOpacity=".2" /><stop offset="1" stopColor="var(--sol)" stopOpacity="0" /></linearGradient>
        <clipPath id="ya"><rect ref={corte} x="0" y="0" width="0" height={m.alto + 4} /></clipPath>
      </defs>
      <path d={linea} fill="none" stroke="var(--solTrazo)" strokeWidth="1.5" opacity=".35" />
      <g clipPath="url(#ya)"><path d={area} fill="url(#arco)" /><path d={linea} fill="none" stroke="var(--solTrazo)" strokeWidth="2.5" strokeLinejoin="round" /></g>
    </svg>
  )
}
