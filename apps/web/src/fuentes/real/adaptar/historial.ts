/** El historial de la API, con sus fotos, → los hechos de la ficha. Puro. */
import type { Api } from '@electsun/contratos'
import type { Foto, Hallazgo, Hecho } from '../../../datos/ficha.ts'
import { duracion, num } from '../../../datos/modelo.ts'
import { conHora, deTs, diaDe, relojDe } from './tiempo.ts'

/** Sin las alertas: con cientos en un mes, las visitas no cabían en la primera página. Esas van por `eventos`. */
export const TIPOS = 'visita,cambio,hallazgo,cotizacion'
const ESTADO: Record<string, Hallazgo['estado']> = { abierto: 'abierto', en_cotizacion: 'en cotización', resuelto: 'resuelto', descartado: 'resuelto' }
export const hallazgoDe = (h: Api.FichaSistema['hallazgos'][number]): Hallazgo => ({ titulo: h.titulo, gravedad: h.severidad, estado: ESTADO[h.estado] ?? 'abierto', eq: '' })
export const fotoDe = (f: Api.PaginaFotos['filas'][number]): Foto => ({ t: f.rotulo.split(': ').at(-1)!.split(' · ')[0]!, url: f.url, antes: f.tipo === 'antes', lugar: f.campo?.replace(/^(antes|despues)_/, '') })
const conAlgo = <T,>(L: T[]) => (L.length ? L : undefined)
const RUMBO = ['Norte', 'Noreste', 'Este', 'Sureste', 'Sur', 'Suroeste', 'Oeste', 'Noroeste']
/** Hacia dónde mira cada string, si está anotado en todos y no miran todos igual. */
export function carasDe(S: readonly { azimut?: number | null }[]): string[] | undefined { if (S.some((s) => s.azimut == null)) return undefined; const L = S.map((s) => RUMBO[Math.round(s.azimut! / 45) % 8]!); return new Set(L).size > 1 ? L : undefined }
/** Las dos fotos del mismo sitio, para compararlas. Las demás van en fila. */
export function hechosDe(filas: readonly Api.PaginaHistorial['filas'][number][], fotos: readonly Api.PaginaFotos['filas'][number][], strings: readonly { id: string; azimut?: number | null }[], zona: string, hoy: number, equipo: (id: string | null) => string | undefined, ms?: number): Hecho[] {
  const V = new Map<string, Hallazgo[]>(), hace = (ts: string) => Math.max(0, hoy - deTs(ts, zona).dia)
  const visitas = new Set(filas.filter((q) => q.tipo === 'visita').map((q) => q.visitaId)), dentro = (q: (typeof filas)[number]) => q.tipo === 'hallazgo' && q.visitaId !== null && visitas.has(q.visitaId)
  for (const q of filas) if (dentro(q)) V.set(q.visitaId!, [...(V.get(q.visitaId!) ?? []), { titulo: q.titulo, gravedad: q.gravedad === 'critica' ? 'alta' : q.gravedad === 'aviso' ? 'media' : 'baja', estado: q.abierto ? 'abierto' : 'resuelto', eq: equipo(q.equipoId) ?? '' }])
  return filas.filter((q) => !dentro(q)).map((q): Hecho => {
    const base = { id: q.id, hace: hace(q.ts), titulo: q.titulo, detalle: q.detalle ?? undefined, eq: equipo(q.equipoId), dia: deTs(q.ts, zona).dia }
    if (q.tipo === 'visita' && q.visita) {
      const M = q.visita.medidas, S = M.filter((m) => m.campo.startsWith('string_corriente#')), orden = strings.map((s) => S.find((m) => m.campo.endsWith(`#${s.id}`))?.valor), corr = orden.length && orden.every((v): v is number => v !== undefined) ? orden : S.map((m) => m.valor)
      return { ...base, que: q.visita.tipo === 'puesta_en_marcha' ? 'puesta' : 'visita', quien: q.quien ?? '—', dura: q.visita.duracionMin === null ? undefined : q.visita.duracionMin / 60, salud: q.visita.salud ?? undefined, visita: q.visitaId ?? undefined, medidas: conAlgo(M.filter((m) => !m.campo.includes('#')).map((m) => ({ t: m.etiqueta, v: `${num(m.valor, Number.isInteger(m.valor) ? 0 : m.valor < 100 ? 1 : 0)}${m.unidad ? ` ${m.unidad}` : ''}`, mal: m.malo }))), strings: corr.length ? corr : undefined, caras: corr === orden ? carasDe(strings) : undefined, fotos: fotos.filter((f) => f.visitaId === q.visitaId).map(fotoDe), hallazgos: V.get(q.visitaId ?? '') ?? [] }
    }
    if (q.tipo === 'cambio') { const [de, a] = (q.detalle ?? '').split(/\s*→\s*/); return { ...base, que: 'cambio', quien: q.quien ?? '—', ...(a ? { de, a, detalle: undefined } : {}) } }
    if (q.tipo === 'cotizacion') return { ...base, que: 'cotizacion', quien: q.quien ?? '' }
    // Un aviso sin su hora ni lo que duró no dice nada: va en la propia fila.
    const t = deTs(q.ts, zona), fin = q.hasta ? deTs(q.hasta, zona) : null, dura = q.hasta ? `duró ${rato(Date.parse(q.hasta) - Date.parse(q.ts))}` : q.abierto ? ['sigue abierto', ...(ms ? [`lleva ${rato(ms - Date.parse(q.ts))}`] : [])].join(', ') : ''
    return { ...base, que: 'aviso', g: q.gravedad ?? 'info', quien: q.quien ?? '', cuando: conHora(t, hoy), lapso: dura, hasta: fin ? (fin.dia === t.dia ? relojDe(fin.h) : conHora(fin, hoy).toLowerCase()) : undefined }
  }).sort((a, b) => a.hace - b.hace)
}
/** Lo que duró algo, en palabras. Lo de segundos no es «0 min». */
export const rato = (ms: number) => (ms < 60_000 ? 'menos de 1 min' : duracion(ms / 36e5))
export const vigencia = (vence: string, hoy: number) => diaDe(vence) - hoy
