import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useSigue } from '../../ui/foco'
import { usar } from '../../contexto'
import { num, reloj } from '../../datos/modelo.ts'
import { agendar, anular, atender, cancelar, confirmar, cosaDe, cuando, enviar, invitar, itemDe, lee, mover, oye, pagar, pideHoy, ponerComprobante, porAgendar, renovar, sumaDe, tecnico, type Forma, type Moneda, type Negocio } from '../../datos/negocio.ts'
import { trazo } from '../../formas'
import { Icono, type NombreIcono } from '../../iconos'
import { useAncho } from '../../movimiento'
import { BotonIcono, Cifra, Insignia } from '../../ui/base'
import { bajarFilas } from '../../ui/csv'
import { FLOTA, type Item } from '../../datos/flota.ts'
import { VistaItem } from '../tecnico'
import { quedanHoy, useTrabajos } from '../visita/almacen.ts'

const MALOS = FLOTA.filter((x) => x.estado !== 'bien')
export const useNegocio = (): Negocio => useSyncExternalStore(oye, lee)
/** Lo que pide hacer algo hoy. Alimenta los contadores del menú: bajan solos al resolver. El técnico cuenta lo suyo; la oficina, lo de todos. */
export function useCuentas(papel: string): Partial<Record<string, number>> { const S = useNegocio(), T = useTrabajos(), { ahora } = usar(), H = Math.floor(ahora * 4) / 4; return useMemo(() => (papel === 'tecnico' ? { agenda: quedanHoy(H), alertas: MALOS.length, garantias: FLOTA.filter((x) => x.garantia <= 30).length } : { alertas: MALOS.length, agenda: porAgendar(S).length, solicitudes: S.solicitudes.filter(pideHoy.solicitud).length, cotizaciones: S.cotizaciones.filter(pideHoy.cotizacion).length, cobros: S.facturas.filter(pideHoy.factura).length, contratos: S.contratos.filter(pideHoy.contrato).length }), [S, T, H, papel]) }
/** Las acciones de la oficina, cada una con su aviso y su «Deshacer». */
export function useOficina() {
  const { ahora, avisar } = usar()
  return useMemo(() => ({
    mover: (id: string, a: { tecnico: string; dia: number; hora: number }) => { const v = lee().visitas.find((q) => q.id === id)!, r = mover(id, a, ahora); if (r) avisar(`${itemDe(v.sistema).nombre}, ${cuando(a.dia).toLowerCase()} a las ${reloj(r.hora)}${a.tecnico !== v.tecnico ? `, con ${tecnico(a.tecnico).nombre}` : ''}`, r.deshacer); return r },
    cancelar: (id: string, motivo: string) => { const v = lee().visitas.find((q) => q.id === id)!, d = cancelar(id, motivo, ahora); if (d) avisar(`Visita a ${itemDe(v.sistema).nombre}, cancelada`, d); return d },
    agendar: (id: string, a: { tecnico: string; dia: number; hora: number }) => { const q = cosaDe(lee(), id)!, r = agendar(id, a, ahora); if (r) avisar(`${itemDe(q.sistema).nombre}, ${cuando(a.dia).toLowerCase()} a las ${reloj(r.hora)}, con ${tecnico(a.tecnico).nombre}`, r.deshacer); return r },
    confirmar: (id: string) => avisar('Confirmada con el cliente', confirmar(id)),
    atender: (id: string, nota: string) => avisar('Solicitud atendida', atender(id, nota)),
    anular: (id: string, motivo: string) => { const f = lee().facturas.find((q) => q.id === id)!, d = anular(id, motivo); if (d) avisar(`${f.numero} anulada`, d); return d },
    comprobante: (id: string, v: string) => { const d = ponerComprobante(id, v); if (d) avisar(v.trim() ? 'Comprobante anotado' : 'Comprobante quitado', d); return d },
    pagar: (id: string, dia: number, forma: Forma) => { const f = lee().facturas.find((q) => q.id === id)!, d = pagar(id, dia, forma); if (d) avisar(`${rd(f.total, f.moneda)} cobrados`, d); return d },
    renovar: (s: string) => avisar(`${itemDe(s).nombre}, renovado por un año`, renovar(s)),
    enviar: (id: string) => { const d = enviar(id); if (d) avisar('Cotización enviada', d) },
    invitar: (id: string, nombre: string) => avisar(`Enlace para ${nombre}, sirve 72 h`, invitar(id)),
  }), [ahora, avisar]) // eslint-disable-line
}
/** Cada técnico tiene su forma y sus iniciales: se le reconoce sin gastar un color. */
export function Avatar({ id, t = 40, activo }: { id: string; t?: number; activo?: boolean }) { const q = tecnico(id); return <span className="avatar" style={{ width: t, height: t, fontSize: Math.max(11, t * 0.34) }}><svg viewBox="-50 -50 100 100" aria-hidden><path d={trazo(q.forma, q.forma, 0, 50)} fill={activo ? 'var(--sol)' : 'var(--celda3)'} /></svg><b style={activo ? { color: '#2B1700' } : undefined}>{q.ini}</b></span> }
const signo = (de?: Moneda) => (de === 'USD' ? 'US$' : 'RD$')
export const Dinero = ({ v, className = 'cifra-m', de }: { v: number | null; className?: string; de?: Moneda }) => <span className={`dinero ${className}`}><span className="rd">{signo(de)}</span><Cifra v={v} dec={0} /></span>
export const rd = (v: number, de?: Moneda) => `${signo(de)}\u00a0${num(v, 0)}`
type Con = { total: number; moneda?: Moneda }
/** Pesos y dólares nunca se suman. Lo que va en una sola moneda usa la principal: pesos, si hay alguno. */
export const monedaDe = (L: Con[]): Moneda => (L.length > 0 && L.every((q) => q.moneda === 'USD') ? 'USD' : 'DOP')
export const enMoneda = <T extends Con>(L: T[], m = monedaDe(L)) => L.filter((q) => (q.moneda ?? 'DOP') === m)
export const mixta = (L: Con[]) => new Set(L.map((q) => q.moneda ?? 'DOP')).size > 1 || monedaDe(L) === 'USD'
/** El total de una lista, uno por moneda: la principal en grande y la otra detrás, igual de legible pero más chica. */
export function Total({ L, sabe = true, className }: { L: Con[]; /** ¿Llegó ya? Mientras no, no es cero: falta. */ sabe?: boolean; className?: string }) { const m = monedaDe(L), otra = enMoneda(L, 'USD'); return <span className="total"><Dinero v={sabe ? sumaDe(enMoneda(L, m)) : null} de={m} className={className} />{m === 'DOP' && otra.length > 0 && <span className="total-o">{rd(sumaDe(otra), 'USD')}</span>}</span> }
/** Cuánto lleva esperando, en palabras cortas. */
export const espera = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 24 ? `${Math.round(h)} h` : `${Math.floor(h / 24)} día${h >= 48 ? 's' : ''}`)
export const enDias = (d: number) => (d === 0 ? 'hoy' : d === 1 ? 'mañana' : d === -1 ? 'ayer' : d < 0 ? `hace ${-d} días` : `en ${d} días`)

/** No hay nada que enseñar: qué falta, en una línea, y si se puede hacer algo, su botón. */
export const Nada = ({ t, n = 'hecho', chico, haz }: { t: string; n?: NombreIcono; chico?: boolean; haz?: { t: string; al: () => void } }) => <div className={`nada ${chico ? 'chico' : ''}`}><Insignia n={n} de="galleta12" a="flor" t={chico ? 56 : 96} /><b className={chico ? '' : 'subtitulo'}>{t}</b>{haz && <button type="button" className="bt chico tono" onClick={haz.al}>{haz.t}</button>}</div>

export interface ColA<T> { id: string; t: string; w?: number; der?: boolean; val: (x: T) => number | string; pinta: (x: T) => ReactNode; /** Lo que va al CSV; sin esto, `val`. */ csv?: (x: T) => string; /** Se guarda si la tabla mide menos de esto: en la tableta manda el nombre. */ cede?: number }
/** Tabla de la oficina: se ordena, se recorre con las flechas, se abre al lado y se baja en CSV tal como está filtrada. */
export function TablaA<T extends { id: string }>({ L, cols, orden, sel, elegir, nombre, archivo, cabeza, clase, vacio = 'Nada aquí', dibujo, fila, hoy }: { L: T[]; cols: ColA<T>[]; orden: [string, 1 | -1]; sel: string | null; elegir: (id: string) => void; nombre: string; archivo?: string; cabeza?: ReactNode; clase?: (x: T) => string; vacio?: string; /** El icono de cuando no hay ninguna. */ dibujo?: NombreIcono; /** En el teléfono la tabla pasa a filas: el nombre entero, y la cifra a la derecha con su estado debajo. */ fila: (x: T) => { x?: Item; /** Si no es un sistema: su imagen y su nombre. */ vista?: ReactNode; nombre?: string; sub: string; der: ReactNode; bajo: ReactNode }; /** Lo que pide algo hoy va primero y con su cuenta, la misma del menú. */ hoy?: { t: string; es: (x: T) => boolean } }) {
  const { avisar, ancha } = usar(), [[k, al], ordenar] = useState(orden), ref = useRef<HTMLTableSectionElement>(null), [tope, subir] = useState(50), C = cols.find((c) => c.id === k)!, [caja, { w }] = useAncho<HTMLDivElement>(900), cabe = cols.filter((c) => !c.cede || w >= c.cede)
  const F = useMemo(() => [...L].sort((a, b) => { const p = C.val(a), q = C.val(b); return (hoy ? +hoy.es(b) - +hoy.es(a) : 0) || (typeof p === 'string' ? p.localeCompare(q as string, 'es') : p - (q as number)) * al }), [L, C, al]), nHoy = hoy ? F.filter(hoy.es).length : 0 // eslint-disable-line
  // Los dos grupos solo se rotulan cuando están los dos o cuando hay algo que hacer.
  const rotulo = (i: number) => (!nHoy ? null : i === 0 ? <><b className="cuenta-g">{nHoy}</b>{hoy!.t}</> : i === nHoy ? 'Lo demás' : null)
  const va = (d: number) => { const i = F.findIndex((x) => x.id === sel), n = F[Math.min(F.length - 1, Math.max(0, i + d))]; if (n && n.id !== sel) { sigue(); elegir(n.id) } }, sigue = useSigue(sel, () => ref.current?.querySelector<HTMLElement>(`[data-id="${sel}"]`))
  const baja = useCallback(() => { bajarFilas(`${archivo}.csv`, [cols.map((c) => c.t || c.id), ...F.map((x) => cols.map((c) => (c.csv ? c.csv(x) : String(c.val(x)))))]); avisar(`${F.length} filas descargadas`) }, [F, cols, archivo]) // eslint-disable-line
  return <div ref={caja} className="celda tabla-c ad-tabla"><div className="fila t-herr">{cabeza}<span className="crece" />{ancha && F.length > 0 && <span className="etiqueta tinta2">{F.length}</span>}{ancha && archivo && F.length > 0 && <BotonIcono n="descargar" nombre="Descargar CSV" chico claro onClick={baja} />}</div>
    {!ancha ? <><ul className="ad-filas" aria-label={nombre}>{F.slice(0, tope).map((q, i) => { const f = fila(q); return <li key={q.id}>{rotulo(i) && <p className="ad-gr">{rotulo(i)}</p>}<button type="button" className={clase?.(q)} onClick={() => elegir(q.id)}>{f.vista ?? <span className="fil-v"><VistaItem x={f.x!} zoom={1.4} ancho={360} /></span>}<span className="crece"><b className="corta">{f.nombre ?? f.x!.nombre}</b><small className="tinta2 corta">{f.sub}</small></span><span className="ad-fd">{f.der}{f.bajo}</span></button></li> })}</ul>{F.length > tope && <button type="button" className="ver-mas" onClick={() => subir(tope + 50)}>Ver más<Icono n="abajo" t={18} /></button>}{!F.length && <Nada n={dibujo} t={vacio} chico />}</>
    : !F.length ? <Nada n={dibujo} t={vacio} /> : <div className="t-rollo" onScroll={(e) => { const n = e.currentTarget; if (tope < F.length && n.scrollTop + n.clientHeight > n.scrollHeight - 400) subir(tope + 50) }}><table className="tabla flo" aria-label={nombre}><colgroup>{cabe.map((c) => <col key={c.id} style={c.w ? { width: c.w } : undefined} />)}</colgroup><thead><tr>{cabe.map((c) => <th key={c.id} className={c.der ? 'der' : ''} aria-sort={k === c.id ? (al > 0 ? 'ascending' : 'descending') : undefined}><button type="button" onClick={() => ordenar([c.id, k === c.id ? (-al as 1 | -1) : 1])}>{c.t}{k === c.id && <Icono n={al < 0 ? 'abajo' : 'arriba'} t={13} />}</button></th>)}</tr></thead>
      <tbody ref={ref}>{F.slice(0, tope).flatMap((x, i) => [rotulo(i) && <tr key={`g${i}`} className="ad-gr"><td colSpan={cabe.length}>{rotulo(i)}</td></tr>, <tr key={x.id} data-id={x.id} className={clase?.(x)} aria-selected={sel === x.id} tabIndex={sel === x.id || (!F.some((q) => q.id === sel) && i === 0) ? 0 : -1} onClick={() => elegir(x.id)} onKeyDown={(e) => { if (e.target !== e.currentTarget) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); va(e.key === 'ArrowDown' ? 1 : -1) } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elegir(x.id) } }}>{cabe.map((c) => <td key={c.id} className={c.der ? 'der' : ''}>{c.pinta(x)}</td>)}</tr>])}</tbody></table></div>}</div>
}
/** Pestañas con su cuenta, para filtrar una lista. */
export function Fichas<T extends string>({ v, poner, de, nombre }: { v: T; poner: (v: T) => void; de: readonly (readonly [T, string, number?])[]; nombre: string }) { return <div className="grupo bajo" role="group" aria-label={nombre}>{de.map(([k, t, n]) => <button type="button" key={k} aria-pressed={v === k} onClick={() => poner(k)}>{t}{n ? <em>{n}</em> : null}</button>)}</div> }
/** Lo elegido en una pantalla vive en la dirección (`de`), para poder enlazarlo y volver a él. */
export function useElegido(primero: string | null) { const { ver, ir } = usar(), id = ver.de ?? primero; return [id, (n: string) => { if (n !== id) ir({ ...ver, de: n }, true) }] as const }
export const useEscape = (f: () => void, on = true) => useEffect(() => { if (!on) return; const g = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) f() }; addEventListener('keydown', g); return () => removeEventListener('keydown', g) }, [f, on])
export type { NombreIcono }
