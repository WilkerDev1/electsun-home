import { descarga } from './descarga.ts'

/** Guarda un SVG de la página como PNG al doble de tamaño, con sus colores ya resueltos. */
export async function guardarImagen(svg: SVGSVGElement, nombre: string, fondo: string) {
  const c = svg.cloneNode(true) as SVGSVGElement, A = [svg, ...svg.querySelectorAll('*')], B = [c, ...c.querySelectorAll('*')], P = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'font-size', 'font-weight', 'color', 'stop-color', 'stop-opacity']
  A.forEach((a, i) => { const s = getComputedStyle(a), b = B[i] as SVGElement; b.setAttribute('style', P.map((k) => `${k}:${s.getPropertyValue(k)}`).join(';') + ';font-family:system-ui,sans-serif') })
  const v = svg.viewBox.baseVal, w = v.width || svg.clientWidth, h = v.height || svg.clientHeight; c.setAttribute('width', String(w)); c.setAttribute('height', String(h)); c.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(c)); await img.decode()
  const L = document.createElement('canvas'); L.width = w * 2; L.height = h * 2; const g = L.getContext('2d')!; g.fillStyle = fondo; g.fillRect(0, 0, L.width, L.height); g.drawImage(img, 0, 0, L.width, L.height)
  const b = await new Promise<Blob | null>((r) => L.toBlob(r, 'image/png')); if (b) descarga(b, nombre)
}
