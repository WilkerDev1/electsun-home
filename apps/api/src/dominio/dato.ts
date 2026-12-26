/** Un número que puede faltar: o trae valor y de dónde sale, o por qué no está. */
import type { Api } from '@electsun/contratos'

export const redondo = (x: number, decimales = 2) => Math.round(x * 10 ** decimales) / 10 ** decimales

const de = (tipo: 'medido' | 'calculado' | 'estimado') => (valor: number | null | undefined, motivo: Api.Motivo = 'sin_datos', decimales = 2): Api.Dato =>
  valor === null || valor === undefined || !Number.isFinite(valor) ? { valor: null, motivo } : { valor: redondo(valor, decimales), tipo }

export const medido = de('medido')
export const calculado = de('calculado')
export const estimado = de('estimado')
export const falta = (motivo: Api.Motivo): Api.Dato => ({ valor: null, motivo })

/** La suma de lo que haya; nulo si no hay nada. */
export const sumar = (v: (number | null | undefined)[]): number | null => {
  const hay = v.filter((x): x is number => typeof x === 'number')
  return hay.length ? hay.reduce((a, b) => a + b, 0) : null
}
