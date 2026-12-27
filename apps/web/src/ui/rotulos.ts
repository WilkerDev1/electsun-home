/** Qué rótulos van debajo de su punto y no encima, para que dos seguidos no se monten. `X`: dónde cae cada uno, de izquierda a derecha, en px. */
export function rotulosDebajo(X: readonly number[], ancho = 64): boolean[] {
  let arriba = -Infinity, abajo = -Infinity
  return X.map((x) => { const baja = x - arriba < ancho && x - abajo >= x - arriba; if (baja) abajo = x; else arriba = x; return baja })
}
