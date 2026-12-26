import type { Perfil } from '@electsun/contratos'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Achaque, Detalle, Dia, DiaReal, EquipoVisto, Lugares, Modo, PuntoReal, RealVisto, Trafico } from '../../emulador/src/detalle.ts'
import type { Entrada } from '../../emulador/src/servidor.ts'
import type { Vista as VistaDelLink } from '../../link/src/ventana.ts'
import { anotar, CINTA_VACIA, type Cinta, type Trama } from './bus/cinta'

export type { Achaque, Detalle, Dia, DiaReal, Entrada, EquipoVisto, Lugares, Modo, PuntoReal, RealVisto, Trafico }
/** Cómo se lleva el Link con su inversor. Un Link de antes no lo cuenta. */
export interface Enlace {
  via: 'bluetooth' | 'cable' | 'red'; desde: string | null; cortes: number; senal: { dbm: number; ts: string } | null
  preguntas: { hechas: number; contestadas: number; ilegibles: number }
  /** De los últimos cinco minutos. */
  msPregunta: { ultimo: number; media: number; peor: number } | null
  /** Las últimas vueltas, de la más vieja a la más nueva. */
  reciente: { ts: string; ms: number; hechas: number; contestadas: number }[]
}
/** El aparato que hace de Link. Lo que no puede medir viene nulo. */
export interface Maquina {
  arranque: string; cpuPct: number | null; tempC: number | null; memoria: { usadaMb: number; totalMb: number } | null; discoLibreGb: number | null
  bateria: { pct: number; enchufada: boolean } | null; red: { via: 'wifi' | 'cable'; dbm: number | null } | null
}
export type Vista = VistaDelLink & { enlace?: Enlace; maquina?: Maquina }
/** La planta que se lee de un inversor de verdad. */
export const REAL = 'real'

const pedir = async <T,>(ruta: string, cuerpo?: unknown): Promise<T> => {
  const r = await fetch(ruta, cuerpo === undefined ? undefined : { method: 'POST', body: JSON.stringify(cuerpo) })
  const x = (await r.json()) as T & { mensaje?: string }
  if (!r.ok) throw new Error(x.mensaje ?? `Error ${r.status}`)
  return x
}
export const verLugares = () => pedir<Lugares>('/lugares')

/**
 * Escucha una dirección en vivo. Con la pantalla apagada se cuelga y al volver llama otra vez, sin fiarse de la conexión vieja:
 * en el teléfono suele quedar abierta y muda. Por lo mismo, si pasa `paciencia` sin oír nada, vuelve a llamar.
 */
function escuchar(url: string, oidos: Record<string, (x: never) => void>, alCortarse: (si: boolean) => void, paciencia: number): () => void {
  let fuente: EventSource | null = null, otra: ReturnType<typeof setTimeout> | undefined, guardia: ReturnType<typeof setTimeout> | undefined, vivo = true, fallos = 0
  const colgar = () => { fuente?.close(); fuente = null; clearTimeout(otra); clearTimeout(guardia) }
  const velar = () => { clearTimeout(guardia); guardia = setTimeout(() => { alCortarse(true); abrir() }, paciencia) }
  const abrir = () => {
    colgar()
    if (!vivo || document.hidden) return
    const f = fuente = new EventSource(url)
    velar()
    for (const [k, oir] of Object.entries(oidos)) f.addEventListener(k, (e) => { if (f !== fuente) return; fallos = 0; alCortarse(false); velar(); oir(JSON.parse((e as MessageEvent<string>).data) as never) })
    f.addEventListener('latido', velar)
    f.onerror = () => { if (f !== fuente) return; alCortarse(true); colgar(); otra = setTimeout(abrir, Math.min(5000, 400 * 2 ** fallos++)) }
  }
  const alVer = () => { if (document.hidden) colgar(); else { fallos = 0; abrir() } }
  abrir()
  document.addEventListener('visibilitychange', alVer)
  addEventListener('pageshow', alVer); addEventListener('online', alVer)
  return () => { vivo = false; colgar(); document.removeEventListener('visibilitychange', alVer); removeEventListener('pageshow', alVer); removeEventListener('online', alVer) }
}

/** Lo que pasa por el cable, cosido y descifrado con el perfil del inversor que toque. */
function useCinta(nombre: string | null, clave: string | null | undefined) {
  const [cinta, poner] = useState<Cinta>(CINTA_VACIA), [perfil, ponerPerfil] = useState<Perfil | null>(null), ref = useRef<Perfil | null>(null)
  useEffect(() => {
    let vivo = true
    ref.current = null
    ponerPerfil(null); poner(CINTA_VACIA)
    if (nombre && clave) void pedir<Perfil>(`/plantas/${nombre}/perfil`).then((p) => { if (vivo) { ref.current = p; ponerPerfil(p) } }).catch(() => {})
    return () => { vivo = false }
  }, [nombre, clave])
  const oir = useCallback((t: Trama[]) => poner((c) => anotar(c, t, ref.current)), [])
  return { cinta, perfil, oir }
}

export function usePlanta(nombre: string | null) {
  const [detalle, ponerDetalle] = useState<Detalle | null>(null), [cortada, ponerCortada] = useState(false), [aviso, ponerAviso] = useState<string | null>(null)
  const d = detalle?.nombre === nombre ? detalle : null // lo de la planta anterior no se enseña con el nombre de la nueva
  const { cinta, perfil, oir } = useCinta(nombre, d && `${d.combinacion}/${d.perfil}`)
  useEffect(() => {
    if (!nombre) return
    ponerCortada(false)
    return escuchar(`/plantas/${nombre}/vivo`, { detalle: ponerDetalle, trafico: oir }, ponerCortada, 6000)
  }, [nombre, oir])
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => ponerAviso(null), 6000); return () => clearTimeout(t) }, [aviso])
  const intentar = useCallback(async (ruta: string, x: unknown) => { try { await pedir(ruta, x); ponerAviso(null) } catch (e) { ponerAviso(e instanceof TypeError ? 'No llegó al emulador' : (e as Error).message) } }, [])
  const mandar = useCallback((e: Entrada) => intentar(`/plantas/${nombre}`, e), [nombre, intentar])
  const preguntar = useCallback((activo: boolean) => intentar(`/plantas/${nombre}/lector`, { activo }), [nombre, intentar])
  return { detalle: d, cinta, perfil, cortada, aviso, mandar, preguntar }
}

/** El inversor de verdad, por la ventana de su Link. `null`: no hay Link en marcha; `undefined`: aún no ha contestado nadie. */
export function useReal(si: boolean) {
  const [vista, poner] = useState<Vista | null | undefined>(undefined), [cortada, ponerCortada] = useState(false)
  const { cinta, perfil, oir } = useCinta(si ? REAL : null, vista?.equipo && `${vista.equipo.perfil}/${vista.equipo.serie}`)
  useEffect(() => (si ? escuchar(`/plantas/${REAL}/vivo`, { estado: poner, trafico: oir }, ponerCortada, 25_000) : undefined), [si, oir])
  return { vista, cinta, perfil, cortada }
}

/** La curva del día simulado. Se vuelve a pedir cuando se cierra un tramo de cinco minutos, y como mucho una vez por segundo. */
export function useDia(nombre: string | null, hora: string | undefined, combinacion: string | undefined): Dia | null {
  const [dia, poner] = useState<Dia | null>(null), ultima = useRef(0)
  const tramo = hora ? Math.floor(Date.parse(hora) / 300_000) : null
  useEffect(() => {
    if (!nombre || tramo === null) return
    let vivo = true
    const t = setTimeout(() => {
      ultima.current = performance.now()
      void pedir<Dia>(`/plantas/${nombre}/dia`).then((d) => { if (vivo) poner(d) }).catch(() => {})
    }, Math.max(0, 1000 - (performance.now() - ultima.current)))
    return () => { vivo = false; clearTimeout(t) }
  }, [nombre, tramo, combinacion])
  return dia
}

/** Lo leído hoy del inversor real, que guarda el emulador. Se vuelve a pedir al cerrarse cada tramo; entre medias, la punta la pone lo que llega en vivo. */
export function useDiaReal(ultima: string | undefined): DiaReal | null {
  const [dia, poner] = useState<DiaReal | null>(null), tramo = Math.floor((ultima ? Date.parse(ultima) : Date.now()) / 300_000)
  useEffect(() => {
    let vivo = true
    void pedir<DiaReal>(`/plantas/${REAL}/dia`).then((d) => { if (vivo) poner(d) }).catch(() => {})
    return () => { vivo = false }
  }, [tramo])
  return dia
}

/** El portapapeles moderno solo existe en páginas seguras, y desde el teléfono esta no lo es. */
export async function copiar(texto: string): Promise<boolean> {
  try { if (window.isSecureContext && navigator.clipboard) { await navigator.clipboard.writeText(texto); return true } } catch { /* por la otra vía */ }
  const t = document.createElement('textarea'), foco = document.activeElement as HTMLElement | null
  t.value = texto; t.readOnly = true; t.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px'
  ;(foco?.closest('dialog, [role=dialog]') ?? document.body).append(t)
  t.select(); t.setSelectionRange(0, texto.length)
  const bien = document.execCommand('copy')
  t.remove(); foco?.focus({ preventScroll: true })
  return bien
}
