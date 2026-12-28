/** ITBIS de la República Dominicana. */
export const ITBIS = 0.18

const centavos = (x: number) => Math.round(x * 100) / 100

/** Lo que se cobra por unas líneas. El servidor lo guarda y la app lo enseña antes de enviar: la misma cuenta en los dos. */
export function importesDe(lineas: readonly { cantidad: number; precio: number }[], cubierto = false) {
  const subtotal = centavos(lineas.reduce((a, l) => a + l.cantidad * l.precio, 0))
  const impuesto = cubierto ? 0 : centavos(subtotal * ITBIS)
  return { subtotal, impuesto, total: cubierto ? 0 : centavos(subtotal + impuesto) }
}

/** Las que le cobran la luz a la gente. */
export const DISTRIBUIDORAS = ['EDESUR', 'EDENORTE', 'EDEESTE', 'CEPM'] as const
