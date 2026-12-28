import type { Perfil } from '@electsun/contratos'
import { buscarRespuesta, construirPeticion, construirRespuesta, type Dialecto, type Funcion, hex, leerPeticion, type Linea, type Peticion, Separador, textoAscii, vedado, type Volcado } from '@electsun/modbus'

/** Tapa conservando la forma (letras → X, cifras → 0): así las reglas de identidad se siguen pudiendo probar. */
export const tapar = (t: string) => t.replace(/[0-9]/g, '0').replace(/[a-z]/g, 'x').replace(/[A-Z]/g, 'X')
const taparPalabra = (n: number) => { const t = tapar(String.fromCharCode(n >> 8, n & 255)); return (t.charCodeAt(0) << 8) | t.charCodeAt(1) }

type Imagen = Map<string, number>
const clave = (f: number, d: number) => `${f}:${d}`

/** Registros que parecen un número de serie: los que dice el perfil y cualquier texto de 8 o más letras y cifras. Y la clave del Wi-Fi, siempre. */
export function registrosSensibles(imagen: Imagen, perfil: Perfil | null): Map<string, (n: number) => number> {
  const s = new Map<string, (n: number) => number>()
  const publicos = new Set<string>()
  for (const k of imagen.keys()) { const [f, d] = k.split(':').map(Number) as [number, number]; if (vedado(f, d, 1, perfil)) s.set(k, () => 0) }
  for (const r of perfil?.registros ?? []) {
    const ks = [r, ...(r.copias ?? [])].flatMap((en) => Array.from({ length: r.palabras }, (_, i) => clave(en.funcion, en.direccion + i)))
    if (/^identidad\.serie/.test(r.clave)) ks.forEach((k) => s.set(k, r.tipo === 'ascii' ? taparPalabra : () => 0))
    else if (/^identidad\.(modelo|descripcion|firmware)/.test(r.clave)) ks.forEach((k) => publicos.add(k))
  }
  const esTexto = (n: number | undefined) => n !== undefined && /^[A-Za-z0-9]{2}$/.test(String.fromCharCode(n >> 8, n & 255))
  for (const k of imagen.keys()) {
    const [f, d] = k.split(':').map(Number) as [number, number]
    if (publicos.has(k) || !esTexto(imagen.get(k)) || esTexto(imagen.get(clave(f, d - 1))) && !publicos.has(clave(f, d - 1))) continue
    const tramo: string[] = []
    for (let i = d; esTexto(imagen.get(clave(f, i))) && !publicos.has(clave(f, i)); i++) tramo.push(clave(f, i))
    if (tramo.length >= 4) tramo.forEach((x) => s.has(x) || s.set(x, taparPalabra))
  }
  return s
}

export const imagenDeVolcado = (v: Volcado): Imagen => new Map(Object.entries(v.registros).flatMap(([f, r]) => Object.entries(r).map(([d, x]) => [clave(Number(f), Number(d)), x] as const)))

/** Separa una grabación en preguntas con lo que llegó después, y en lo que se oyó sin preguntar. */
function* grupos(lineas: Linea[]): Generator<{ tipo: 'linea'; l: Linea } | { tipo: 'par'; ts: string; p: Peticion; rx: Buffer } | { tipo: 'oido'; ts: string; rx: Buffer }> {
  let dialectos: Dialecto[] = ['rtu', 'lux']
  let par: { ts: string; p: Peticion; rx: Buffer } | null = null
  const oido: { ts: string; rx: Buffer } = { ts: '', rx: Buffer.alloc(0) }
  const soltar = function* () {
    if (par) yield { tipo: 'par' as const, ...par }
    if (oido.rx.length) yield { tipo: 'oido' as const, ...oido }
    par = null
    oido.rx = Buffer.alloc(0)
  }
  for (const l of lineas) {
    if (l.s === 'rx') {
      const b = Buffer.from(l.h, 'hex')
      if (par) par.rx = Buffer.concat([par.rx, b])
      else {
        if (!oido.rx.length) oido.ts = l.ts
        oido.rx = Buffer.concat([oido.rx, b])
      }
      continue
    }
    yield* soltar()
    if (l.s === 'tx') {
      for (const d of dialectos) { const p = leerPeticion(Buffer.from(l.h, 'hex'), d); if (p) par = { ts: l.ts, p, rx: Buffer.alloc(0) } }
      continue
    }
    if (l.s === 'abre') dialectos = l.puerto.startsWith('modbus-tcp') ? ['tcp'] : ['rtu', 'lux']
    yield { tipo: 'linea', l }
  }
  yield* soltar()
}

export function imagenDeGrabacion(lineas: Linea[]): Imagen {
  const m: Imagen = new Map()
  for (const g of grupos(lineas)) {
    if (g.tipo === 'par') {
      const r = buscarRespuesta(g.rx, g.p)
      if (r?.tipo === 'datos') r.palabras.forEach((x, i) => m.set(clave(g.p.funcion, g.p.direccion + i), x))
    } else if (g.tipo === 'oido') {
      for (const t of new Separador().meter(g.rx, true)) if (t.tipo === 'respuesta' && t.direccion !== null) t.palabras.forEach((x, i) => m.set(clave(t.funcion, t.direccion! + i), x))
    }
  }
  return m
}

export function limpiarVolcado(v: Volcado, s: ReadonlyMap<string, (n: number) => number>): Volcado {
  const registros = Object.fromEntries(Object.entries(v.registros).map(([f, r]) => [f, Object.fromEntries(Object.entries(r).map(([d, x]) => [d, s.get(clave(Number(f), Number(d)))?.(x) ?? x]))]))
  return { ...v, puerto: 'adaptador', registros }
}

/** Rehace cada trama con los registros tapados y su CRC nuevo. Los bytes que no se entienden se descartan: podrían llevar la serie. */
export function limpiarGrabacion(lineas: Linea[], s: ReadonlyMap<string, (n: number) => number>): Linea[] {
  const cambiar = (f: number, d: number, w: number[]) => w.map((x, i) => s.get(clave(f, d + i))?.(x) ?? x)
  const salida: Linea[] = []
  for (const g of grupos(lineas)) {
    if (g.tipo === 'linea') {
      if (g.l.s === 'abre') salida.push({ ...g.l, puerto: g.l.puerto.startsWith('modbus-tcp') ? 'modbus-tcp://equipo' : 'adaptador' })
      continue
    }
    if (g.tipo === 'par') {
      const p = { ...g.p, serie: tapar(g.p.serie ?? '') }
      const r = buscarRespuesta(g.rx, g.p)
      salida.push({ ts: g.ts, s: 'tx', h: hex(construirPeticion(p)) })
      if (r?.tipo === 'datos') salida.push({ ts: g.ts, s: 'rx', h: hex(construirRespuesta({ ...p, serie: tapar(r.serie ?? '') }, { palabras: cambiar(p.funcion, p.direccion, r.palabras) })) })
      else if (r) salida.push({ ts: g.ts, s: 'rx', h: hex(construirRespuesta(p, { codigo: r.codigo })) })
      const sobra = g.rx.length - (r ? r.fin - r.inicio : 0)
      if (sobra) salida.push({ ts: g.ts, s: 'nota', texto: `Descartados ${sobra} bytes sin reconocer` })
      continue
    }
    for (const t of new Separador().meter(g.rx, true)) {
      const x = 'funcion' in t && 'direccion' in t && t.direccion !== null && (t.tipo === 'pregunta' || t.tipo === 'respuesta')
        ? { id: t.id, funcion: t.funcion as Funcion, direccion: t.direccion, dialecto: t.formato } : null
      if (x && t.tipo === 'pregunta') salida.push({ ts: g.ts, s: 'rx', h: hex(construirPeticion({ ...x, cantidad: t.cantidad })) })
      else if (x && t.tipo === 'respuesta') salida.push({ ts: g.ts, s: 'rx', h: hex(construirRespuesta({ ...x, cantidad: t.palabras.length }, { palabras: cambiar(x.funcion, x.direccion, t.palabras) })) })
      else salida.push({ ts: g.ts, s: 'nota', texto: `Descartada una trama oída de ${t.hex.length / 2} bytes` })
    }
  }
  return salida
}

/** Los textos que había en los registros sensibles, para comprobar al final que no quedó ninguno. */
export function textosOriginales(imagen: Imagen, s: ReadonlyMap<string, unknown>): string[] {
  const t: string[] = []
  const orden = [...s.keys()].filter((k) => imagen.has(k)).map((k) => k.split(':').map(Number) as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  let w: number[] = [], previo: [number, number] | null = null
  const cerrar = () => { if (w.length > 1) for (const i of [false, true]) { const x = textoAscii(w, i); if (/[1-9A-WYZa-wyz]/.test(x)) t.push(x) } w = [] }
  for (const [f, d] of orden) {
    if (previo && (previo[0] !== f || previo[1] !== d - 1)) cerrar()
    w.push(imagen.get(clave(f, d))!)
    previo = [f, d]
  }
  cerrar()
  return t.filter((x) => x.length >= 6)
}
export function comprobarLimpio(texto: string, originales: readonly string[]) {
  const bajo = texto.toLowerCase()
  for (const o of originales) if (texto.includes(o) || bajo.includes(Buffer.from(o, 'latin1').toString('hex'))) throw new Error('La limpieza dejó un número de serie dentro. No se guardó nada.')
}
