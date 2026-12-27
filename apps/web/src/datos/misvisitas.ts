/** Las visitas del técnico que está dentro: las que tiene por delante y las que ya hizo. */
import type { Api } from '@electsun/contratos'
import { cuandoEs, TIPO } from '../fuentes/real/adaptar/flota.ts'
import { corta, deTs, diaDe, partes } from '../fuentes/real/adaptar/tiempo.ts'
import { falloDe, hora, leer, quien } from '../fuentes/real/tienda.ts'
import { DATOS, itemPor, visitasDe, zonaDe, type Item } from './flota.ts'
import { reloj } from './modelo.ts'

export interface MiVisita {
  id: string; x: Item | undefined; sistema: string; nombre: string; sector: string; tipo: string; motivo: string | null
  estado: 'falta' | 'curso' | 'revision' | 'hecha'; /** Días desde hoy; nulo si no tiene día. */ dia: number | null; /** «hoy», «el lunes», «12 ene». */ cuando: string; hora: string | null; salud: number | null; resumen: string | null; ts: number
}
function visitaDe(v: Api.VisitaResumen): MiVisita {
  const t = deTs(v.programada, zonaDe(v.sistemaId)), hecha = v.estado === 'cerrada' || v.estado === 'pendiente_validacion', n = hecha || v.estado === 'en_curso' || v.dia === undefined ? t.dia : v.dia === null ? null : diaDe(v.dia)
  return { id: v.id, x: itemPor(v.sistemaId), sistema: v.sistemaId, nombre: v.sistema, sector: v.sector, tipo: TIPO[v.tipo], motivo: v.motivo, estado: v.estado === 'cerrada' ? 'hecha' : v.estado === 'pendiente_validacion' ? 'revision' : v.estado === 'en_curso' ? 'curso' : 'falta',
    dia: n === null ? null : n - hora.dia, cuando: n === null ? 'Sin día' : n > hora.dia ? cuandoEs(n, hora.dia).replace(/^(el )?(.)/, (_t, _e, c: string) => c.toUpperCase()) : n === hora.dia ? 'Hoy' : n === hora.dia - 1 ? 'Ayer' : corta(n, partes(n).anio !== partes(hora.dia).anio), hora: n === null ? null : reloj(t.h), salud: v.salud, resumen: v.resumen, ts: Date.parse(v.programada) }
}
/** Las que le quedan, la primera arriba. Nulo mientras no llega. */
export function porHacer(): MiVisita[] | null {
  const yo = quien.yo?.id; if (!DATOS || !yo) return null
  return visitasDe(DATOS).filter((v) => v.tecnicoId === yo && (v.estado === 'programada' || v.estado === 'en_curso')).map(visitaDe).sort((a, b) => +(b.estado === 'curso') - +(a.estado === 'curso') || (a.dia ?? 9e9) - (b.dia ?? 9e9) || a.ts - b.ts)
}
const TANDA = 100
/** Las que ya hizo, la última arriba; `q` lo busca el servidor en todas. */
export function hechas(q: string, tandas = 1): { L: MiVisita[]; total: number; mas: boolean } | string | null {
  const yo = quien.yo?.id; if (!yo) return null
  const pide = (estado: 'cerrada' | 'pendiente_validacion', pagina: number) => ({ consulta: { tecnico: yo, estado, orden: '-programada', porPagina: TANDA, pagina, ...(q.trim() && { q: q.trim().slice(0, 100) }) } })
  // Las que esperan revisión y las cerradas, cada una con sus tandas: de cualquiera puede haber cientos.
  const trae = (estado: 'cerrada' | 'pendiente_validacion') => {
    const a = leer('listaVisitas', pide(estado, 1), 60_000); if (!a) return null
    const F = [...a.filas], hay = Math.ceil(a.totalFilas / TANDA); let n = 1
    while (n < Math.min(tandas, hay)) { const p = leer('listaVisitas', pide(estado, n + 1), 60_000); if (!p) break; F.push(...p.filas); n++ }
    return { F, total: a.totalFilas, mas: n < hay && n >= tandas }
  }
  const r = trae('pendiente_validacion'), a = trae('cerrada'); if (!a || !r) return (falloDe('listaVisitas', pide('cerrada', 1)) ?? falloDe('listaVisitas', pide('pendiente_validacion', 1)))?.message ?? null
  return { L: [...new Map([...r.F, ...a.F].map((v) => [v.id, visitaDe(v)])).values()].sort((x, y) => y.ts - x.ts), total: a.total + r.total, mas: r.mas || a.mas }
}
