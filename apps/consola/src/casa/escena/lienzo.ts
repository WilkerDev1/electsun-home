import type { Api } from '@electsun/contratos'
import { pesosDe, type Capa, type Pesos } from './luz'
import { sentido, TRAMOS, velocidad, type Tramo } from './flujos'
import { alDespertar, reposa } from '../../reposo'
import { cableDe, type Camara, type Paquete } from './paquete'

/**
 * Visor WebGL de un edificio. Suma las capas de luz una sola vez por cambio de hora y guarda el resultado;
 * en cada cuadro solo se copia esa imagen y se dibujan los pulsos. Si no hay pulsos ni cambios, no dibuja.
 * Los pulsos van a 30 por segundo; solo mientras la vista se mueve va a todo lo que dé la pantalla.
 */
const MAX = 7, CUADRO = 1000 / 31
/** Aumento desde el que la imagen normal se queda corta y se pide el detalle. */
const CERCA = 1.4
/** Distancia entre pulsos, en anchos de imagen. */
const PASO = 0.052
const VERT = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv = p*.5+.5; gl_Position = vec4(p,0.,1.); }`

const SUMA = `#version 300 es
precision highp float; in vec2 uv; out vec4 sal;
uniform sampler2D c[${MAX}]; uniform vec3 w[${MAX}]; uniform int n; uniform sampler2D alfa; uniform float expo;
const mat3 A = mat3(.8424790622530940,.0784335999999992,.0792237451477643,.0423282422610123,.8784686364697720,.0791661274605434,.0423756549057051,.0784336,.8791429737931040);
vec3 agx(vec3 v){
  v = log2(max(transpose(A)*v, 1e-10)); v = clamp((v+12.47393)/(4.026069+12.47393),0.,1.);
  vec3 a=v*v, b=a*a; v = 15.5*b*a-40.14*b*v+31.96*b-6.868*a*v+.4298*a+.1191*v-.00232;
  float l = dot(v,vec3(.2126,.7152,.0722)); v = max(l+(v-l)*1.12,0.);
  v = mix(.5*pow(2.*v,vec3(1.2)), 1.-.5*pow(max(2.-2.*v,0.),vec3(1.2)), step(.5,v));
  return clamp(inverse(transpose(A))*v,0.,1.);
}
vec3 lee(int i){ vec3 t;
  if(i==0)t=texture(c[0],uv).rgb; else if(i==1)t=texture(c[1],uv).rgb; else if(i==2)t=texture(c[2],uv).rgb; else if(i==3)t=texture(c[3],uv).rgb;
  else if(i==4)t=texture(c[4],uv).rgb; else if(i==5)t=texture(c[5],uv).rgb; else t=texture(c[6],uv).rgb; return t*t; }
void main(){ float a = texture(alfa,uv).r; vec3 s=vec3(0.);
  for(int i=0;i<n;i++) s += lee(i)*w[i];
  s*=expo/max(a,1e-3);
  sal = vec4(agx(s)*a,a); }`

const COPIA = `#version 300 es
precision highp float; in vec2 uv; out vec4 sal; uniform sampler2D img, prof, det; uniform vec4 caja; uniform float cerca; uniform vec2 mira; uniform vec3 cam; uniform float apagada, opaco;
void main(){ vec2 u = vec2(uv.x,1.-uv.y), q = cam.xy+(u-.5)/cam.z; float z = texture(prof,q).r-.5; vec4 t = texture(img, q+mira*z);
  // Los equipos, a más resolución y con el borde fundido.
  if (cerca > 0.) { vec2 r = (q+mira*z-caja.xy)/caja.zw, o = smoothstep(vec2(0.),vec2(.06),min(r,1.-r)); t = mix(t, texture(det,r), o.x*o.y*cerca); }
  float l = dot(t.rgb,vec3(.2126,.7152,.0722)); t.rgb = mix(t.rgb, vec3(l)*vec3(.94,.98,1.06), apagada*.82);
  // Al acercarse, la imagen llega al borde del lienzo: se disuelve en el cielo.
  vec2 b = smoothstep(vec2(0.),vec2(.10,.16),min(u,1.-u)); sal = t*opaco*mix(1.,b.x*b.y,clamp((cam.z-1.)*2.5,0.,1.)); }`

const PULSO_V = `#version 300 es
in vec2 p; in vec2 n; in vec3 s; uniform float grosor, prop; uniform vec2 mira; uniform vec3 cam; out vec3 e;
void main(){ vec2 q = (p + n*grosor*s.y*vec2(1.,prop) - mira*.12 - cam.xy)*cam.z + .5; e = s; gl_Position = vec4(q.x*2.-1., 1.-q.y*2., 0., 1.); }`
const PULSO_F = `#version 300 es
precision highp float; in vec3 e; out vec4 sal; uniform vec3 color; uniform float fase, largo, fuerza, dir, dia, paso;
void main(){
  float s = dir>0. ? e.x : largo-e.x;
  float f = fract((s-fase)/paso); f = 1.-f;             // 0 en la cabeza, 1 en la cola
  float cola = pow(1.-f,3.2)*smoothstep(0.,.035,f);
  float r = abs(e.y), nucleo = smoothstep(.30,.10,r), halo = exp(-r*r*5.5);
  float bordes = smoothstep(0.,.008,e.x)*smoothstep(0.,.008,largo-e.x);
  float hilo = smoothstep(.20,.06,r)*mix(.42,.30,dia);
  float a = (hilo + cola*(nucleo + halo*mix(.62,.42,dia)))*bordes*fuerza*e.z;
  vec3 c = mix(color, vec3(1.), cola*nucleo*mix(.62,.38,dia));
  a = clamp(a,0.,1.); sal = vec4(c*a, a*mix(.45,.92,dia)); }`

export interface Estado {
  tipo: Api.TipoSistema
  d: number
  nubes: number
  luces: number
  /** Escena sin color cuando la lectura es vieja. */
  apagada: number
  flujos: Partial<Record<Tramo, number | null>>
  colores: Record<Tramo, readonly [number, number, number]>
  resaltado: Tramo | null
  /** A dónde mira: centro en fracción de la imagen y aumento. */
  camara: Camara
  quieto: boolean
}
export interface Lienzo {
  poner(e: Partial<Estado>): void
  mirar(x: number, y: number): void
  medir(): void
  cerrar(): void
}

const imagen = async (url: string) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`No se pudo cargar ${url}`)
  return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
}

/** Con ahorro de datos o red lenta solo se piden las capas de la hora que se mira. */
const redLenta = () => { const c = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection; return !!c && (c.saveData || /2g|3g/.test(c.effectiveType ?? '')) }

export async function abrirLienzo(lona: HTMLCanvasElement, base: string, inicial: Estado, alListo: () => void, alFallar: () => void): Promise<Lienzo> {
  const paquete = (await (await fetch(`${base}/escena.json`)).json()) as Paquete
  const gl = lona.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' })
  if (!gl) throw new Error('Sin WebGL 2')
  let cerrado = false
  const e: Estado = { ...inicial }
  const variante = paquete.variantes[inicial.tipo], detalle = paquete.detalle, varianteDet = detalle?.variantes[inicial.tipo]

  const programa = (v: string, f: string) => {
    const p = gl.createProgram()
    for (const [t, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) {
      const s = gl.createShader(t)!
      gl.shaderSource(s, src); gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
      gl.attachShader(p, s)
    }
    gl.linkProgram(p)
    const u = new Map<string, WebGLUniformLocation | null>()
    return { p, u: (n: string) => { if (!u.has(n)) u.set(n, gl.getUniformLocation(p, n)); return u.get(n)! } }
  }
  const suma = programa(VERT, SUMA), copia = programa(VERT, COPIA), pulso = programa(PULSO_V, PULSO_F)

  const cuadro = gl.createVertexArray(), bufer = gl.createBuffer()
  gl.bindVertexArray(cuadro); gl.bindBuffer(gl.ARRAY_BUFFER, bufer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  for (const pr of [suma, copia]) { const l = gl.getAttribLocation(pr.p, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0) }

  const textura = (img?: ImageBitmap) => {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    if (img) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v)
    return t
  }

  // ── Capas: primero las de esta hora, el resto después ──
  const texturas = new Map<string, WebGLTexture>(), pidiendo = new Map<string, Promise<void>>()
  /** Una capa es su imagen más, si el tipo de sistema lo pide, el recorte con sus equipos. */
  const cargar = (archivo: string, capa?: Capa, v = variante) => {
    let p = pidiendo.get(archivo)
    if (!p) {
      const encima = capa && v?.recorte ? v.capas?.[capa] : undefined
      pidiendo.set(archivo, p = Promise.all([imagen(`${base}/${archivo}`), encima ? imagen(`${base}/${encima}`) : null]).then(([img, parche]) => {
        if (!cerrado) {
          const t = textura(img)
          if (parche) gl.texSubImage2D(gl.TEXTURE_2D, 0, v!.recorte![0], v!.recorte![1], gl.RGBA, gl.UNSIGNED_BYTE, parche)
          texturas.set(archivo, t)
        }
        img.close(); parche?.close()
      }))
    }
    return p
  }
  const pesos = (d: number, nubes = e.nubes, luces = e.luces) => pesosDe(d, nubes, luces, paquete.curva)
  const cargarCapas = (w: Pesos) => (Object.keys(w) as Capa[]).flatMap((k) => { const a = paquete.capas[k]?.archivo; return a ? [cargar(a, k)] : [] })

  /** El detalle de los equipos solo se pide al acercarse, y solo con las capas de esa hora. */
  const cargarDetalle = async () => {
    if (!detalle || redLenta()) return
    const faltan = (Object.keys(pesos(e.d).pesos) as Capa[]).flatMap((k) => { const a = detalle.capas[k]; return a && !texturas.has(a) ? [cargar(a, k, varianteDet)] : [] })
    if (!texturas.has(detalle.alfa)) faltan.push(cargar(detalle.alfa))
    if (faltan.length) await Promise.all(faltan).catch(() => {})
    if (faltan.length && !cerrado) { sucia = true; pedir() }
  }

  type Lamina = { t: WebGLTexture; w: number; h: number }
  let revelada: Lamina | null = null, ampliada: Lamina | null = null, marco: WebGLFramebuffer | null = null, cerca = 0
  let sucia = true, cuadroPedido = 0, antes = 0, visible = true, listo = false, opaco = 0, viaja = false
  const mira = { x: 0, y: 0, ax: 0, ay: 0 }, cam: { x: number; y: number; k: number } = { ...inicial.camara }

  // ── Cables ──
  const cintas = TRAMOS.flatMap((tramo) => {
    const cable = cableDe(paquete, tramo)
    if (!cable) return []
    const pts = cable.puntos.map((q) => q.p), prop = paquete.alto / paquete.ancho, datos: number[] = []
    let s = 0
    pts.forEach((q, i) => {
      const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!
      const dx = b[0] - a[0], dy = (b[1] - a[1]) * prop, l = Math.hypot(dx, dy) || 1
      if (i) s += Math.hypot(q[0] - pts[i - 1]![0], (q[1] - pts[i - 1]![1]) * prop)
      for (const lado of [-1, 1]) datos.push(q[0], q[1], -dy / l, dx / l, s, lado, cable.puntos[i]!.visible)
    })
    const vao = gl.createVertexArray(), b = gl.createBuffer()
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(datos), gl.STATIC_DRAW)
    for (const [n, o, k] of [['p', 0, 2], ['n', 8, 2], ['s', 16, 3]] as const) { const l = gl.getAttribLocation(pulso.p, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 28, o) }
    return [{ tramo, signo: cable.signo, vao, n: pts.length * 2, largo: s, fase: Math.random(), fuerza: 0, dir: 1 }]
  })

  /** Suma las capas en una lámina de w × h y la devuelve; reutiliza la anterior si mide igual. */
  const revelar = (l: Lamina | null, w: number, h: number, archivo: (k: Capa) => string | undefined, alfa: string): Lamina => {
    const { pesos: w0, exposicion } = pesos(e.d)
    const capas = (Object.entries(w0) as [Capa, number][]).filter(([k]) => paquete.capas[k] && texturas.has(archivo(k) ?? '')).slice(0, MAX)
    marco ??= gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, marco)
    if (l?.w !== w || l.h !== h) {
      if (l) gl.deleteTexture(l.t)
      l = { t: textura(), w, h }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    }
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, l.t, 0)
    gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.useProgram(suma.p); gl.bindVertexArray(cuadro)
    capas.forEach(([k, peso], i) => {
      const c = paquete.capas[k]!, t = c.tinte ?? [1, 1, 1]
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texturas.get(archivo(k)!)!)
      gl.uniform1i(suma.u(`c[${i}]`), i); gl.uniform3f(suma.u(`w[${i}]`), t[0] * peso * c.escala, t[1] * peso * c.escala, t[2] * peso * c.escala)
    })
    for (let i = capas.length; i < MAX; i++) gl.uniform1i(suma.u(`c[${i}]`), 0)
    gl.activeTexture(gl.TEXTURE0 + MAX); gl.bindTexture(gl.TEXTURE_2D, texturas.get(alfa)!)
    gl.uniform1i(suma.u('alfa'), MAX); gl.uniform1i(suma.u('n'), capas.length); gl.uniform1f(suma.u('expo'), exposicion)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    return l
  }
  const componer = () => {
    const k = Math.max(1, e.camara.k)
    revelada = revelar(revelada, Math.min(paquete.ancho, Math.round(lona.width * k)), Math.min(paquete.alto, Math.round(lona.height * k)), (c) => paquete.capas[c]?.archivo, paquete.alfa)
    if (detalle && hayDetalle()) ampliada = revelar(ampliada, detalle.ancho, detalle.alto, (c) => detalle.capas[c], detalle.alfa)
  }
  /** Con una capa a medio llegar el recorte tendría otra luz: se espera a que estén todas. */
  const hayDetalle = () => !!detalle && e.camara.k > CERCA && texturas.has(detalle.alfa) && (Object.keys(pesos(e.d).pesos) as Capa[]).every((k) => !paquete.capas[k] || !texturas.has(paquete.capas[k]!.archivo) || texturas.has(detalle.capas[k] ?? ''))

  const dibujar = (t: number) => {
    cuadroPedido = 0
    if (cerrado || !visible || !listo) return
    if (!viaja && t - antes < CUADRO - 2) return pedir()
    const dt = Math.min(0.05, (t - antes) / 1000 || 0); antes = t
    // Cuánto se mueve cada cosa; al llegar a su sitio se deja de dibujar.
    let mueve = false
    const hacia = (a: number, b: number, k: number) => { const r = Math.abs(b - a) < 0.0015 ? b : a + (b - a) * (1 - Math.exp(-dt * k)); if (r !== b) mueve = true; return r }
    opaco = e.quieto ? 1 : hacia(opaco, 1, 5)
    mira.x = hacia(mira.x, mira.ax, 5); mira.y = hacia(mira.y, mira.ay, 5)
    // La vista se acerca y se aleja a ritmo parejo: el aumento, en escala logarítmica.
    cam.x = e.quieto ? e.camara.x : hacia(cam.x, e.camara.x, 4.2); cam.y = e.quieto ? e.camara.y : hacia(cam.y, e.camara.y, 4.2); cam.k = e.quieto ? e.camara.k : Math.exp(hacia(Math.log(cam.k), Math.log(e.camara.k), 4.2))
    if (sucia) { componer(); sucia = false }
    const hay = ampliada && hayDetalle() ? 1 : 0
    cerca = e.quieto ? hay : hacia(cerca, hay, 6)
    viaja = mueve
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, lona.width, lona.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(copia.p); gl.bindVertexArray(cuadro)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, revelada!.t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texturas.get(paquete.profundidad.archivo)!)
    if (cerca > 0) {
      const r = detalle!.recorte
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, ampliada!.t)
      gl.uniform4f(copia.u('caja'), r[0] / paquete.ancho, r[1] / paquete.alto, r[2] / paquete.ancho, r[3] / paquete.alto)
    }
    gl.uniform1i(copia.u('det'), 2); gl.uniform1f(copia.u('cerca'), cerca)
    gl.uniform1i(copia.u('img'), 0); gl.uniform1i(copia.u('prof'), 1); gl.uniform2f(copia.u('mira'), mira.x, mira.y); gl.uniform3f(copia.u('cam'), cam.x, cam.y, cam.k)
    gl.uniform1f(copia.u('apagada'), e.apagada); gl.uniform1f(copia.u('opaco'), opaco)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(pulso.p)
    gl.uniform1f(pulso.u('grosor'), (4.2 + 2.6 * Math.min(2, cam.k - 1)) / (lona.clientWidth || 1) / cam.k); gl.uniform1f(pulso.u('paso'), PASO); gl.uniform3f(pulso.u('cam'), cam.x, cam.y, cam.k); gl.uniform1f(pulso.u('prop'), paquete.ancho / paquete.alto); gl.uniform2f(pulso.u('mira'), mira.x, mira.y)
    const claro = Math.min(1, Math.max(0, Math.min(e.d, 1 - e.d) / 0.12))
    gl.uniform1f(pulso.u('dia'), claro)
    const anda = !e.quieto && !reposa()
    for (const c of cintas) {
      const w = e.flujos[c.tramo] ?? null, s = sentido(w)
      if (s) c.dir = s * c.signo
      const meta = s === 0 ? 0 : e.resaltado && e.resaltado !== c.tramo ? 0.18 : 1
      c.fuerza = e.quieto ? meta : hacia(c.fuerza, meta, 6)
      if (c.fuerza <= 0.002) continue
      if (anda) { c.fase = (c.fase + dt * velocidad(w)) % 1000; mueve = true }
      gl.bindVertexArray(c.vao)
      gl.uniform3fv(pulso.u('color'), [...e.colores[c.tramo]])
      gl.uniform1f(pulso.u('fase'), c.fase); gl.uniform1f(pulso.u('largo'), c.largo); gl.uniform1f(pulso.u('fuerza'), c.fuerza * opaco); gl.uniform1f(pulso.u('dir'), c.dir)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, c.n)
    }
    if (mueve) pedir()
  }
  const pedir = () => { if (!cuadroPedido && visible && !cerrado) cuadroPedido = requestAnimationFrame(dibujar) }
  const dejarDeOir = alDespertar(pedir)

  const medir = () => {
    const k = Math.min(2, devicePixelRatio || 1), w = Math.round(lona.clientWidth * k), h = Math.round(lona.clientHeight * k)
    if (w && h && (w !== lona.width || h !== lona.height)) { lona.width = w; lona.height = h; sucia = true; pedir() }
  }

  // Nada se dibuja fuera de la vista ni con la pestaña oculta.
  let enVista = true
  const alVer = () => { const v = enVista && !document.hidden; if (v !== visible) { visible = v; antes = performance.now(); if (v) pedir(); else { cancelAnimationFrame(cuadroPedido); cuadroPedido = 0 } } }
  const ojo = new IntersectionObserver((avisos) => { enVista = avisos.at(-1)!.isIntersecting; alVer() })
  ojo.observe(lona); document.addEventListener('visibilitychange', alVer)
  const perdido = (ev: Event) => { ev.preventDefault(); if (!cerrado) alFallar() }
  lona.addEventListener('webglcontextlost', perdido)

  await Promise.all([cargar(paquete.alfa), cargar(paquete.profundidad.archivo), ...cargarCapas(pesos(e.d).pesos)])
  if (!cerrado) {
    listo = true; medir(); sucia = true; pedir(); alListo()
    // Las demás horas llegan después, sin competir con el arranque; con red lenta, solo cuando se recorren.
    if (!redLenta()) setTimeout(() => void (async () => { for (const [k, c] of Object.entries(paquete.capas) as [Capa, { archivo: string }][]) { if (cerrado) return; await cargar(c.archivo, k).catch(() => {}) } })(), 2500)
  }

  return {
    poner(n) {
      if ((['d', 'nubes', 'luces'] as const).some((k) => n[k] !== undefined && Math.abs(n[k]! - e[k]) > 1e-5)) sucia = true
      if (n.camara && n.camara.k > e.camara.k) sucia = true
      Object.assign(e, n); pedir()
      // Encender las luces o nublarse pide capas que al abrir no hacían falta, no solo cambiar de hora.
      const faltan = !listo ? [] : (Object.keys(pesos(e.d).pesos) as Capa[]).filter((k) => paquete.capas[k] && !texturas.has(paquete.capas[k]!.archivo))
      if (listo && e.camara.k > CERCA) void cargarDetalle()
      if (faltan.length) void Promise.all(faltan.map((k) => cargar(paquete.capas[k]!.archivo, k))).then(() => { sucia = true; pedir() }).catch(() => {})
    },
    mirar(x, y) { if (!e.quieto) { mira.ax = x; mira.ay = y; pedir() } },
    medir,
    cerrar() {
      cerrado = true; dejarDeOir(); cancelAnimationFrame(cuadroPedido); ojo.disconnect()
      document.removeEventListener('visibilitychange', alVer); lona.removeEventListener('webglcontextlost', perdido)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
