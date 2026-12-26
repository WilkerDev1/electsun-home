/**
 * Lo que las pantallas del técnico ordenan o convierten, sin React: así se prueba. Nada de esto decide salud, cobertura,
 * faltantes ni compatibilidad: eso viene del servidor o de @electsun/contratos.
 */
import type { Api } from '@electsun/contratos'
import type { Hueco } from '@electsun/contratos/visita'
import { RUIDO_W } from '../../formato.ts'
import { garantiaAMedias, garantiasDe, type GarantiaEscrita } from '../../garantias.ts'

// ── Visitas ────────────────────────────────────────────────────────────────
export interface Agenda {
  /** Enviadas: esperan al administrador. */
  validar: Api.VisitaResumen[]
  /** Empezadas y sin enviar: lo primero. */
  aMedias: Api.VisitaResumen[]
  hoy: Api.VisitaResumen[]
  atrasadas: Api.VisitaResumen[]
  /** Lo que viene, por día. */
  proximas: { dia: string; visitas: Api.VisitaResumen[] }[]
}
export function agendar(visitas: readonly Api.VisitaResumen[], hoy: string, diaDe: (iso: string) => string): Agenda {
  const a: Agenda = { validar: [], aMedias: [], hoy: [], atrasadas: [], proximas: [] }
  for (const v of [...visitas].sort((x, y) => x.programada.localeCompare(y.programada))) {
    if (v.estado === 'pendiente_validacion') a.validar.push(v)
    else if (v.estado === 'en_curso') a.aMedias.push(v)
    else if (v.estado === 'programada') {
      const d = diaDe(v.programada)
      if (d === hoy) a.hoy.push(v)
      else if (d < hoy) a.atrasadas.push(v)
      else if (a.proximas.at(-1)?.dia === d) a.proximas.at(-1)!.visitas.push(v)
      else a.proximas.push({ dia: d, visitas: [v] })
    }
  }
  return a
}
/** Las que conviene tener en el teléfono antes de salir: lo empezado, lo de hoy y lo atrasado. */
export const paraLlevar = (a: Agenda) => [...a.aMedias, ...a.atrasadas, ...a.hoy]

/** Hallazgos y alertas ya tienen visita: se enlaza en vez de crear otra. */
export const visitaDe = (visitas: readonly Api.VisitaResumen[], origen: { alertaId?: string; solicitudId?: string; hallazgoId?: string }) =>
  visitas.find((v) => v.estado !== 'cancelada' && ((origen.alertaId && v.alertaId === origen.alertaId) || (origen.solicitudId && v.solicitudId === origen.solicitudId) || (origen.hallazgoId && v.hallazgoId === origen.hallazgoId)))

// ── Lectura del inversor en el formulario ──────────────────────────────────
/** Los MPPT que llevan más de un string: el inversor los mide juntos. */
export function mpptCompartidos(strings: readonly Api.StringPV[]): { mppt: number; nombres: string[] }[] {
  return [...new Set(strings.map((q) => q.mppt))].sort((a, b) => a - b).flatMap((mppt) => {
    const suyos = strings.filter((q) => q.mppt === mppt)
    return suyos.length > 1 ? [{ mppt, nombres: suyos.map((q) => q.nombre) }] : []
  })
}
/**
 * Lo que el servidor escribe en una medida por string al empezar la visita, para marcarlo como leído. La misma regla que él:
 * solo con los paneles produciendo (de noche un cero no dice nada) y, con dos strings en un MPPT, la tensión sí y la
 * corriente no, porque es la de los dos.
 */
export function delString(h: Hueco, strings: readonly Api.StringPV[], lectura: Api.Lectura | null | undefined): number | null {
  const clave = h.campo.metrica, s = strings.find((x) => x.id === h.clave.split('#')[1])
  if (!clave?.includes('*') || !s || !lectura || !(Number(lectura.valores['pv.potencia']) > RUIDO_W) || (clave.endsWith('.corriente') && strings.filter((x) => x.mppt === s.mppt).length > 1)) return null
  const v = lectura.valores[clave.replace('*', String(s.mppt))]
  return typeof v === 'number' ? Math.round(v * 100) / 100 : null
}

// ── Perfil de un cliente nuevo ─────────────────────────────────────────────
export interface Borrador {
  paso: number
  cliente: { nombre: string; correo: string; telefono: string }
  nombre: string
  tipo: Api.TipoSistema | null
  sector: string
  /** Calle, número y referencia: para llegar. */
  direccion: string
  ubicacion: string
  instalado: string | null
  escena: Api.Escena
  panel: { catalogoId: string; cantidad: number; garantias?: GarantiaEscrita[] } | null
  inversor: { catalogoId: string; cantidad: number; serie: string; garantias?: GarantiaEscrita[] } | null
  bateria: { catalogoId: string; cantidad: number; serie: string; garantias?: GarantiaEscrita[] } | null
  strings: { mppt: number; enSerie: number; azimut: number | null; inclinacion: number | null }[]
  /** De mantenimiento; nulo si no tiene. */
  contrato: { nombre: string; vence: string | null; cubreMantenimiento: boolean } | null
}
export const BORRADOR_VACIO: Borrador = { paso: 0, cliente: { nombre: '', correo: '', telefono: '' }, nombre: '', tipo: null, sector: '', direccion: '', ubicacion: '', instalado: null, escena: 'casa', panel: null, inversor: null, bateria: null, strings: [], contrato: null }

/** «18.4861, -69.9312», con punto o con la coma de aquí, o un enlace de Google Maps (`@lat,lon` o `q=lat,lon`). */
export function coordenadas(texto: string): { latitud: number; longitud: number } | null {
  const t = texto.trim()
  const m = /[@=](-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(t) ?? /^\(?\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*\)?$/.exec(t)
  if (!m) return null
  const latitud = Number(m[1]), longitud = Number(m[2])
  return Math.abs(latitud) <= 90 && Math.abs(longitud) <= 180 ? { latitud, longitud } : null
}
const correoVale = (x: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)

/** Lo que impide crear el perfil, por paso (0 cliente, 1 sistema, 2 equipos). */
export function faltaEnBorrador(b: Borrador): { paso: number; campo: string; texto: string }[] {
  const f: { paso: number; campo: string; texto: string }[] = [], falta = (paso: number, campo: string, texto: string) => f.push({ paso, campo, texto })
  if (b.cliente.nombre.trim().length < 2) falta(0, 'cliente', 'El nombre del cliente')
  if (b.cliente.correo.trim() && !correoVale(b.cliente.correo.trim())) falta(0, 'correo', 'Un correo válido, o déjalo vacío')
  if (b.nombre.trim().length < 2) falta(1, 'nombre', 'El nombre del sistema')
  if (!b.tipo) falta(1, 'tipo', 'El tipo de sistema')
  if (!b.sector.trim()) falta(1, 'sector', 'El sector')
  if (!coordenadas(b.ubicacion)) falta(1, 'ubicacion', 'La ubicación')
  if (!b.inversor) falta(2, 'inversor', 'El inversor')
  if (!b.panel) falta(2, 'panel', 'Los paneles')
  if (b.contrato && (b.contrato.nombre.trim().length < 2 || !b.contrato.vence)) falta(1, 'contrato', 'El nombre y la fecha del contrato')
  if ([b.panel, b.inversor, b.tipo === 'inyeccion' ? null : b.bateria].some((x) => garantiaAMedias(x?.garantias))) falta(2, 'garantia', 'Terminar una garantía, o quitarla')
  return f
}
const equipoDe = (x: { catalogoId: string; cantidad: number; serie?: string; garantias?: GarantiaEscrita[] }, instalado: string | null) => ({ catalogoId: x.catalogoId, cantidad: x.cantidad, serie: x.serie?.trim() || null, instalado, garantias: garantiasDe(x.garantias) })
function armar(b: Borrador, cliente: Api.EntradaSistema['cliente'], nombre: string, sector: string, lugar: { latitud: number; longitud: number }): Api.EntradaSistema | null {
  const tipo = b.tipo ?? 'hibrido', bateria = tipo === 'inyeccion' ? null : b.bateria
  const equipos = [b.panel, b.inversor, bateria].flatMap((x) => (x ? [equipoDe(x, b.instalado)] : []))
  if (!equipos.length) return null
  return {
    cliente, nombre, tipo, escena: b.escena, sector, ...lugar, instalado: b.instalado, equipos, direccion: b.direccion.trim() || null,
    contrato: b.contrato?.vence && b.contrato.nombre.trim().length >= 2 ? { nombre: b.contrato.nombre.trim(), vence: b.contrato.vence, cubreMantenimiento: b.contrato.cubreMantenimiento } : null,
    strings: b.panel ? b.strings.map((s, i) => ({ mppt: s.mppt, nombre: `String ${i + 1}`, panelCatalogoId: b.panel!.catalogoId, enSerie: s.enSerie, azimut: s.azimut, inclinacion: s.inclinacion })) : [],
  }
}
/** Lo que se guarda, o nulo si todavía falta algo. */
export function entradaDe(b: Borrador): Api.EntradaSistema | null {
  if (faltaEnBorrador(b).length) return null
  return armar(b, { nombre: b.cliente.nombre.trim(), correo: b.cliente.correo.trim() || null, telefono: b.cliente.telefono.trim() || null }, b.nombre.trim(), b.sector.trim(), coordenadas(b.ubicacion)!)
}
/** Para que el servidor revise la compatibilidad sin guardar: lo que no afecta va de relleno. */
export function paraRevisar(b: Borrador): Api.EntradaSistema | null {
  if (!b.inversor && !b.panel && !b.bateria) return null
  return armar(b, { nombre: 'Borrador', correo: null, telefono: null }, 'Borrador', b.sector || '—', coordenadas(b.ubicacion) ?? { latitud: 18.48, longitud: -69.93 })
}
/** Reparte los paneles en strings iguales, uno por MPPT. El técnico lo confirma y lo corrige. */
export function repartir(paneles: number, mppt: number): Borrador['strings'] {
  const n = Math.max(1, Math.min(mppt, paneles)), base = Math.floor(paneles / n), sobra = paneles % n
  return Array.from({ length: n }, (_, i) => ({ mppt: i + 1, enSerie: Math.min(30, base + (i < sobra ? 1 : 0)), azimut: null, inclinacion: null }))
}

// ── Validación ─────────────────────────────────────────────────────────────
/** Cambiar la salud calculada pide explicar por qué (el servidor exige lo mismo). */
export const pideMotivo = (calculada: number | null, elegida: number | null) => calculada !== elegida

/** El dinero se escribe con o sin comas: «12,500», «12500.50». */
export function aMonto(x: string): number | null {
  const s = x.trim().replace(/,/g, '')
  return /^\d+(\.\d{1,2})?$/.test(s) ? Number(s) : null
}
