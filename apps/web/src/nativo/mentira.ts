/**
 * Un binario de mentira para ver las pantallas en Chromium como en la app: contesta a las órdenes desde `window.electsunNativo`, como el de verdad, pinta la barra de la hora
 * y la de gestos, saca un teclado al escribir y manda el gesto de atrás al arrastrar desde un borde. Al desarrollar, con `?movil=1`.
 * La función va sola, sin nada de fuera: los guiones de `herramientas/` la meten también en la app construida (`movil.mjs`).
 */
export interface Mandos { ordenes: { orden: string; con: Record<string, unknown> }[]; atiende: boolean; fondo: string; salio: number; atras: (fase: string, p?: number, borde?: string) => void; bordes: (b: Partial<Record<'arriba' | 'abajo' | 'izq' | 'der' | 'teclado', number>>) => void }
export function mentira(o: { arriba?: number; abajo?: number; izq?: number; der?: number; teclado?: number; pinta?: boolean } = {}) {
  const G = globalThis as unknown as Record<string, unknown> & Window, C: Record<string, ((x: unknown) => void)[]> = {}, caja = new Map<string, string>()
  const B = { arriba: o.arriba ?? 36, abajo: o.abajo ?? 24, izq: o.izq ?? 0, der: o.der ?? 0, teclado: 0 }, ALTO = o.teclado ?? 312
  const manda = (que: string, x: unknown) => { for (const f of [...(C[que] ?? [])]) f(x) }
  const M: Mandos = { ordenes: [], atiende: false, fondo: 'claro', salio: 0, atras: (fase, p = 0, borde = 'izq') => { if (!M.atiende) { if (fase === 'hecho') M.salio++; return } manda('atras', { fase, p, borde }) }, bordes: (b) => { Object.assign(B, b); manda('bordes', { ...B }); dibuja() } }
  const hace: Record<string, (c: Record<string, unknown>) => unknown> = {
    capa: () => ({ capa: 2, version: '0.0.0', paquete: null, canal: 'pruebas' }), atras: (c) => { M.atiende = !!c.atiende }, barras: (c) => { M.fondo = String(c.fondo); dibuja() },
    actualiza_mira: () => (G.__novedad as object | undefined) ?? { pantallas: null, apk: null, fallo: null }, actualiza_instala: () => ({ que: 'nada' }),
    archivo_abre: () => undefined, archivo_comparte: () => undefined,
    camara_estado: () => (G.__camara as string | undefined) ?? 'dado', camara_ajustes: () => undefined,
    avisos_estado: () => (G.__avisos as object | undefined) ?? { permiso: 'dado', canales: { mio: true, grave: true, aviso: true, trabajo: true, silencio: true }, despierta: true }, avisos_ajustes: () => undefined, avisos_mira: () => undefined,
    avisos_pide: () => { G.__avisos = { canales: { mio: true, grave: true, aviso: true, trabajo: true, silencio: true }, despierta: true, ...(G.__avisos as object | undefined), permiso: 'dado' } },
    reloj_estado: () => (G.__relojes as object | undefined) ?? [], reloj_pon: (c) => { G.__relojes = ((G.__relojes as { id: string }[] | undefined) ?? []).map((r) => (r.id === c.id ? { ...r, quitado: !c.si, vinculo: null } : r)); queueMicrotask(() => manda('reloj', {})) },
    enlace_toma: () => { const e = (G.__enlace as string | undefined) ?? null; delete G.__enlace; return e },
    secreto_lee: (c) => caja.get(String(c.clave)) ?? null, secreto_guarda: (c) => { caja.set(String(c.clave), String(c.valor)) }, secreto_borra: (c) => { caja.delete(String(c.clave)) },
  }
  const pide = (orden: string, con: Record<string, unknown> = {}) => { M.ordenes.push({ orden, con }); if (M.ordenes.length > 400) M.ordenes.shift(); return Promise.resolve(hace[orden]?.(con) ?? null) }
  G.electsunNativo = {
    capa: () => pide('capa'), listo: () => pide('listo'), barras: (c: Record<string, unknown>) => pide('barras', c), vibra: (c: Record<string, unknown>) => pide('vibra', c), atras: (c: Record<string, unknown>) => pide('atras', c),
    secreto: { lee: (clave: string) => pide('secreto_lee', { clave }), guarda: (clave: string, valor: string) => pide('secreto_guarda', { clave, valor }), borra: (clave: string) => pide('secreto_borra', { clave }) },
    actualiza: { mira: () => pide('actualiza_mira'), instala: () => pide('actualiza_instala') },
    archivos: { abre: (c: Record<string, unknown>) => pide('archivo_abre', c), comparte: (c: Record<string, unknown>) => pide('archivo_comparte', c) },
    camara: { estado: () => pide('camara_estado'), ajustes: () => pide('camara_ajustes') },
    // `__sinAvisos`: un binario de antes de que supiera avisar.
    ...(G.__sinAvisos ? {} : { avisos: { estado: () => pide('avisos_estado'), pide: () => pide('avisos_pide'), ajustes: (canal?: string) => pide('avisos_ajustes', { canal }), mira: () => pide('avisos_mira') } }), enlace: { toma: () => pide('enlace_toma') }, reloj: { estado: () => pide('reloj_estado'), pon: (id: string, si: boolean) => pide('reloj_pon', { id, si }) },
    al: (que: string, f: (x: unknown) => void) => { (C[que] ??= []).push(f); if (que === 'bordes') queueMicrotask(() => f({ ...B })); return () => { C[que] = C[que]!.filter((q) => q !== f) } },
  }
  G.__movil = M
  // ── Lo que pinta el sistema por encima ──
  let raiz: HTMLElement | null = null
  function dibuja() {
    if (o.pinta === false || !document.documentElement) return
    if (!raiz) { raiz = document.createElement('div'); raiz.id = 'movil-de-mentira'; raiz.setAttribute('aria-hidden', 'true'); raiz.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;view-transition-name:none' }
    if (!raiz.isConnected) document.documentElement.append(raiz)
    const c = M.fondo === 'claro' ? '#0b0f16' : '#fff', t = B.teclado
    raiz.innerHTML = `<div style="position:absolute;inset:0 0 auto;height:${B.arriba}px;display:flex;align-items:center;justify-content:space-between;padding:0 ${24 + B.der}px 0 ${24 + B.izq}px;color:${c};font:600 14px/1 sans-serif"><span>10:24</span><span style="position:absolute;left:50%;width:18px;height:18px;margin-left:-9px;border-radius:9px;background:#000"></span><span style="letter-spacing:2px">▲◢▮</span></div>`
      + (t ? `<div style="position:absolute;inset:auto 0 0;height:${t}px;background:#c9ced8;border-top:1px solid #9aa3b2;color:#333;font:14px sans-serif;display:grid;place-items:center">teclado</div>` : '')
      + `<div style="position:absolute;left:50%;bottom:${Math.max(4, B.abajo / 2 - 2)}px;width:108px;height:4px;margin-left:-54px;border-radius:2px;background:${t ? '#0b0f16' : c}"></div>`
  }
  const escribe = (n: EventTarget | null) => !!(n as Element | null)?.matches?.('input:not([type=checkbox],[type=radio],[type=range],[type=file],[type=date],[type=time]), textarea') && !(n as HTMLInputElement).readOnly
  // Como el WebView: un campo que se enfoca solo, sin que nadie haya tocado, no saca el teclado.
  addEventListener('focusin', (e) => { if (escribe(e.target) && navigator.userActivation?.hasBeenActive !== false) M.bordes({ teclado: ALTO }) }); addEventListener('focusout', (e) => { if (escribe(e.target) && !escribe(e.relatedTarget)) M.bordes({ teclado: 0 }) })
  // ── El gesto, arrastrando desde un borde. Al medir no: escuchar así frena el desplazamiento, y el binario no lo hace ──
  if (o.pinta === false) return
  let de: { x: number; borde: 'izq' | 'der'; p: number } | null = null
  const deja = (e: Event) => { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault() }
  addEventListener('touchstart', (e) => { const x = e.touches[0]!.clientX; if (e.touches.length > 1 || (x > 20 && x < innerWidth - 20)) return; deja(e); de = { x, borde: x <= 20 ? 'izq' : 'der', p: 0 }; M.atras('empieza', 0, de.borde) }, { capture: true, passive: false })
  addEventListener('touchmove', (e) => { if (!de) return; deja(e); de.p = Math.min(1, Math.max(0, Math.abs(e.touches[0]!.clientX - de.x) / (innerWidth * 0.8))); M.atras('avanza', de.p, de.borde) }, { capture: true, passive: false })
  addEventListener('touchend', (e) => { if (!de) return; deja(e); M.atras(de.p > 0.12 ? 'hecho' : 'cancela', de.p, de.borde); de = null }, { capture: true, passive: false })
  if (document.body) dibuja(); else addEventListener('DOMContentLoaded', dibuja)
}
