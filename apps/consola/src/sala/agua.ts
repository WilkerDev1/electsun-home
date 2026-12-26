import type { RGB } from '@electsun/tokens'
import { acercar, nada, type Corrientes } from './corrientes'
import type { PlanoSala } from './plano'
import { riosDe, type Rio } from './rios'

/**
 * El agua de la sala: cada corriente es una cinta con volumen, luz y vetas que avanzan al paso de su potencia.
 * Debajo, la tierra cortada en capas, que cambia con la hora. Sin nada que mover no se dibuja un solo cuadro.
 */
const VERT = `#version 300 es
in vec2 p; in vec4 s; uniform vec2 tam; out vec4 e; void main(){ e=s; gl_Position=vec4(p.x/tam.x*2.-1., 1.-p.y/tam.y*2., 0., 1.); }`
const RUIDO = `
float az(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ru(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(az(i),az(i+vec2(1,0)),f.x), mix(az(i+vec2(0,1)),az(i+vec2(1,1)),f.x), f.y); }`
// e: distancia recorrida, distancia al centro (px), medio grosor (px), avance de 0 a 1
const FRAG = `#version 300 es
precision highp float; in vec4 e; out vec4 sal; uniform vec3 sol, bat, calle, tierra; uniform vec3 mezcla; uniform float fase, noche, fuerza, clase, semilla, hueco, nace, muere;${RUIDO}
void main(){
  float s=e.x, d=e.y, h=max(e.z,.01), t=e.w, a=abs(d);
  if(hueco>.5){ float l=smoothstep(1.3,.4,a); float o=smoothstep(0.,nace*2.,s)*smoothstep(1.,.94,t); sal=vec4(mix(vec3(.05,.12,.27),vec3(.75,.84,1.),noche),1.)*l*o*mix(.17,.20,noche); return; }
  if(clase>.5&&clase<1.5){ // calor: se abre, tiembla y se deshace
    float n=ru(vec2(d*.045+sin(s*.07-fase*.03)*.7+semilla, (s-fase)*.05)), m=ru(vec2(d*.02+9.,(s-fase*1.3)*.03));
    float v=exp(-d*d/(h*h*.42))*pow(1.-t,1.6)*smoothstep(0.,.1,t)*(.25+1.1*n*m*1.7);
    vec3 c=mix(vec3(.95,.52,.20),vec3(1.,.62,.34),noche); float k=v*fuerza*mix(.60,.55,noche); sal=vec4(c*k,k*mix(1.,.55,noche)); return; }
  float x=clamp(d/h,-1.,1.), onda=(ru(vec2((s-fase)*.012+semilla,3.))-.5)*.16, y=(x+1.)*.5+onda;
  // Cada fuente corre por su lado del cauce; donde se tocan, se mezclan un poco.
  float b=.10, k1=smoothstep(mezcla.x-b,mezcla.x+b,y)*step(.004,1.-mezcla.x), k2=smoothstep(mezcla.x+mezcla.y-b,mezcla.x+mezcla.y+b,y)*step(.004,mezcla.z);
  if(mezcla.x<.004) k1=1.; if(mezcla.x+mezcla.y<.004) k2=1.;
  vec3 c=mix(mix(sol,mezcla.y<.004?calle:bat,k1),calle,k2);
  float veta=ru(vec2((s-fase)*.016+semilla*7.,d*.16+semilla))*.6+ru(vec2((s-fase)*.041,d*.30+semilla*3.))*.4, cresta=pow(smoothstep(.45,.95,veta),2.);
  float curva=sqrt(max(0.,1.-x*x)), gordo=smoothstep(1.5,7.,h);
  float dentro=1.-smoothstep(h-.9,h+.7,a);
  vec3 agua=c*mix(1.,mix(.70,1.06,curva),gordo*mix(.8,1.,noche)); agua+=(veta-.5)*mix(.20,.30,noche)*c*gordo; agua=mix(agua,vec3(1.,.985,.95),cresta*mix(.34,.46,noche)*(.35+.65*curva));
  // Brillo de arriba y canto de abajo: es un cuerpo, no una raya.
  agua=mix(agua,vec3(1.),smoothstep(.22,.0,abs(x+.52))*gordo*mix(.42,.24,noche)*(.55+.45*veta)); agua*=1.-smoothstep(.55,1.,x)*gordo*.22;
  float o=dentro*mix(.93,.95,noche), punta=smoothstep(0.,nace,s)*(muere>0.?smoothstep(0.,muere,s/max(t,.001)-s):1.);
  float luz=exp(-max(0.,a-h)/mix(5.,11.,noche))*(1.-dentro)*mix(.16,.42,noche)*mix(.55,1.,gordo)*smoothstep(33.,8.,a-h)*smoothstep(0.,26.,max(0.,s/max(t,.001)-s));
  float cae=exp(-max(0.,a-h)/7.)*(1.-dentro)*smoothstep(0.,h+3.,d)*(1.-noche)*.22*gordo*smoothstep(33.,8.,a-h)*smoothstep(0.,30.,max(0.,s/max(t,.001)-s-muere));
  if(clase>1.5){ float v=(1.-smoothstep(.1,1.,t)); o*=v*.42; luz*=v*.5; cae=0.; agua=mix(agua,tierra,.35); }
  vec3 r=agua*o+c*luz; float al=o+luz*mix(.9,.45,noche); r+=vec3(.05,.10,.22)*cae; al+=cae; sal=vec4(r,al)*fuerza*punta; }`
const TIERRA = `#version 300 es
precision highp float; in vec4 e; out vec4 sal; uniform vec2 tam; uniform vec3 suelo, halo; uniform float noche, solx, brillo;${RUIDO}
float capa(float x,float i){ return (ru(vec2(x/310.+i*17.3,i*3.1))-.5)*34.+(ru(vec2(x/96.+i*5.7,i))-.5)*9.; }
void main(){
  vec2 q=e.xy; float y=q.y/tam.y; vec3 hondo=mix(suelo*vec3(.80,.845,.90),suelo*vec3(.50,.54,.62),noche); vec3 c=mix(suelo,hondo,smoothstep(0.,1.,y));
  for(float i=0.;i<6.;i++){ float l=tam.y*(.085+i*.165+i*i*.006)+capa(q.x,i), d=q.y-l; float f=mix(.030,.10,noche)*(1.-i*.09);
    c*=1.-f*smoothstep(-.6,.6,d)*exp(-max(d,0.)/mix(46.,60.,noche)); c+=mix(vec3(1.),vec3(.35,.5,.9),noche)*mix(.13,.04,noche)*smoothstep(1.5,.0,abs(d+1.2)); }
  // La luz del día se cuela desde arriba, debajo de donde está el sol.
  float dx=(q.x-solx)/(tam.x*.34); c+=halo*exp(-dx*dx)*exp(-y*3.2)*brillo*mix(.10,.16,noche);
  float g=az(floor(q/2.)+.5); c*=1.-step(.99,g)*.032; c+=(az(q*.77+.3)-.5)/190.; float borde=smoothstep(0.,26.,q.y); sal=vec4(c,1.)*borde; }`

export interface Ambiente { suelo: RGB; halo: RGB; sol: RGB; bateria: RGB; calle: RGB; /** 0 de día, 1 de noche. */ noche: number; solX: number; brillo: number }
export interface Agua {
  poner(c: Corrientes, p: PlanoSala): void
  ambiente(a: Ambiente): void
  /** Falso: el agua se queda donde está (planta en pausa). */
  correr(si: boolean): void
  cerrar(): void
}
const HALO = 34, CUADRO = 1000 / 31

export function abrirAgua(lona: HTMLCanvasElement, quieto: boolean): Agua | null {
  const gl = lona.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: 'low-power' })
  if (!gl) return null
  const programa = (f: string) => {
    const p = gl.createProgram()
    for (const [t, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, f]] as const) {
      const s = gl.createShader(t)!
      gl.shaderSource(s, src); gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
      gl.attachShader(p, s)
    }
    gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 's'); gl.linkProgram(p)
    const u = new Map<string, WebGLUniformLocation | null>()
    return { p, u: (n: string) => { if (!u.has(n)) u.set(n, gl.getUniformLocation(p, n)); return u.get(n)! } }
  }
  let agua: ReturnType<typeof programa>, tierra: ReturnType<typeof programa>
  try { agua = programa(FRAG); tierra = programa(TIERRA) } catch (e) { console.warn('Sala sin WebGL:', e); return null }

  const cinta = () => { const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); for (const [l, n, o] of [[0, 2, 0], [1, 4, 8]] as const) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 24, o) } return { vao, b } }
  const rios = cinta(), fondo = cinta()
  let plano: PlanoSala | null = null, meta: Corrientes | null = null, ahora: Corrientes | null = null, amb: Ambiente | null = null, ambMeta: Ambiente | null = null
  let lista: Rio[] = [], tramos: { ini: number; n: number }[] = [], corre = true, pedido = 0, antes = 0, visible = true, cerrado = false, sucio = true, aparece = quieto ? 1 : 0
  const fases = new Map<string, number>()

  /** De cada cauce, dos cintas: el tubo vacío y el agua, que puede cambiar de grosor por el camino. */
  const tejer = () => {
    lista = riosDe(ahora!, plano!)
    const v: number[] = []
    tramos = []
    for (const r of lista) {
      const n = r.puntos.length, largos = [0]
      for (let i = 1; i < n; i++) largos.push(largos[i - 1]! + Math.hypot(r.puntos[i]![0] - r.puntos[i - 1]![0], r.puntos[i]![1] - r.puntos[i - 1]![1]))
      const total = largos.at(-1)! || 1
      tramos.push({ ini: v.length / 6, n: n * 2 })
      r.puntos.forEach((p, i) => {
        const a = r.puntos[Math.max(0, i - 1)]!, b = r.puntos[Math.min(n - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l
        const t = largos[i]! / total, h = (r.w0 + (r.w1 - r.w0) * t) / 2
        // Por dentro de una curva cerrada la cinta no puede pasar del centro del giro: se doblaría sobre sí misma.
        const ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1], giro = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy), radio = Math.abs(giro) > 1e-3 ? (Math.hypot(ux, uy) + Math.hypot(vx, vy)) / 2 / Math.abs(giro) : 1e4
        for (const lado of [-1, 1]) { const m = Math.min(h + HALO, lado * giro > 0 ? radio * 0.96 : 1e4); v.push(p[0] + nx * m * lado, p[1] + ny * m * lado, largos[i]!, m * lado, h, t) }
      })
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, rios.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW)
  }
  const medir = () => {
    const { ancho, alto } = plano!, k = Math.min(2, devicePixelRatio || 1), w = Math.round(ancho * k), h = Math.round(alto * k)
    if (lona.width !== w || lona.height !== h) { lona.width = w; lona.height = h }
    gl.bindBuffer(gl.ARRAY_BUFFER, fondo.b)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([[0, 0], [ancho * 2, 0], [0, alto * 2]].flatMap(([x, y]) => [x!, y!, x!, y!, 0, 0])), gl.STATIC_DRAW)
  }
  const c3 = (l: WebGLUniformLocation | null, c: RGB) => gl.uniform3f(l, c[0] / 255, c[1] / 255, c[2] / 255)
  const mezclar = (a: Ambiente, b: Ambiente, k: number): Ambiente => {
    const n = (x: number, y: number) => x + (y - x) * k, c = (x: RGB, y: RGB): RGB => [n(x[0], y[0]), n(x[1], y[1]), n(x[2], y[2])]
    // El suelo va pegado al cielo; lo que cambia de golpe entre fases son los colores del agua.
    return { ...b, sol: c(a.sol, b.sol), bateria: c(a.bateria, b.bateria), calle: c(a.calle, b.calle), noche: n(a.noche, b.noche) }
  }

  const dibujar = (t: number) => {
    pedido = 0
    if (cerrado || !visible || !plano || !ahora || !meta || !amb || !ambMeta) return
    if (t - antes < CUADRO - 2) return pedir()
    const dt = Math.min(0.06, (t - antes) / 1000); antes = t
    let mueve = false
    const x = quieto ? { c: meta, quieto: true } : acercar(ahora, meta, 1 - Math.exp(-dt * 7))
    if (!x.quieto || x.c !== ahora) { ahora = x.quieto ? meta : x.c; sucio = true; if (!x.quieto) mueve = true }
    const k = quieto ? 1 : 1 - Math.exp(-dt * 5), falta = Math.abs(ambMeta.noche - amb.noche) + Math.abs(ambMeta.sol[0] - amb.sol[0]) + Math.abs(ambMeta.sol[2] - amb.sol[2]) + Math.abs(ambMeta.calle[0] - amb.calle[0])
    amb = falta < 0.02 ? ambMeta : mezclar(amb, ambMeta, k); if (falta >= 0.02) mueve = true
    if (aparece < 1) { aparece = Math.min(1, aparece + dt * 1.6); mueve = true }
    if (sucio) { tejer(); sucio = false }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, lona.width, lona.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.BLEND)
    gl.useProgram(tierra.p); gl.bindVertexArray(fondo.vao)
    for (const p of [tierra, agua]) { gl.useProgram(p.p); gl.uniform2f(p.u('tam'), plano.ancho, plano.alto); gl.uniform1f(p.u('noche'), amb.noche) }
    gl.useProgram(tierra.p); c3(tierra.u('suelo'), amb.suelo); c3(tierra.u('halo'), amb.halo); gl.uniform1f(tierra.u('solx'), amb.solX); gl.uniform1f(tierra.u('brillo'), amb.brillo)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(agua.p); gl.bindVertexArray(rios.vao)
    c3(agua.u('sol'), amb.sol); c3(agua.u('bat'), amb.bateria); c3(agua.u('calle'), amb.calle); c3(agua.u('tierra'), amb.suelo)
    gl.uniform1f(agua.u('hueco'), 1)
    lista.forEach((r, i) => { if (r.clase !== 'agua' || r.w0 >= 3) return; gl.uniform1f(agua.u('nace'), r.nace); gl.drawArrays(gl.TRIANGLE_STRIP, tramos[i]!.ini, tramos[i]!.n) })
    gl.uniform1f(agua.u('hueco'), 0)
    lista.forEach((r, i) => {
      if (r.w0 <= 0 && r.w1 <= 0) return
      let f = fases.get(r.id) ?? i * 137
      if (corre && !quieto && r.paso) { f = (f + r.paso * dt) % 1e5; mueve = true }
      fases.set(r.id, f)
      gl.uniform1f(agua.u('fase'), f); gl.uniform1f(agua.u('semilla'), (i * 0.37) % 5); gl.uniform3f(agua.u('mezcla'), ...r.mezcla); gl.uniform1f(agua.u('fuerza'), aparece)
      gl.uniform1f(agua.u('nace'), r.nace); gl.uniform1f(agua.u('muere'), r.muere)
      gl.uniform1f(agua.u('clase'), r.clase === 'agua' ? 0 : r.clase === 'calor' ? 1 : 2)
      gl.drawArrays(gl.TRIANGLE_STRIP, tramos[i]!.ini, tramos[i]!.n)
    })
    if (mueve) pedir()
  }
  const pedir = () => { if (!pedido && visible && !cerrado) pedido = requestAnimationFrame(dibujar) }

  let enVista = true
  const alVer = () => { const v = enVista && !document.hidden; if (v === visible) return; visible = v; antes = performance.now(); if (v) pedir(); else { cancelAnimationFrame(pedido); pedido = 0 } }
  const ojo = new IntersectionObserver(([x]) => { enVista = x!.isIntersecting; alVer() })
  ojo.observe(lona); document.addEventListener('visibilitychange', alVer)

  return {
    poner(c, p) {
      if (p !== plano) { plano = p; medir(); sucio = true }
      if (!ahora || ahora.strings.length !== c.strings.length || ahora.aparatos.length !== c.aparatos.length) ahora = quieto ? c : nada({ strings: c.strings.length, aparatos: c.aparatos.length })
      meta = c; pedir()
    },
    ambiente(a) { ambMeta = a; amb = amb ? { ...amb, suelo: a.suelo, halo: a.halo, solX: a.solX, brillo: a.brillo } : a; pedir() },
    correr(si) { corre = si; pedir() },
    cerrar() { cerrado = true; cancelAnimationFrame(pedido); ojo.disconnect(); document.removeEventListener('visibilitychange', alVer); gl.getExtension('WEBGL_lose_context')?.loseContext() },
  }
}
