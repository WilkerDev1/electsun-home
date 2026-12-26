// Suma de capas de luz en WebGL2. La cuenta es la misma que fuente/revelado.py.
const VS = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv = vec2(p.x, -p.y) * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D c0, c1, c2, c3, c4, c5, c6, alfa, prof;
uniform float k[7]; uniform float expo; uniform vec2 mira; uniform vec4 vista, zona;
const mat3 A = mat3(.8424790622530940, .0423282422610123, .0423756549057051, .0784335999999992, .8784686364697720, .0784336, .0792237451477643, .0791661274605434, .8791429737931040);
vec3 agx(vec3 c){
  vec3 v = clamp((log2(max(A * c, 1e-10)) + 12.47393) / 16.499999, 0., 1.);
  vec3 a = v * v, b = a * a;
  v = 15.5 * b * a - 40.14 * b * v + 31.96 * b - 6.868 * a * v + .4298 * a + .1191 * v - .00232;
  float l = dot(v, vec3(.2126, .7152, .0722));
  v = max(l + (v - l) * 1.12, 0.);
  v = mix(1. - .5 * pow(max(2. - 2. * v, 0.), vec3(1.2)), .5 * pow(2. * v, vec3(1.2)), lessThan(v, vec3(.5)));
  return clamp(inverse(A) * v, 0., 1.);
}
#define CAPA(t, i) { vec3 q = texture(t, u).rgb; s += q * q * k[i]; }
void main(){
  vec2 p = vista.xy + uv * vista.zw;                          // parte de la imagen que se ve
  vec2 u = (p + mira * (texture(prof, p).r - .5) - zona.xy) / zona.zw;
  vec2 b = min(u, 1. - u); float f = min(b.x, b.y);
  if (f < 0.) discard;
  f = zona.z < 1. ? smoothstep(0., .05, f) : 1.;              // el recorte nítido se funde con la base por el borde
  float a = texture(alfa, u).r; vec3 s = vec3(0.);
  CAPA(c0, 0) CAPA(c1, 1) CAPA(c2, 2) CAPA(c3, 3) CAPA(c4, 4) CAPA(c5, 5) CAPA(c6, 6)
  o = vec4(agx(s * expo / max(a, 1e-3)) * a, a) * f;
}`;

export const interpola = (tabla, x, i) => {
  if (x <= tabla[0][0]) return tabla[0][i];
  for (let j = 1; j < tabla.length; j++) if (x <= tabla[j][0]) {
    const a = tabla[j - 1], b = tabla[j];
    return a[i] + (b[i] - a[i]) * (x - a[0]) / (b[0] - a[0]);
  }
  return tabla.at(-1)[i];
};

/** Hora de reloj → fracción del día (0 al salir el sol, 1 al ponerse). */
export const fraccion = (hora, sale = 6.4, pone = 18.4) => {
  const d = (hora - sale) / (pone - sale);
  return d <= 1.5 ? d : d - 2;
};

export function pesos(J, d) {
  const f = n => interpola(J.curva, d, J.columnas.indexOf(n));
  const w = { cielo: f('cielo'), crepusculo: f('crepusculo'), noche: f('noche'), interior: f('interior'), exterior: f('exterior') };
  const S = Object.entries(J.soles), s = f('sol');
  if (s > 0) {
    let i = 0;
    while (i < S.length - 2 && d > S[i + 1][1]) i++;
    const t = Math.min(1, Math.max(0, (d - S[i][1]) / (S[i + 1][1] - S[i][1])));
    w[S[i][0]] = s * (1 - t); w[S[i + 1][0]] = s * t;
  }
  return [w, f('exposicion')];
}

export async function abrir(lienzo, ruta) {
  const J = await (await fetch(ruta + '/escena.json')).json();
  const gl = lienzo.getContext('webgl2', { premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: true });
  lienzo.width = J.ancho; lienzo.height = J.alto;
  const P = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x));
    gl.attachShader(P, x);
  }
  gl.linkProgram(P); gl.useProgram(P);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(P, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(P, 'p'), 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const foto = async f => createImageBitmap(await (await fetch(ruta + '/' + f)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const textura = im => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, im);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  const N = Object.keys(J.capas), base = {}, T = {};
  await Promise.all(N.map(async n => { base[n] = await foto(J.capas[n].archivo); }));
  for (const n of N) T[n] = textura(base[n]);
  const alfa = textura(await foto(J.alfa)), prof = textura(await foto(J.profundidad.archivo));
  let puesto = null, fino = null;
  const D = J.detalle, enD = D && D.recorte.map((q, i) => q / (i % 2 ? J.alto : J.ancho));
  const E = {
    J,
    async variante(v) {
      const V = J.variantes[v];
      const ims = V.recorte ? Object.fromEntries(await Promise.all(N.map(async n => [n, await foto(V.capas[n])]))) : null;
      for (const n of N) {
        gl.bindTexture(gl.TEXTURE_2D, T[n]);
        if (puesto) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGB, gl.UNSIGNED_BYTE, base[n]);
        if (ims) gl.texSubImage2D(gl.TEXTURE_2D, 0, V.recorte[0], V.recorte[1], gl.RGB, gl.UNSIGNED_BYTE, ims[n]);
      }
      puesto = V.recorte ? v : null;
    },
    /** Carga el recorte de equipos a más resolución para esa variante. Solo hace falta al acercar la vista. */
    async detalle(v) {
      if (!D || fino?.v === v) return;
      const V = D.variantes[v], X = {};
      await Promise.all(N.map(async n => {
        const [a, b] = await Promise.all([foto(D.capas[n]), V.capas ? foto(V.capas[n]) : null]);
        X[n] = textura(a); if (b) gl.texSubImage2D(gl.TEXTURE_2D, 0, V.recorte[0], V.recorte[1], gl.RGB, gl.UNSIGNED_BYTE, b);
      }));
      fino = { v, T: X, alfa: textura(await foto(D.alfa)) };
    },
    /** vista: [x, y, ancho, alto] de la imagen que llena el lienzo, de 0 a 1. */
    pinta(d, mira = [0, 0], vista = [0, 0, 1, 1]) {
      gl.viewport(0, 0, lienzo.width, lienzo.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4f(gl.getUniformLocation(P, 'vista'), ...vista);
      E.pasada(d, mira, T, alfa, [0, 0, 1, 1]);
      if (fino && vista[2] < .99) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); E.pasada(d, mira, fino.T, fino.alfa, enD); gl.disable(gl.BLEND); }
    },
    pasada(d, mira, T, alfa, zona) {
      const [w, e] = pesos(J, d), l = Object.entries(w).filter(x => x[1] > 0).slice(0, 7);
      for (let i = 0; i < 7; i++) {
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, T[l[i] ? l[i][0] : 'cielo']);
        gl.uniform1i(gl.getUniformLocation(P, 'c' + i), i);
        gl.uniform1f(gl.getUniformLocation(P, `k[${i}]`), l[i] ? l[i][1] * J.capas[l[i][0]].escala : 0);
      }
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, alfa); gl.uniform1i(gl.getUniformLocation(P, 'alfa'), 7);
      gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, prof); gl.uniform1i(gl.getUniformLocation(P, 'prof'), 8);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1f(gl.getUniformLocation(P, 'expo'), e); gl.uniform2f(gl.getUniformLocation(P, 'mira'), ...mira); gl.uniform4f(gl.getUniformLocation(P, 'zona'), ...zona);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
  return E;
}
