import type { Perfil } from '@electsun/contratos'
import { memo, useMemo, type CSSProperties, type PointerEvent } from 'react'
import { haceTanto } from '../palabras'
import type { Cinta, Zona } from './cinta'
import { grupoDe, type Grupo } from './grupos'
import type { Senal } from './Trama'

interface Celda { ancho: number; clave: string | null; grupo: Grupo | null }
/** Los registros de una zona: los que el perfil conoce, con su nombre; los demás viajan y se tiran. */
function celdasDe(z: Zona, perfil: Perfil | null): Celda[] {
  const r: Celda[] = [], por = new Map((perfil?.registros ?? []).filter((x) => x.funcion === z.funcion && !x.clave.startsWith('crudo.inversor.estadoDetalle')).map((x) => [x.direccion, x]))
  for (let d = z.direccion; d < z.direccion + z.cantidad;) { const x = por.get(d), n = x ? Math.min(x.palabras, z.direccion + z.cantidad - d) : 1; r.push({ ancho: n, clave: x?.clave ?? null, grupo: x ? grupoDe(x.clave) : null }); d += n }
  return r
}

const Bloque = memo(function Bloque({ z, perfil, vivo, ahora }: { z: Zona; perfil: Perfil | null; vivo: string | null; ahora: number }) {
  const celdas = useMemo(() => celdasDe(z, perfil), [z.bloque, perfil]), edad = Math.min(1, Math.max(0, (ahora - z.t) / Math.max(20_000, (z.cadaMs ?? 0) * 2.5))) // eslint-disable-line react/exhaustive-deps
  return (
    <li data-mal={z.mal || undefined} style={{ '--fresco': 1 - edad * 0.72 } as CSSProperties}>
      <header><b>{z.direccion}</b><small>{z.cadaMs !== null && z.cadaMs > 900 ? `cada ${haceTanto(new Date(ahora - z.cadaMs).toISOString(), ahora)}` : `×${z.veces}`}</small>{z.fallos ? <em>{z.fallos}</em> : null}</header>
      <div className="celdas" key={z.t}>{celdas.map((c, i) => <i key={i} data-clave={c.clave ?? undefined} data-grupo={c.grupo ?? undefined} data-vivo={(vivo !== null && c.clave === vivo) || undefined} style={c.ancho > 1 ? { gridColumn: `span ${Math.min(8, c.ancho)}` } : undefined} />)}</div>
    </li>
  )
}, (a, b) => a.z === b.z && a.perfil === b.perfil && a.vivo === b.vivo && b.ahora - a.ahora < 2000)

/** Qué partes de la memoria del inversor se leen, cuáles fallan y cada cuánto. Cada cuadro es un registro. */
export function Mapa({ cinta, perfil, senal, alSenalar }: { cinta: Cinta; perfil: Perfil | null; senal: Senal; alSenalar: (s: Senal) => void }) {
  const zonas = [...cinta.zonas.values()].sort((a, b) => a.funcion - b.funcion || a.direccion - b.direccion), ahora = cinta.lista[0]?.t ?? 0, vivo = senal && 'clave' in senal ? senal.clave : null
  const tocar = (e: PointerEvent<HTMLElement>) => { const c = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-clave]')?.dataset.clave; if (c) alSenalar({ clave: c }) }
  return <ol className="mapa" aria-label="Zonas que se leen" onPointerDown={tocar} onPointerMove={(e) => { if (e.pointerType === 'mouse' || e.buttons) tocar(e) }}>{zonas.map((z) => <Bloque key={z.bloque} z={z} perfil={perfil} vivo={vivo !== null && cinta.seguidos.has(vivo) ? vivo : null} ahora={ahora} />)}</ol>
}
