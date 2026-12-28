/** La ruta del técnico que mira, con lo que lleva hecho. */
import { agendaDe } from '../datos/flota.ts'
import type { Paso } from './ruta.ts'

/** Nula en la oficina, que ve las visitas de todos (unirlas sería un viaje que nadie hace), y sin ninguna parada. Con una sale su número, sin línea. */
export function rutaDelDia(papel: string, ahora: number): { pasos: Paso[]; /** «de hoy», «de mañana», «del lunes». */ cuando: string } | null {
  if (papel !== 'tecnico') return null
  const { lista, k, manana, cuando = manana ? 'mañana' : 'hoy', enCurso } = agendaDe(ahora)
  if (!lista.length) return null
  // Una que no se pudo hacer también queda atrás.
  const pasos = lista.map(({ item, estado }, i): Paso => { const hecha = estado ? estado === 'hecha' || estado === 'no' : !manana && i < k; return { id: item.id, n: i + 1, hecha, pasada: hecha || (enCurso && i === k) } })
  return { pasos, cuando: cuando.startsWith('el ') ? `d${cuando}` : `de ${cuando}` }
}
