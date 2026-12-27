/**
 * Los últimos fallos de esta pestaña, para que vayan solos al contar un problema. Solo en memoria.
 * De una petición, método, ruta sin identificadores y código; de un error del programa, qué dijo ya recortado. Nunca lo enviado ni lo recibido.
 */
export interface ErrorVisto { tipo: 'programa' | 'peticion'; cuando: string; que: string; codigo: number | null; veces: number }
const CABEN = 10
let L: ErrorVisto[] = []

function anota(tipo: ErrorVisto['tipo'], que: string, codigo: number | null) {
  if (!que) return
  const i = L.findIndex((e) => e.tipo === tipo && e.que === que && e.codigo === codigo), veces = i < 0 ? 1 : Math.min(999, L[i]!.veces + 1)
  if (i >= 0) L.splice(i, 1)
  L.push({ tipo, que: que.slice(0, 200), codigo, veces, cuando: new Date().toISOString() })
  if (L.length > CABEN) L.shift()
}
export const ultimosErrores = (): ErrorVisto[] => [...L]
/** Al salir: lo de una persona no lo cuenta otra. */
export const olvidaErrores = () => { L = [] }
/** `ruta`: la de la tabla de rutas, con sus `:id` sin rellenar y sin consulta. */
export const anotaPeticion = (metodo: string, ruta: string, codigo: number) => anota('peticion', `${metodo} ${ruta.split(/[?#]/)[0]}`, codigo)

/** Un mensaje de error puede traer pegado un dato, un código o un cuerpo entero: fuera todo lo que lo parezca. */
export function limpia(t: string): string {
  return t.split('\n')[0]!
    // Con llaves o corchetes hay un cuerpo dentro: se corta ahí.
    .split(/[{[]/)[0]!
    .replace(/\b(?:https?|wss?):\/\/[^\s'")]+/g, (u) => { try { return new URL(u).pathname } catch { return '…' } })
    .replace(/\b(?:blob|data):\S+/g, '…')
    .replace(/[?#]\S*/g, '')
    // Entre comillas solo se deja lo que parece el nombre de algo del programa. Por parejas: la que cierra no abre otra.
    .replace(/(["'`«“])([^"'`»”]*)(["'`»”]|$)/g, (_, a: string, dentro: string, z: string) => a + (/^[A-Za-z_$][\w$.]{0,30}$/.test(dentro) ? dentro : '…') + z)
    .replace(/\bBearer\s+\S+/gi, 'Bearer …')
    .replace(/\b(clave|password|contraseña|token|secreto|codigo|código|c)\s*[=:]\s*\S+/gi, '$1=…')
    .replace(/\S+@\S+\.\w+/g, '…')
    // Códigos, claves e identificadores: largos y con cifras. Teléfonos y series: seis cifras o más.
    .replace(/[\w\-+=.]*\d[\w\-+=.]*/g, (x) => (x.length >= 16 ? '…' : x))
    .replace(/\d(?:[\s-]?\d){5,}/g, '…')
    .trim().slice(0, 140)
}
export function anotaError(x: unknown) {
  if (!(x instanceof Error)) return anota('programa', 'Promesa rechazada sin un error', null)
  // Lo que contestó el servidor ya está apuntado como petición, y su mensaje puede nombrar a alguien.
  if (x.name === 'AbortError' || ('estado' in x && 'codigo' in x)) return
  const nombre = x.name || 'Error', dice = /^(SyntaxError|ZodError)$/.test(nombre) ? '' : limpia(x.message), donde = /\/(?:assets|src)\/([\w./-]+:\d+:\d+)/.exec(x.stack ?? '')?.[1]
  anota('programa', [nombre, dice].filter(Boolean).join(': ').slice(0, 150) + (donde ? ` (${donde.slice(-45)})` : ''), null)
}
export function escuchaErrores() {
  addEventListener('error', (e) => { if (e.error) anotaError(e.error); else if (e.message && !e.message.startsWith('ResizeObserver')) anota('programa', limpia(e.message), null) })
  addEventListener('unhandledrejection', (e) => anotaError(e.reason))
}
