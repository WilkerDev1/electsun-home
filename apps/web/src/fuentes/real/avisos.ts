/**
 * Lo elegido en Avisos, camino del servidor. Cada cambio se apunta en el aparato con su dueño y sale en orden; sin señal espera y se
 * sigue viendo. Dos cambios de lo mismo que aún no han salido van en uno. Sin React: lo usa `datos/avisos.ts`.
 */
import type { Api } from '@electsun/contratos'
import { escribe, lee } from '../../ui/copiaOrden.ts'
import { deLoMismo, junta, type Cambio } from '../../ui/avisos.ts'
import { mirando } from '../../ui/mirar.ts'
import { corteDe, ErrorDatos } from './fuente.ts'
import { caduca, mandar, quien, recibir, retocar, sesionDe } from './tienda.ts'

type Grupo = Extract<Cambio, { que: 'grupo' }>
/** `salio`: con lo que se intentó crear un grupo, por si llegó y lo que se perdió fue la respuesta. */
type Puesto = Cambio & { salio?: Grupo['d'] }
const clave = (yo: string) => `avisos:${yo}`
const oyen = new Set<() => void>()
export const oye = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
/** Los grupos nuevos, con el nombre que les dio el servidor. */
const llamado = new Map<string, string>()
export const idDe = (id: string) => llamado.get(id) ?? id

let guardado: { k: string; t: string | null; L: Puesto[] } = { k: '', t: null, L: [] }
export function cola(): Puesto[] {
  const k = clave(quien.yo?.id ?? ''), t = lee(k)
  if (guardado.k !== k || guardado.t !== t) { let L: Puesto[] = []; try { L = JSON.parse(t ?? '[]') as Puesto[] } catch { /* ilegible: como si no hubiera */ } guardado = { k, t, L } }
  return guardado.L
}
const pon = (yo: string, L: Puesto[]) => { escribe(clave(yo), L.length ? JSON.stringify(L) : null); oyen.forEach((f) => f()) }

/** El que está saliendo ya no se toca: lo que venga detrás es otro cambio. */
let yendo = false, espera = 0, alDecir: (t: string) => void = () => {}
/** Por qué no entró algo que el servidor no acepta. */
export const alRechazar = (f: (t: string) => void) => { alDecir = f }

export function encola(c: Cambio) {
  const yo = quien.yo?.id; if (!yo || mirando) return
  // Un grupo que ya se intentó crear puede estar en el servidor: borrarlo es otro paso, no olvidarlo.
  const L = [...cola()], i = L.findLastIndex((q, k) => !(yendo && k === 0) && deLoMismo(q, c) && !(q.salio && c.que === 'grupo' && !c.d))
  if (i < 0) L.push(c); else { const x = junta(L[i]!, c); if (x) L[i] = x; else L.splice(i, 1) }
  pon(yo, L); espera = 0; void sube()
}

const mismos = (a: string[], b: string[]) => a.length === b.length && new Set([...a, ...b]).size === a.length
const igual = (a: Api.CriterioGrupo | Api.GrupoAvisos['criterio'], b: Api.CriterioGrupo) => (a.de === 'lista' && b.de === 'lista' ? mismos(a.sistemas, b.sistemas) : a.de === 'filtro' && b.de === 'filtro' && a.tipo === b.tipo && a.provincia === b.provincia && a.tecnicoId === b.tecnicoId)
/** Si nadie contesta en esto, se prueba otra vez: lo de detrás está esperando. */
const plazo = () => AbortSignal.timeout(20_000)

/** Falso: se fue quien lo pidió antes de mandarlo, así que sigue pendiente. */
async function manda(c: Puesto): Promise<boolean> {
  const seguro = c.seguro ? { seguro: true } : {}, sesion = sesionDe(), sigue = () => sesion === sesionDe()
  if (c.que === 'sistema') {
    const v = await mandar('guardarAvisosDeSistema', { id: c.id, entrada: { ...c.d, ...seguro }, senal: plazo() }); if (!sigue()) return true
    recibir('avisosDeSistema', { id: c.id }, v)
    // Hasta que se vuelva a pedir, la lista ya dice lo de ahora.
    retocar('ajustesAvisos', {}, (A) => alDia(A, c)); caduca('ajustesAvisos'); return true
  }
  let A: Api.AjustesAvisos
  if (c.que === 'general') A = await mandar('guardarAvisosGeneral', { entrada: { ...c.d, ...seguro }, senal: plazo() })
  else if (!c.d) A = await mandar('borrarGrupoAvisos', { id: c.id, senal: plazo() })
  else if (!c.nuevo) A = await mandar('guardarGrupoAvisos', { id: c.id, entrada: { ...c.d, ...seguro }, senal: plazo() })
  else {
    const antes = await mandar('ajustesAvisos', {}), salio = c.salio, ya = salio && antes.grupos.find((g) => g.nombre === salio.nombre && igual(g.criterio, salio.criterio))
    if (!sigue()) return false
    A = ya ? await mandar('guardarGrupoAvisos', { id: ya.id, entrada: { ...c.d, ...seguro }, senal: plazo() }) : await mandar('crearGrupoAvisos', { entrada: { ...c.d, ...seguro }, senal: plazo() })
    const suyo = ya?.id ?? A.grupos.find((g) => !antes.grupos.some((q) => q.id === g.id))?.id
    if (suyo) llamado.set(c.id, suyo)
  }
  if (!sigue()) return true
  recibir('ajustesAvisos', {}, A); caduca('avisosDeSistema'); return true
}
let alDia: (A: Api.AjustesAvisos, c: Cambio) => Api.AjustesAvisos = (A) => A
/** Cómo queda la lista con un cambio encima: lo sabe quien conoce los sistemas. */
export const conCuenta = (f: typeof alDia) => { alDia = f }

export async function sube(): Promise<void> {
  const yo = quien.yo?.id; if (!yo || mirando || yendo || Date.now() < espera) return
  const c = cola()[0]; if (!c) return
  yendo = true
  /** Lo de esa persona, aunque mientras tanto haya entrado otra. */
  const suyos = (f: (L: Puesto[]) => Puesto[]) => { let L: Puesto[] = []; try { L = JSON.parse(lee(clave(yo)) ?? '[]') as Puesto[] } catch { /* nada */ } pon(yo, f(L)) }
  try {
    // Lo que esperaba detrás de un grupo nuevo ya es de un grupo que existe.
    if (await manda(c)) suyos((L) => L.slice(1).map((q) => (q.que === 'grupo' && c.que === 'grupo' && q.id === c.id ? { ...q, id: idDe(q.id), nuevo: undefined } : q)))
  } catch (e) {
    const x = e instanceof ErrorDatos ? e : null
    if (!x || corteDe(x) || x.estado >= 500 || x.estado === 401 || x.estado === 429) {
      espera = Date.now() + 12_000
      if (c.que === 'grupo' && c.nuevo) suyos((L) => L.map((q, i) => (i ? q : { ...q, salio: c.d })))
      return
    }
    suyos((L) => L.slice(1)); caduca('ajustesAvisos'); caduca('avisosDeSistema')
    if (quien.yo?.id === yo) alDecir(x.message)
  } finally { yendo = false; oyen.forEach((f) => f()) }
  void sube()
}
/** Queda algo de quien está dentro y el último intento no llegó. */
export const parado = () => cola().length > 0 && espera > 0
globalThis.addEventListener?.('online', () => { espera = 0; void sube() })
