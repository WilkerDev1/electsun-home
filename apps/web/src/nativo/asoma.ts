/**
 * La pantalla de antes, asomando detrás mientras el dedo vuelve atrás. La de verdad ya no está montada: al irse de una pantalla se guarda una copia de lo
 * que se veía de ella, y el gesto mueve dos copias, la de ahora y la de antes. Lo que hay debajo no se toca, así que arrepentirse a mitad no pierde nada.
 */
export interface Foto { nodo: DocumentFragment; y: number; /** Lo que tenía desplazado por dentro. */ corre: [Element, number, number][] }
interface Entrada { key: string; index: number }
const nav = () => (globalThis as { navigation?: { currentEntry: Entrada | null; entries: () => Entrada[] } }).navigation
const fotos = new Map<string, Foto>(), CUANTAS = 5, AIRE = 60, FUERA = '.sobre, .avisos, .demo, .pu-red, .asoma, style, script'
/** Lo que se ha desplazado por dentro. Preguntárselo a cada pieza al copiar costaba más que copiarlas. */
const corridos = new Set<Element>()
export const sigueCorridos = () => addEventListener('scroll', (e) => { if (e.target instanceof Element) corridos.add(e.target) }, { capture: true, passive: true })
const APARTE = `canvas, input, textarea, ${FUERA}`
/** Copia de lo que se ve, y solo de eso: de lo que queda por encima o por debajo va el hueco, para que nada se mueva. */
export function fotografia(raiz: Element): Foto {
  const nodo = document.createDocumentFragment(), corre: Foto['corre'] = [], alto = innerHeight; for (const c of corridos) if (!c.isConnected) corridos.delete(c)
  const conRollo = (n: Element) => { for (const c of corridos) if (n.contains(c)) return true; return false }, pinta = (c: HTMLImageElement) => { c.decoding = 'sync'; c.loading = 'eager' }
  const copia = (n: Element): Element => {
    if (n instanceof HTMLCanvasElement) { const c = n.cloneNode(false) as HTMLCanvasElement; if (n.width && n.height) c.getContext('2d')?.drawImage(n, 0, 0); return c }
    if (n instanceof SVGElement || n instanceof HTMLTableElement) return n.cloneNode(true) as Element
    if (n instanceof HTMLImageElement) { const c = n.cloneNode(false) as HTMLImageElement; pinta(c); return c }
    const r = n.getBoundingClientRect()
    // Lo que se ve entero y no tiene nada especial va de una vez, sin medir lo de dentro.
    if (r.height > 0 && r.top >= -AIRE && r.bottom <= alto + AIRE && !n.querySelector(APARTE) && !conRollo(n)) { const c = n.cloneNode(true) as Element; c.removeAttribute('id'); c.querySelectorAll('img').forEach(pinta); return c }
    const c = n.cloneNode(false) as HTMLElement; c.removeAttribute('id'); c.removeAttribute('autofocus')
    if (r.height > 0 && (r.bottom < -AIRE || r.top > alto + AIRE) && getComputedStyle(n).position !== 'fixed') { c.style.boxSizing = 'border-box'; c.style.height = c.style.minHeight = `${r.height}px`; return c }
    if (n.scrollLeft || n.scrollTop) corre.push([c, n.scrollLeft, n.scrollTop])
    if (n instanceof HTMLInputElement && n.type !== 'file') (c as HTMLInputElement).value = n.value
    if (n instanceof HTMLTextAreaElement) { (c as HTMLTextAreaElement).value = n.value; return c }
    for (const h of n.childNodes) if (h.nodeType === 3) c.append(h.cloneNode()); else if (h.nodeType === 1 && !(h as Element).matches(FUERA)) c.append(copia(h as Element))
    return c
  }
  for (const h of raiz.children) if (!h.matches(FUERA)) nodo.append(copia(h))
  return { nodo, y: scrollY, corre }
}
const raiz = () => document.getElementById('raiz')!
/** Se va a dejar esta pantalla. `encima`: cuántas entradas del historial eran de hojas suyas. */
export function recuerda(encima: number) {
  const N = nav(), i = N?.currentEntry?.index; if (!N || i === undefined) return
  const k = N.entries()[i - encima]?.key; if (!k) return
  fotos.delete(k); fotos.set(k, fotografia(raiz())); if (fotos.size > CUANTAS) fotos.delete(fotos.keys().next().value!)
}
/** Cambió la cuenta: las copias de lo que veía la anterior no vuelven a asomar. */
export const olvidaFotografias = () => fotos.clear()
const deAntes = () => { const N = nav(), i = N?.currentEntry?.index; return N && i ? fotos.get(N.entries()[i - 1]!.key) ?? null : null }

const LLEGA = 'cubic-bezier(.05,.7,.1,1)', cuadro = () => new Promise((r) => requestAnimationFrame(r)), pausa = (ms: number) => new Promise((r) => setTimeout(r, ms))
export interface Asoma { lleva: (k: number) => void; cancela: () => void; hecho: (cambia: () => void) => Promise<void>; fuera: () => void }
export function asoma(borde: 'izq' | 'der'): Asoma {
  const caja = document.createElement('div'), w = innerWidth, s = borde === 'izq' ? 1 : -1, franja = getComputedStyle(document.body).paddingTop; caja.className = 'asoma'; caja.inert = true; caja.setAttribute('aria-hidden', 'true')
  const capa = (f: Foto | null, clase: string) => { const c = document.createElement('div'), d = document.createElement('div'); c.className = `as-capa ${clase}`; if (f) { d.style.marginTop = `${-f.y}px`; d.style.paddingTop = franja; d.append(f.nodo) } c.append(d); return { c, d } }
  const antes = deAntes(), ahora = fotografia(raiz()), detras = capa(antes, 'as-detras'), velo = document.createElement('div'), delante = document.createElement('div'), dentro = document.createElement('div')
  velo.className = 'as-velo'; delante.className = 'as-capa as-delante'; dentro.style.marginTop = `${-ahora.y}px`; dentro.style.paddingTop = franja; dentro.append(ahora.nodo); delante.append(dentro)
  caja.append(detras.c, velo, delante); document.body.append(caja); for (const [n, x, y] of [...(antes?.corre ?? []), ...ahora.corre]) { n.scrollLeft = x; n.scrollTop = y }
  let k = 0, viva = true
  const D = (v: number) => ({ scale: `${1 - 0.1 * v}`, translate: `${s * Math.max(0, w / 20 - 8) * v}px 0` }), A = (v: number) => ({ scale: `${0.94 + 0.02 * v}` }), fuera = () => { if (!viva) return; viva = false; caja.remove(); /* La copia vuelve a su sitio: si no se llegó a volver, hará falta otra vez. */ if (antes) antes.nodo.append(...detras.d.childNodes) }
  const lleva = (v: number) => { k = v; Object.assign(delante.style, D(v)); Object.assign(detras.c.style, A(v)); velo.style.opacity = `${0.8 - 0.45 * v}` }; lleva(0)
  return {
    lleva, fuera,
    cancela: () => { const t = { duration: 220, easing: LLEGA, fill: 'forwards' as const }; velo.animate({ opacity: 0.8 }, t); detras.c.animate(A(0), t); delante.animate(D(0), t).finished.then(fuera, fuera) },
    // Las animaciones las lleva la gráfica del teléfono: aunque montar la pantalla cueste, no se paran.
    hecho: async (cambia) => {
      const t = { duration: 280, easing: LLEGA, fill: 'forwards' as const }; velo.animate({ opacity: 0 }, t); const llega = detras.c.animate({ scale: '1', borderRadius: '0px' }, t)
      delante.animate([{ ...D(k), opacity: 1 }, { opacity: 0, offset: 0.45 }, { scale: '.86', translate: `${s * 112}px 0`, opacity: 0 }], { ...t, easing: 'cubic-bezier(.2,0,0,1)' })
      await cuadro(); await cuadro(); cambia(); await llega.finished.catch(() => {})
      // La casa grande llega dibujada: se la espera un momento.
      if (caja.querySelector('.as-detras canvas')) for (let i = 0; i < 12 && viva && !raiz().querySelector('canvas[data-lista=true]'); i++) await pausa(25)
      await cuadro(); if (viva) caja.animate({ opacity: 0 }, { duration: antes ? 90 : 160, fill: 'forwards' }).finished.then(fuera, fuera)
    },
  }
}
