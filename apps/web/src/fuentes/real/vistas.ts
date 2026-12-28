/**
 * Cómo suben las capas de las vistas: copia en el aparato con su dueño, envío con versión y, si otro aparato cambió antes,
 * las dos juntas (`funde`). Sin React: lo usa `datos/vistas.ts` y lo prueba `pruebas/vistas.test.ts`.
 */
import type { Api } from '@electsun/contratos'
import { deBloques, dePrimero, funde, papelDe, sumaAntes, type Cambios, type Vista } from '@electsun/vistas'
import { escribe, lee, local, marca, recupera, suya, de as duenoDe } from '../../ui/copiaOrden.ts'
import { mirando } from '../../ui/mirar.ts'
import { corteDe, ErrorDatos } from './fuente.ts'
import { caduca, mandar, quien, retocar, sesionDe } from './tienda.ts'

interface Copia { base: Cambios; mio: Cambios; v: number; /** Aún no ha llegado al servidor. */ p: boolean }
const prefijo = (yo: string) => `vista:${yo}:`
export const clave = (yo: string, vista: Vista, sistema: string | null) => `${prefijo(yo)}${vista}:${sistema ?? 'todos'}`
const oyen = new Set<() => void>()
export const oye = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
export const copiaDe = (k: string): Copia | null => { try { return JSON.parse(lee(k) ?? 'null') as Copia | null } catch { return null } }
const pon = (k: string, c: Copia) => { escribe(k, JSON.stringify(c)); oyen.forEach((f) => f()) }
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Si sigue dentro la misma persona que hizo la petición. Al volver la respuesta puede haber entrado otra en este aparato. */
export const mismaSesion = () => { const mia = sesionDe(); return () => mia === sesionDe() }

const yendo = new Set<string>(), esperar = new Map<string, number>(), rechazos = new Map<string, string>()
/** Lo que hay en la cuenta de esa capa. */
const enCuenta = async (vista: Vista, sistema: string | null) => (sistema ? (await mandar('vistaSistema', { id: `${sistema}/${vista}` })).mio! : (await mandar('miVista', { id: vista })).todos)
export function envia(yo: string, vista: Vista, sistema: string | null, intento = 0): void {
  const k = clave(yo, vista, sistema), c = copiaDe(k)
  if (quien.yo?.id !== yo || mirando || !c?.p || yendo.has(k) || Date.now() < (esperar.get(k) ?? 0)) return
  const entrada = { cambios: c.mio, version: c.v }, sigue = mismaSesion(); yendo.add(k)
  const va = sistema ? mandar('guardarMiVistaSistema', { id: `${sistema}/${vista}`, entrada }) : mandar('guardarMiVista', { id: vista, entrada })
  va.then((r) => {
    yendo.delete(k); const ahora = copiaDe(k); if (!ahora) return
    // Mientras iba se cambió otra vez: lo de ahora parte de lo que acaba de llegar.
    if (!igual(ahora.mio, c.mio)) { pon(k, { ...ahora, base: r.cambios, v: r.version, p: true }); return envia(yo, vista, sistema) }
    // La copia es de quien lo mandó y se puede apuntar; lo que hay en pantalla ya puede ser de otra persona.
    pon(k, { base: r.cambios, mio: r.cambios, v: r.version, p: false })
    if (!sigue()) return
    if (sistema) retocar('vistaSistema', { id: `${sistema}/${vista}` }, (v) => ({ ...v, mio: r }))
    else { retocar('miVista', { id: vista }, (v) => ({ ...v, todos: r })); caduca('vistaSistema') }
  }, async (e: unknown) => {
    const x = e instanceof ErrorDatos ? e : null
    /** Se manda lo que haya ahora. Si dentro hay otra persona no sale nada: queda pendiente para cuando vuelva la dueña. */
    const otraVez = (n = 0) => { yendo.delete(k); envia(yo, vista, sistema, n) }
    /** Lo de ahora ya no es lo que se mandó: se cambió después. */
    const corregido = () => !igual(copiaDe(k)?.mio, c.mio)
    // Con otra persona dentro, preguntar «qué hay en la cuenta» traería lo suyo.
    if (!sigue()) return otraVez()
    try {
      if (x?.codigo === 'version_vieja' && intento < 3) {
        const hay = await enCuenta(vista, sistema), ahora = copiaDe(k)!
        if (!sigue()) return otraVez()
        pon(k, { base: hay.cambios, mio: funde(ahora.base, ahora.mio, hay.cambios), v: hay.version, p: true })
        return otraVez(intento + 1)
      }
      // Un «no» a esto en concreto (no una caída ni la sesión): no se insiste, y vuelve a mandar la cuenta.
      if (x && !corteDe(x) && x.estado >= 400 && x.estado < 500 && ![401, 409, 429].includes(x.estado)) {
        // El «no» era a lo de antes: lo corregido mientras tanto se manda, no se borra.
        if (corregido()) return otraVez()
        const hay = await enCuenta(vista, sistema)
        if (!sigue() || corregido()) return otraVez()
        rechazos.set(k, x.message); pon(k, { base: hay.cambios, mio: hay.cambios, v: hay.version, p: false })
        yendo.delete(k); return
      }
    } catch { /* se prueba más tarde */ }
    yendo.delete(k); esperar.set(k, Date.now() + 30_000)
  })
}
export function guardaCapa(yo: string, vista: Vista, sistema: string | null, cambios: Cambios, hay: Api.CapaGuardada | undefined) {
  const k = clave(yo, vista, sistema), c = copiaDe(k)
  // Sobre qué se hizo el cambio: lo pendiente de antes o, si todo había subido, lo último que se vio de la cuenta.
  const sobre = c?.p ? c : hay && (!c || hay.version >= c.v) ? { base: hay.cambios, v: hay.version } : c
  rechazos.delete(k); pon(k, { base: sobre?.base ?? {}, mio: cambios, v: sobre?.v ?? 0, p: true }); esperar.delete(k); envia(yo, vista, sistema)
}
/** Todo lo de esta persona que quedó sin subir, sea de la vista que sea. */
export function subePendientes(yo: string) {
  let claves: string[] = []
  try { claves = Object.keys(localStorage) } catch { return }
  for (const k of claves) if (k.startsWith(prefijo(yo)) && copiaDe(k)?.p) {
    const [vista, sistema] = k.slice(prefijo(yo).length).split(':') as [Vista, string]
    envia(yo, vista, sistema === 'todos' ? null : sistema)
  }
}

/** Lo que antes solo estaba en este aparato para esa vista, si aún no lo ha subido nadie. */
export function deAqui(vista: Vista): { donde: string; antes: Cambios } | null {
  const papel = papelDe(vista), donde = vista === `inicio-${papel}` ? `bloques-${papel}` : vista === `sistema-${papel}` ? `primero-${papel}` : null
  if (!donde || lee(`${donde}-subido`)) return null
  let g: unknown = null
  try { g = JSON.parse(lee(donde) ?? 'null') } catch { return null }
  const antes = donde.startsWith('bloques') ? deBloques(papel, g) : dePrimero(g)
  return Object.keys(antes).length ? { donde, antes } : null
}
/** El inicio de la computadora que la pantalla de antes dejó sin subir. */
export function subeInicio(yo: string, papel: string) {
  recupera(papel, yo)
  if (!duenoDe(papel)?.p || !suya(papel, yo) || yendo.has(`inicio-${papel}`)) return
  const crudo = lee(local(papel)); let orden: { id: string; t: number }[] | null = null
  try { orden = JSON.parse(crudo ?? 'null') as typeof orden } catch { return }
  const sigue = mismaSesion(); yendo.add(`inicio-${papel}`)
  mandar('guardarPreferencia', { id: `inicio-${papel}`, entrada: { orden } }).then(() => {
    yendo.delete(`inicio-${papel}`); if (!sigue()) return
    if (lee(local(papel)) === crudo) escribe(marca(papel), JSON.stringify({ u: yo, p: false }))
    caduca('miVista'); caduca('vistaSistema')
  }, () => { yendo.delete(`inicio-${papel}`) })
}

/** De lo que acaba de llegar de la cuenta se deja copia, para verlo sin señal. */
export function recuerda(k: string, hay: Api.CapaGuardada) {
  const c = copiaDe(k)
  if (c?.p) return
  const nueva = { base: hay.cambios, mio: hay.cambios, v: hay.version, p: false }
  // De lo que nadie ha tocado no se guarda copia: la oficina mira cientos de sistemas.
  if (!igual(c, nueva) && (c ? hay.version >= c.v : hay.version > 0 || Object.keys(hay.cambios).length > 0)) pon(k, nueva)
}
/** Lo de la copia manda mientras no haya subido o sea más nuevo que lo que llegó. */
export function capaDe(k: string, hay: Api.CapaGuardada | null | undefined): Cambios {
  const c = k ? copiaDe(k) : null
  return c && (c.p || !hay || c.v > hay.version) ? c.mio : hay?.cambios ?? {}
}
export const rechazoDe = (k: string) => rechazos.get(k) ?? null
/** Volvió la señal: no se espera más para volver a probar. */
export const sinEsperar = () => esperar.clear()
globalThis.addEventListener?.('online', () => { sinEsperar(); const yo = quien.yo?.id; if (yo) subePendientes(yo) })
