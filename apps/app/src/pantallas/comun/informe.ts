/** Lo que el informe de una visita ordena y dice, sin dibujar nada, para poder probarlo. */
import type { Api } from '@electsun/contratos'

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

/** Lo que dice cada respuesta, con su unidad. */
export function decir(campo: Api.Campo, v: Api.Respuesta): string {
  if (typeof v === 'object' && v !== null) return `No se midió: ${v.noMedido}`
  if (typeof v === 'boolean' || v === 'si' || v === 'no') return v === true || v === 'si' ? 'Sí' : 'No'
  if (campo.tipo === 'opcion') return campo.opciones?.find((o) => o.valor === v)?.etiqueta ?? String(v)
  return typeof v === 'number' ? `${v}${campo.unidad ? ` ${campo.unidad}` : ''}` : String(v)
}
