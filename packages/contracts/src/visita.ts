/**
 * Reglas de la visita sobre una plantilla (los pasos son datos). Puro: las usa el servidor para validar y la app del técnico
 * sin internet, así que las dos piden y perdonan exactamente lo mismo.
 */
import * as Api from './api.ts'
import datos from '../plantillas/preventivo.json' with { type: 'json' }

export const PLANTILLA: Api.Plantilla = Api.Plantilla.parse(datos)

export interface Instancia { id: string; nombre: string }
export interface Contexto { tipo: Api.TipoSistema; string: Instancia[]; bateria: Instancia[] }
export interface Hueco { paso: Api.Paso; campo: Api.Campo; clave: string; etiqueta: string }
export type Respuestas = Record<string, Api.Respuesta>

/** Cada campo que hay que contestar en este sistema, repetido por string o batería donde toque. */
export function campos(p: Api.Plantilla, c: Contexto): Hueco[] {
  return p.pasos.filter((paso) => paso.aplicaA.includes(c.tipo)).flatMap((paso) =>
    paso.campos.flatMap((campo) => {
      if (!campo.repetirPor) return [{ paso, campo, clave: campo.id, etiqueta: campo.etiqueta }]
      return c[campo.repetirPor].map((i) => ({ paso, campo, clave: `${campo.id}#${i.id}`, etiqueta: `${campo.etiqueta} · ${i.nombre}` }))
    }))
}

/** Si el campo se enseña con lo contestado hasta ahora. */
export const visible = (h: Hueco, r: Respuestas): boolean =>
  !h.campo.siCampo || h.campo.siCampo.valores.includes(normal(r[h.campo.siCampo.campo] ?? null))
const normal = (v: Api.Respuesta) => (v === true ? 'si' : v === false ? 'no' : String(v))
const vacia = (v: Api.Respuesta | undefined) => v === undefined || v === null || v === ''
const noMedido = (v: Api.Respuesta | undefined): v is { noMedido: string } => typeof v === 'object' && v !== null

/** ¿La respuesta es mala o está fuera del rango aceptable? */
export function esMala(campo: Api.Campo, v: Api.Respuesta | undefined): boolean {
  if (vacia(v) || noMedido(v) || !campo.siFalla.length) return false
  if (typeof v === 'number') return (campo.min !== undefined && v < campo.min) || (campo.max !== undefined && v > campo.max)
  return campo.fallaCon?.includes(normal(v!)) ?? false
}

/** Por qué no se puede guardar esta respuesta; nulo si vale. */
export function error(campo: Api.Campo, v: Api.Respuesta): string | null {
  if (v === null) return null
  if (noMedido(v)) {
    if (campo.tipo !== 'numero' && campo.tipo !== 'medicion_inversor' && !campo.noRevisado) return 'no admite «no revisado»'
    return !v.noMedido.trim() ? 'falta por qué no se pudo' : v.noMedido.length > 300 ? 'motivo de hasta 300 letras' : null
  }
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
  h.campo.tipo === 'foto' ? noMedido(r[h.clave]) || fotos.filter((f) => f === h.clave).length >= (h.campo.minimo ?? 1) : !vacia(r[h.clave])

/** Este motivo no deja nada pendiente: ahí no hay qué mirar. */
export const NO_APLICA = 'No aplica'
/** Lo que se dejó sin revisar o sin medir, y por qué. Las fotos no cuentan: la próxima visita hace las suyas. */
export function sinRevisar(p: Api.Plantilla, c: Contexto, r: Respuestas): { clave: string; campo: string; paso: string; motivo: string }[] {
  return campos(p, c).flatMap((h) => {
    const v = r[h.clave]
    return h.campo.tipo !== 'foto' && noMedido(v) && v.noMedido.trim() !== NO_APLICA ? [{ clave: h.clave, campo: h.etiqueta, paso: h.paso.titulo, motivo: v.noMedido }] : []
  })
}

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

/** Borradores de hallazgo que piden las respuestas malas. */
export function sugeridos(p: Api.Plantilla, c: Contexto, r: Respuestas): (Pick<Api.Hallazgo, 'tipo' | 'severidad' | 'titulo' | 'descripcion'> & { campo: string })[] {
  return campos(p, c).filter((h) => h.campo.siFalla.includes('hallazgo') && esMala(h.campo, r[h.clave])).map((h) => {
    const v = r[h.clave]!
    const opcion = h.campo.opciones?.find((o) => o.valor === v)?.etiqueta
    const dicho = typeof v === 'number' ? `${v} ${h.campo.unidad ?? ''}`.trim() : (opcion ?? 'No')
    // Las visitas guardan su plantilla: las de antes no traen título.
    const titulo = h.campo.hallazgo?.titulo
    return {
      campo: h.clave,
      tipo: h.campo.hallazgo?.tipo ?? 'averia',
      severidad: h.campo.hallazgo?.severidad ?? 'media',
      titulo: titulo ? h.etiqueta.replace(h.campo.etiqueta, titulo) : `${h.etiqueta}: ${dicho}`,
      // A «Cables y conectores bien: No» hay que darle la vuelta para entenderlo; con el título basta.
      descripcion: titulo && h.campo.tipo === 'si_no' ? `Visto en ${h.paso.titulo.toLowerCase()}.` : `${h.paso.titulo} · ${h.etiqueta}: ${dicho}`,
    }
  })
}

/**
 * La visita sin el formulario de mantenimiento (la función `hoja` apagada): lo que se anota igual en cualquier visita. Son campos de
 * la misma plantilla, así que lo contestado vale también con el formulario entero, y la app de antes la pinta sin saber nada.
 */
const SIN_HOJA = new Set([
  'reporte_cliente', 'antes_paneles', 'antes_inversor', 'potencia_fv', 'energia_hoy', 'temp_inversor', 'string_corriente', 'string_voltaje',
  'v_l1_l2', 'v_l1_n', 'v_l2_n', 'soc', 'despues_paneles', 'despues_equipos', 'queda_operando', 'resumen_cliente', 'recomendacion', 'proxima_visita',
])
/** De una respuesta o una foto, su campo: sin el equipo ni la nota. */
export const campoDe = (clave: string) => clave.split(/[#:]/)[0]!
/** ¿Esa clave es del formulario entero? Las fotos sueltas (`+puesto`) y las de una avería no. */
export const esDeLaHoja = (p: Api.Plantilla, clave: string) => !SIN_HOJA.has(campoDe(clave)) && p.pasos.some((x) => x.campos.some((c) => c.id === campoDe(clave)))
/** Nada obliga salvo lo que lee el cliente. */
export const sinHoja = (p: Api.Plantilla): Api.Plantilla => ({
  ...p, titulo: 'Visita',
  pasos: p.pasos.map((x) => ({ ...x, campos: x.campos.filter((c) => SIN_HOJA.has(c.id)).map((c) => ({ ...c, obligatorio: c.id === 'resumen_cliente' })) })).filter((x) => x.campos.length),
})
