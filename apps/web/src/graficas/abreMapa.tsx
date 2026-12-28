import { useEffect, useState, type ComponentType, type RefObject } from 'react'
import { recordado, usarQuieto } from '../contexto'
import { regreso } from '../movimiento'
import { BotonIcono } from '../ui/base'
import type { Vista } from './grupos.ts'
import type { Manejo } from './Mapa'

/** Cómo se deja el mapa grande al ir a una ficha (`recordar(clave)`), para encontrarlo igual al volver. */
export interface Dejado { /** Sin ella, el país entero. */ vista?: Vista; sel?: string | null; juntos?: string[] | null; filtro?: string }
export interface PropsGrande { de: Dejado; clave: string; cerrar: () => void }
/** El botón que abre el mapa grande y el propio mapa, que se baja al abrirlo. Empieza donde estaba el pequeño. */
export function useMapaGrande(mapa: RefObject<Manejo | null>) {
  const { ver, avisar } = usarQuieto(), clave = `mapa-${ver.id}`, [de, pon] = useState<Dejado | null>(() => (regreso.ya ? recordado(clave, null) : null)), [G, trae] = useState<{ C: ComponentType<PropsGrande> }>(), cerrar = () => pon(null), abre = (juntos?: string[]) => { const m = mapa.current!; pon({ vista: m.cerca() ? m.vista() : undefined, juntos }) }
  useEffect(() => { if (de && !G) import('../pantallas/MapaGrande').then((m) => trae({ C: m.MapaGrande }), () => { cerrar(); avisar('Sin conexión') }) }, [de]) // eslint-disable-line
  return { abre, boton: <><BotonIcono n="ampliar" nombre="Mapa a pantalla completa" chico claro onClick={() => abre()} />{de && G && <G.C {...{ de, clave, cerrar }} />}</> }
}
