import { useCallback, useEffect, useRef } from 'react'
import { useAnimatedReaction } from 'react-native-reanimated'
import { cieloDe, hex, type RGB } from '@electsun/tokens'
import { useReloj } from '@/reloj/Reloj'
import { alturaEn, faseLuna } from '@/reloj/sol'
import { SIN_ASTROS, type Astros, type CieloProps } from './tipos'

const V = `#version 300 es
in vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }`
const F = `#version 300 es
precision highp float; out vec4 sal;
uniform vec2 tam; uniform float k, hor, noche, fase, nubes; uniform vec3 cenit, medio, horizonte, suelo, halo; uniform vec4 sol, luna;
float az(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ru(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(az(i),az(i+vec2(1,0)),f.x), mix(az(i+vec2(0,1)),az(i+vec2(1,1)),f.x), f.y); }
void main(){
  vec2 q = vec2(gl_FragCoord.x, tam.y*k-gl_FragCoord.y)/k; float y=q.y;
  vec3 c = mix(cenit, medio, smoothstep(0., hor*.62, y));
  c = mix(c, horizonte, smoothstep(hor*.36, hor*1.02, y));
  c = mix(c, suelo, smoothstep(hor*.98, hor+ (tam.y-hor)*.42, y));
  // Estrellas: pocas, quietas, y se pierden cerca del horizonte.
  if(noche>.01){ vec2 g=floor(q/26.), f=fract(q/26.); float r=az(g); vec2 s=vec2(az(g+7.),az(g+13.))*.8+.1;
    float d=length((f-s)*26.); float b2=az(g+3.), m=step(.87,r)*(.18+.82*b2*b2*b2); c+=vec3(.86,.92,1.)*m*smoothstep(1.3,.2,d)*.8*noche*(1.-smoothstep(hor*.25,hor*.95,y)); }
  // Sol: halo ancho, corona y disco. Cae detrás del horizonte.
  // El halo se apaga antes de llegar al borde del lienzo: si no, se ve un corte recto.
  float d=length(q-sol.xy), a=sol.z*(1.-nubes*.42)*(1.-smoothstep(max(hor, tam.y-170.), tam.y-2., y)), w=sol.w;
  vec3 l = halo*(exp(-d*d/(w*w*.55))*.46 + exp(-d/(w*.16))*.30)*a; c = 1.-(1.-c)*(1.-min(l,1.));
  vec3 calor = mix(vec3(1.,.70,.24), halo, .30);
  c = mix(c, calor, (exp(-d*d/1150.)*.62 + exp(-d/34.)*.34)*a*.86);
  c = mix(c, vec3(1.,.995,.965), (smoothstep(13.5,10.5,d)*.96 + exp(-d*d/210.)*.4*(1.-smoothstep(13.5,10.5,d)))*a);
  // Nubes: velos bajos del mismo color del cielo. Tapan el sol tanto como falta en los paneles.
  if(nubes>.01){ vec2 p=q/vec2(210.,64.)+vec2(3.7,1.3); float n=ru(p)*.55+ru(p*2.1+4.)*.3+ru(p*4.6+9.)*.15;
    float v=smoothstep(.72-nubes*.42,1.02-nubes*.34,n)*smoothstep(-.1,.35,y/hor)*(1.-smoothstep(hor*.72,hor*1.04,y));
    c=mix(c, mix(mix(medio,horizonte,.45), vec3(1.), .55*(1.-noche)*step(.5,medio.g)), v*(.35+.5*nubes)); }
  // Luna, con su fase real.
  vec2 u=(q-luna.xy)/12.5; float r=length(u), b=luna.z;
  c += vec3(.62,.74,1.)*(exp(-r*r*.045)*.13+exp(-r*.75)*.10)*b;
  float borde=sqrt(max(1.-u.y*u.y,0.)), t=cos(fase*6.28318)*borde, lado = fase<.5 ? u.x : -u.x;
  float ilum=smoothstep(-.10,.10,lado-t), masa=smoothstep(1.04,.94,r);
  float mar=.94-.10*smoothstep(.55,.1,length(u-vec2(-.25,-.2)))-.08*smoothstep(.4,.05,length(u-vec2(.3,.25)));
  c = mix(c, mix(c*1.25+vec3(.02,.03,.05), vec3(.97,.98,1.)*mar, ilum), masa*b);
  // Grano mínimo contra las bandas del degradado.
  c += (az(gl_FragCoord.xy*.013+.7)-.5)/200.; sal=vec4(c,1.); }`

const n3 = (c: RGB) => [c[0] / 255, c[1] / 255, c[2] / 255] as const

function abrir(lona: HTMLCanvasElement) {
  const gl = lona.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' })
  if (!gl) return null
  const p = gl.createProgram()
  for (const [t, s] of [[gl.VERTEX_SHADER, V], [gl.FRAGMENT_SHADER, F]] as const) {
    const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o)
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(o)); return null }
    gl.attachShader(p, o)
  }
  gl.linkProgram(p); gl.useProgram(p)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); gl.useProgram(p); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const u = (n: string) => gl.getUniformLocation(p, n)
  return { gl, l: Object.fromEntries(['tam', 'k', 'hor', 'noche', 'fase', 'nubes', 'cenit', 'medio', 'horizonte', 'suelo', 'halo', 'sol', 'luna'].map((n) => [n, u(n)])) }
}

/** El cielo real sobre el sistema. Solo se dibuja cuando cambia la hora, el tamaño o la posición del sol. */
export function Cielo({ ancho, alto, horizonte, astros, altura, nubes = 0 }: CieloProps) {
  const { luz, jornada, lugar } = useReloj()
  const lona = useRef<HTMLCanvasElement>(null), caja = useRef<HTMLDivElement>(null)
  const motor = useRef<ReturnType<typeof abrir>>(null)
  const pend = useRef(0)
  const datos = useRef({ m: luz.value, a: SIN_ASTROS as Astros, n: 0, meta: 0 })
  datos.current.meta = nubes

  const pintar = useCallback(() => {
    pend.current = 0
    const h = altura ?? alturaEn(jornada, datos.current.m, lugar), c = cieloDe(h), a = datos.current.a
    if (caja.current) caja.current.style.backgroundColor = hex(c.suelo)
    const x = motor.current
    if (!x || !lona.current) {
      // Sin WebGL: el mismo cielo con degradados de CSS, astros incluidos.
      const o = (n: RGB, k: number) => `rgba(${n.map(Math.round).join()},${k.toFixed(3)})`, H = c.halo
      if (caja.current) caja.current.style.backgroundImage = [
        `radial-gradient(circle 12px at ${a.x}px ${a.yLuna}px,${o([242, 245, 255], a.luna)} 92%,transparent)`,
        `radial-gradient(circle 150px at ${a.x}px ${a.ySol}px,${o([255, 253, 244], a.sol)} 7.5%,${o(H, a.sol * 0.6)} 9%,${o(H, a.sol * 0.2)} 40%,${o(H, 0)})`,
        `linear-gradient(${hex(c.cenit)},${hex(c.medio)} ${horizonte * 0.6}px,${hex(c.horizonte)} ${horizonte}px,${hex(c.suelo)} ${horizonte + (alto - horizonte) * 0.42}px)`,
      ].join()
      return
    }
    // Las nubes llegan y se van despacio.
    const f = datos.current, dn = f.meta - f.n
    if (Math.abs(dn) > 0.004) { f.n += dn * 0.07; pend.current = requestAnimationFrame(() => pintarRef.current()) } else f.n = f.meta
    const { gl, l } = x, k = Math.min(2, devicePixelRatio || 1)
    const [w, t] = [Math.round(ancho * k), Math.round(alto * k)]
    if (lona.current.width !== w || lona.current.height !== t) { lona.current.width = w; lona.current.height = t }
    gl.viewport(0, 0, w, t)
    gl.uniform2f(l.tam!, w / k, t / k); gl.uniform1f(l.k!, k); gl.uniform1f(l.hor!, horizonte); gl.uniform1f(l.nubes!, f.n)
    gl.uniform1f(l.noche!, Math.min(1, Math.max(0, (-4 - h) / 8))); gl.uniform1f(l.fase!, faseLuna(jornada.inicio + datos.current.m * 60_000))
    for (const n of ['cenit', 'medio', 'horizonte', 'suelo', 'halo'] as const) gl.uniform3f(l[n]!, ...n3(c[n]))
    gl.uniform4f(l.sol!, a.x, a.ySol, a.sol, Math.min(420, 170 + ancho * 0.16)); gl.uniform4f(l.luna!, a.x, a.yLuna, a.luna, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }, [ancho, alto, horizonte, altura, jornada, lugar])
  const pintarRef = useRef(pintar); pintarRef.current = pintar
  const pedir = useCallback(() => { if (!pend.current) pend.current = requestAnimationFrame(pintar) }, [pintar])

  useEffect(() => {
    const c = lona.current!
    motor.current = abrir(c)
    if (!motor.current) c.style.display = 'none'
    const alVolver = () => { motor.current = abrir(c); pedir() }, alPerder = (e: Event) => e.preventDefault()
    c.addEventListener('webglcontextlost', alPerder); c.addEventListener('webglcontextrestored', alVolver)
    return () => { cancelAnimationFrame(pend.current); pend.current = 0; c.removeEventListener('webglcontextlost', alPerder); c.removeEventListener('webglcontextrestored', alVolver) }
    // El contexto se abre una sola vez; `pedir` cambia con el tamaño.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { cancelAnimationFrame(pend.current); pintar() }, [pintar])
  useEffect(() => pedir(), [nubes, pedir])
  useAnimatedReaction(() => luz.value, (m) => { datos.current.m = m; pedir() }, [pedir])
  useAnimatedReaction(() => astros?.value ?? SIN_ASTROS, (a) => { datos.current.a = a; pedir() }, [pedir, astros])

  return (
    <div ref={caja} aria-hidden style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      <canvas ref={lona} style={{ display: 'block', width: ancho, height: alto }} />
    </div>
  )
}
