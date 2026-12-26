import { Icono } from '../../iconos'
import { useSenal } from './almacen.ts'

/** Siempre dice que está guardado. Sin señal no es un error: es lo normal, y lo que falta por subir se ve en pequeño. */
export function Guardado({ siempre, claro }: { /** Dentro de la visita se ve siempre; fuera, solo si hay algo por subir. */ siempre?: boolean; claro?: boolean }) {
  const { senal, cola } = useSenal(); if (!siempre && senal && !cola) return null
  return <span className={`vi-guardado ${claro ? 'claro' : ''}`} role="status" data-estado={!senal ? 'aqui' : cola ? 'sube' : 'listo'}><Icono n={senal && cola ? 'arriba' : 'hecho'} t={18} /><b>Guardado</b><small>{!senal ? (cola ? `Sin señal, ${cola} por subir` : 'Sin señal') : cola ? 'Subiendo' : 'Subido'}</small></span>
}
