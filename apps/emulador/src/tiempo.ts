/** Santo Domingo no cambia de hora: siempre UTC-4. Los tiempos son segundos Unix. */
export const DESFASE = -4 * 3600
export const DIA = 86400
export const diaLocal = (t: number) => Math.floor((t + DESFASE) / DIA)
export const horaLocal = (t: number) => (((t + DESFASE) % DIA) + DIA) % DIA / 3600
export const inicioDia = (dia: number) => dia * DIA - DESFASE
export const fechaLocal = (t: number) => new Date((t + DESFASE) * 1000).toISOString().slice(0, 10)
/** Medianoche local de una fecha AAAA-MM-DD. */
export const deFecha = (fecha: string) => Date.parse(`${fecha}T00:00:00Z`) / 1000 - DESFASE
const calculados = new Map<number, number>()
/** Posición en el año, de 0 a 12: 0.5 es mediados de enero. Cambia una vez al día. */
export function mesDecimal(t: number): number {
  const dia = diaLocal(t)
  let m = calculados.get(dia)
  if (m === undefined) {
    const d = new Date(dia * DIA * 1000)
    if (calculados.size > 50) calculados.clear()
    calculados.set(dia, m = d.getUTCMonth() + (d.getUTCDate() - 0.5) / 30.6)
  }
  return m
}
/** 0 = domingo. */
export const diaSemana = (dia: number) => (((dia + 4) % 7) + 7) % 7
