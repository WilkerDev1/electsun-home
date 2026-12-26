/** Reglas de la visita sobre una plantilla (los pasos son datos). Puro. */
import { Api } from '@electsun/contratos'
import datos from './plantilla-preventivo.json' with { type: 'json' }

export const PLANTILLA: Api.Plantilla = Api.Plantilla.parse(datos)

export interface Instancia { id: string; nombre: string }
export interface Contexto { tipo: Api.TipoSistema; string: Instancia[]; bateria: Instancia[] }
export interface Hueco { paso: Api.Paso; campo: Api.Campo; clave: string; etiqueta: string }
type Respuestas = Record<string, Api.Respuesta>

/** Cada campo que hay que contestar en este sistema, repetido por string o batería donde toque. */
export function campos(p: Api.Plantilla, c: Contexto): Hueco[] {
  return p.pasos.filter((paso) => paso.aplicaA.includes(c.tipo)).flatMap((paso) =>
    paso.campos.flatMap((campo) => {
      if (!campo.repetirPor) return [{ paso, campo, clave: campo.id, etiqueta: campo.etiqueta }]
      return c[campo.repetirPor].map((i) => ({ paso, campo, clave: `${campo.id}#${i.id}`, etiqueta: `${campo.etiqueta} · ${i.nombre}` }))
    }))
}

const visible = (h: Hueco, r: Respuestas) =>
  !h.campo.siCampo || h.campo.siCampo.valores.includes(normal(r[h.campo.siCampo.campo] ?? null))
const normal = (v: Api.Respuesta) => (v === true ? 'si' : v === false ? 'no' : String(v))
const vacia = (v: Api.Respuesta | undefined) => v === undefined || v === null || v === ''
const noMedido = (v: Api.Respuesta | undefined) => typeof v === 'object' && v !== null

/** ¿La respuesta es mala o está fuera del rango aceptable? */
export function esMala(campo: Api.Campo, v: Api.Respuesta | undefined): boolean {
  if (vacia(v) || noMedido(v) || !campo.siFalla.length) return false
  if (typeof v === 'number') return (campo.min !== undefined && v < campo.min) || (campo.max !== undefined && v > campo.max)
  return campo.fallaCon?.includes(normal(v!)) ?? false
}

/** Por qué no se puede guardar esta respuesta; nulo si vale. */
export function error(campo: Api.Campo, v: Api.Respuesta): string | null {
  if (v === null) return null
  if (noMedido(v)) return campo.tipo === 'numero' || campo.tipo === 'medicion_inversor' ? null : 'no admite «no medido»'
  switch (campo.tipo) {
    case 'si_no': return typeof v === 'boolean' || v === 'si' || v === 'no' ? null : 'se contesta sí o no'
    case 'opcion': return campo.opciones?.some((o) => o.valor === v) ? null : 'opción desconocida'
    case 'texto': return typeof v === 'string' && v.length <= 2000 ? null : 'texto de hasta 2000 letras'
    case 'foto': return 'se contesta subiendo la foto'
    default: {
      if (typeof v !== 'number' || !Number.isFinite(v)) return 'tiene que ser un número'
      if (campo.siFalla.length) return v < 0 ? 'no puede ser negativo' : null
      return (campo.min !== undefined && v < campo.min) || (campo.max !== undefined && v > campo.max) ? 'fuera de lo posible' : null
    }
  }
}

const contestado = (h: Hueco, r: Respuestas, fotos: (string | null)[]) =>
  h.campo.tipo === 'foto' ? fotos.filter((f) => f === h.clave).length >= (h.campo.minimo ?? 1) : !vacia(r[h.clave])

/** Lo que impide enviar: obligatorios sin contestar y lo que exige una respuesta mala. */
export function faltantes(p: Api.Plantilla, c: Contexto, r: Respuestas, fotos: (string | null)[]): { campo: string; texto: string }[] {
  return campos(p, c).filter((h) => visible(h, r)).flatMap((h) => {
    const donde = `${h.paso.titulo}: ${h.etiqueta}`
    const falta: { campo: string; texto: string }[] = []
    if (h.campo.obligatorio && !contestado(h, r, fotos)) falta.push({ campo: h.clave, texto: donde })
    if (esMala(h.campo, r[h.clave])) {
      // Un hallazgo pide foto.
      if ((h.campo.siFalla.includes('foto') || h.campo.siFalla.includes('hallazgo')) && !fotos.includes(h.clave)) falta.push({ campo: h.clave, texto: `${donde} (foto)` })
      if (h.campo.siFalla.includes('nota') && vacia(r[`${h.clave}:nota`])) falta.push({ campo: `${h.clave}:nota`, texto: `${donde} (nota)` })
    }
    return falta
  })
}

export function avance(p: Api.Plantilla, c: Contexto, r: Respuestas, fotos: (string | null)[]): number {
  const obligatorios = campos(p, c).filter((h) => h.campo.obligatorio && visible(h, r))
  if (!obligatorios.length) return 0
  return Math.round((obligatorios.filter((h) => contestado(h, r, fotos)).length / obligatorios.length) * 100) / 100
}

const TIPOS: Record<string, Api.Hallazgo['tipo']> = {
  sombras: 'sombra', sin_danos: 'danio_fisico', monitoreo_en_linea: 'monitoreo', temp_inversor: 'inversor', sin_ruido_olor: 'inversor',
}
const GRAVES = ['tierra_ok', 'sin_deformacion', 'string_aislamiento', 'sin_puntos_calientes']

/** Borradores de hallazgo que piden las respuestas malas. */
export function sugeridos(p: Api.Plantilla, c: Contexto, r: Respuestas): (Api.Hallazgo extends infer H ? Pick<Api.Hallazgo, 'tipo' | 'severidad' | 'titulo' | 'descripcion'> & { campo: string } : never)[] {
  return campos(p, c).filter((h) => h.campo.siFalla.includes('hallazgo') && esMala(h.campo, r[h.clave])).map((h) => {
    const v = r[h.clave]!
    const opcion = h.campo.opciones?.find((o) => o.valor === v)?.etiqueta
    const dicho = typeof v === 'number' ? `${v} ${h.campo.unidad ?? ''}`.trim() : (opcion ?? 'No')
    return {
      campo: h.clave,
      tipo: TIPOS[h.campo.id] ?? (h.paso.id === 'bateria' ? 'bateria' : 'averia'),
      severidad: GRAVES.includes(h.campo.id) ? 'alta' as const : 'media' as const,
      titulo: h.etiqueta,
      descripcion: `${h.paso.titulo} · ${h.etiqueta}: ${dicho}`,
    }
  })
}
