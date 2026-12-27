/** Lo que hay que atender, con lo que lo prueba, lo que se mide y lo que hay que llevar. Puro. */
import type { Api } from '@electsun/contratos'
import { duracion, num, reloj, sol } from '../../../datos/modelo.ts'
import type { Caso, Medir } from '../../../datos/ficha.ts'
import { corto, type EstadoFlota } from './flota.ts'
import { llevarDe } from './llevar.ts'
import { conHora, relojDe, corta, deTs, diaDe } from './tiempo.ts'

/**
 * Los pasos de «Qué revisar» no se enseñan hasta que un técnico de Electsun los revise uno por uno.
 * Mientras, la pantalla dice qué medir, cuánto debe dar y qué llevar: son datos del servidor, no instrucciones.
 */
export const PASOS_REVISADOS = false

type C = Api.FichaSistema['casos'][number]
const PRUEBA: Record<C['clave'], Caso['prueba']> = { string_sin_corriente: 'strings', sin_red: 'apagon', sin_comunicacion: 'mudo', bateria_caliente: 'calor', produccion_baja: 'dias', falla_equipo: 'curva', aviso_equipo: 'curva', averiado: 'curva', voltaje_calle: 'curva', suelto_de_calle: 'suelto', inversor_caliente: 'curva', bateria_baja: 'curva', bateria_sin_lectura: 'curva' }
/** Qué línea se dibuja en los casos que no tienen dibujo propio. */
const LINEA: Partial<Record<C['clave'], string[]>> = { voltaje_calle: ['vca'], suelto_de_calle: ['vca'], sin_red: ['vca'], inversor_caliente: ['tinv'], bateria_baja: ['soc'], bateria_sin_lectura: ['soc'] }
const uni = (u: string | null) => (u === null || u === '' ? undefined : u === 'W' ? 'kW' : u)
const valorDe = (v: number, u: string | null) => (u === 'W' ? num(v / 1000, 1) : num(v, u === 'V' || u === '%' || u === '°C' || u === 'dBm' ? 0 : Math.abs(v) >= 100 ? 0 : 1))
/** «120 a 500 V», «hasta 75 °C», «más de 1 MΩ» o «—». */
export function espera(e: { min: number | null; max: number | null }, u: string | null): string {
  const n = (v: number) => (Number.isInteger(v) ? num(v, 0) : num(v, v < 10 ? 2 : 1).replace(/(\.\d)0$/, '$1')), t = u ? ` ${u}` : ''
  return e.min !== null && e.max !== null ? (e.min === e.max ? `${n(e.min)}${t}` : `${n(e.min)} a ${n(e.max)}${t}`) : e.max !== null ? `Hasta ${n(e.max)}${t}` : e.min !== null ? `Más de ${n(e.min)}${t}` : '—'
}
const lista = (L: string[]) => (L.length < 2 ? L[0] ?? '' : `${L.slice(0, -1).join(', ')} y ${L.at(-1)}`)
/** El que manda en la pantalla. «Averiado» es una marca de alguien: si además hay una prueba del equipo, manda esa. */
export const principal = (L: readonly C[]) => (L[0]?.clave === 'averiado' && !L[0].pruebas.length && L[1] ? L[1] : L[0]) ?? null
/** El inversor no convierte nada: falla del equipo, sin string al que culpar, con sol y con los paneles en cero. Si no se está leyendo, no se sabe. */
export function parado(f: Api.FichaSistema, ms: number): boolean {
  const c = principal(f.casos), pv = f.lectura?.valores['pv.potencia'], inv = f.lectura?.valores['inversor.potencia']
  return c?.clave === 'falla_equipo' && c.gravedad === 'critica' && !c.string && !!f.lectura && !f.lectura.antigua && ms - Date.parse(f.lectura.ts) < 15 * 60_000 && typeof pv === 'number' && pv < 50 && (typeof inv !== 'number' || Math.abs(inv) < 50) && sol(deTs(f.lectura.ts, f.sistema.zonaHoraria ?? 'America/Santo_Domingo').h).altura > 12
}
export const motivoAveria = (t: string) => t.replace(/^Marcado como averiado:\s*/, '')

/** `/flota` puede decir «bien» mientras la ficha ya trae un caso sin aviso. Con la ficha delante manda el caso: no se enseñan las dos cosas a la vez. */
export function estadoConCaso(estado: EstadoFlota, f: Api.FichaSistema | undefined): { estado: EstadoFlota; asunto?: string; avisoDesde: string | null } | null {
  const c = estado === 'bien' && f ? principal(f.casos) : null
  return c && c.gravedad !== 'info' ? { estado: c.gravedad === 'critica' ? 'falla' : 'aviso', asunto: c.titulo, avisoDesde: c.desde ?? null } : null
}

export function casoDeFicha(f: Api.FichaSistema, hoy: number, ms: number, zona: string, techo: number | null): Caso | null {
  const c = principal(f.casos); if (!c) return f.puesta ? puesta(f, hoy, ms, zona) : null
  const t = c.desde ? deTs(c.desde, zona) : null, h = c.desde ? (ms - Date.parse(c.desde)) / 36e5 : NaN, a = f.alertas.find((q) => q.id === c.alertaId)
  const senal = c.pruebas.find((p) => p.clave === 'monitoreo.senal'), P = c.pruebas.filter((p) => p.valor.valor !== null && p !== senal && !(c.clave === 'sin_red' && p.clave === 'bateria.soc')), datos: Caso['datos'] = []
  if (c.perdidaKwh?.valor != null) datos.push({ v: `≈ ${num(c.perdidaKwh.valor, c.perdidaKwh.valor < 10 ? 1 : 0)}`, u: 'kWh', t: 'sin producir' })
  if (c.clave === 'string_sin_corriente' && techo !== null) datos.push({ v: num(techo * 100, 0), u: '%', t: 'de los paneles' })
  if (c.clave === 'sin_red') { const soc = f.lectura?.valores['bateria.soc'], m = f.sistema.situacion.autonomiaMin; if (typeof soc === 'number') datos.push({ v: num(soc, 0), u: '%', t: 'en la batería' }); if (m !== null) datos.push({ v: `≈ ${m > 2880 ? '+48 h' : duracion(Math.round(m / 5) / 12)}`, t: 'aguanta así' }) }
  if (senal?.valor.valor != null) datos.push({ v: num(senal.valor.valor, 0), u: 'dBm', t: 'última señal' })
  for (const p of P) if (datos.length < 3 && !datos.some((d) => d.t === p.etiqueta.toLowerCase())) datos.push({ v: valorDe(p.valor.valor!, p.unidad), u: uni(p.unidad), t: p.etiqueta.toLowerCase() })
  const dias = [...new Set(c.antes.map((q) => deTs(q.desde, zona).dia))], fechas = dias.filter((d) => d !== hoy).slice(0, 3).map((d) => corta(d, false)), antes = [dias.includes(hoy) ? 'hoy' : '', fechas.length ? `el ${lista(fechas)}` : ''].filter(Boolean)
  const medir: Medir[] = (c.medir ?? []).map((m) => ({ id: m.id, que: m.que, espera: espera(m.esperado, m.unidad) }))
  return {
    titulo: c.clave === 'averiado' ? motivoAveria(c.titulo) : a ? corto(a) : c.titulo, desde: !t ? '—' : t.dia === hoy ? relojDe(t.h).replace('\u00a0', ' ') : conHora(t, hoy).replace('\u00a0', ' '), hace: duracion(Math.round(h * 12) / 12),
    tono: c.clave === 'sin_comunicacion' ? 'cal' : c.gravedad === 'critica' || c.clave === 'sin_red' ? 'mal' : 'sol', prueba: parado(f, ms) ? 'inversor' : PRUEBA[c.clave], desdeH: t && t.dia === hoy ? t.h : 0, linea: LINEA[c.clave] ?? ['pv', 'casa'], datos: datos.slice(0, 3),
    antes: antes.length ? `También ${antes.join(' y ')}` : undefined,
    pasos: PASOS_REVISADOS ? [] : [], medir, toca: c.toca, lleva: (c.llevar ?? []).map(llevarDe),
    vecinos: (c.vecinos ?? []).map((v) => ({ id: v.sistemaId, nombre: v.nombre, km: Math.round(v.km), luz: v.calle === 'con_luz' ? true : v.calle === 'sin_luz' ? false : null })), clave: c.clave,
  }
}
function puesta(f: Api.FichaSistema, hoy: number, ms: number, zona: string): Caso {
  const p = f.puesta!, t = p.primeraLectura ? deTs(p.primeraLectura, zona) : null
  return { titulo: 'Recién instalado', desde: !t ? '' : t.dia === hoy ? relojDe(t.h).replace('\u00a0', ' ') : conHora(t, hoy).replace('\u00a0', ' '), hace: p.primeraLectura ? duracion((ms - Date.parse(p.primeraLectura)) / 36e5) : '—', tono: 'bat', prueba: 'puesta', linea: ['pv', 'casa'], datos: [], pasos: [], medir: [], toca: [], lleva: [], vecinos: [] }
}
export interface PasoPuesta { t: string; on: boolean; v: string; f?: number }
/** Lo que falta para dar por terminada una puesta en marcha. */
export function puestaDeFicha(f: Api.FichaSistema, hoy: number, ms: number): PasoPuesta[] {
  const p = f.puesta; if (!p) return []
  const ini = p.primeraLectura ? Date.parse(p.primeraLectura) : null, soc = f.lectura?.valores['bateria.soc'], va = (h: number) => (ini === null ? 0 : Math.min(1, Math.max(0, (ms - ini) / 36e5 / h)))
  return p.pasos.map((q) => ({ t: q.titulo, on: q.hecho === true, v: q.detalle ?? (q.hecho === null ? '—' : q.hecho ? '' : 'Falta'), f: q.hecho ? undefined : q.clave === 'carga_completa' && typeof soc === 'number' ? soc / 100 : q.clave === 'primer_dia' && ini !== null ? va(24) : q.clave === 'siete_dias' ? (ini !== null ? va(168) : p.instalado ? Math.min(1, Math.max(0, (hoy - diaDe(p.instalado)) / 7)) : undefined) : undefined }))
}
