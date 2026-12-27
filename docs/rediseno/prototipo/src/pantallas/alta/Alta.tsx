import { useEffect, useSyncExternalStore } from 'react'
import { usar } from '../../contexto'
import { borradorDe, empieza, oyeAltas, vezAltas } from '../../datos/alta.ts'
import { CLIENTES } from '../../datos/clientes.ts'
import { FLOTA, POR_INSTALAR } from '../../datos/flota.ts'
import { Como } from './Como'
import { Quien } from './Quien'
import { Taller } from './Taller'

/** Que lo que se cambia aquí se vea en el resto: las listas, la ficha y la agenda. */
export const useAltas = () => useSyncExternalStore(oyeAltas, vezAltas)
/**
 * Crear un sistema: de quién es, cómo es y su dibujo por llenar. `de`: un cliente (`k…`) o el sistema (`n…`, o `s…` si ya existía).
 * No hay un final: el sistema existe desde que se sabe de quién es, y se deja cuando se quiera.
 */
export function Alta() {
  const { ver, ir } = usar(), cliente = ver.de && CLIENTES.some((c) => c.id === ver.de) ? ver.de : null; useAltas()
  useEffect(() => { if (cliente) ir({ id: 'alta', de: empieza(cliente).id, eq: ver.eq }, true) }, [cliente]) // eslint-disable-line
  if (cliente) return null
  const b = borradorDe(ver.de), x = [...POR_INSTALAR, ...FLOTA].find((q) => q.id === ver.de)
  if (!x) return <Quien />
  if (b && !b.como) return <Como b={b} />
  return <Taller key={x.id} x={x} b={b} />
}
