/** Lo que comparten las pantallas de la oficina y del técnico que salen del menú: buscar, filtrar, los datos de una ficha y qué se puede hacer. */
import { useEffect, useState, type ReactNode } from 'react'
import { usar } from '../../contexto'
import { telefonoDe, yoId } from '../../datos/app.ts'
import { visitaPara } from '../../datos/alertas.ts'
import { type Item } from '../../datos/flota.ts'
import type { Forma } from '../../formas'
import { Icono, type NombreIcono } from '../../iconos'
import { BotonIcono, Carga, Insignia } from '../../ui/base'
import { Escritorio } from '../../ui/Escritorio'
import { verVisita } from '../admin/comun'
import { llama, VistaItem, Visitar } from '../tecnico'

export const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Todas las palabras, en cualquier orden. */
export const casa = (q: string, ...t: (string | null | undefined)[]) => { const T = llano(t.filter(Boolean).join(' ')); return llano(q).split(/\s+/).filter(Boolean).every((w) => T.includes(w)) }
/** Lo que se escribe, cuando se deja de escribir: para lo que busca el servidor. */
export function useReposo<T>(v: T, ms = 350): T { const [r, poner] = useState(v); useEffect(() => { const t = setTimeout(() => poner(v), ms); return () => clearTimeout(t) }, [v, ms]); return r }

export const Busca = ({ v, poner, que }: { v: string; poner: (v: string) => void; que: string }) => <label className="cl-bus"><Icono n="buscar" t={18} /><input type="search" value={v} placeholder={que} aria-label={`Buscar: ${que.toLowerCase()}`} onChange={(e) => poner(e.target.value)} /></label>
/** Un filtro. Sin elegir dice qué filtra; elegido, se marca. Con una sola opción no sale. */
export function Elige({ que, v, poner, de }: { que: string; v: string; poner: (v: string) => void; de: { v: string; t: string }[] }) {
  if (de.length < 2 && !v) return null
  return <label className={`ca-elige ${v ? 'on' : ''}`}><span className="corta">{de.find((q) => q.v === v)?.t ?? que}</span><Icono n="abajo" t={16} /><select aria-label={que} value={v} onChange={(e) => poner(e.target.value)}><option value="">{que}: todo</option>{de.map((q) => <option key={q.v} value={q.v}>{q.t}</option>)}</select></label>
}
export const TONO = { mal: { fondo: 'var(--fallaCaja)', tinta: 'var(--sobreFalla)' }, sol: { fondo: 'var(--solCaja)', tinta: 'var(--sobreSol)' }, cal: { fondo: 'var(--celda3)', tinta: 'var(--tinta)' }, bien: { fondo: 'var(--bienCaja)', tinta: 'var(--sobreBien)' }, bat: { fondo: 'var(--bateriaCaja)', tinta: 'var(--sobreBateria)' } } as const
export type Tono = keyof typeof TONO
const VIVO: Partial<Record<Tono, string>> = { mal: 'var(--fallaViva)', sol: 'var(--sol)' }
/** `viva`: encima de una celda de su mismo color. */
export const Marca = ({ n, tono, de = 'galleta6', t = 40, viva }: { n: NombreIcono; tono: Tono; de?: Forma; t?: number; viva?: boolean }) => <Insignia n={n} de={de} a="circulo" t={t} fondo={(viva && VIVO[tono]) || TONO[tono].fondo} tinta={viva && VIVO[tono] ? '#1A0300' : TONO[tono].tinta} />
/** La primera columna de una tabla: su marca, qué es y de quién. */
export const Nombre = ({ marca, t, sub }: { marca: ReactNode; t: string; sub: string }) => <span className="fila ca-nom">{marca}<span className="corta"><b className="corta">{t}</b><small className="tinta2 corta">{sub}</small></span></span>
/** Los datos de una ficha. Lo que falta es «—». */
export const Datos = ({ d }: { d: [string, ReactNode][] }) => <dl className="ca-dat">{d.map(([t, v]) => <div key={t}><dt className="tinta2">{t}</dt><dd>{v ?? '—'}</dd></div>)}</dl>
export const Nada = ({ n = 'hecho', t, children }: { n?: NombreIcono; t: string; children?: ReactNode }) => <div className="bloque"><div className="celda ca-nada"><Icono n={n} t={32} /><b className="subtitulo">{t}</b>{children}</div></div>
/** Lo que aún no llega, o por qué no va a llegar. */
export const Espera = ({ mal }: { mal?: string | null }) => <div className="bloque llena"><div className="celda ca-nada">{mal ? <><Icono n="sindatos" t={32} /><b className="subtitulo">{mal}</b></> : <Carga />}</div></div>

/** Sistemas en una lista corta: su casa, su nombre y lo que toque a la derecha. */
export function ListaSistemas({ L, nombre }: { L: { id: string; x: Item | undefined; nombre: string; sub?: string; der?: ReactNode }[]; nombre: string }) {
  const c = usar(), [tope, subir] = useState(30)
  return <><ul className="ad-filas ca-sis" aria-label={nombre}>{L.slice(0, tope).map((q) => <li key={q.id}><button type="button" onClick={(e) => q.x && c.verSistema(q.x.id, e.currentTarget.querySelector('.fil-v'))}><span className="fil-v">{q.x && <VistaItem x={q.x} zoom={1.4} ancho={360} />}</span><span className="crece"><b className="corta">{q.nombre}</b>{q.sub && <small className="tinta2 corta">{q.sub}</small>}</span>{q.der && <span className="ad-fd">{q.der}</span>}<Icono n="derecha" t={18} /></button></li>)}</ul>{L.length > tope && <button type="button" className="ver-mas" onClick={() => subir(tope + 60)}>Ver más, quedan {L.length - tope}<Icono n="abajo" t={18} /></button>}</>
}
/** Ver el sistema, ir a su visita o ponerle una, y llamar. */
export function Acciones({ x, visita = true }: { x: Item; visita?: boolean }) {
  const c = usar(), v = visita ? visitaPara(x.id) : null, /** Ya se está en su ficha. */ ya = c.ver.id === 'sistema' && c.ver.de === x.id, mia = c.papel === 'admin' || v?.mia === yoId()
  useEffect(() => { telefonoDe(x) }, [x.id]) // eslint-disable-line
  return <div className="celda ad-acc ca-acc">{v && <p className="ca-vis"><Icono n="calendario" t={18} /><span className="crece">Visita {v.cuando}{v.tecnico && (c.papel === 'admin' || !mia) ? `, ${v.tecnico}` : ''}</span></p>}
    <div className="fila">{!ya && <button type="button" className="bt en-sol crece" onClick={() => c.verSistema(x.id)}>Ver sistema<Icono n="derecha" t={20} /></button>}{visita && (v ? mia && <button type="button" className="bt tono" onClick={() => (c.papel === 'admin' ? verVisita(c, v.id) : c.ir({ id: 'visita', de: v.id }))}><Icono n="visita" t={18} />Visita</button> : <Visitar x={x} />)}<BotonIcono n="telefono" nombre={`Llamar a ${x.cliente}`} claro onClick={() => llama(x, c.avisar)} /></div></div>
}
/** Una página sin lista: Ayuda y Ajustes del técnico y de la oficina. */
export function Pagina({ titulo, children }: { titulo: string; children: ReactNode }) {
  const { ancha, ir, ponerMenu } = usar()
  if (ancha) return <Escritorio titulo={titulo}><div className="ca-pag">{children}</div></Escritorio>
  return <div className="adm-m"><header className="adm-mb"><BotonIcono n="izquierda" nombre="Volver al inicio" onClick={() => ir({ id: 'inicio' })} /><h1 className="titular">{titulo}</h1><BotonIcono n="menu" nombre="Menú" onClick={() => ponerMenu(true)} /></header><main className="adm-mc ca-pag">{children}</main></div>
}
