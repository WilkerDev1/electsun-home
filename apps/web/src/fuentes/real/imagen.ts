/** Una imagen en un lienzo, y del lienzo a un archivo. */

export const enUrl = (c: HTMLCanvasElement, calidad = 0.85) => new Promise<string>((si, no) => c.toBlob((b) => (b ? si(URL.createObjectURL(b)) : no(new Error('No se pudo hacer la imagen.'))), 'image/jpeg', calidad))
/** Dibuja una imagen llenando el lienzo, centrada: lo mismo que se ve en pantalla, para que lo marcado caiga en su sitio. */
export function llena(x: CanvasRenderingContext2D, i: CanvasImageSource, iw: number, ih: number) { const { width: w, height: h } = x.canvas, k = Math.max(w / iw, h / ih); x.drawImage(i, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k) }
