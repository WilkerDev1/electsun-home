/** Lo que el informe de una visita ordena y dice, sin dibujar nada, para poder probarlo. */
import type { Api } from '@electsun/contratos'
import { AUSENTE } from '@/formato'

/** Antes y después del mismo sitio. «Equipos» después cierra el inversor o las protecciones de antes. */
export function emparejar(fotos: readonly Api.Foto[]): { pares: [Api.Foto, Api.Foto][]; sueltas: Api.Foto[] } {
  const usadas = new Set<string>(), pares: [Api.Foto, Api.Foto][] = []
  const de = (campo: string) => fotos.find((f) => f.campo === campo && !usadas.has(f.id))
  for (const d of fotos) {
    if (d.tipo !== 'despues' || !d.campo?.startsWith('despues_')) continue
    const parte = d.campo.slice('despues_'.length)
    const a = de(`antes_${parte}`) ?? (parte === 'equipos' ? de('antes_inversor') ?? de('antes_tablero') : undefined)
    if (a) { pares.push([a, d]); usadas.add(a.id); usadas.add(d.id) }
  }
  return { pares, sueltas: fotos.filter((f) => !usadas.has(f.id) && !f.campo?.startsWith('hallazgo:')) }
}

/** Lo que dice cada respuesta, con su unidad. Lo que no se midió, «—» y por qué. */
export function decir(campo: Api.Campo, v: Api.Respuesta): string {
  if (typeof v === 'object' && v !== null) return `${AUSENTE} (${v.noMedido})`
  if (typeof v === 'boolean' || v === 'si' || v === 'no') return v === true || v === 'si' ? 'Sí' : 'No'
  if (campo.tipo === 'opcion') return campo.opciones?.find((o) => o.valor === v)?.etiqueta ?? String(v)
  return typeof v === 'number' ? `${v}${campo.unidad ? ` ${campo.unidad}` : ''}` : String(v)
}

/** Una parte del sistema, como se la diríamos al dueño. */
export interface ParteRevisada { clave: string; nombre: string; estado: 'bien' | 'mal' | 'sin_medir'; /** Lo que se encontró, si algo salió mal. */ dice: string[] }
const PARTE: Record<string, string> = { paneles: 'Paneles', strings: 'Paneles', inversor_lectura: 'Inversor', inversor_estado: 'Inversor', protecciones: 'Protecciones', red: 'Luz de la calle', bateria: 'Batería', respaldo: 'Respaldo' }
/** Pasos de la visita que no hablan de una parte del sistema. */
const DEL_TECNICO = new Set(['llegada', 'trabajo', 'cierre'])
/** Las preguntas de la hoja son para el técnico («Terminales ajustados: No»). Aquí, lo que significa un «No». */
const MAL: Record<string, string> = {
  sin_fallas: 'Marcaba una falla', hora_correcta: 'Tenía mal la hora', sin_danos: 'Hay paneles con daños', estructura_firme: 'La estructura necesita arreglo', techo_sellado: 'El techo filtra', cables_ok: 'Cables o conectores por arreglar',
  breakers_ok: 'Breakers o fusibles por arreglar', sobretension_ok: 'El protector de sobretensión no está bien', tierra_ok: 'La tierra no está conectada', sin_puntos_calientes: 'Hay marcas de calor', terminales_ok: 'Había terminales flojos', rotulado_ok: 'Rótulos que no se leen',
  ventilacion_libre: 'Le falta aire o limpieza', sin_ruido_olor: 'Hace ruido o huele raro', monitoreo_en_linea: 'El monitoreo no tenía conexión', antiisla_ok: 'No se apaga hacia la calle cuando se va la luz',
  bms_comunica: 'El inversor no lee la batería', bornes_ok: 'Bornes sucios o flojos', sin_deformacion: 'Tiene golpes, hinchazón o fugas', ambiente_ok: 'El lugar está húmedo o sin aire', respaldo_ok: 'Se apagó algo que debía seguir encendido',
  string_corriente: 'Un grupo de paneles no mide lo normal', string_voltaje: 'Un grupo de paneles no mide lo normal', string_voc: 'Un grupo de paneles no mide lo normal', string_aislamiento: 'Un grupo de paneles no aísla bien',
}
const fallo = (c: Api.Campo, v: Api.Respuesta) => MAL[c.id] ?? (c.tipo === 'si_no' ? `${c.etiqueta}: no` : typeof v === 'number' ? `${c.etiqueta} fuera de lo normal` : `${c.etiqueta}: ${decir(c, v).toLowerCase()}`)

/** Una línea por parte: bien, o qué se encontró. Solo cuenta lo que la hoja sabe juzgar. */
export function partesRevisadas(huecos: readonly { clave: string; campo: Api.Campo; paso: { id: string; titulo: string } }[], respuestas: Api.Visita['respuestas'], esMala: (c: Api.Campo, v: Api.Respuesta | undefined) => boolean): ParteRevisada[] {
  const partes = new Map<string, ParteRevisada>()
  for (const { clave, campo, paso } of huecos) {
    const v = respuestas[clave]
    if (DEL_TECNICO.has(paso.id) || !campo.siFalla.length || v === undefined || v === null || v === '') continue
    const nombre = PARTE[paso.id] ?? paso.titulo, p = partes.get(nombre) ?? { clave: paso.id, nombre, estado: 'sin_medir' as const, dice: [] }
    const mala = esMala(campo, v), medida = typeof v !== 'object'
    const dice = mala && !p.dice.includes(fallo(campo, v)) ? [...p.dice, fallo(campo, v)] : p.dice
    partes.set(nombre, { ...p, dice, estado: dice.length ? 'mal' : medida ? 'bien' : p.estado })
  }
  return [...partes.values()]
}
