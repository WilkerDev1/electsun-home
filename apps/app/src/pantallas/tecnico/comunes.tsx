/** Lo que comparten las pantallas del técnico y el administrador. */
import { Redirect, type Href } from 'expo-router'
import type { PropsWithChildren, ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { useSesion } from '@/datos/consultas'
import { cargaDe, useEnLinea } from '@/datos/tecnico'
import { ErrorCarga, EsqueletoTarjeta, Nota, Superficie, Vacio } from '@/ui'

/** Las pantallas de trabajo no son para el cliente, ni siquiera escribiendo la dirección. */
export function SoloEquipo({ children }: PropsWithChildren) {
  const { usuario } = useSesion()
  return usuario?.rol === 'cliente' ? <Redirect href={'/inicio' as Href} /> : <>{children}</>
}

/** Sin red se trabaja con lo guardado, y se dice. */
export const SinSenal = ({ texto = 'Sin señal: ves lo guardado en el teléfono' }: { texto?: string }) => (useEnLinea() ? null : <Nota icono="sinConexion">{texto}</Nota>)

/** Cargando, sin señal o error de una consulta; con datos, los hijos. */
export function Carga<T>({ q, lineas = 4, children }: { q: UseQueryResult<T>; lineas?: number; children: (datos: T) => ReactNode }) {
  const e = cargaDe(q)
  if (e === 'bien') return <>{children(q.data as T)}</>
  if (e === 'cargando') return <Superficie><EsqueletoTarjeta lineas={lineas} /></Superficie>
  return (
    <Superficie>
      {e === 'sinSenal' ? <Vacio icono="sinConexion" titulo="Sin señal" detalle="Esto no estaba guardado en el teléfono. Se carga cuando vuelva." /> : <ErrorCarga error={q.error} reintentar={() => void q.refetch()} />}
    </Superficie>
  )
}
