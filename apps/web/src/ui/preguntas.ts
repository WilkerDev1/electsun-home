/** Las preguntas pendientes de una función, de la tabla de `docs/preguntas-jefe.md`: la última columna dice de cuál es cada una. */
export const preguntasDe = (tabla: string, funcion: string): string[] => tabla.split('\n').flatMap((l) => {
  const c = l.split('|').map((x) => x.trim())
  return /^\d+$/.test(c[1] ?? '') && (c[4] ?? '').split(',').map((x) => x.trim()).includes(funcion) ? [c[2]!] : []
})
