/** El gemelo ficticio de `src/datos/alertas.ts`: salen del estado de cada sistema del prototipo. */
import type { Alerta, Filtro, Gravedad, Pasadas, Que, Suceso } from '../../../datos/alertas.ts'
import type { NombreIcono } from '../../../iconos'
import type { Dia } from './modelo.ts'
import { diaFlota, FLOTA, type Item } from './flota.ts'
import { TECNICOS } from './negocio.ts'

export const QUE: Record<Que, { t: string; n: NombreIcono }> = {
  apagon: { t: 'Corte de red', n: 'sinluz' }, voltaje_calle: { t: 'Tensión de red', n: 'poste' }, suelto_de_calle: { t: 'Desconectado de la red', n: 'poste' }, sin_conexion: { t: 'Sin conexión', n: 'sindatos' },
  bateria_baja: { t: 'Batería baja', n: 'bateria' }, bateria_caliente: { t: 'Temperatura alta en la batería', n: 'termometro' }, bateria_sin_lectura: { t: 'Batería sin lectura', n: 'bateria' }, inversor_caliente: { t: 'Temperatura alta en el inversor', n: 'termometro' },
  falla_equipo: { t: 'Falla del equipo', n: 'inversor' }, aviso_equipo: { t: 'Aviso del equipo', n: 'inversor' }, averiado: { t: 'Marcado como averiado', n: 'llave' },
}
export const GRAVEDAD: Record<Gravedad, string> = { critica: 'Críticas', aviso: 'Avisos', info: 'Informativas' }
export const PESO: Record<Gravedad, number> = { critica: 0, aviso: 1, info: 2 }
const tecDe = (x: Item) => TECNICOS[FLOTA.indexOf(x) % Math.max(1, TECNICOS.length)]
const sucesoDe = (x: Item, i: number, pasada = false): Suceso => {
  const que: Que = pasada ? 'apagon' : x.estado === 'sinluz' ? 'apagon' : x.estado === 'sindatos' ? 'sin_conexion' : x.estado === 'falla' ? 'falla_equipo' : 'aviso_equipo', t = tecDe(x)
  return { id: `${pasada ? 'p' : 'a'}-${x.id}`, sistema: x.id, x: x as Suceso['x'], nombre: x.nombre, sector: x.sector, provincia: x.provincia, tecnico: t ? { id: t.id, nombre: t.nombre } : null, que, titulo: pasada ? 'Corte de red' : x.asunto ?? QUE[que].t, detalle: '', codigo: null, gravedad: pasada ? 'info' : x.estado === 'falla' ? 'critica' : 'aviso', desde: 1e12 - (i + (pasada ? 40 : 0)) * 36e5, hasta: pasada ? 1e12 - (i + 39) * 36e5 : null, cuando: pasada ? 'Ayer, 7:20 pm' : `Hoy, ${1 + (i % 8)}:12 am`, lapso: pasada ? 'duró 1 h' : `lleva ${1 + (i % 8)} h` }
}
const una = (s: Suceso): Alerta => ({ id: s.id, S: [s], que: s.que, titulo: s.titulo, gravedad: s.gravedad, desde: s.desde, hasta: s.hasta, cuando: s.cuando, lapso: s.lapso, donde: s.nombre })
export const junta = (L: Suceso[]): Alerta[] => L.map(una)
export const alertasAhora = (): Alerta[] | null => junta(FLOTA.filter((x) => x.estado !== 'bien' && !x.sinLink).map((x, i) => sucesoDe(x, i))).sort((a, b) => PESO[a.gravedad] - PESO[b.gravedad])
export const cuantasAlertas = () => alertasAhora()!.length
export function alertasPasadas(f: Filtro, _tandas = 1): Pasadas | string | null {
  const L = junta(FLOTA.filter((_, i) => i % 5 === 1).map((x, i) => sucesoDe(x, i, true))).filter((a) => (!f.gravedad || a.gravedad === f.gravedad) && (!f.que || a.que === f.que) && (!f.provincia || a.S[0]!.provincia === f.provincia) && (!f.tecnico || a.S[0]!.tecnico?.id === f.tecnico) && (!f.q || a.donde.toLowerCase().includes(f.q.toLowerCase())))
  return { L, total: L.length, mas: false }
}
export const antesDe = (_s: Suceso): { L: { id: string; cuando: string; lapso: string }[]; total: number } | null => ({ L: [{ id: 'z1', cuando: '4 ene, 6:10 pm', lapso: 'duró 2 h' }], total: 1 })
export const diaDeSuceso = (s: Suceso): { dia: Dia; hace: number; t: string; fin: number; desde: number; hasta: number } | null => (s.x && s.hasta === null ? { dia: diaFlota(s.x as Item, 12), hace: 0, t: 'Hoy', fin: 12, desde: 9, hasta: 12 } : null)
export const visitaPara = (_sistema: string): { id: string; cuando: string; tecnico: string | null; mia: string | null } | null => null
export const zonas = () => [...new Set(FLOTA.map((x) => x.provincia))].sort((a, b) => a.localeCompare(b, 'es'))
export const tecnicosDeFlota = (): { id: string; nombre: string }[] => TECNICOS.map((t) => ({ id: t.id, nombre: t.nombre }))
