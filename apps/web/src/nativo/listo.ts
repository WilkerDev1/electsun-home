/**
 * Dentro de la app de Android, un paquete de pantallas nuevo arranca a prueba: se queda cuando ellas dicen «listo». Lo dicen
 * la entrada y la app con sus datos, que es cuando ya sirven (`entrada/Puerta.tsx`). La espera y la pantalla de fallo no
 * cuentan: sin «listo», al volver a abrir están las de antes.
 */
let dicho = false
export function yaSirve(espera = 1500) {
  const nativo = (globalThis as { electsunNativo?: { listo(): Promise<unknown> } }).electsunNativo
  if (dicho || !nativo) return
  // Lo que falla justo después de pintar también cuenta como fallo.
  const t = setTimeout(() => { if (dicho || !document.getElementById('raiz')?.firstElementChild || document.querySelector('.pu-espera, .pronto-s')) return; dicho = true; void nativo.listo().catch(() => { dicho = false }) }, espera)
  return () => clearTimeout(t)
}
