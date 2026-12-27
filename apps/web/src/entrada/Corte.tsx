/** No se llega a Electsun: quién falla, y que se está volviendo a probar. Lo usan la entrada, la página del enlace y la app sin nada que enseñar. */
import { useEffect, useRef, useState, type Ref } from 'react'
import type { Mal } from '../fuentes/motor.ts'
import { Icono } from '../iconos'
import { crearReintento, QUIETO, type Corte, type EstadoReintento } from '../ui/reintento.ts'

const DICE: Record<Corte, [string, string]> = { internet: ['Sin internet', 'Revisa el Wi-Fi o los datos.'], servidor: ['Electsun no responde', 'Tu internet está bien. El problema es nuestro.'] }

/** Una sola vez a la vez: si el botón y el reintento coinciden, los dos esperan a la misma. */
export function useUna<A extends unknown[], T>(f: (...a: A) => Promise<T>) {
  const va = useRef<Promise<T> | null>(null)
  return (...a: A): Promise<T> => (va.current ??= f(...a).finally(() => { va.current = null }))
}
/** Prueba al montarse y, si falla, sigue sola. `prueba` puede cambiar entre dibujos: vale siempre la última. */
export function useReintento(prueba: () => Promise<Corte | null>) {
  const ultima = useRef(prueba), [E, pon] = useState<EstadoReintento>(QUIETO), R = useRef<ReturnType<typeof crearReintento> | null>(null)
  ultima.current = prueba
  useEffect(() => {
    const r = (R.current = crearReintento(() => ultima.current(), pon)), vuelve = () => void r.ya(), corta = () => { r.corta(); r.falla('internet') }
    addEventListener('online', vuelve); addEventListener('offline', corta)
    if (navigator.onLine === false) r.falla('internet'); else void r.ya()
    return () => { r.para(); removeEventListener('online', vuelve); removeEventListener('offline', corta) }
  }, [])
  return { ...E, ya: () => void R.current?.ya(), falla: (c: Corte) => R.current?.falla(c), corta: () => R.current?.corta(), bien: () => R.current?.bien() }
}
/** Lo que falta, contando. Cada segundo solo cambia para quien mira: un lector de pantalla no lo oye. */
export function useFalta(hasta: number | null | undefined): number {
  const [, otra] = useState(0), falta = hasta ? Math.max(0, Math.ceil((hasta - Date.now()) / 1000)) : 0
  useEffect(() => { if (!hasta || hasta <= Date.now()) return; const t = setInterval(() => { otra((n) => n + 1); if (Date.now() >= hasta) clearInterval(t) }, 1000); return () => clearInterval(t) }, [hasta])
  return falta
}
export function AvisoCorte({ E, entra, ref }: { E: EstadoReintento; /** Qué pasará solo en cuanto se llegue. */ entra?: string; ref?: Ref<HTMLDivElement> }) {
  const falta = useFalta(E.va ? null : E.hasta), c = E.corte
  return <div className="pu-n-s" role="status" ref={ref}>{c && <div className="pu-n" data-que={c}><span className="pu-n-i"><Icono n={c === 'internet' ? 'sindatos' : 'pausa'} t={22} /></span><b className="subtitulo">{DICE[c][0]}</b><small aria-hidden className={E.va ? 'va' : ''}>{E.va ? 'Probando' : `${falta} s`}</small>
    <p>{DICE[c][1]}{entra && <> {entra}</>}</p></div>}</div>
}
/** Lo que no salió, junto al botón. En rojo solo lo que hay que corregir. */
export function Falla({ mal }: { mal: Mal | null }) {
  const falta = useFalta(mal?.hasta), min = Math.ceil(falta / 60), pasa = mal?.que === 'espera' && !!mal.hasta && !falta
  if (!mal || pasa) return <p className="pu-m" role="alert" />
  return <p className={`pu-m ${mal.que === 'espera' ? 'espera' : ''}`} role="alert"><Icono n={mal.que === 'espera' ? 'reloj' : 'alerta'} t={18} /><span>{mal.t}{mal.que === 'espera' && (mal.hasta ? ` Prueba en ${min} min.` : ' Prueba en unos minutos.')}</span></p>
}
