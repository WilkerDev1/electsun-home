/** En la web exportada, la app queda guardada en el teléfono para abrirse sin señal (`public/sw.js`). Al desarrollar estorbaría. */
export function prepararSinRed() {
  if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
  const registrar = () => void navigator.serviceWorker.register('/sw.js').catch(() => {})
  if (document.readyState === 'complete') registrar()
  else addEventListener('load', registrar, { once: true })
}
