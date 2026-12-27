/**
 * Suma las capas de luz de un edificio y las revela en un lienzo 2D. Un solo contexto WebGL para toda la página: las vistas previas del
 * técnico no abren uno cada una. Misma cuenta que packages/escenas/fuente/revelado.py. Sin WebGL quedan las imágenes de respaldo.
 */
import type { EscenaId, Tipo } from '../datos/modelo.ts'
import { SinDibujo } from './otraVez.ts'
type Capas = Record<string, { archivo: string; escala: number }>
export interface Paquete {
  id: string; ancho: number; alto: number; alfa: string; capas: Capas; curva: number[][]
  variantes: Record<Tipo, { recorte?: number[]; capas?: Record<string, string> }>
  detalle: { recorte: number[]; ancho: number; alto: number; alfa: string; capas: Record<string, string>; variantes: Record<Tipo, { recorte?: number[]; capas?: Record<string, string> }> }
  anclajes: Record<'paneles' | 'inversor' | 'bateria' | 'medidor' | 'casa' | 'red', { x: number; y: number }>
  flujos: Record<'paneles_inversor' | 'bateria_inversor' | 'red_inversor' | 'inversor_casa', { tramos: { oculto: boolean; puntos: number[][] }[] }>
  caja: number[]; alero: number; equipos: number[]
}
const BASE = `${import.meta.env.BASE_URL}escenas`
const paquetes = new Map<string, Promise<Paquete>>()
export const rutaPaquete = (id: EscenaId) => `${BASE}/${id}/escena.json`
/** Si no llegó, se vuelve a pedir la próxima vez: sin señal no se queda sin casa para siempre. */
export const paqueteDe = (id: EscenaId) => { let p = paquetes.get(id); if (!p) paquetes.set(id, (p = fetch(rutaPaquete(id)).then((r) => { if (!r.ok) throw r; return r.json() as Promise<Paquete> }).catch(() => { paquetes.delete(id); throw new SinDibujo(rutaPaquete(id)) }))); return p }

const SOLES = ['sol0', 'sol1', 'sol2', 'sol3', 'sol4', 'sol5', 'sol6'], T_SOL = [0.035, 0.16, 0.33, 0.5, 0.67, 0.84, 0.965]
function pesosDe(d: number, nubes: number, luces: number, tabla: number[][]) {
  const x = Math.min(1.5, Math.max(-0.5, d)), i = Math.max(1, tabla.findIndex((f) => f[0]! >= x)), a = tabla[i - 1]!, b = tabla[i]!, k = (x - a[0]!) / (b[0]! - a[0]!), v = (n: number) => a[n]! + (b[n]! - a[n]!) * k
  const sol = v(1) * (1 - 0.94 * nubes), w: Record<string, number> = { cielo: v(2) * (1 + 0.35 * nubes), crepusculo: v(3) * (1 - 0.4 * nubes), noche: v(4) * (1 - 0.5 * nubes), interior: v(5) * luces, exterior: v(6) * luces }
  if (sol > 0) { let s = T_SOL.findIndex((t) => t >= x) - 1; s = x >= T_SOL.at(-1)! ? 5 : Math.min(5, Math.max(0, s)); const f = Math.min(1, Math.max(0, (x - T_SOL[s]!) / (T_SOL[s + 1]! - T_SOL[s]!))); w[SOLES[s]!] = sol * (1 - f); w[SOLES[s + 1]!] = sol * f }
  for (const c in w) if (!(w[c]! > 1e-4)) delete w[c]
  return { w, expo: v(7) }
}
const VERT = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv=p*.5+.5; gl_Position=vec4(p,0.,1.); }`
const FRAG = `#version 300 es
precision highp float; in vec2 uv; out vec4 sal; uniform sampler2D c0,c1,c2,c3,c4,c5,c6,alfa; uniform float w[7]; uniform float expo, gris, apagon;
const mat3 A=mat3(.8424790622530940,.0784335999999992,.0792237451477643,.0423282422610123,.8784686364697720,.0791661274605434,.0423756549057051,.0784336,.8791429737931040);
vec3 agx(vec3 v){ v=log2(max(transpose(A)*v,1e-10)); v=clamp((v+12.47393)/16.499999,0.,1.); vec3 a=v*v,b=a*a; v=15.5*b*a-40.14*b*v+31.96*b-6.868*a*v+.4298*a+.1191*v-.00232;
 float l=dot(v,vec3(.2126,.7152,.0722)); v=max(l+(v-l)*1.12,0.); v=mix(.5*pow(2.*v,vec3(1.2)),1.-.5*pow(max(2.-2.*v,0.),vec3(1.2)),step(.5,v)); return clamp(inverse(transpose(A))*v,0.,1.); }
vec3 q(vec3 t){ return t*t; }
void main(){ vec2 u=vec2(uv.x,uv.y); float a=texture(alfa,u).r; vec3 s=q(texture(c0,u).rgb)*w[0]+q(texture(c1,u).rgb)*w[1]+q(texture(c2,u).rgb)*w[2]+q(texture(c3,u).rgb)*w[3]+q(texture(c4,u).rgb)*w[4]+q(texture(c5,u).rgb)*w[5]+q(texture(c6,u).rgb)*w[6];
 vec3 r=agx(s*expo/max(a,1e-3)); float l=dot(r,vec3(.2126,.7152,.0722)); r=mix(r,vec3(l)*vec3(.95,.98,1.05),gris); sal=vec4(r*a,a); }`

/** Preguntar dónde está cada uno para la fila de órdenes: se pregunta una vez. */
const sitios = new Map<string, WebGLUniformLocation | null>()
let gl: WebGL2RenderingContext | null | undefined, prog: WebGLProgram, lona: HTMLCanvasElement
const abrir = () => {
  if (gl !== undefined) return gl
  lona = document.createElement('canvas'); gl = lona.getContext('webgl2', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' })
  if (!gl) return null
  prog = gl.createProgram()!
  for (const [t, f] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const s = gl.createShader(t)!; gl.shaderSource(s, f); gl.compileShader(s); gl.attachShader(prog, s) }
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(prog)); return (gl = null) }
  gl.useProgram(prog); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const l = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  lona.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gl = undefined; texturas.clear(); sitios.clear() })
  return gl
}
const imagen = async (url: string, w?: number, h?: number) => { const r = await fetch(url).catch(() => null), b = r?.ok && await r.blob().catch(() => null); if (!b) throw new SinDibujo(url); return createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY', ...(w ? { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' as const } : {}) }) }
/** Texturas con tope: se sueltan las que hace más que no se usan. */
const texturas = new Map<string, Promise<WebGLTexture>>(), TOPE = 72
async function textura(clave: string, hace: () => Promise<ImageBitmap | OffscreenCanvas>) {
  const g = abrir()!; let t = texturas.get(clave)
  if (t) { texturas.delete(clave); texturas.set(clave, t); return t }
  t = hace().then((img) => { const x = g.createTexture()!; g.activeTexture(g.TEXTURE8); g.bindTexture(g.TEXTURE_2D, x); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, img); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]] as const) g.texParameteri(g.TEXTURE_2D, k, v); if ('close' in img) img.close(); return x })
  texturas.set(clave, t); const esta = t; esta.catch(() => { if (texturas.get(clave) === esta) texturas.delete(clave) })
  if (texturas.size > TOPE) { const [v, viejo] = texturas.entries().next().value!; texturas.delete(v); viejo.then((x) => g.deleteTexture(x)).catch(() => {}) }
  return t
}
/** Pega sobre la base el recorte del tipo de sistema (sin batería, sin calle). La imagen ya viene boca abajo. */
async function conVariante(base: string, encima: string | undefined, rec: number[] | undefined, W: number, H: number, w: number, h: number) {
  const a = await imagen(base, w === W ? undefined : w, h)
  if (!encima || !rec) return a
  const k = w / W, b = await imagen(encima), c = new OffscreenCanvas(w, h), x = c.getContext('2d')!
  x.drawImage(a, 0, 0); x.clearRect(rec[0]! * k, h - (rec[1]! + rec[3]!) * k, rec[2]! * k, rec[3]! * k); x.drawImage(b, rec[0]! * k, h - (rec[1]! + rec[3]!) * k, rec[2]! * k, rec[3]! * k); a.close(); b.close()
  return c
}
export interface Luz { escena: EscenaId; tipo: Tipo; d: number; nubes?: number; luces?: number; gris?: number; detalle?: boolean; ancho?: number; /** Mientras se arrastra la hora: más pequeña, que nadie mira un ladrillo en movimiento. Al parar se revela entera. */ deprisa?: boolean }
/** El ancho en movimiento, en píxeles. Las casas pequeñas de una pantalla van todas al mismo: cambiar el tamaño del lienzo cuesta más que revelarlas. */
const enMarcha = (ancho: number) => (ancho <= 960 ? 480 : 750)
let cola: Promise<unknown> = Promise.resolve()
/** Revela y copia en `destino`. Las peticiones van en fila; `vigente` descarta las que ya no hacen falta. */
export function revelar(destino: HTMLCanvasElement, l: Luz, vigente: () => boolean = () => true): Promise<boolean> {
  const p = cola.then(async () => {
    if (!vigente()) return false
    const g = abrir(), pq = await paqueteDe(l.escena)
    if (!g) throw new Error('sin WebGL')
    const { w, expo } = pesosDe(l.d, l.nubes ?? 0, l.luces ?? 1, pq.curva), D = pq.detalle, W = l.detalle ? D.ancho : pq.ancho, H = l.detalle ? D.alto : pq.alto
    const ancho = l.detalle ? W : Math.min(W, l.ancho ?? W), alto = Math.round((H * ancho) / W), v = l.detalle ? D.variantes[l.tipo] : pq.variantes[l.tipo], dir = `${BASE}/${l.escena}/`
    const nombres = Object.keys(w).filter((k) => pq.capas[k]).slice(0, 7)
    const T = await Promise.all([...nombres.map((k) => { const f = l.detalle ? D.capas[k]! : pq.capas[k]!.archivo; return textura(`${l.escena}|${l.tipo}|${l.detalle ? 'D' : ancho}|${k}`, () => conVariante(dir + f, v?.capas?.[k] && dir + v.capas[k], v?.recorte, W, H, ancho, alto)) }), textura(`${l.escena}|${l.detalle ? 'D' : ancho}|alfa`, () => imagen(dir + (l.detalle ? D.alfa : pq.alfa), ancho === W ? undefined : ancho, alto))])
    if (!vigente()) return false
    const k = l.deprisa ? Math.min(1, enMarcha(ancho) / ancho) : 1, w1 = Math.round(ancho * k), h1 = Math.round(alto * k)
    if (lona.width !== w1 || lona.height !== h1) { lona.width = w1; lona.height = h1 }
    g.viewport(0, 0, w1, h1); g.useProgram(prog); const u = (n: string) => { let q = sitios.get(n); if (q === undefined) sitios.set(n, (q = g.getUniformLocation(prog, n))); return q }
    for (let i = 0; i < 7; i++) { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, T[Math.min(i, nombres.length - 1)]!); g.uniform1i(u(`c${i}`), i); g.uniform1f(u(`w[${i}]`), i < nombres.length ? w[nombres[i]!]! * pq.capas[nombres[i]!]!.escala : 0) }
    g.activeTexture(g.TEXTURE7); g.bindTexture(g.TEXTURE_2D, T.at(-1)!); g.uniform1i(u('alfa'), 7); g.uniform1f(u('expo'), expo); g.uniform1f(u('gris'), l.gris ?? 0)
    g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.drawArrays(g.TRIANGLES, 0, 3)
    if (destino.width !== w1 || destino.height !== h1) { destino.width = w1; destino.height = h1 }
    const c = destino.getContext('2d')!; c.clearRect(0, 0, w1, h1); c.drawImage(lona, 0, 0)
    return true
  })
  cola = p.catch(() => {})
  return p
}
export const respaldo = (id: EscenaId, noche: boolean) => `${BASE}/${id}/respaldo-${noche ? 'noche' : 'dia'}.webp`
/** Esquinas redondeadas del recorrido de un cable, en píxeles de la imagen. */
export function cable(pq: Paquete, f: keyof Paquete['flujos'], radio = 11): string[] {
  const t = pq.flujos[f]; if (!t) return []
  return t.tramos.filter((z) => !z.oculto).map((z) => {
    const p = z.puntos.map((q) => [q[0]! * pq.ancho, q[1]! * pq.alto] as const); let d = `M${p[0]![0].toFixed(1)} ${p[0]![1].toFixed(1)}`
    for (let i = 1; i < p.length - 1; i++) { const a = p[i - 1]!, q = p[i]!, b = p[i + 1]!, h = (o: readonly [number, number]) => { const L = Math.hypot(o[0] - q[0], o[1] - q[1]) || 1, k = Math.min(radio, L / 2) / L; return `${(q[0] + (o[0] - q[0]) * k).toFixed(1)} ${(q[1] + (o[1] - q[1]) * k).toFixed(1)}` }; d += `L${h(a)}Q${q[0].toFixed(1)} ${q[1].toFixed(1)} ${h(b)}` }
    return d + `L${p.at(-1)![0].toFixed(1)} ${p.at(-1)![1].toFixed(1)}`
  })
}
