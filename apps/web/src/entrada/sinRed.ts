/**
 * Dentro de la app de Android, un paquete de pantallas nuevo arranca a prueba: se queda cuando las pantallas dicen «listo», y
 * eso es en cuanto hay algo suyo pintado. Si fallan al dibujar, React las quita, no se dice y al abrir vuelven las de antes.
 */
function diceListo() {
  const nativo = (window as { electsunNativo?: { listo(): Promise<unknown> } }).electsunNativo, raiz = document.getElementById('raiz')
  if (!nativo || !raiz) return
  const mira = () => {
    if (!raiz.firstElementChild || raiz.querySelector('.pronto-s')) return
    observa.disconnect()
    requestAnimationFrame(() => setTimeout(() => { if (raiz.firstElementChild) void nativo.listo().catch(() => {}) }, 300))
  }
  const observa = new MutationObserver(mira)
  observa.observe(raiz, { childList: true, subtree: true })
  mira()
}

/** Construida y servida, la app queda guardada en el teléfono para abrirse sin señal (`public/sw.js`). Al desarrollar estorbaría. */
export function prepararSinRed() {
  // En la app las pantallas ya van en el teléfono: sin service worker.
  if (import.meta.env.MODE === 'movil') return diceListo()
  if (!import.meta.env.PROD || import.meta.env.MODE === 'ficticia' || !('serviceWorker' in navigator)) return
  // La primera vez las escenas ya se pidieron sin él: se repasan, que salen de la copia del navegador, para que queden también guardadas.
  if (!navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { for (const r of performance.getEntriesByType('resource')) if (new URL(r.name).pathname.startsWith('/escenas/')) void fetch(r.name).catch(() => {}) }, { once: true })
  const registrar = () => void navigator.serviceWorker.register('/sw.js').catch(() => {})
  if (document.readyState === 'complete') registrar()
  else addEventListener('load', registrar, { once: true })
}
