import type { EstadoInversor, Perfil, Registro } from '@electsun/contratos'
import type { Alarma, Planta } from './planta.ts'
import { estadoHuawei, estadoLux, estadoWeco, TEXTO_ALARMA, valores, type Valores } from './valores.ts'
import { palabrasXts } from './xts.ts'

/** Cuando el perfil no distingue un estado, el más parecido que un equipo así mostraría. */
const PARECIDOS: Record<string, string[]> = {
  autoconsumo: ['en_red'], cargando: ['autoconsumo', 'en_red'], descargando: ['autoconsumo', 'en_red'],
  respaldo: ['aislado', 'en_red'], aislado: ['respaldo', 'en_red'], comprobando: ['espera'], en_red: ['autoconsumo'],
}
const RANGO: Record<string, [number, number]> = {
  u8: [0, 0xff], s8: [-0x80, 0x7f], u16: [0, 0xffff], bits: [0, 0xffff], s16: [-0x8000, 0x7fff],
  u32le: [0, 0xffffffff], u32be: [0, 0xffffffff], s32le: [-0x80000000, 0x7fffffff], s32be: [-0x80000000, 0x7fffffff],
}

/** Del valor real a las palabras que viajan. */
export function codificar(r: Registro, valor: number | string): number[] {
  if (r.tipo === 'ascii') {
    const b = Buffer.alloc(r.palabras * 2)
    b.write(String(valor).slice(0, b.length), 'latin1')
    if (r.byte === 'intercambiado') b.swap16()
    return Array.from({ length: r.palabras }, (_, i) => b.readUInt16BE(i * 2))
  }
  const n = typeof valor === 'number' ? valor : Number(Object.entries(r.enums ?? {}).find(([, t]) => t === valor)?.[0] ?? (Number(valor) || 0))
  return palabras(r, Math.round((n - r.desplazamiento) / r.escala))
}

function palabras(r: Registro, crudo: number): number[] {
  if (r.tipo === 'ascii') return Array(r.palabras).fill(0)
  const [min, max] = RANGO[r.tipo]!
  const n = r.ausente.includes(crudo) ? crudo : Math.min(max, Math.max(min, crudo))
  if (r.tipo.endsWith('8')) return [r.byte === 'alto' ? (n & 0xff) << 8 : n & 0xff]
  if (!r.tipo.includes('32')) return [n & 0xffff]
  const alta = (n >>> 16) & 0xffff
  const baja = n & 0xffff
  return r.tipo.endsWith('le') ? [baja, alta] : [alta, baja]
}

/** Reparte una suma del perfil entre los registros crudos que la forman. `paso`: lo que vale una unidad cruda de cada uno. */
export function repartir(terminos: readonly { clave: string; factor: number; paso: number }[], total: number): Map<string, number> {
  const signo = terminos.filter((t) => t.factor > 0 === total >= 0)
  const grupo = [...(signo.length ? signo : terminos)].sort((a, b) => b.paso - a.paso)
  const partes = new Map(terminos.map((t) => [t.clave, 0]))
  let resto = total
  grupo.forEach((t, i) => {
    // Pasos muy distintos son las palabras alta y baja de un mismo número; iguales, líneas o strings.
    const alta = t.paso > 1000 * grupo.at(-1)!.paso
    const w = alta ? Math.trunc(resto / t.paso) * t.paso : resto / (grupo.length - i)
    partes.set(t.clave, w / t.factor)
    resto -= w
  })
  return partes
}

/** La memoria de registros del inversor emulado, calculada a partir de su perfil. */
export class Imagen {
  readonly perfil: Perfil
  /** Dirección Modbus que tiene puesta el equipo, si no es la de su configuración. */
  direccion: number | null = null
  /** Su número de serie, si no es el de la configuración: otro inversor igual en el mismo cable. */
  serie: string | null = null
  private readonly planta: Planta
  private readonly validas = new Set<number>()
  private readonly ultimos = new Map<string, number[]>()
  private memoria = new Map<number, number>()
  private hecha = -1

  constructor(perfil: Perfil, planta: Planta) {
    this.perfil = perfil
    this.planta = planta
    this.propias = planta.config.inversor.gemelo === 'weco-xts' ? () => palabrasXts(planta) : null
    // Existen los registros del perfil, sus bloques y los huecos cortos entre ellos, que un equipo devuelve en cero.
    for (const f of [3, 4]) {
      const usadas = [...new Set(perfil.registros.filter((r) => r.funcion === f).flatMap((r) => Array.from({ length: r.palabras }, (_, i) => r.direccion + i)))].sort((a, b) => a - b)
      usadas.forEach((d, i) => { const sig = usadas[i + 1]; for (let x = d; x <= (sig !== undefined && sig - d <= 16 ? sig : d); x++) this.validas.add(f * 65536 + x) })
    }
    if (this.propias) for (const d of this.propias().keys()) this.validas.add(3 * 65536 + d)
    for (const b of perfil.bloques) for (let i = 0; i < b.cantidad; i++) this.validas.add(b.funcion * 65536 + b.direccion + i)
    for (const r of perfil.registros) for (const c of r.copias ?? []) for (let i = 0; i < r.palabras; i++) this.validas.add(c.funcion * 65536 + c.direccion + i)
    for (const p of perfil.identificacion.pruebas) if (p.puntos > 0 && p.regla.tipo !== 'excepcion') for (let i = 0; i < p.cantidad; i++) this.validas.add(p.funcion * 65536 + p.direccion + i)
  }

  /** Las que se saben de un equipo de verdad, diga lo que diga el perfil. */
  private readonly propias: (() => Map<number, number>) | null

  /** Palabras pedidas, o nulo si alguna dirección no existe. */
  leer(funcion: number, direccion: number, cantidad: number): number[] | null {
    if (this.hecha !== this.planta.estado.t) this.rehacer()
    const salida = []
    for (let i = 0; i < cantidad; i++) {
      const k = funcion * 65536 + direccion + i
      if (!this.validas.has(k)) return null
      salida.push(this.memoria.get(k) ?? 0)
    }
    return salida
  }

  /** El estado que cuenta el inversor a quien lo lee, sacado del mismo registro. Nulo si está apagado: no contesta. */
  publicado(): EstadoInversor | null {
    const r = this.perfil.registros.find((x) => x.clave === 'inversor.estado')
    const n = r && this.planta.foto.encendido ? this.leer(r.funcion, r.direccion, 1)?.[0] : undefined
    return n === undefined ? null : (r!.enums?.[n] as EstadoInversor | undefined) ?? null
  }

  claves(funcion: number, direccion: number, cantidad: number): string[] {
    return this.perfil.registros.filter((r) => r.funcion === funcion && r.direccion < direccion + cantidad && r.direccion + r.palabras > direccion).map((r) => r.clave)
  }

  private rehacer(): void {
    const { perfil: p, planta } = this
    this.hecha = planta.estado.t
    this.memoria = new Map()
    const v = valores(planta)
    this.traducir(v)
    // `red.tension` primero: si comparte dirección con la de una fase, manda la fase.
    // Lo que el modelo no conoce va al final y no pisa a otro registro que comparta su dirección.
    const orden = (r: Registro) => r.clave === 'red.tension' ? 0 : r.clave === 'inversor.estado' ? 1 : /^(alarma|falla)\./.test(r.clave) || v.has(r.clave) ? 2 : 3
    for (const r of [...p.registros].sort((a, b) => orden(a) - orden(b))) {
      const w = this.registro(r, v)
      const base = r.funcion * 65536 + r.direccion
      for (const c of r.copias ?? []) w.forEach((x, i) => this.memoria.set(c.funcion * 65536 + c.direccion + i, x))
      if (this.memoria.has(base) && !r.byte && (orden(r) === 3 || (r.clave.startsWith('falla.') && w.every((x) => x === 0)))) continue
      w.forEach((x, i) => {
        const k = base + i
        this.memoria.set(k, r.byte && r.tipo !== 'ascii' ? (this.memoria.get(k) ?? 0) | x : x)
      })
    }
    for (const x of p.identificacion.pruebas) {
      const k = x.funcion * 65536 + x.direccion
      const { regla } = x
      if (x.puntos <= 0 || this.fija(x.funcion, x.direccion)) continue
      if (regla.tipo === 'igual' && !regla.valores.includes(this.memoria.get(k) ?? -1)) this.memoria.set(k, regla.valores[0]!)
      if (regla.tipo === 'rango' && !this.claves(x.funcion, x.direccion, 1).length) this.memoria.set(k, Math.round((regla.min + regla.max) / 2))
    }
    for (const [d, x] of this.propias?.() ?? []) this.memoria.set(3 * 65536 + d, x)
  }

  /** El registro mide algo o lo fija la configuración: la identificación no debe pisarlo. */
  private fija(funcion: number, direccion: number): boolean {
    return this.claves(funcion, direccion, 1).some((c) => !c.startsWith('identidad.') || c in this.planta.config.registros)
  }

  private registro(r: Registro, v: Valores): number[] {
    if (r.clave === 'inversor.estado') return palabras(r, this.estado(r))
    if (r.clave.startsWith('alarma.') || r.clave.startsWith('falla.')) return palabras(r, this.avisos(r))
    if (r.clave === 'config.direccionModbus') return palabras(r, this.direccion ?? this.planta.config.modbus.id ?? this.perfil.comunicacion.ids[0]!)
    let x = v.get(r.clave)
    if (r.clave === 'identidad.serie' && this.serie) x = this.serie
    if (r.clave === 'identidad.tipoEquipo') x ??= Number(Object.entries(r.enums ?? {}).find(([, t]) => t === this.planta.config.modelo)?.[0] ?? 0)
    // Un único registro de tensión rotulado como L1 mide contra neutro.
    if (typeof x === 'number' && /^(red|respaldo)\.tension$/.test(r.clave) && /\bL1\b(?!\s*-\s*L2)/.test(r.descripcion)) x /= 2
    if (x === undefined && r.ausente.length) return palabras(r, r.ausente[0]!)
    // Sin dato y sin código de «ausente», un equipo real se queda con lo último que supo.
    if (x === undefined) return this.ultimos.get(r.clave) ?? palabras(r, 0)
    const w = codificar(r, x)
    this.ultimos.set(r.clave, w)
    return w
  }

  /** Rellena las claves crudas del perfil que el modelo no conoce, a partir de la suma en que participan. */
  private traducir(v: Valores): void {
    for (const d of this.perfil.derivados) {
      const total = v.get(d.clave)
      if (typeof total !== 'number' || d.terminos.every((t) => v.has(t.clave))) continue
      const conocidos = d.terminos.reduce((s, t) => s + (Number(v.get(t.clave) ?? 0)) * t.factor, 0)
      const faltan = d.terminos.filter((t) => !v.has(t.clave)).map((t) => ({ ...t, paso: Math.abs(t.factor * this.perfil.registros.find((r) => r.clave === t.clave)!.escala) }))
      for (const [clave, x] of repartir(faltan, total - conocidos)) v.set(clave, x)
    }
  }

  private estado(r: Registro): number {
    const enums = Object.entries(r.enums ?? {})
    const quiere = this.planta.foto.estado
    const { marca } = this.perfil
    const propio = /luxpower/i.test(marca) ? estadoLux(this.planta) : /huawei/i.test(marca) ? estadoHuawei(this.planta) : /weco/i.test(marca) ? estadoWeco(this.planta) : null
    if (propio !== null && r.enums?.[propio]) return propio
    for (const e of [quiere, ...(PARECIDOS[quiere] ?? [])]) { const x = enums.find(([, t]) => t === e); if (x) return Number(x[0]) }
    return Number(enums[0]?.[0] ?? 0)
  }

  private avisos(r: Registro): number {
    if (r.bits) return Object.entries(r.bits).reduce((n, [b, d]) => (this.suena(d) || this.planta.control.codigos.has(d.codigo) || this.planta.estado.sigue === d.codigo ? n + 2 ** Number(b) : n), 0)
    return Number(Object.entries(r.enums ?? {}).find(([c, texto]) => c !== '0' && this.suena({ texto, asunto: r.porCodigo?.[c]?.asunto }))?.[0] ?? 0)
  }

  /** ¿Este aviso del perfil corresponde a algo que le pasa ahora a la planta? */
  private suena(d: { texto: string; asunto?: string | undefined }, activas: Iterable<Alarma> = this.planta.foto.alarmas): boolean {
    // El apagón lo declara el perfil; un equipo sin ese aviso (WeCo) se queja de la tensión baja.
    return [...activas].some((a) => a !== 'red_ausente' ? TEXTO_ALARMA[a].test(d.texto) : this.avisaApagon ? d.asunto === 'apagon' : /tensión de red baja/i.test(d.texto))
  }

  /** Los códigos del fabricante que se leen ahora mismo, bit a bit. */
  encendidos(): { codigo: string; texto: string; gravedad: string; clase: string }[] {
    if (!this.planta.foto.encendido) return []
    return this.perfil.registros.filter((r) => r.bits && /^(alarma|falla)\./.test(r.clave)).flatMap((r) => {
      const n = this.leer(r.funcion, r.direccion, 1)?.[0] ?? 0
      return Object.entries(r.bits!).filter(([b]) => n & (1 << Number(b))).map(([, { codigo, texto, gravedad, clase }]) => ({ codigo, texto, gravedad, clase }))
    })
  }

  private get todos() {
    return this.perfil.registros.filter((r) => /^(alarma|falla)\./.test(r.clave))
      .flatMap((r) => [...Object.values(r.bits ?? {}), ...Object.entries(r.enums ?? {}).map(([c, texto]) => ({ texto, asunto: r.porCodigo?.[c]?.asunto }))])
  }
  private get avisaApagon() { return this.todos.some((x) => x.asunto === 'apagon') }

  /** Fallas o alarmas activas que este perfil no puede contar por ningún registro. */
  mudas(): Alarma[] {
    const todos = this.todos
    return [...this.planta.foto.alarmas].filter((a) => !todos.some((d) => this.suena(d, [a])))
  }
}
