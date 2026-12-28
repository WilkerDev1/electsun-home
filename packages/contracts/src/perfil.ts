import { z } from 'zod'
import { claveValida } from './metricas.ts'

/** Un perfil describe CÓMO leer un equipo. Son datos: lo usan el Link (Rust), el emulador y el laboratorio (Python). */

export const FUNCIONES_LECTURA = [3, 4] as const
const funcion = z.union([z.literal(3), z.literal(4)])

export const ClaseAviso = z.enum(['red', 'equipo', 'bateria', 'comunicacion'])

/** Qué cuenta el aviso, cuando hace falta distinguirlo. Evita que alguien lo adivine leyendo el texto del fabricante. */
export const AsuntoAviso = z.enum(['apagon', 'voltaje_calle', 'bateria_sin_lectura', 'inversor_caliente', 'bateria_caliente', 'otro'])

/** De quién es un aviso y qué cuenta. Los de `red` son de la calle: informan, pero no bajan la salud del sistema. */
const SENTIDO = { clase: ClaseAviso.default('equipo'), asunto: AsuntoAviso.default('otro') }

export const TipoDato = z.enum(['u16', 's16', 'u32le', 'u32be', 's32le', 's32be', 'u8', 's8', 'ascii', 'bits'])

export const Registro = z.strictObject({
  clave: z.string().refine(claveValida, 'La clave no está en el diccionario de métricas'),
  funcion,
  /** Base 0, tal como viaja en la trama. */
  direccion: z.int().min(0).max(65535),
  palabras: z.int().min(1).max(64).default(1),
  /** En los de 32 bits, `le` = la palabra baja va primero. Dentro de cada palabra siempre big-endian, salvo `ascii` con `byte: "intercambiado"`. */
  tipo: TipoDato,
  /** Para u8, s8 y ascii: qué byte de la palabra se usa, o si van intercambiados. */
  byte: z.enum(['alto', 'bajo', 'intercambiado']).nullable().default(null),
  /** Valor real = crudo × escala + desplazamiento. */
  escala: z.number().default(1),
  desplazamiento: z.number().default(0),
  /** `hora`: hora y minutos en un número, 256 × hora + minutos. */
  unidad: z.string().nullable().default(null),
  descripcion: z.string(),
  /** Otros sitios donde el equipo repite este mismo dato. De ahí no se lee: es para saber que ahí también está, y taparlo. */
  copias: z.array(z.strictObject({ funcion, direccion: z.int().min(0).max(65535) })).optional(),
  /** Lectura: rapida (cada pocos segundos), lenta (minutos), unica (al arrancar), profunda (solo en el escaneo del técnico). */
  ritmo: z.enum(['rapida', 'lenta', 'unica', 'profunda']).default('rapida'),
  /** Valores crudos que significan «no disponible». */
  ausente: z.array(z.int()).default([]),
  /** Solo cuenta si esa otra lectura no es 0. Una entrada sin tensión no da potencia, diga lo que diga el equipo: vale 0. */
  soloCon: z.string().optional(),
  /** El equipo no la mide: la saca de dividir la potencia entre la tensión. Con motores, por el cable pasa más. */
  calculada: z.literal('W/V').optional(),
  /** Códigos → texto. En `inversor.estado` el texto es uno de ESTADOS_INVERSOR. */
  enums: z.record(z.string(), z.string()).optional(),
  /** En un registro de modo: los códigos de `enums` que sugieren para qué está la batería. Solo se propone; lo confirma el técnico. */
  usoBateria: z.record(z.string(), z.enum(['respaldo', 'diario'])).optional(),
  /** Bit (0 = menos significativo) → qué significa. */
  bits: z.record(z.string(), z.strictObject({
    codigo: z.string(),
    texto: z.string(),
    gravedad: z.enum(['info', 'aviso', 'critica']),
    ...SENTIDO,
  })).optional(),
  /** En registros de un solo código (`enums`): lo mismo, por código. Lo no listado sigue la clave (`alarma.bms.*` = batería). */
  porCodigo: z.record(z.string(), z.strictObject(SENTIDO)).optional(),
  fuentes: z.array(z.string()).min(1),
  confianza: z.enum(['equipo_real', 'varias', 'una', 'dudosa']),
  notas: z.string().optional(),
})

/** Suma ponderada de otras claves. Si falta un término, el resultado queda ausente. */
export const Derivado = z.strictObject({
  clave: z.string().refine(claveValida),
  terminos: z.array(z.strictObject({ clave: z.string(), factor: z.number() })).min(1),
  descripcion: z.string(),
  /** Un total de 0 justo no es «no gasta nada», es que no se está midiendo (casa en bypass, falta la pinza): queda ausente. */
  ceroSinMedir: z.boolean().optional(),
})

export const Regla = z.discriminatedUnion('tipo', [
  z.strictObject({ tipo: z.literal('responde') }),
  z.strictObject({ tipo: z.literal('excepcion') }),
  z.strictObject({ tipo: z.literal('igual'), valores: z.array(z.int()).min(1) }),
  z.strictObject({ tipo: z.literal('rango'), min: z.int(), max: z.int() }),
  z.strictObject({ tipo: z.literal('ascii'), patron: z.string(), intercambiado: z.boolean().default(false) }),
])

export const PruebaIdentidad = z.strictObject({
  funcion,
  direccion: z.int().min(0).max(65535),
  cantidad: z.int().min(1).max(64),
  /** `igual` y `rango` se aplican a la primera palabra leída. */
  regla: Regla,
  /** Puntos que suma si se cumple. Negativo para descartar. */
  puntos: z.int(),
  descripcion: z.string(),
})

/** Un modelo concreto de un perfil: cómo se sabe que es él y qué se ha visto en él. Lo visto en uno no vale para los demás. */
const Variante = z.strictObject({
  modelo: z.string(),
  /** Id en el catálogo. */
  catalogo: z.string(),
  /** Lo que tiene que decir de sí mismo. Lo que no diga no cuenta; lo que diga distinto lo descarta. */
  potenciaW: z.int(),
  fases: z.int().optional(),
  mppt: z.int().optional(),
  /** Claves del perfil que este modelo no tiene. */
  sin: z.array(z.string()).optional(),
  /** Claves leídas y cuadradas en un equipo real de este modelo, y dónde está escrito. */
  vistos: z.strictObject({ bitacora: z.string(), claves: z.array(z.string()).min(1) }).optional(),
})

export const Perfil = z.strictObject({
  esquema: z.literal(1),
  id: z.string().regex(/^[a-z0-9-]+$/),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  marca: z.string(),
  familia: z.string(),
  modelos: z.array(z.string()).min(1),
  /** Id del perfil de su familia. En el archivo solo va lo que cambia; al cargarlo ya viene completo. */
  hereda: z.string().optional(),
  variantes: z.array(Variante).optional(),
  /** Equipos del catálogo que pueden ser este inversor, con lo que el propio equipo dice cuando es cada uno. */
  catalogo: z.array(z.strictObject({ id: z.string(), tipo: z.string().optional(), potenciaW: z.int().optional() })).default([]),
  tipoSistema: z.enum(['hibrido', 'inyeccion']),
  /** `documentado`: solo papeles. `verificado`: leído de un equipo real y comparado con su pantalla. */
  estado: z.enum(['documentado', 'verificado']),
  comunicacion: z.strictObject({
    baudios: z.array(z.int()).min(1),
    paridad: z.enum(['N', 'E', 'O']).default('N'),
    bitsParada: z.union([z.literal(1), z.literal(2)]).default(1),
    /** Primero el valor por defecto. */
    ids: z.array(z.int().min(0).max(247)).min(1),
    funciones: z.array(funcion).min(1),
    maxRegistros: z.int().min(1).max(125),
    /** Silencio mínimo entre una respuesta y la siguiente petición. */
    pausaMs: z.int().min(0),
    esperaMs: z.int().min(50),
    /** Sin sol se apaga y no contesta: de noche, su silencio no es una avería. */
    duermeSinSol: z.boolean().default(false),
    /** Además de Modbus estándar entiende esta trama del fabricante. */
    tramaPropia: z.literal('lux').optional(),
  }),
  /** Se da por reconocido al llegar a `umbral` puntos; gana el perfil con más. */
  identificacion: z.strictObject({ umbral: z.int().min(1), pruebas: z.array(PruebaIdentidad).min(1) }),
  /** Bloques contiguos que el equipo acepta leer de una vez. Si se omite, el lector agrupa solo. */
  bloques: z.array(z.strictObject({ funcion, direccion: z.int(), cantidad: z.int().min(1).max(125) })).default([]),
  registros: z.array(Registro).min(1),
  derivados: z.array(Derivado).default([]),
  notas: z.array(z.string()).default([]),
}).superRefine((p, ctx) => {
  const vistas = new Set<string>()
  for (const r of [...p.registros, ...p.derivados]) {
    if (vistas.has(r.clave)) ctx.addIssue({ code: 'custom', message: `Clave repetida: ${r.clave}` })
    vistas.add(r.clave)
  }
  // Lo que se vio en un modelo no se puede dar por visto en otro.
  if (p.modelos.length > 1) for (const r of p.registros) if (r.confianza === 'equipo_real') ctx.addIssue({ code: 'custom', message: `${r.clave}: «equipo_real» solo vale para un modelo, va en su variante` })
  for (const v of p.variantes ?? []) for (const k of [...(v.sin ?? []), ...(v.vistos?.claves ?? [])]) {
    if (!p.registros.some((r) => r.clave === k)) ctx.addIssue({ code: 'custom', message: `${v.modelo}: no existe ${k}` })
  }
  for (const r of p.registros) {
    const largo = r.tipo.includes('32') ? 2 : r.tipo === 'ascii' ? r.palabras : 1
    if (r.palabras !== largo) ctx.addIssue({ code: 'custom', message: `${r.clave}: ${r.tipo} no puede ocupar ${r.palabras} palabras` })
    if (!p.comunicacion.funciones.includes(r.funcion)) ctx.addIssue({ code: 'custom', message: `${r.clave}: función ${r.funcion} no declarada` })
  }
  for (const r of p.registros) if (r.soloCon && p.registros.find((x) => x.clave === r.soloCon)?.ritmo !== r.ritmo) {
    ctx.addIssue({ code: 'custom', message: `${r.clave}: ${r.soloCon} no se lee en la misma vuelta` })
  }
  for (const d of p.derivados) for (const t of d.terminos) {
    if (!p.registros.some((r) => r.clave === t.clave)) ctx.addIssue({ code: 'custom', message: `${d.clave}: no existe ${t.clave}` })
  }
})

export type Perfil = z.infer<typeof Perfil>
export type Registro = z.infer<typeof Registro>
