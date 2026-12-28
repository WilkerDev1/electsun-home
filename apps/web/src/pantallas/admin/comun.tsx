import { useCallback, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useSigue } from '../../ui/foco'
import { useAncho } from '../../movimiento'
import { type Papel, usar } from '../../contexto'
import { cuentasMenu, AGENDA, seDeshace } from '../../datos/app.ts'
import { num, reloj } from '../../datos/modelo.ts'
import { agendar, anular, atender, cancelar, confirmar, cosaDe, cuando, estadoVisita, itemDe, lee, mover, oye, pagar, pideHoy, ponerComprobante, cuantasPorAgendar, renovar, sumaDe, tecnico, type Forma, type Moneda, type Negocio, type TipoVisita, type Visita } from '../../datos/negocio.ts'
import { porValidar } from '../../datos/validar.ts'
import { trazo } from '../../formas'
import { Icono } from '../../iconos'
import { BotonIcono, Carga, Cifra } from '../../ui/base'
import { bajarFilas } from '../../ui/csv'
import { bajado } from '../../ui/descarga.ts'
import type { Item } from '../../datos/flota.ts'
import { VistaItem } from '../tecnico'
import { useTrabajos } from '../visita/almacen.ts'
import { fijo } from '../../nativo/letra.ts'

export const useNegocio = (): Negocio => useSyncExternalStore(oye, lee)
/** Lo que pide hacer algo hoy. Alimenta los contadores del menú: bajan solos al resolver. El técnico cuenta lo suyo; la oficina, lo de todos. */
export function useCuentas(papel: Papel): Partial<Record<string, number>> { const S = useNegocio(), { ahora } = usar(); useTrabajos(); const n = cuentasMenu(papel, ahora); return papel !== 'admin' ? n : { ...n, agenda: cuantasPorAgendar(S), solicitudes: S.solicitudes.filter(pideHoy.solicitud).length + porValidar().length + S.sinDia.length, cotizaciones: S.cotizaciones.filter(pideHoy.cotizacion).length, cobros: S.facturas.filter(pideHoy.factura).length, contratos: S.contratos.filter(pideHoy.contrato).length } }
/** Las acciones de la oficina, cada una con su aviso y su «Deshacer». */
export function useOficina() {
  const { ahora, avisar } = usar()
  return useMemo(() => ({
    mover: (id: string, a: { tecnico: string; dia: number; hora: number }) => { const v = lee().visitas.find((q) => q.id === id)!, r = mover(id, a, ahora); if (r) avisar(`${itemDe(v.sistema).nombre}, ${cuando(a.dia).toLowerCase()} a las ${reloj(r.hora)}${a.tecnico !== v.tecnico ? `, con ${tecnico(a.tecnico).nombre}` : ''}`, r.deshacer); return r },
    cancelar: (id: string, motivo: string) => { const v = lee().visitas.find((q) => q.id === id)!, d = cancelar(id, motivo, ahora); if (d) avisar(`Visita a ${itemDe(v.sistema).nombre}, cancelada`, seDeshace(d)); return d },
    agendar: (id: string, a: { tecnico: string; dia: number; hora: number; que?: TipoVisita }) => { const q = cosaDe(lee(), id)!, r = agendar(id, a, ahora); if (r) avisar(`${itemDe(q.sistema).nombre}, ${cuando(a.dia).toLowerCase()} a las ${reloj(r.hora)}, con ${tecnico(a.tecnico).nombre}`, seDeshace(r.deshacer)); return r },
    confirmar: (id: string) => avisar('Confirmada con el cliente', seDeshace(confirmar(id))),
    atender: (id: string, nota: string) => avisar('Solicitud atendida', seDeshace(atender(id, nota))),
    anular: (id: string, motivo: string) => { const f = lee().facturas.find((q) => q.id === id)!, d = anular(id, motivo); if (d) avisar(`${f.numero} anulada`, seDeshace(d)); return d },
    comprobante: (id: string, v: string) => { const d = ponerComprobante(id, v); if (d) avisar(v.trim() ? 'Comprobante anotado' : 'Comprobante quitado', d); return d },
    pagar: (id: string, dia: number, forma: Forma) => { const f = lee().facturas.find((q) => q.id === id)!, d = pagar(id, dia, forma); if (d) avisar(`${rd(f.total, f.moneda)} cobrados`, seDeshace(d)); return d },
    renovar: (s: string) => avisar(`${itemDe(s).nombre}, renovado por un año`, seDeshace(renovar(s))),
  }), [ahora, avisar])
}
/** Cada técnico tiene su forma y sus iniciales: se le reconoce sin gastar un color. */
export function Avatar({ id, t = 40, activo }: { id: string; t?: number; activo?: boolean }) { const q = tecnico(id); return <span className="avatar" style={{ width: t, height: t, fontSize: fijo(Math.max(12, t * 0.34)) }}><svg viewBox="-50 -50 100 100" aria-hidden><path d={trazo(q.forma, q.forma, 0, 50)} fill={activo ? 'var(--sol)' : 'var(--celda3)'} /></svg><b style={activo ? { color: '#2B1700' } : undefined}>{q.ini}</b></span> }
const signo = (de?: Moneda) => (de === 'USD' ? 'US$' : 'RD$')
export const Dinero = ({ v, className = 'cifra-m', de }: { v: number | null; className?: string; de?: Moneda }) => <span className={`dinero ${className}`}><span className="rd">{signo(de)}</span><Cifra v={v} dec={0} /></span>
export const rd = (v: number, de?: Moneda) => `${signo(de)} ${num(v, 0)}`
type Con = { total: number; moneda?: Moneda }
/** Pesos y dólares nunca se suman. Las gráficas van en la moneda principal: pesos, si hay alguno. */
export const monedaDe = (L: Con[]): Moneda => (L.length > 0 && L.every((q) => q.moneda === 'USD') ? 'USD' : 'DOP')
export const enMoneda = <T extends Con>(L: T[], m = monedaDe(L)) => L.filter((q) => (q.moneda ?? 'DOP') === m)
export const mixta = (L: Con[]) => new Set(L.map((q) => q.moneda ?? 'DOP')).size > 1 || monedaDe(L) === 'USD'
/** El total de una lista, uno por moneda. Mientras no llega (`sabe`), no es cero: falta. */
/** Lo que no tiene importe anotado no se suma; si ninguno lo tiene, no hay total. */
const conImporte = <T extends Con>(L: T[]) => { const C = L.filter((q) => Number.isFinite(q.total)); return C.length ? C : L }
export function Total({ L: T, sabe, className }: { L: Con[]; sabe: boolean; className?: string }) { const L = conImporte(T), m = monedaDe(L), otra = L.filter((q) => (q.moneda ?? 'DOP') !== m); return <><Dinero v={sabe ? sumaDe(enMoneda(L, m)) : null} de={m} className={className} />{otra.length > 0 && <span className="etiqueta tinta2 junto tot-otra">y {rd(sumaDe(otra), 'USD')}</span>}</> }
/** Nada que enseñar o, si aún no ha llegado, que está cargando. */
export const Vacio = ({ sabe, t }: { sabe: boolean; t: string }) => <span className="b-nada">{sabe ? <><Icono n="hecho" t={26} />{t}</> : <Carga />}</span>

// ── Una visita suelta ──
let suelta: string | null = null; const oyenHoja = new Set<() => void>()
export const ponHoja = (id: string | null) => { suelta = id; oyenHoja.forEach((f) => f()) }
export const useHoja = () => useSyncExternalStore((f) => { oyenHoja.add(f); return () => { oyenHoja.delete(f) } }, () => suelta)
/** Abre una visita, o lo que espera fecha: en la agenda si la hay; si no, encima de lo que se está viendo. */
export const verVisita = (c: Pick<ReturnType<typeof usar>, 'ir'>, id: string) => (AGENDA ? c.ir({ id: 'agenda', de: id }) : ponHoja(id))
/** Cuánto lleva esperando, en palabras cortas. */
export const espera = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 24 ? `${Math.round(h)} h` : `${Math.floor(h / 24)} día${h >= 48 ? 's' : ''}`)
/** Lo de hoy de un técnico. Solo termina quien tenía visitas, ya pasó la hora de la primera y no le queda ninguna. `V`: las de hoy, en orden. */
export function suHoy(V: Visita[], ahora: number) {
  const va = V.find((v) => estadoVisita(v, ahora) === 'en_curso'), sig = va ? undefined : (V.find((v) => estadoVisita(v, ahora) === 'programada') ?? (V[0] && ahora < V[0].hora ? V[0] : undefined))
  return { va, sig, sin: V.length ? 'Terminó por hoy' : 'Sin visitas hoy' }
}
export const enDias = (d: number) => (d === 0 ? 'hoy' : d === 1 ? 'mañana' : d === -1 ? 'ayer' : d < 0 ? `hace ${-d} días` : `en ${d} días`)

export interface ColA<T> { id: string; t: string; w?: number; der?: boolean; val: (x: T) => number | string; pinta: (x: T) => ReactNode; /** Lo que va al CSV; sin esto, `val`. */ csv?: (x: T) => string; /** Se guarda si la tabla mide menos de esto: en lo angosto manda el nombre. */ cede?: number }
/** Tabla de la oficina: se ordena, se recorre con las flechas, se abre al lado y se baja en CSV tal como está filtrada. */
export function TablaA<T extends { id: string }>({ L, cols, orden, sel, elegir, nombre, archivo, cabeza, clase, vacio = 'Nada aquí', sabe = true, fila, hoy, fin }: { L: T[]; cols: ColA<T>[]; orden: [string, 1 | -1]; sel: string | null; elegir: (id: string) => void; nombre: string; archivo?: string; cabeza?: ReactNode; clase?: (x: T) => string; vacio?: string; /** ¿Llegó ya la lista? */ sabe?: boolean; /** En el teléfono la tabla pasa a filas: el nombre entero, y la cifra a la derecha con su estado debajo. */ fila: (x: T) => { x?: Item; /** Si no es un sistema: su imagen y su nombre. */ vista?: ReactNode; nombre?: string; sub: string; der: ReactNode; bajo: ReactNode }; /** Lo que pide algo hoy va primero y con su cuenta, la misma del menú. */ hoy?: { t: string; es: (x: T) => boolean; /** Cómo se llama lo que no es de hoy. */ resto?: string }; /** Quedan más en el servidor: las pide al llegar al final. */ fin?: () => void }) {
  const { avisar, ancha } = usar(), [[k, al], ordenar] = useState(orden), ref = useRef<HTMLTableSectionElement>(null), [tope, subir] = useState(50), C = cols.find((c) => c.id === k)!, [caja, { w }] = useAncho<HTMLDivElement>(900), cabe = cols.filter((c) => !c.cede || w >= c.cede)
  const F = useMemo(() => [...L].sort((a, b) => { const p = C.val(a), q = C.val(b); return (hoy ? +hoy.es(b) - +hoy.es(a) : 0) || (typeof p === 'string' ? p.localeCompare(q as string, 'es') : p - (q as number)) * al }), [L, C, al]), nHoy = hoy ? F.filter(hoy.es).length : 0 // eslint-disable-line
  // Los dos grupos solo se rotulan cuando están los dos o cuando hay algo que hacer.
  const rotulo = (i: number) => (!nHoy ? null : i === 0 ? <><b className="cuenta-g">{nHoy}</b>{hoy!.t}</> : i === nHoy ? hoy!.resto ?? 'Lo demás' : null)
  const va = (d: number) => { const i = F.findIndex((x) => x.id === sel), n = F[Math.min(F.length - 1, Math.max(0, i + d))]; if (n && n.id !== sel) { sigue(); elegir(n.id) } }, sigue = useSigue(sel, () => ref.current?.querySelector<HTMLElement>(`[data-id="${sel}"]`))
  const baja = useCallback(() => { bajarFilas(`${archivo}.csv`, [cols.map((c) => c.t || c.id), ...F.map((x) => cols.map((c) => (c.csv ? c.csv(x) : String(c.val(x)))))]); bajado(avisar, `${F.length} filas descargadas`) }, [F, cols, archivo]) // eslint-disable-line
  return <div ref={caja} className="celda tabla-c ad-tabla"><div className="fila t-herr">{cabeza}<span className="crece" />{ancha && sabe && <span className="etiqueta tinta2">{F.length}{fin ? '+' : ''}</span>}{ancha && archivo && F.length > 0 && <BotonIcono n="descargar" nombre="Descargar CSV" chico claro onClick={baja} />}</div>
    {!ancha ? <><ul className="ad-filas" aria-label={nombre}>{F.slice(0, tope).map((q, i) => { const f = fila(q); return <li key={q.id}>{rotulo(i) && <p className="ad-gr">{rotulo(i)}</p>}<button type="button" className={clase?.(q)} onClick={() => elegir(q.id)}>{f.vista ?? <span className="fil-v"><VistaItem x={f.x!} zoom={1.4} ancho={360} /></span>}<span className="crece"><b className="corta">{f.nombre ?? f.x!.nombre}</b><small className="tinta2 corta">{f.sub}</small></span><span className="ad-fd">{f.der}{f.bajo}</span></button></li> })}</ul>{(F.length > tope || fin) && <button type="button" className="ver-mas" onClick={() => { if (tope + 50 >= F.length) fin?.(); subir(tope + 50) }}>Ver más<Icono n="abajo" t={18} /></button>}{!F.length && !fin && <Vacio sabe={sabe} t={vacio} />}</>
    : <div className="t-rollo" onScroll={(e) => { const n = e.currentTarget; if (n.scrollTop + n.clientHeight > n.scrollHeight - 400) { if (tope < F.length) subir(tope + 50); else fin?.() } }}><table className="tabla flo" aria-label={nombre}><colgroup>{cabe.map((c) => <col key={c.id} style={c.w ? { width: c.w } : undefined} />)}</colgroup><thead><tr>{cabe.map((c) => <th key={c.id} className={c.der ? 'der' : ''} aria-sort={k === c.id ? (al > 0 ? 'ascending' : 'descending') : undefined}><button type="button" onClick={() => ordenar([c.id, k === c.id ? (-al as 1 | -1) : 1])}>{c.t}{k === c.id && <Icono n={al < 0 ? 'abajo' : 'arriba'} t={13} />}</button></th>)}</tr></thead>
      <tbody ref={ref}>{F.slice(0, tope).flatMap((x, i) => [rotulo(i) && <tr key={`g${i}`} className="ad-gr"><td colSpan={cabe.length}>{rotulo(i)}</td></tr>, <tr key={x.id} data-id={x.id} className={clase?.(x)} aria-selected={sel === x.id} tabIndex={sel === x.id || (!F.some((q) => q.id === sel) && i === 0) ? 0 : -1} onClick={() => elegir(x.id)} onKeyDown={(e) => { if (e.target !== e.currentTarget) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); va(e.key === 'ArrowDown' ? 1 : -1) } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elegir(x.id) } }}>{cabe.map((c) => <td key={c.id} className={c.der ? 'der' : ''}>{c.pinta(x)}</td>)}</tr>])}</tbody></table>{/* Si lo que hay no llena la tabla no hay por dónde bajar: también se pide a mano. */ fin && tope >= F.length && <button type="button" className="ver-mas" onClick={fin}>Ver más<Icono n="abajo" t={18} /></button>}{!F.length && !fin && <Vacio sabe={sabe} t={vacio} />}</div>}</div>
}
/** Pestañas con su cuenta, para filtrar una lista. */
export function Fichas<T extends string>({ v, poner, de, nombre }: { v: T; poner: (v: T) => void; de: readonly (readonly [T, string, number?])[]; nombre: string }) { return <div className="grupo bajo" role="group" aria-label={nombre}>{de.map(([k, t, n]) => <button type="button" key={k} aria-pressed={v === k} onClick={() => poner(k)}>{t}{n ? <em>{n}</em> : null}</button>)}</div> }
/** Lo elegido en una pantalla vive en la dirección (`de`), para poder enlazarlo y volver a él. */
export function useElegido(primero: string | null) { const { ver, ir } = usar(), id = ver.de ?? primero; return [id, (n: string) => { if (n !== id) ir({ ...ver, de: n }, true) }] as const }
/** Cancelar o anular pide un motivo, y se confirma con el botón que lo dice. */
export const PideMotivo = ({ pregunta, motivos, max, v, poner, volver, boton, hacer }: { pregunta: string; motivos: string[]; max: number; v: string; poner: (v: string) => void; volver: () => void; boton: string; hacer: () => void }) => <div className="ad-can"><b className="subtitulo">{pregunta}</b>
  <div className="ad-chips" role="group" aria-label="Motivo">{motivos.map((q) => <button type="button" key={q} aria-pressed={v === q} onClick={() => poner(q)}>{q}</button>)}</div><input className="ad-txt" value={v} maxLength={max} placeholder="Otro motivo" aria-label="Otro motivo" onChange={(e) => poner(e.target.value)} />
  <div className="fila"><button type="button" className="bt chico tono crece" onClick={volver}>Volver</button><button type="button" className="bt chico ad-roja crece" disabled={v.trim().length < 3} onClick={hacer}>{boton}</button></div></div>
