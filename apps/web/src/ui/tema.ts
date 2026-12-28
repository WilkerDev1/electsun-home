/** El color de la app: según la hora que es, o el que cada quien elija. Nunca según la hora que se mira en una gráfica. Se guarda en este aparato, no en la cuenta. */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { color } from '../../tokens'
import { sol } from '../datos/modelo.ts'
import { mirando } from './mirar.ts'
import { temaEnBarras } from '../nativo/barras.ts'
import { esApp } from '../nativo/puente.ts'

export type Tema = 'hora' | 'dia' | 'noche'
const CLAVE = 'electsun-tema', oyen = new Set<() => void>()
const lee = (): Tema => { try { const v = localStorage.getItem(CLAVE); return v === 'dia' || v === 'noche' ? v : 'hora' } catch { return 'hora' } }
let tema: Tema | null = null
export const elegido = (): Tema => (tema ??= lee())
export function ponTema(t: Tema) { tema = t; diceHoras(); try { if (mirando) { /* vale mientras se mira */ } else if (t === 'hora') localStorage.removeItem(CLAVE); else localStorage.setItem(CLAVE, t) } catch { /* sin almacén: vale mientras esté abierta */ } oyen.forEach((f) => f()) }
export const useTema = (): Tema => useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, elegido)
/** Viste la página y, con ella, la barra de arriba del teléfono. */
export function viste(t: 'dia' | 'noche') { const r = document.documentElement; diceHoras(); if (r.dataset.tema !== t) r.dataset.tema = t; temaEnBarras(t); document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color[t].fondo) }
/**
 * El de ahora mismo, antes de dibujar nada. Si la página naciera de día y pasara a noche al montarse, el navegador podía quedarse
 * pintando el fondo de día en lo que se fundía, con las letras ya de noche.
 */
export function visteAlAbrir() {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Santo_Domingo', hour: '2-digit', minute: '2-digit' }).format().split(':').map(Number)
  viste(temaA(elegido(), h! + m! / 60))
}
/** A qué minuto del día amanece y anochece para el tema, con la hora de Santo Domingo. */
export function minutosDelTema(): [number, number] {
  const de = (m: number) => temaA('hora', m / 60), busca = (a: 'dia' | 'noche', desde: number) => { let m = desde; while (m < desde + 720 && de(m) !== a) m++; return m }
  return [busca('dia', 0), busca('noche', 720)]
}
/**
 * Para el binario de Android, que abre su ventana antes de que exista la página: con el tema según la hora, a qué minutos cambia. Con uno elegido no
 * está, y vale el de `data-tema`. Lo recoge `apps/movil/plugin/src/puente.js`.
 */
function diceHoras() { if (!esApp || mirando) return; const r = document.documentElement; if (elegido() === 'hora') { const v = minutosDelTema().join(' '); if (r.dataset.temaHoras !== v) r.dataset.temaHoras = v } else delete r.dataset.temaHoras }
/** El que toca a esa hora. */
export const temaA = (t: Tema, h: number): 'dia' | 'noche' => (t !== 'hora' ? t : sol(h).altura < -0.6 ? 'noche' : 'dia')

// ── Cuándo se cambia, si anochece o amanece con la app abierta ──
/** Lo que hay que estar sin tocar nada para que el cambio no pille a nadie leyendo. */
export const CALMA = 45_000
export interface Rato { /** Hace cuánto que no se toca nada, en ms. */ sinTocar: number; /** Se está leyendo otra hora. */ mirando: boolean; /** Hay una hoja, un lateral o una gráfica en grande. El mapa no cuenta: puede quedarse abierto toda la tarde. */ hoja: boolean; /** El cursor está en un campo. */ escribe: boolean }
export const buenRato = (r: Rato) => !r.mirando && !r.hoja && !r.escribe && r.sinTocar >= CALMA
let toque = -Infinity, atentos = false
/** Como si nadie hubiera tocado nada: al volver a la pestaña, o al mover el reloj de la demostración. */
export const sinToques = () => { toque = -Infinity }
function atiende() {
  if (atentos) return; atentos = true; const f = () => { toque = performance.now() }
  for (const t of ['pointerdown', 'pointermove', 'touchmove', 'wheel', 'keydown', 'scroll']) addEventListener(t, f, { passive: true, capture: true })
  // Con la pestaña oculta no se lee nada: al volver, lo que tocaba se pone ya.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sinToques() })
}
const rato = (mirando: boolean): Rato => ({ sinTocar: performance.now() - toque, mirando, hoja: !!document.querySelector('[role=dialog]:not(.fija, .mg)'), escribe: !!document.activeElement?.matches('input:not([type=checkbox], [type=radio], [type=range]), textarea, select, [contenteditable=true]') })
/**
 * El tema puesto. Lo elegido en Ajustes, siempre. Según la hora, el de la hora de verdad: el que toca al abrir y, si cambia con la app abierta, cuando no
 * moleste: tras un rato sin tocar nada, al pasar de `pantalla` o al volver a la pestaña. `cambia` lo envuelve para que se funda.
 */
export function useTemaPuesto(ahora: number, pantalla: string, mirando: boolean, cambia: (f: () => void) => void = (f) => f()): 'dia' | 'noche' {
  const e = useTema(), toca = temaA(e, ahora), [puesto, poner] = useState(toca), antes = useRef({ e, pantalla }), mira = useRef(mirando); mira.current = mirando
  const t = e === 'hora' ? puesto : e
  useLayoutEffect(() => { const a = antes.current; antes.current = { e, pantalla }; if (a.e !== e || a.pantalla !== pantalla) poner(toca) }, [e, pantalla]) // eslint-disable-line
  useEffect(atiende, [])
  useEffect(() => {
    if (t === toca) return
    let x: ReturnType<typeof setInterval>; const prueba = () => { if (document.hidden || !buenRato(rato(mira.current))) return; clearInterval(x); cambia(() => poner(toca)) }
    x = setInterval(prueba, 1000); document.addEventListener('visibilitychange', prueba); return () => { clearInterval(x); document.removeEventListener('visibilitychange', prueba) }
  }, [t, toca]) // eslint-disable-line
  // Antes de pintar: las letras y los dibujos que dependen del tema cambian en el mismo cuadro que la página.
  useLayoutEffect(() => viste(t), [t])
  return t
}
