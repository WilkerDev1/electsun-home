/** Las cuentas de las tarjetas nuevas, sin pantalla: qué combinaciones de una gráfica propia tienen sentido y cómo se comparan dos meses. */
import type { ConfigGrafica } from '@electsun/vistas'
import type { BarraH } from '../datos/historial.ts'
import { aprox } from './records.ts'

export const PERIODOS_G = [['dia', 'Hoy'], ['semana', 'Semana'], ['mes', 'Mes'], ['anio', 'Año']] as const
export const FORMAS_G = [['area', 'Área'], ['linea', 'Línea'], ['barras', 'Barras']] as const
/**
 * Una combinación que se pueda dibujar. Las barras cuentan energía de cada día o mes: hoy no tiene, y una temperatura tampoco.
 * De un año solo se guardan totales, así que va en barras.
 */
export function cuadra(c: ConfigGrafica, enKwh: (clave: string) => boolean): ConfigGrafica {
  const energias = c.medidas.filter(enKwh)
  if (c.periodo === 'anio') return energias.length ? { medidas: energias, periodo: 'anio', forma: 'barras' } : { ...c, periodo: 'mes', forma: c.forma === 'barras' ? 'linea' : c.forma }
  if (c.forma !== 'barras') return c
  return c.periodo === 'dia' || !energias.length ? { ...c, forma: 'area' } : { ...c, medidas: energias }
}
/** Al cambiar una sola cosa, lo demás la sigue: pedir barras hoy lleva a la semana; pedir un año, a barras. */
export function cambiaG(c: ConfigGrafica, q: Partial<ConfigGrafica>, enKwh: (clave: string) => boolean): ConfigGrafica {
  const n = { ...c, ...q }
  if (q.forma === 'barras' && n.periodo === 'dia') n.periodo = 'semana'
  if (q.forma && q.forma !== 'barras' && n.periodo === 'anio') n.periodo = 'mes'
  if (q.medidas && !q.medidas.some(enKwh) && n.forma === 'barras') n.forma = 'area'
  if (q.medidas && q.medidas.some((m) => !enKwh(m)) && n.forma === 'barras') { n.forma = 'area'; if (n.periodo === 'anio') n.periodo = 'mes' }
  return cuadra(n, enKwh)
}

/** Cómo se llama una medida dicha sola, en un título: «Potencia de la batería», no «Batería, potencia», que entre comas parecen dos. */
export function nombreSolo(m: { nombre: string; grupo: string }): string {
  const [de, que] = m.nombre.split(', ')
  if (que) return `${que[0]!.toUpperCase()}${que.slice(1)} ${de === 'Batería' ? 'de la batería' : `del ${de![0]!.toLowerCase()}${de!.slice(1)}`}`
  return ['Temperatura', 'Tensión', 'Corriente', 'Carga'].includes(m.nombre) ? `${m.nombre} ${m.grupo === 'Batería' ? 'de la batería' : 'del inversor'}` : m.nombre
}

export type Dato = 'sol' | 'casa' | 'comprado' | 'vendido'
export interface Contra { k: Dato; este: number; otro: number; /** Días que entran, los mismos en los dos. */ dias: number; aprox: boolean }
/**
 * Dos meses, día contra día: solo cuentan los que se leyeron enteros en los dos, así que un mes a medias no parece menos. El de hoy no
 * entra: aún no ha acabado. `hechos`: cuántos días del mes ya pasaron.
 */
export function enfrenta(a: readonly BarraH[], b: readonly BarraH[], hechos: number, K: readonly Dato[]): Contra[] {
  return K.flatMap((k): Contra[] => {
    let este = 0, otro = 0, dias = 0, ap = false
    for (let i = 0; i < Math.min(hechos, a.length, b.length); i++) { const p = a[i]!, q = b[i]!; if (p[k] === null || q[k] === null || p.faltan || q.faltan) continue; este += p[k]!; otro += q[k]!; dias++; ap ||= aprox(p, k) || aprox(q, k) }
    return dias ? [{ k, este, otro, dias, aprox: ap }] : []
  })
}
