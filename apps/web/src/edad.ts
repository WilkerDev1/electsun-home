/** Cuánto lleva un cobro. El del plan no se cuenta desde que empezó su período: dice cuándo se apuntó y, sin ese apunte, cuál es. */
export const edadDe = (f: { emitida: number; periodo?: string; apuntada?: number }) => {
  const hace = (d: number) => (d >= 0 ? 'hoy' : d === -1 ? 'ayer' : `hace ${-d} días`)
  return f.periodo === undefined ? hace(f.emitida) : f.apuntada === undefined ? f.periodo.replace(/(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]+/g, '$1') : `apuntado ${hace(f.apuntada)}`
}
