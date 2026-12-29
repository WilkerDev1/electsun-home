/**
 * Lo que se sabe del servidor, en memoria, y cuándo hay algo nuevo que pintar.
 *
 * - Se pide solo lo que una pantalla lee: `leer()` da lo que hay y, si falta o caducó, lo pide. Nunca espera.
 * - Todo lo que llega se junta en una publicación. En cada una se rehacen los enlaces vivos de `src/datos/` y `hora.h` crece.
 * - La hora es la del servidor. Sin conexión se queda en la del último contacto: lo que se ve es de entonces.
 */
import type { Api, NombreApi as NombreRuta, Salida } from '@electsun/contratos'
import { local, ZONA } from './adaptar/tiempo.ts'
import { claseDeFallo } from './cola.ts'
import { COPIA_DATO, guardarCopia, leerCopiaFechada } from './copias.ts'
import { esperaDe, type Corte } from '../../ui/reintento.ts'
import { corteDe, ErrorDatos, type Fuente, type Peticion } from './fuente.ts'

interface Casilla { v?: unknown; /** Cuándo llegó. 0: nunca, o hay que repetirla. */ en: number; /** De cuándo es lo que se tiene, con la hora del servidor. */ de?: number; va: boolean; error: ErrorDatos | null; intentos: number; /** No se repite antes de esto. */ espera: number; vista: number; /** Sube cada vez que se cambia desde aquí: lo que se pidió antes de eso ya no vale. */ sello?: number }
/** El momento que se está pintando. `ms`: hora universal. `h` y `dia`: los de la zona del sistema. */
export const hora = { ms: 0, h: 0, dia: 0, zona: ZONA, lat: 18.48, lon: -69.93, version: 0 }
/** Hace cuánto que no se habla con el servidor. Nulo: hay conexión. `porque`: quién falla, mientras no la haya. */
export const red: { sinDesde: number | null; porque: Corte; /** Se vuelve tras un rato fuera y aún no contestó nadie: de cuándo es lo que se ve. */ vuelve: number | null } = { sinDesde: null, porque: 'internet', vuelve: null }
export const vivas = new Map<string, Api.Lectura>()
/** Quién está dentro: lo que no puede pedir no se pide. */
export const quien: { yo: Api.Usuario | null } = { yo: null }
export const deCampo = () => quien.yo !== null && quien.yo.rol !== 'cliente'

const casillas = new Map<string, Casilla>(), oyentes = new Set<() => void>(), rehacer: (() => void)[] = []
/** Cuánto se aparta el reloj del aparato del del servidor. Se recuerda: abierta sin señal, una visita sigue con la misma hora con la que empezó. */
const RELOJ = 'electsun.reloj', recordado = () => { try { return Number(localStorage.getItem(RELOJ)) || 0 } catch { return 0 } }
let fuente: Fuente | null = null, desvio = recordado(), contacto = 0, enCurso = 0, avisado: ReturnType<typeof setTimeout> | null = null, latido: ReturnType<typeof setInterval> | null = null, dejar: (() => void) | null = null, seguido: string | null = null
const enFila: (() => void)[] = [], A_LA_VEZ = 4
/** Lo que se guarda para verlo sin señal. Las curvas largas se vuelven a pedir. */
const CON_COPIA = new Set<NombreRuta>(['listaCotizacionesTodas', 'listaFacturas', 'listaSolicitudes', 'listaClientes', 'listaVisitas', 'listaAlertas', 'listaEquipos', 'solicitudes', 'fichaCliente', 'sistema', 'semana', 'tecnicos', 'rendimientoFlota', 'flota', 'fichaSistema', 'instalacion', 'historia', 'historial', 'alertas', 'eventos', 'diasEventos', 'pronostico', 'miAgenda', 'visita', 'campoVisita', 'catalogo', 'rendimiento', 'ahorro', 'calle', 'calor', 'relojCasa', 'clima', 'bateria', 'visitas', 'proximaVisita', 'cotizaciones', 'facturas', 'documentos', 'miVista', 'vistaSistema', 'plantillasVista', 'funciones', 'ajustesAvisos'])

export const oir = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }
/** `f` corre en cada publicación, en el orden en que se apuntó, antes de que se repinte nada. */
export const alPublicar = (f: () => void) => { rehacer.push(f); f() }
export const enLinea = () => red.sinDesde === null

function ponHora() {
  const ms = red.sinDesde ?? red.vuelve ?? Date.now() + desvio
  // Nunca se repite ni va hacia atrás: con eso se rehace lo que depende de la hora.
  hora.ms = Math.max(ms, hora.ms + 1); hora.version++; Object.assign(hora, local(hora.ms, hora.zona))
}
export function publicar() { if (avisado) clearTimeout(avisado); avisado = null; ponHora(); for (const f of rehacer) f(); oyentes.forEach((f) => f()) }
/** Junta lo que llega casi a la vez en un solo repintado. */
const pronto = () => { avisado ??= setTimeout(publicar, 40) }

/** Hay respuesta del servidor. `suya`: la hora que dice, para no fiarse de la del teléfono. */
function hayContacto(suya?: string) {
  contacto = Date.now()
  if (suya) { const d = Date.parse(suya) - contacto; desvio = Math.abs(d) < 5000 ? 0 : d; if (Math.abs(desvio - recordado()) > 2000) try { if (desvio) localStorage.setItem(RELOJ, String(desvio)); else localStorage.removeItem(RELOJ) } catch { /* sin sitio: queda en memoria */ } }
  abre(); caidas = 0; if (red.vuelve !== null) { red.vuelve = null; pronto() }
  // Al volver puede ser otro el que atiende: se pregunta de nuevo si es el de respaldo.
  if (red.sinDesde !== null) { red.sinDesde = null; for (const [k, c] of casillas) { c.espera = 0; if (k.startsWith('soporte|')) c.en = 0 } pronto() }
}
/**
 * Con el servidor caído no se le insiste desde cada casilla: se espera cada vez más y, al cumplirse, sale una tanda de unas pocas.
 * Lo que se quiera leer mientras tanto se queda sin pedir y dice por qué.
 */
let caidas = 0, cerradoHasta = 0, puerta: ReturnType<typeof setTimeout> | null = null, ultimo: ErrorDatos | null = null
const cerrado = () => Date.now() < cerradoHasta
function abre() { cerradoHasta = 0; if (puerta) clearTimeout(puerta); puerta = null }
function cierra(e: ErrorDatos) {
  ultimo = e; if (cerrado()) return
  abre(); const ms = esperaDe(++caidas); cerradoHasta = Date.now() + ms
  puerta = setTimeout(() => { puerta = null; if (typeof document === 'undefined' || !document.hidden) publicar() }, ms + 5)
}
/** Al abrir sin señal, lo que se ve es de la última copia y la hora también. */
function sinContacto(porque: Corte = 'internet') { if (red.sinDesde !== null && red.porque === porque) return; red.porque = porque; red.vuelve = null; red.sinDesde ??= contacto ? contacto + desvio : Date.now() + desvio; pronto() }

const claveDe = <N extends NombreRuta>(n: N, p: Peticion<N>) => `${n}|${p.id ?? ''}|${p.consulta ? JSON.stringify(p.consulta) : ''}`
/** Lo último que se sabe. Si falta o tiene más de `caduca` ms, además lo pide. */
export function leer<N extends NombreRuta>(n: N, p: Peticion<N> = {}, caduca = 60_000): Salida<N> | undefined {
  const k = claveDe(n, p); let c = casillas.get(k)
  if (!c) { casillas.set(k, c = { en: 0, va: false, error: null, intentos: 0, espera: 0, vista: 0 }); if (CON_COPIA.has(n)) void deCopia(k, c) }
  c.vista = Date.now()
  if (fuente && !c.va && c.vista - c.en >= caduca && c.vista >= c.espera) if (cerrado()) { if (c.v === undefined && !c.error) { c.error = ultimo; pronto() } } else { c.va = true; queueMicrotask(() => turno(() => pide(n, p, k, c!))) }
  return c.v as Salida<N> | undefined
}
/** Lo que ya está, sin pedir nada. Quien lo mira lo mantiene en memoria. */
export function visto<N extends NombreRuta>(n: N, p: Peticion<N>): Salida<N> | undefined { const c = casillas.get(claveDe(n, p)); if (c) c.vista = Date.now(); return c?.v as Salida<N> | undefined }
/** Por qué no está, si se pidió y falló. */
export const falloDe = <N extends NombreRuta>(n: N, p: Peticion<N> = {}) => casillas.get(claveDe(n, p))?.error ?? null
/** Cuánto hace como mucho que se leyó algo para contar como que se está mirando. La app repinta cada 15 s. */
const MIRADO = 35_000
/**
 * Lo que se está mirando y no se pudo pedir. `vacio`: hay algo sin nada que enseñar y ninguna otra petición por llegar.
 * `caido`: algo no se pudo pedir por culpa del servidor. `viejo`: de cuándo es lo más antiguo que se enseña porque no se pudo volver a pedir.
 */
export type Vacio = 'senal' | 'servidor' | 'fallo'
const PEOR = { internet: 'senal', servidor: 'servidor', fallo: 'fallo' } as const, ORDEN: Record<Vacio, number> = { fallo: 0, servidor: 1, senal: 2 }
export function fallos(): { vacio: Vacio | null; caido: boolean; viejo: number | null } {
  const hace = Date.now() - MIRADO; let vacio: Vacio | null = null, viene = false, caido = false, viejo: number | null = null
  for (const c of casillas.values()) {
    if (c.vista < hace) continue
    const e = c.error
    if (c.v === undefined && c.va && !e) viene = true
    if (!e || e.estado === 401) continue
    const suyo = e.estado >= 500 || e.estado === 429
    caido ||= suyo
    if (c.v === undefined) { const q = PEOR[corteDe(e) ?? 'fallo']; if (!vacio || ORDEN[q] > ORDEN[vacio]) vacio = q }
    else if (suyo && c.de !== undefined) viejo = Math.min(viejo ?? c.de, c.de)
  }
  return { vacio: viene ? null : vacio, caido, viejo }
}
/** «Reintentar»: lo que falló se pide ya, y mientras va se vuelve a ver que carga. */
export function reintentar() { abre(); for (const c of casillas.values()) if (c.error) { c.error = null; c.intentos = 0; c.en = 0; c.espera = 0 } publicar() }
/** Que se vuelva a pedir la próxima vez que alguien lo lea; lo que había se sigue viendo. */
/** Lo que se ve en el Historial sale de tres peticiones: cambia una, cambian las tres. */
export function caduca(n: NombreRuta, id?: string) { if (n === 'historial') { caduca('eventos', id); caduca('diasEventos', id) } for (const [k, c] of casillas) if (k.startsWith(`${n}|${id ?? ''}`)) { c.en = 0; c.espera = 0 } pronto() }

const turno = (f: () => Promise<void>) => { const va = () => { enCurso++; void f().finally(() => { enCurso--; enFila.shift()?.() }) }; enCurso < A_LA_VEZ ? va() : enFila.push(va) }
async function pide<N extends NombreRuta>(n: N, p: Peticion<N>, k: string, c: Casilla) {
  const con = fuente, sello = c.sello, sale = Date.now(); if (!con) { c.va = false; return }
  // Esperaba su turno detrás de otra que ya vio el servidor caído.
  if (cerrado()) { c.va = false; if (c.v === undefined && !c.error) { c.error = ultimo; pronto() } return }
  try {
    const v = await con.pedir(n, p); if (con !== fuente) return
    // Mientras venía se cambió aquí: esto es de antes. Se vuelve a pedir.
    if (c.sello !== sello) { c.en = 0; hayContacto(); return }
    c.v = v; c.en = Date.now(); c.error = null; c.intentos = 0; hayContacto(n === 'flota' ? (v as Api.Flota).ts : undefined); c.de = ahoraMs()
    if (CON_COPIA.has(n)) void guardarCopia(COPIA_DATO + k, v)
  } catch (e) {
    if (con !== fuente) return
    // Una respuesta que no cuadra con el contrato es un fallo nuestro: se ve en la consola y se queda como ausente.
    const x = e instanceof ErrorDatos ? e : new ErrorDatos(500, 'respuesta', 'El servidor contestó algo que no se entiende.')
    if (x !== e) console.error(k, e)
    c.error = x; c.intentos++; c.espera = Date.now() + (claseDeFallo(x) === 'red' ? Math.min(60_000, 3000 * 2 ** (c.intentos - 1)) : 60_000)
    const corte = corteDe(x)
    if (corte === 'internet') sinContacto()
    // Si mientras tanto otra sí llegó, el servidor está: es esa petición la que no sale.
    else if (corte === 'servidor') { if (contacto <= sale) { cierra(x); c.espera = 0; sinContacto('servidor') } }
    else hayContacto()
  } finally { c.va = false; if (con === fuente) pronto() }
}
async function deCopia(k: string, c: Casilla) { const g = await leerCopiaFechada(COPIA_DATO + k); if (g && c.v === undefined) { c.v = g.dato; c.de = g.guardada + desvio; if (red.sinDesde !== null && !contacto) red.sinDesde = Math.min(red.sinDesde, g.guardada + desvio); pronto() } }

/** Escucha en vivo un sistema, y solo uno: el que está abierto. */
export function seguir(id: string | null) {
  if (id === seguido) return
  seguido = id; dejar?.(); dejar = null
  if (!id || !fuente) return
  dejar = fuente.escuchar(id, (a) => {
    hayContacto()
    // Encendieron o apagaron una función: se sabe al momento.
    if (a.event === 'funciones') recibir('funciones', {}, a.data)
    else if (a.event === 'lectura') { vivas.set(id, a.data); pronto() } else if (a.event === 'situacion') caduca('flota')
    else { caduca('fichaSistema', id); caduca('flota'); if (a.event === 'alerta') { caduca('alertas', id); caduca('fichaAlerta', id) } }
  })
}
/** Repite lo que se está viendo, por ejemplo al tirar de la pantalla. */
export function refrescar() { abre(); const hace = Date.now() - 90_000; for (const c of casillas.values()) if (c.vista > hace) { c.en = 0; c.espera = 0 } publicar() }

const CADA = 15_000, alCortar = () => sinContacto()
/** Lo que nadie ha pedido en esto se suelta. */
const OLVIDO = 600_000
/** Más que esto entre dos latidos: la app estuvo oculta o el aparato, dormido. */
const FUERA = 60_000
let latio = 0, volvio = 0
/**
 * Con la app oculta nadie pide nada, y no por eso deja de estar en pantalla: el olvido se cuenta desde que se volvió. Si no, al volver tras un rato
 * se borraba lo que se estaba viendo y todo se montaba de cero. Se ve lo de antes, con su hora, hasta que conteste el servidor.
 */
const late = () => {
  if (document.hidden) return
  const ya = Date.now(); if (ya - latio > FUERA) { volvio = ya; if (contacto && ya - contacto > FUERA && red.sinDesde === null) red.vuelve = contacto + desvio }
  // Un latido después sin nada pedido: no había nada que poner al día.
  else if (red.vuelve !== null && ![...casillas.values()].some((c) => c.va)) red.vuelve = null
  latio = ya; for (const [k, c] of casillas) if (!c.va && c.vista && ya - Math.max(c.vista, volvio) > OLVIDO) casillas.delete(k)
  publicar()
}
export function arrancar(f: Fuente, yo: Api.Usuario | null = null) {
  parar(); fuente = f; quien.yo = yo; latio = Date.now(); publicar()
  if (typeof document === 'undefined') return
  latido = setInterval(late, CADA); document.addEventListener('visibilitychange', late); addEventListener('online', refrescar); addEventListener('offline', alCortar)
}
/** Cambia cada vez que alguien sale: lo que espera turno para mandarse mira si sigue siendo de quien está dentro. */
let sesiones = 0; export const sesionDe = () => sesiones
/** Al salir: nada de quien estaba dentro se queda en memoria. */
export function parar() {
  sesiones++
  if (latido) { clearInterval(latido); latido = null; document.removeEventListener('visibilitychange', late); removeEventListener('online', refrescar); removeEventListener('offline', alCortar) }
  dejar?.(); dejar = null; seguido = null; fuente = null; quien.yo = null; casillas.clear(); vivas.clear(); enFila.length = 0; red.sinDesde = null; red.vuelve = null; red.porque = 'internet'; abre(); caidas = 0; ultimo = null; contacto = 0; desvio = recordado()
}
/** Para las pruebas: deja una respuesta como si acabara de llegar, y la hora donde se diga. */
export function poner<N extends NombreRuta>(n: N, p: Peticion<N>, v: Salida<N>) { casillas.set(claveDe(n, p), { v, en: Date.now(), va: false, error: null, intentos: 0, espera: 0, vista: 0 }) }
export function ponerAhora(ms: number) { desvio = ms - Date.now(); hora.ms = 0; publicar() }
ponHora()
/** Lo que se cambia desde una pantalla: se ve ya, se manda y, si no entra, se devuelve como estaba. */
export function cambiar<N extends NombreRuta>(n: N, p: Peticion<N>, f: (v: Salida<N>) => Salida<N>) { const c = casillas.get(claveDe(n, p)); if (!c || c.v === undefined) return () => {}; const antes = c.v; c.v = f(antes as Salida<N>); publicar(); return () => { c.v = antes; publicar() } }
/** Lo que contestó el servidor a algo que se mandó: ya es lo último, y también queda guardado para verlo sin señal. */
export function recibir<N extends NombreRuta>(n: N, p: Peticion<N>, v: Salida<N>) {
  const k = claveDe(n, p), c = casillas.get(k) ?? { va: false, vista: Date.now() } as Casilla; casillas.set(k, Object.assign(c, { v, en: Date.now(), de: ahoraMs(), error: null, intentos: 0, espera: 0, sello: (c.sello ?? 0) + 1 }))
  if (CON_COPIA.has(n)) void guardarCopia(COPIA_DATO + k, v); pronto()
}
/** Pone al día lo que se sabe con algo que ya entró en el servidor. Falso: no se tenía. */
export function retocar<N extends NombreRuta>(n: N, p: Peticion<N>, f: (v: Salida<N>) => Salida<N>): boolean { const c = casillas.get(claveDe(n, p)); if (c?.v === undefined) return false; recibir(n, p, f(c.v as Salida<N>)); return true }
/** Deja en el aparato lo que se cambió aquí y el servidor ya aceptó. Sin esto, al volver a abrir saldría un momento lo de antes. */
export function copiar<N extends NombreRuta>(n: N, p: Peticion<N> = {}) { const k = claveDe(n, p), v = casillas.get(k)?.v; if (v !== undefined && CON_COPIA.has(n)) void guardarCopia(COPIA_DATO + k, v) }
/** La hora de verdad, también sin señal: lo que alguien hace ahora pasa ahora, aunque lo que se ve sea de antes. */
export const ahoraMs = () => Date.now() + desvio
/** Lo que no va en JSON, como subir un documento: con la sesión de quien está dentro. */
export async function conFuente<T>(f: (fuente: Fuente) => Promise<T>): Promise<T> { if (!fuente) throw new ErrorDatos(401, 'sin_sesion', 'Hay que entrar.'); const v = await f(fuente); hayContacto(); return v }
export async function mandar<N extends NombreRuta>(n: N, p: Peticion<N>): Promise<Salida<N>> { if (!fuente) throw new ErrorDatos(401, 'sin_sesion', 'Hay que entrar.'); const v = await fuente.pedir(n, p); hayContacto(); return v }
