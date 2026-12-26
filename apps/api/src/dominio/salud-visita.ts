/** Salud de una visita (sección 10 del documento interno): corriente por string y pico. Va aparte del índice. */

export interface StringMedido {
  /** Los strings solo se comparan con otros de la misma clave: mismo panel, serie y orientación. */
  clave: string
  wp: number
  /** Imp del módulo, A. */
  imp: number | null
  corriente: number | null
}

export interface SaludVisita {
  puntaje: number | null
  parcial: boolean
  concluyente: boolean
  corriente: number | null
  pico: number | null
}

export function saludVisita(o: {
  strings: StringMedido[]
  picoKw: number | null
  kwp: number | null
  inversorKw: number | null
  cielo: string | null
  irradiancia: number | null
  factor?: number
}): SaludVisita {
  const medidos = o.strings.filter((s): s is StringMedido & { corriente: number } => s.corriente !== null)
  let suma = 0, pesos = 0
  let comparados = false
  for (const s of medidos) {
    const grupo = medidos.filter((x) => x.clave === s.clave)
    const max = Math.max(...grupo.map((x) => x.corriente))
    const puntos: number[] = []
    if (grupo.length > 1) {
      // Todo el grupo sin corriente no es «equilibrado».
      puntos.push(max > 0 ? s.corriente / max : 0)
      comparados = true
    }
    if (o.irradiancia !== null && o.irradiancia >= 600 && s.imp) puntos.push(Math.min(1, s.corriente / (s.imp * o.irradiancia / 1000)))
    if (!puntos.length) continue
    suma += Math.min(...puntos) * s.wp
    pesos += s.wp
  }
  const corriente = pesos > 0 ? suma / pesos : null

  const esperado = Math.min(o.kwp ? o.kwp * (o.factor ?? 0.8) : Infinity, o.inversorKw ?? Infinity)
  const pico = o.picoKw !== null && Number.isFinite(esperado) && esperado > 0 ? Math.min(1, o.picoKw / esperado) : null

  const puntaje = corriente !== null && pico !== null ? 0.6 * corriente + 0.4 * pico : (corriente ?? pico)
  return {
    puntaje: puntaje === null ? null : Math.round(puntaje * 100),
    parcial: corriente === null || pico === null || !comparados || medidos.length < o.strings.length,
    concluyente: o.cielo?.toLowerCase() !== 'nublado' && puntaje !== null,
    corriente,
    pico,
  }
}
