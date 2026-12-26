const LADO = 1920
/** El navegador abre la cámara del teléfono (o pide un archivo en una computadora). Se achica antes de guardar: con datos móviles importa. */
export const tomarFoto = () => new Promise<string | null>((si, no) => {
  const i = document.createElement('input')
  i.type = 'file'; i.accept = 'image/*'; i.capture = 'environment'
  i.oncancel = () => si(null)
  i.onchange = () => { const f = i.files?.[0]; if (!f) return si(null); achicar(f).then((b) => si(URL.createObjectURL(b)), no) }
  i.click()
})
/** Pasar por el lienzo además le quita la ubicación y lo demás que guarda la cámara. */
async function achicar(f: File): Promise<Blob> {
  const b = await createImageBitmap(f, { imageOrientation: 'from-image' }), k = Math.min(1, LADO / Math.max(b.width, b.height)), c = document.createElement('canvas')
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k)
  c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height)
  return new Promise((si, no) => c.toBlob((x) => (x ? si(x) : no(new Error('No pudimos leer esa foto.'))), 'image/jpeg', 0.82))
}
