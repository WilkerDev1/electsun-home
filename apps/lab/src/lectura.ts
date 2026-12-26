import { metricaDe, type Perfil } from '@electsun/contratos'
import type { Vuelta } from '@electsun/modbus'
import type { Consola } from './consola.ts'

const PRINCIPALES = ['inversor.estado', 'pv.potencia', 'bateria.soc', 'bateria.tension', 'bateria.potencia', 'red.tension', 'red.frecuencia', 'red.potencia', 'carga.potencia', 'respaldo.potencia', 'inversor.potencia', 'inversor.temperatura', 'energia.hoy.pv', 'energia.total.pv']
const ES = new Intl.NumberFormat('es-DO', { maximumFractionDigits: 3, useGrouping: false })

export const esDudoso = (p: Perfil, clave: string): boolean => {
  const terminos = p.derivados.find((d) => d.clave === clave)?.terminos.map((t) => t.clave) ?? [clave]
  return terminos.some((t) => p.registros.find((r) => r.clave === t)?.confianza === 'dudosa')
}
/** El mapa viene de equipos de otra marca y nadie lo ha probado en este (hoy, WeCo): se dice antes que cualquier valor. */
export const mapaDudoso = (p: Perfil) => /sin confirmar/.test(p.familia) || p.registros.every((r) => r.confianza === 'dudosa')

/** El signo no se compara de un vistazo con la pantalla: se dice en palabras. [positivo, negativo] */
const SENTIDO: Record<string, [string, string]> = { 'bateria.potencia': ['descargando', 'cargando'], 'red.potencia': ['comprando', 'vendiendo'] }

export const enTexto = (clave: string, v: number | string, p: Perfil) => {
  if (typeof v !== 'number') return v.replaceAll('_', ' ')
  const unidad = metricaDe(clave)?.unidad ?? p.registros.find((r) => r.clave === clave)?.unidad
  if (unidad === 'hora') return `${v >> 8}:${String(v & 255).padStart(2, '0')}`
  const sentido = SENTIDO[clave]
  return `${ES.format(sentido ? Math.abs(v) : v)}${unidad ? ` ${unidad}` : ''}${sentido && v ? ` ${sentido[v > 0 ? 0 : 1]}` : ''}`
}
const etiqueta = (clave: string, p: Perfil) => {
  const m = metricaDe(clave), n = /\.(\d+)\./.exec(clave)?.[1]
  return m && !/^(crudo|config|identidad)/.test(clave) ? m.etiqueta + (n ? ` ${n}` : '') : p.registros.find((r) => r.clave === clave)?.descripcion ?? clave
}

const DE_QUIEN: Partial<Record<string, string>> = { red: ' (de la calle)', bateria: ' (batería)' }

export function mostrarValores(c: Consola, p: Perfil, v: Vuelta, todo: boolean) {
  const claves = todo ? [...p.registros, ...p.derivados].map((r) => r.clave) : PRINCIPALES.filter((k) => [...p.registros, ...p.derivados].some((r) => r.clave === k))
  const conDato = claves.filter((k) => k in v.valores || v.motivos[k])
  const dudosas = new Set(conDato.filter((k) => k in v.valores && esDudoso(p, k)))
  const filas = conDato.map((k) => {
    const x = v.valores[k]
    return x === undefined ? [etiqueta(k, p), '—', v.motivos[k] ?? ''] : [etiqueta(k, p), enTexto(k, x, p), dudosas.has(k) ? '?' : '']
  })
  c.tabla(filas.length ? filas : [['Sin valores', '', '']])
  if (dudosas.size) c.ojo('«?» = dato dudoso: no lo des por bueno sin compararlo.')
  if (v.avisos.length) { c.di(); for (const a of v.avisos) c.ojo(`${a.codigo} · ${a.texto}${DE_QUIEN[a.clase] ?? ''}`) }
}
export const resumenLectura = (p: Perfil, v: Vuelta) => ({
  perfil: p.id, valores: v.valores, dudosas: Object.keys(v.valores).filter((k) => esDudoso(p, k)), ausentes: v.ausentes, fallidas: v.fallidas, motivos: v.motivos, avisos: v.avisos,
})
