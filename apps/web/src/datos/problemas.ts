/** «Algo va mal»: contarlo, con o sin señal, y lo que la oficina lee y marca. */
import type { Api } from '@electsun/contratos'
import { conHora, deTs } from '../fuentes/real/adaptar/tiempo.ts'
import { almacen } from '../fuentes/real/almacen.ts'
import { avisos } from '../fuentes/real/entrada.ts'
import { ErrorDatos } from '../fuentes/real/fuente.ts'
import { ahoraMs, caduca, falloDe, hora, leer, mandar, quien, red, retocar } from '../fuentes/real/tienda.ts'
import { uuid } from '../fuentes/real/uuid.ts'
import { ultimosErrores } from '../ui/errores.ts'
import { VERSION } from '../ui/version.ts'

export const HAY_PROBLEMAS = true

// ── Contar ──
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
/** Lo que va solo: la pantalla, sin lo que va detrás de `?` ni de `#`, el sistema o la visita si son de una, y el aparato. */
function loQueVaSolo() {
  const [, a, de] = location.pathname.split('/'), id = de && ID.test(de) ? de : null
  return {
    pantalla: location.pathname.slice(0, 200), sistemaId: a === 'sistemas' || a === 'taller' ? id : null, visitaId: a === 'visita' ? id : null,
    cuando: new Date(ahoraMs()).toISOString(),
    aparato: { agente: navigator.userAgent.slice(0, 300), ancho: Math.round(innerWidth), alto: Math.round(innerHeight), tema: document.documentElement.dataset.tema === 'noche' ? 'noche' as const : 'dia' as const, conSenal: navigator.onLine !== false && red.sinDesde === null, version: VERSION.slice(0, 40) },
    errores: ultimosErrores(),
  }
}
/** `enviado`: ya está en el servidor. `guardado`: queda en el aparato y sale solo. `memoria`: el aparato está lleno; sale solo mientras no se cierre la app. */
export type Contado = 'enviado' | 'guardado' | 'memoria' | { mal: string }
/** Cuánto se espera a que salga antes de dejarlo para después. */
const ESPERA = 4000
export async function contar(texto: string, foto: Blob | null): Promise<Contado> {
  const cola = avisos.cola, id = uuid(), f = foto ? { clienteId: uuid(), uri: URL.createObjectURL(foto) } : undefined
  try {
    const solo = loQueVaSolo()
    if (f) await almacen.guardar(f.clienteId, f.uri).catch(() => cola.fotoSinDisco(f.clienteId))
    await cola.agregar({ tipo: 'problema', visitaId: id, datos: { clienteId: id, texto: texto.trim().slice(0, 2000), ...solo }, ...(f && { foto: f }) })
  } catch (e) { return { mal: e instanceof Error ? e.message : 'No se pudo guardar.' } }
  const falta = () => cola.estado().pendientes.some((p) => p.visitaId === id)
  if (red.sinDesde === null && navigator.onLine !== false && falta()) await new Promise<void>((ok) => {
    // Vale lo que pase con este intento: que la vez anterior no hubiera señal no dice nada.
    let intento = cola.estado().enviando
    const fin = () => { clearTimeout(t); dejar(); ok() }, t = setTimeout(fin, ESPERA)
    const dejar = cola.escuchar(() => { const e = cola.estado(); intento ||= e.enviando; if (!falta() || e.vencida || (intento && !e.enviando && e.sinInternet)) fin() })
  })
  const mal = cola.estado().rechazos.find((r) => r.que.visitaId === id)
  // Aún está en la hoja, con su texto: no se guarda dos veces.
  if (mal) { await cola.olvidarRechazo(mal); if (f) await almacen.borrar(f.clienteId); return { mal: mal.motivo } }
  return !falta() ? 'enviado' : cola.estado().sinDisco ? 'memoria' : 'guardado'
}
export const oyeContados = (f: () => void) => avisos.cola.escuchar(f)
/** Lo de quien está dentro que aún no salió, y lo que el servidor no quiso. */
export const porContar = () => { const e = avisos.cola.estado(); return `${e.pendientes.length}|${e.rechazos[0]?.motivo ?? ''}` }
export const reintentaContar = () => void avisos.cola.reintentar(avisos.cola.estado().rechazos)
/** De quién es el borrador que queda en la hoja. */
export const quienCuenta = () => quien.yo?.id ?? ''

// ── Leer ──
export interface Aviso {
  id: string; quien: string; papel: string; texto: string
  pantalla: string; sistemaId: string | null; sistema: string | null
  /** «Hoy, 3:20 pm». */
  cuando: string
  foto: string | null; arreglado: string | null
  agente: string; tamano: string; tema: 'dia' | 'noche'; conSenal: boolean; version: string
  errores: { que: string; codigo: number | null; veces: number; cuando: string }[]
}
const fue = (ts: string) => conHora(deTs(ts, hora.zona), hora.dia)
const aviso = (p: Api.ProblemaContado): Aviso => ({
  id: p.id, quien: p.quien, papel: p.rol === 'tecnico' ? 'Técnico' : 'Oficina', texto: p.texto, pantalla: p.pantalla, sistemaId: p.sistemaId, sistema: p.sistema, cuando: fue(p.cuando), foto: p.foto,
  arreglado: p.arreglado && `${p.arreglado.quien}, ${fue(p.arreglado.cuando).toLowerCase()}`,
  agente: p.aparato.agente, tamano: `${p.aparato.ancho} × ${p.aparato.alto}`, tema: p.aparato.tema, conSenal: p.aparato.conSenal, version: p.aparato.version,
  errores: p.errores.map((e) => ({ que: e.que, codigo: e.codigo, veces: e.veces, cuando: fue(e.cuando) })),
})
export type Estado = 'abiertos' | 'arreglados'
const POR = 50
const consulta = (estado: Estado, pagina: number) => ({ consulta: { estado, pagina, porPagina: POR } })
/** Las primeras `paginas`. Un texto: por qué no hay ninguna que enseñar. Nulo: aún no llega, o quien mira no es de la oficina. */
export function contados(estado: Estado, paginas = 1): { L: Aviso[]; total: number; quedan: number; mas: boolean } | string | null {
  if (quien.yo?.rol !== 'administrador') return null
  const P = Array.from({ length: paginas }, (_, i) => leer('problemas', consulta(estado, i + 1), 30_000))
  if (!P[0]) return falloDe('problemas', consulta(estado, 1))?.message ?? null
  // Lo marcado aquí se va ya de su lista; lo que se movió de página no sale dos veces.
  const L = [...new Map(P.flatMap((p) => p?.filas ?? []).filter((p) => !p.arreglado === (estado === 'abiertos')).map((p) => [p.id, p])).values()].map(aviso)
  const total = P[0].totalFilas
  return { L, total, quedan: P[0].quedan, mas: total > paginas * POR }
}
/** Cuántos faltan por arreglar. Nulo: no se sabe. */
export const cuantosQuedan = (): number | null => (quien.yo?.rol === 'administrador' ? leer('problemas', consulta('abiertos', 1), 30_000)?.quedan ?? null : null)
/** Devuelve el motivo si no se pudo. */
export async function marcaArreglado(id: string, si: boolean): Promise<string | null> {
  try {
    const p = await mandar('marcarProblema', { id, entrada: { arreglado: si } })
    for (const e of ['abiertos', 'arreglados'] as const) for (let i = 1; i <= 20; i++) retocar('problemas', consulta(e, i), (v) => ({ ...v, filas: v.filas.map((f) => (f.id === id ? p : f)) }))
    caduca('problemas'); return null
  } catch (e) { return e instanceof ErrorDatos && e.estado === 0 ? 'Hace falta señal para esto.' : e instanceof Error ? e.message : 'No se pudo. Prueba otra vez.' }
}
