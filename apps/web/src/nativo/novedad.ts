/** Qué versión hay puesta en el teléfono y si hay otra esperando. Las pantallas las baja solo el binario; un APK hay que decir que sí. */
import { useSyncExternalStore } from 'react'
import { actualiza, capa, esApp, type Capa, type Novedad } from './puente.ts'

export interface Version {
  capa: Capa | null; n: Novedad | null; /** Cuándo se miró la última vez, en ms. */ cuando: number | null; hace: 'nada' | 'mira' | 'pone'
  /** Lo que salió mal al mirar (el código del binario) o al poner (lo que dijo el teléfono). */
  mal: { al: 'mirar' | 'poner'; que: string } | null
}
let V: Version = { capa: null, n: null, cuando: null, hace: 'nada', mal: null }
const oyen = new Set<() => void>()
const pon = (x: Partial<Version>) => { V = { ...V, ...x }; for (const f of oyen) f() }
const oye = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
export const useVersion = () => useSyncExternalStore(oye, () => V)
/** Hay un APK esperando que alguien diga que sí: es lo único que no entra solo. */
export const useApkNuevo = () => useSyncExternalStore(oye, () => !!V.n?.apk)

export async function mira(): Promise<void> {
  if (!esApp || V.hace !== 'nada') return
  pon({ hace: 'mira', mal: null })
  const [c, n] = await Promise.all([capa(), actualiza.mira()])
  // Con un paquete a prueba no se mira otro: no es un fallo.
  const falla = !n ? 'sin_respuesta' : n.fallo && n.fallo !== 'en_prueba' ? n.fallo : null
  pon({ hace: 'nada', capa: c ?? V.capa, n: n ?? V.n, cuando: falla ? V.cuando : Date.now(), mal: falla ? { al: 'mirar', que: falla } : null })
}
export async function instala(): Promise<void> {
  if (!esApp || V.hace !== 'nada') return
  pon({ hace: 'pone', mal: null })
  const { que } = await actualiza.instala()
  // Con las pantallas, la app se recarga sola; con el APK, sigue el teléfono.
  if (que === 'nada') pon({ hace: 'nada', mal: { al: 'poner', que: '' } })
}

const CADA = 6 * 3_600_000, AL_ABRIR = 20_000
const vieja = (cada: number) => V.cuando === null || Date.now() - V.cuando > cada
/** Al abrir los ajustes, si lo que se sabe tiene ya un rato. */
export const miraSiHaceRato = () => { if (vieja(10 * 60_000)) void mira() }
/** Un rato después de abrir la app, para no estorbar, y al volver a ella si hace horas. */
export function vigilaVersion() {
  void capa().then((c) => pon({ capa: c }))
  actualiza.alInstalar((x) => { if (x.estado === 'mal') pon({ hace: 'nada', mal: { al: 'poner', que: x.mensaje ?? '' } }); else if (x.estado === 'bien') pon({ hace: 'nada', n: null }) })
  setTimeout(() => void mira(), AL_ABRIR)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && vieja(CADA)) void mira() })
}

export interface Dicho { estado: 'mira' | 'pone' | 'apk' | 'pantallas' | 'mal' | 'bien' | 'nada'; t: string; d: string; /** Lo que se puede hacer. */ boton: 'instalar' | 'poner' | 'buscar' | null }
const SIN_RED = new Set(['red', 'corte', 'sin_respuesta'])
const hace = (ms: number) => { const m = Math.floor(ms / 60_000); return m < 1 ? 'Recién mirado' : m < 60 ? `Mirado hace ${m} min` : m < 1440 ? `Mirado hace ${Math.floor(m / 60)} h` : `Mirado hace ${Math.floor(m / 1440)} d` }
/** Lo que contesta el instalador de Android viene en inglés y para programadores. */
const motivo = (m: string) => (/ABORTED|rejected|cancel/i.test(m) ? 'No se le dio permiso' : /STORAGE/i.test(m) ? 'No queda sitio en el teléfono' : /UPDATE_INCOMPATIBLE|signatures/i.test(m) ? 'Está firmada distinto: hay que desinstalar la de ahora' : m ? 'El teléfono no la aceptó' : 'Prueba otra vez con buena señal')
/** Lo que se le dice a la persona. Lo que está listo para poner manda sobre un fallo al mirar otra vez. */
export function dicho(v: Version, ahora: number): Dicho {
  const apk = v.n?.apk, p = v.n?.pantallas
  if (v.hace === 'mira') return { estado: 'mira', t: 'Buscando…', d: '', boton: null }
  if (v.hace === 'pone') return { estado: 'pone', t: apk ? 'Bajando…' : 'Actualizando…', d: apk ? 'El teléfono te pedirá permiso' : '', boton: null }
  if (v.mal?.al === 'poner') return { estado: 'mal', t: 'No se pudo instalar', d: motivo(v.mal.que), boton: apk ? 'instalar' : p ? 'poner' : 'buscar' }
  if (apk) return { estado: 'apk', t: `Versión ${apk.version} disponible`, d: `${Math.max(1, Math.round(apk.bytes / 1e6))} MB. Al instalarla se cierra la app: ábrela otra vez`, boton: 'instalar' }
  if (p) return { estado: 'pantallas', t: 'Actualización lista', d: 'Entra sola la próxima vez que abras la app', boton: 'poner' }
  if (v.mal) return { estado: 'mal', t: 'No se pudo buscar', d: SIN_RED.has(v.mal.que) ? 'No hay conexión con Electsun' : `No pasó la comprobación (${v.mal.que})`, boton: 'buscar' }
  return v.cuando === null ? { estado: 'nada', t: 'Actualizaciones', d: '', boton: 'buscar' } : { estado: 'bien', t: 'Estás al día', d: hace(ahora - v.cuando), boton: 'buscar' }
}
/** El número de un paquete de pantallas es la hora en que se publicó, en segundos. */
export function publicado(numero: number | null | undefined): string | null {
  if (!numero || numero < 1.6e9) return null
  const q = Object.fromEntries(new Intl.DateTimeFormat('es-DO', { timeZone: 'America/Santo_Domingo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).formatToParts(numero * 1000).map((x) => [x.type, x.value])), h = +q.hour!
  return `${q.day} ${q.month!.replace('.', '')}, ${h % 12 || 12}:${q.minute} ${h < 12 ? 'am' : 'pm'}`
}
