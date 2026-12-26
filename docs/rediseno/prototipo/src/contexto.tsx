import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react'
import { autonomia, climaDe, hoyDe, llena, momentoDe, SISTEMAS, type Estado, type Momento, type Sistema } from './datos/sistemas.ts'
import { balance, fraccionDia, sol, type Dia } from './datos/modelo.ts'
import { quieto } from './movimiento'

export type Papel = 'cliente' | 'tecnico'
export type Foco = 'paneles' | 'inversor' | 'bateria' | 'medidor' | 'casa' | 'red' | null
export type Panel = { tipo: 'equipo'; id: string } | { tipo: 'sistema'; id: string } | null
interface Contexto {
  papel: Papel; ponerPapel: (p: Papel) => void
  sistema: Sistema; ponerSistema: (id: string) => void
  ahora: number; ponerAhora: (h: number) => void
  estado: Estado; ponerEstado: (e: Estado) => void
  /** Hora que se está mirando con el dedo o el ratón; nula = ahora. */
  mirada: number | null; mirar: (h: number | null) => void
  h: number; dia: Dia; m: Momento; tema: 'dia' | 'noche'; d: number
  foco: Foco; enfocar: (f: Foco) => void
  panel: Panel; abrir: (p: Panel) => void
  menu: boolean; ponerMenu: (v: boolean) => void
  buscador: boolean; ponerBuscador: (v: boolean) => void
  aviso: string | null; avisar: (t: string | null) => void
  ancha: boolean
}
const C = createContext<Contexto>(null!)
export const usar = () => use(C)
const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search)
export const HORAS = { dia: 11.6, atardecer: 17.65, noche: 20.9 }
export const demo = q.get('demo') !== '0'
const horaInicial = () => { const v = q.get('hora'); return v ? (HORAS[v as keyof typeof HORAS] ?? +v) : HORAS.dia }

export function Proveedor({ children, ancha }: { children: ReactNode; ancha: boolean }) {
  const [papel, ponerPapel] = useState<Papel>((q.get('papel') as Papel) ?? 'cliente'), [sid, ponerSistema] = useState(q.get('sistema') ?? 'villa')
  const [ahora, ponerAhora] = useState(horaInicial), [estado, ponerEstado] = useState<Estado>((q.get('estado') as Estado) ?? 'normal')
  const [mirada, mirar] = useState<number | null>(null), [foco, enfocar] = useState<Foco>(null), [panel, abrir] = useState<Panel>(null)
  const [menu, ponerMenu] = useState(false), [buscador, ponerBuscador] = useState(false), [aviso, avisar] = useState<string | null>(null), [latido, latir] = useState(0)
  useEffect(() => { if (quieto() || q.get('fijo')) return; const x = setInterval(() => { if (!document.hidden) latir((n) => n + 1) }, 3200); return () => clearInterval(x) }, [])
  useEffect(() => { if (!aviso) return; const x = setTimeout(() => avisar(null), 3200); return () => clearTimeout(x) }, [aviso])
  const sistema = SISTEMAS.find((s) => s.id === sid)!, est: Estado = sistema.tipo === 'aislado' && estado === 'sinluz' ? 'normal' : estado
  const dia = useMemo(() => hoyDe(sistema, est, ahora), [sistema, est, ahora]), h = mirada ?? ahora
  const m = useMemo(() => {
    const m = momentoDe(dia, h, ahora, est)
    // Pequeña respiración del dato en vivo; lo que varía el sol lo absorbe la batería o la calle, así el balance cuadra.
    if (mirada === null && m.pv && m.pv > 0.3) { const x = m.pv * 0.018 * Math.sin(latido * 1.9); m.pv += x; if (m.bateria !== null && m.bateria < -0.2) m.bateria -= x; else if (m.calle !== null && !m.sinLuz && sistema.tipo !== 'aislado') m.calle -= x }
    return m
  }, [dia, h, ahora, est, latido, mirada, sistema])
  const tema = sol(h).altura < -0.6 ? 'noche' : 'dia'
  useEffect(() => { document.documentElement.dataset.tema = tema }, [tema])
  return <C value={{ papel, ponerPapel, sistema, ponerSistema, ahora, ponerAhora, estado: est, ponerEstado, mirada, mirar, h, dia, m, tema, d: fraccionDia(h), foco, enfocar, panel, abrir, menu, ponerMenu, buscador, ponerBuscador, aviso, avisar, ancha }}>{children}</C>
}
/** Lo que varias piezas necesitan del día, calculado una vez. */
export function useResumen() {
  const { sistema: s, dia, ahora, h, m, estado } = usar()
  return useMemo(() => { const corte = estado === 'sindatos' ? ahora - 0.95 : ahora, i = Math.round(corte * 6), b = balance(dia, i), resta = dia.esperado.slice(i).reduce((a, x) => a + x, 0) / 6; return { b, previsto: b.sol + resta, esperado: (dia.esperado.slice(0, i).reduce((a, x) => a + x, 0)) / 6, esperadoDia: dia.esperado.reduce((a, x) => a + x, 0) / 6, autonomia: m.soc === null ? null : autonomia(s, dia, h), llena: (m.bateria ?? 0) < -0.05 ? llena(dia, ahora) : null, clima: climaDe(s, h), corte } }, [s, dia, ahora, h, m.bateria, estado]) // eslint-disable-line
}

/** Pone otro sistema en el contexto para las piezas de dentro (la ficha de un sistema de la flota, o la suma de todos). */
export function ConSistema({ sistema, dia, estado, foco: conFoco, children }: { sistema: Sistema; dia: Dia; estado: Estado; foco?: boolean; children: ReactNode }) {
  const c = usar(), [foco, enfocar] = useState<Foco>(null), m = useMemo(() => momentoDe(dia, c.h, c.ahora, estado), [dia, c.h, c.ahora, estado])
  useEffect(() => enfocar(null), [sistema.id])
  return <C value={{ ...c, sistema, dia, estado, m, ...(conFoco ? { foco, enfocar } : {}) }}>{children}</C>
}
