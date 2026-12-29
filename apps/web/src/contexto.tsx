import { sinToques, useTemaPuesto } from './ui/tema.ts'
import { createContext, use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { conocidas, paginaApagada } from './datos/funciones.ts'
import { autonomia, climaDe, hoyDe, llena, momentoDe, pideCadaUno, SISTEMAS, type Estado, type Momento, type Sistema } from './datos/sistemas.ts'
import { balance, fraccionDia, sumaEntera, type Dia } from './datos/modelo.ts'
import { finDeSistema, SISTEMA_INICIAL } from './datos/app.ts'
import { estadoPropio } from './datos/hogar.ts'
import { mirando } from './ui/mirar.ts'
import { alFallar, dirDe, ponerAhora, ponerEstado, ponerPapel, seguir, useMotor, verDe, type Papel, type Ver } from './fuentes/motor.ts'
import { afina, useDetalle } from './graficas/detalle.ts'
import { puestaDe } from './graficas/puesta.ts'
import { quieto, regreso } from './movimiento'
import { recuerda } from './nativo/asoma.ts'
import { ponPantalla, porGesto } from './nativo/gesto.ts'
import { esApp } from './nativo/puente.ts'
import { deAviso, tacto } from './nativo/tacto.ts'
import { alNavegar, eraDeEncima, hondura } from './ui/atras.ts'
import { encierra } from './ui/mirar.ts'

export type { Papel, Ver }
export type Foco = 'paneles' | 'inversor' | 'bateria' | 'medidor' | 'casa' | 'red' | null
export type Panel = { tipo: 'equipo'; id: string } | { tipo: 'sistema'; id: string } | null
interface Contexto {
  papel: Papel; ponerPapel: (p: Papel) => void
  sistema: Sistema; ponerSistema: (id: string) => void
  ahora: number; ponerAhora: (h: number) => void
  estado: Estado; ponerEstado: (e: Estado) => void
  /** Hora que se está mirando con el dedo o el ratón; nula = ahora. */
  mirada: number | null; mirar: (h: number | null) => void
  /** Última hora con lecturas del sistema que se ve: hasta ahí llegan las curvas. */
  fin: number
  h: number; dia: Dia; m: Momento; tema: 'dia' | 'noche'; d: number
  foco: Foco; enfocar: (f: Foco) => void
  panel: Panel; abrir: (p: Panel) => void
  ver: Ver; ir: (v: Ver, cambia?: boolean) => void; verSistema: (id: string, de?: Element | null) => void
  /** Tocar un sistema en cualquier lista. En escritorio lo enseña al lado y, si ya estaba al lado, abre su ficha; en móvil la abre. */
  tocarSistema: (id: string, en?: Element | null) => void
  menu: boolean; ponerMenu: (v: boolean) => void
  buscador: boolean; ponerBuscador: (v: boolean) => void
  /** El aviso de abajo. Con `deshacer`, lleva su botón y dura más; `boton`, si ese botón hace otra cosa que deshacer. */
  aviso: { t: string; deshacer?: () => void; boton?: string } | null; avisar: (t: string | null, deshacer?: () => void, boton?: string) => void
  ancha: boolean
}
const C = createContext<Contexto>(null!)
export const usar = () => use(C) // eslint-disable-line react/rules-of-hooks
/** Lo que no cambia al llevar la hora con el dedo. Quien no pinta nada de la hora que se mira usa esto, y así no se vuelve a dibujar en cada paso. */
export type Quieto = Omit<Contexto, 'mirada' | 'h' | 'm' | 'd'>
const Q = createContext<Quieto>(null!)
export const usarQuieto = () => use(Q) // eslint-disable-line react/rules-of-hooks
function Da({ v, children }: { v: Contexto; children: ReactNode }) {
  const quieto = useMemo<Quieto>(() => v, [v.papel, v.sistema, v.ahora, v.estado, v.fin, v.dia, v.tema, v.foco, v.panel, v.ver, v.menu, v.buscador, v.aviso, v.ancha]) // eslint-disable-line -- las funciones solo miran lo de esta lista
  return <C value={v}><Q value={quieto}>{children}</Q></C>
}
export const HORAS = { dia: 11.6, atardecer: 17.65, noche: 20.9 }
export { demo } from './fuentes/motor.ts'
/** Lo que una pantalla quiere encontrar igual al volver: orden de la lista, filtro, desplazamiento. Vive lo que vive la pestaña. */
const recuerdos = new Map<string, unknown>()
export function useRecuerdo<T>(k: string, inicial: T) { const [v, poner] = useState<T>(() => (recuerdos.has(k) ? (recuerdos.get(k) as T) : inicial)); return [v, (x: T) => { recuerdos.set(k, x); poner(x) }] as const }
export const recordar = (k: string, v: unknown) => recuerdos.set(k, v)
export const recordado = <T,>(k: string, d: T) => (recuerdos.has(k) ? (recuerdos.get(k) as T) : d)
/** Cambia de pantalla llevando la casa de donde está a donde va. En nativo: la transición de elemento compartido de Reanimated. */
let enMedio = false
export function transita(hacer: () => void, de?: Element | null, a?: () => Element | null, luego?: () => void) {
  const doc = document as Document & { startViewTransition?: (f: () => Promise<void>) => { ready: Promise<void>; finished: Promise<void> } }
  if (quieto() || !doc.startViewTransition || document.hidden || porGesto()) { flushSync(hacer); return luego?.() }
  const n = de as HTMLElement | null | undefined; if (n) n.style.viewTransitionName = 'sis-escena'
  let z: HTMLElement | null = null; const t = doc.startViewTransition(async () => { enMedio = true; try { flushSync(hacer) } finally { enMedio = false } luego?.(); if (n) n.style.viewTransitionName = ''; z = (a?.() as HTMLElement | null) ?? null; if (z) z.style.viewTransitionName = 'sis-escena'
    // La casa grande llega dibujada: se la espera un momento, nunca más de 300 ms.
    if (n) for (let i = 0; i < 12 && !document.querySelector('.pano-e canvas[data-lista=true]'); i++) await new Promise((r) => setTimeout(r, 25)) })
  // Si empieza otra antes de acabar esta, el navegador la salta y lo dice por aquí. La pantalla ya cambió.
  t.ready.catch(() => {})
  t.finished.finally(() => { if (z) z.style.viewTransitionName = '' }).catch(() => {})
}
/** El reloj de la demostración: ahí nadie está leyendo, y el tema va con él. */
const mueveReloj = (h: number) => { sinToques(); ponerAhora(h) }
/** Vuelve a la altura guardada. Si la página aún está creciendo y no alcanza, insiste un momento, salvo que ya se haya movido. */
const vuelveA = (y: number, veces = 6) => { scrollTo(0, y); const q = scrollY; if (Math.abs(q - y) > 1 && veces) setTimeout(() => Math.abs(scrollY - q) < 2 && vuelveA(y, veces - 1), 60) }

/** Los sitios de la barra de abajo: entre ellos se pasa de lado, sin entrar en nada. */
const enBarra = (id: string) => ['inicio', 'agenda', 'sistemas', 'cobros'].includes(id) || (id === 'clientes' && paginaApagada('cobros'))
const puedeVolver = () => (globalThis as { navigation?: { canGoBack: boolean } }).navigation?.canGoBack ?? history.length > 1
export function Proveedor({ children, ancha }: { children: ReactNode; ancha: boolean }) {
  const { ahora, papel, estado } = useMotor(), [sid, ponerSistema] = useState(SISTEMA_INICIAL)
  const [mirada, mirar] = useState<number | null>(null), [foco, enfocar] = useState<Foco>(null), [panel, abrir] = useState<Panel>(null)
  const [menu, ponerMenu] = useState(false), [buscador, ponerBuscador] = useState(false), [aviso, ponerAviso] = useState<Contexto['aviso']>(null), avisar = (t: string | null, deshacer?: () => void, boton?: string) => { if (t) tacto(deAviso(t)); ponerAviso(t ? { t, deshacer, boton } : null) }
  const [ver, ponerVer] = useState<Ver>(() => verDe(location))
  useEffect(() => { history.scrollRestoration = 'manual'; const f = (e: PopStateEvent) => { if (eraDeEncima()) return; regreso.ya = true; if (esApp) document.documentElement.dataset.va = 'vuelve'; const v = verDe(location), antes = verAhora.current, vuelve = antes.id === 'sistema' && v.id !== 'sistema' ? antes.de : undefined
    transita(() => { verAhora.current = v; ponerVer(v); abrir(vuelve && ancha ? { tipo: 'sistema', id: vuelve } : null); mirar(null) }, null, vuelve ? () => [...document.querySelectorAll(`[data-escena="${vuelve}"]`)].find((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight }) ?? null : undefined, () => vuelveA((e.state as { y?: number } | null)?.y ?? 0)) }; addEventListener('popstate', f); return () => removeEventListener('popstate', f) }, [ancha])
  const verAhora = useRef(ver); verAhora.current = ver
  useEffect(() => ponPantalla(ver.id === 'inicio', () => (puedeVolver() ? history.back() : ir({ id: 'inicio' }, true))))
  /** En la app, cambiar de pantalla se ve: la de antes se aparta y la nueva entra. Lo que ya venía dentro de otra transición (una casa que crece) no la repite. */
  const ir = (pedida: Ver, cambia?: boolean) => { const v = encierra(pedida); if (!v) return ponerAviso({ t: 'Solo estás viendo esta planta' }); if (!esApp || cambia || ancha) return va(v, cambia); recuerda(hondura()); if (enMedio) return va(v); document.documentElement.dataset.va = enBarra(v.id) && enBarra(ver.id) ? 'lado' : 'entra'; transita(() => va(v)) }
  const va = (v: Ver, cambia?: boolean) => { regreso.ya = false; const p = dirDe(v); if (alNavegar()) history.replaceState(null, '', p); else if (cambia) history.replaceState(history.state, '', p); else { history.replaceState({ y: scrollY }, ''); history.pushState(null, '', p) } ponerVer(v); abrir(null); mirar(null); enfocar(null); if (!cambia) scrollTo(0, 0) }
  // La oficina, ajustando lo que ve un cliente, cambia de pantalla desde la franja.
  const irAhora = useRef(ir); irAhora.current = ir
  useEffect(() => { if (!mirando) return; const f = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (verAhora.current.id !== id) irAhora.current({ id }) }; addEventListener('pantalla', f); return () => removeEventListener('pantalla', f) }, [])
  // El cliente no tiene ficha: un enlace o un aviso a uno de sus sistemas lo pone y se queda en el inicio.
  const suya = papel === 'cliente' && ver.id === 'sistema' ? ver.de : undefined
  useEffect(() => { if (!suya) return; if (SISTEMAS.some((s) => s.id === suya)) ponerSistema(suya); va({ id: 'inicio' }, true) }, [suya])
  // Un enlace viejo a algo que está apagado lleva al inicio, y se dice.
  const fuera = conocidas() && paginaApagada(ver.id)
  useEffect(() => { if (!fuera) return; va({ id: 'inicio' }, true); ponerAviso({ t: 'Eso no está disponible ahora.' }) }, [fuera])
  /** La ficha de un sistema de la flota. `de` es la miniatura que se convierte en la cabecera. */
  const verSistema = (id: string, de?: Element | null) => transita(() => ir({ id: 'sistema', de: id }), de)
  const mini = (n?: Element | null) => (n?.matches('[data-mini]') ? n : n?.querySelector('[data-mini], [data-escena]')) ?? null
  const tocarSistema = (id: string, en?: Element | null) => (!ancha || !document.querySelector('.t-lado') || (panel?.tipo === 'sistema' && panel.id === id) ? verSistema(id, mini(en) ?? (ancha ? document.querySelector('.fsis-e') : null)) : abrir({ tipo: 'sistema', id }))
  // Al volver a ahora, desde donde sea, no queda ninguna hora puesta.
  useEffect(() => { if (mirada === null) puestaDe(mirar).h = null }, [mirada])
  // Con la app abierta de un día para otro, la hora que se miraba era de ayer.
  const antes = useRef(ahora); useEffect(() => { if (ahora < antes.current - 1) mirar(null); antes.current = ahora }, [ahora])
  // Llega en vivo lo del sistema que se está mirando: el de la ficha o el que está al lado.
  const vivo = papel === 'cliente' ? (SISTEMAS.find((s) => s.id === sid) ?? SISTEMAS[0]!).id || null : ver.id === 'sistema' || ver.id === 'taller' ? ver.de ?? null : panel?.tipo === 'sistema' ? panel.id : null
  useEffect(() => seguir(vivo), [vivo]); useEffect(() => alFallar((t) => { tacto('rechaza'); ponerAviso({ t }) }), [])
  useEffect(() => { if (!aviso) return; const x = setTimeout(() => ponerAviso(null), aviso.deshacer ? 7000 : 3200); return () => clearTimeout(x) }, [aviso])
  const sistema = (SISTEMAS.find((s) => s.id === sid) ?? SISTEMAS[0]!), est: Estado = estadoPropio(sistema, estado)
  const dia = useMemo(() => hoyDe(sistema, est, ahora), [sistema, est, ahora]), h = mirada ?? ahora
  const fino = useDetalle(sistema.id), m = useMemo(() => afina(momentoDe(dia, h, ahora, est), dia, fino, h, mirada !== null), [dia, h, ahora, est, fino, mirada === null]), fin = finDeSistema(sistema, est, ahora) // eslint-disable-line react/exhaustive-deps
  pideCadaUno(sistema, h)
  // El color de la app es el de la hora que es, nunca el de la que se mira. El cielo y la casa sí la siguen: son parte de lo que se lee.
  const tema = useTemaPuesto(ahora, `${papel}|${ver.id}|${ver.de ?? ''}`, mirada !== null, transita)
  return <Da v={{ papel, ponerPapel, sistema, ponerSistema, ahora, ponerAhora: mueveReloj, estado: est, ponerEstado, mirada, mirar, fin, h, dia, m, tema, d: fraccionDia(h), foco, enfocar, panel, abrir, ver, ir, verSistema, tocarSistema, menu, ponerMenu, buscador, ponerBuscador, aviso, avisar, ancha }}>{children}</Da>
}
/** Lo que varias piezas necesitan del día, calculado una vez. */
export function useResumen() {
  const { sistema: s, dia, ahora, h, m, estado, fin: corte } = usar()
  return useMemo(() => { const i = Math.round(corte * 6), b = balance(dia, i), hay = dia.esperado.some((x) => x !== null), de = (a: number, z?: number) => (hay ? sumaEntera(dia.esperado.slice(a, z)) : null), resta = de(i); return { b, previsto: b.sol === null || b.van || resta === null ? null : b.sol + resta, esperado: de(0, i), esperadoDia: de(0), /* Con el inversor parado nadie saca la energía de la batería: no hay respaldo que prometer. */ autonomia: m.soc === null || (s.averia === 'inversor' && estado === 'falla') ? null : autonomia(s, dia, h), llena: (m.bateria ?? 0) < -0.05 ? llena(dia, ahora) : null, clima: climaDe(s, h), corte } }, [s, dia, ahora, h, m.bateria, estado, corte]) // eslint-disable-line
}

/** Pone otro sistema en el contexto para las piezas de dentro (la ficha de un sistema de la flota, o la suma de todos). */
export function ConSistema({ sistema, dia, estado, foco: conFoco, ahora: suya, children }: { sistema: Sistema; dia: Dia; estado: Estado; foco?: boolean; /** Un día que ya pasó acaba a medianoche, no a la hora que es. */ ahora?: number; children: ReactNode }) {
  const c = usar(), [foco, enfocar] = useState<Foco>(null), fino = useDetalle(sistema.id), ahora = suya ?? c.ahora, h = c.mirada ?? ahora, m = useMemo(() => afina(momentoDe(dia, h, ahora, estado), dia, fino, h, c.mirada !== null), [dia, h, ahora, estado, fino, c.mirada === null]) // eslint-disable-line react/exhaustive-deps
  // Con la hora de otro día no hay barra que llevar.
  if (suya === undefined) pideCadaUno(sistema, h)
  useEffect(() => enfocar(null), [sistema.id])
  return <Da v={{ ...c, sistema, dia, estado, m, ahora, h, fin: suya ?? finDeSistema(sistema, estado, c.ahora), ...(conFoco ? { foco, enfocar } : {}) }}>{children}</Da>
}
