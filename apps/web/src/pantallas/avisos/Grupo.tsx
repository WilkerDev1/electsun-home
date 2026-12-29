/** Un grupo mío: su nivel, y su nombre y a quién recoge. */
import { useMemo, useState } from 'react'
import { usar } from '../../contexto'
import { tecnicosDeFlota } from '../../datos/alertas.ts'
import { borraGrupo, ponGrupo, sistemasAvisan, type Criterio, type Grupo as G, type MisAvisos, type Regla } from '../../datos/avisos.ts'
import { Icono } from '../../iconos'
import { callaFallas, recoge, TIPOS } from '../../ui/avisos.ts'
import { mirando, negar } from '../../ui/mirar.ts'
import { Elige } from '../campo/comun'
import { EditaRegla, useGuarda } from './comun'
import { Elegir } from './Elegir'

export interface Borrador { id: string | null; nombre: string; de: Criterio['de']; lista: ReadonlySet<string>; filtro: Omit<Extract<Criterio, { de: 'filtro' }>, 'de'>; regla: Regla; seguro: boolean }
export const borrador = (g?: G): Borrador => ({ id: g?.id ?? null, nombre: g?.nombre ?? '', de: g?.criterio.de ?? 'lista', lista: new Set(g?.criterio.de === 'lista' ? g.criterio.sistemas : []), filtro: g?.criterio.de === 'filtro' ? { ...g.criterio, de: undefined } as Borrador['filtro'] : {}, regla: g?.regla ?? { nivel: 'importante', cambios: {}, noche: false }, seguro: false })

export const cuantos = (n: number) => `${n} ${n === 1 ? 'sistema' : 'sistemas'}`
const nombreTecnico = (id: string) => tecnicosDeFlota().find((t) => t.id === id)?.nombre ?? 'Un técnico'
/** «Santiago, híbridos». */
export const diceCriterio = (c: Criterio) => (c.de === 'lista' ? null : [c.provincia, c.tipo && TIPOS.find((t) => t.v === c.tipo)!.t.toLowerCase(), c.tecnicoId && nombreTecnico(c.tecnicoId)].filter(Boolean).join(', ') || 'Todos')
/** A quiénes recoge, por su nombre. */
function Quienes({ c }: { c: Criterio }) {
  const S = sistemasAvisan(), L = useMemo(() => S.filter((s) => recoge(c, s)), [S, JSON.stringify(c)]), [tope, subir] = useState(30) // eslint-disable-line react/exhaustive-deps
  return <><b className="subtitulo avs-c" role="status">{cuantos(L.length)}</b><ul className="avs-l quieta">{L.slice(0, tope).map((s) => <li key={s.id}><b>{s.nombre}</b><small className="tinta2">{s.sub}</small></li>)}</ul>{L.length > tope && <button type="button" className="ver-mas" onClick={() => subir(tope + 80)}>Ver más, quedan {L.length - tope}<Icono n="abajo" t={18} /></button>}</>
}

export function DetalleGrupo({ A, g, cambiar, cerrar }: { A: MisAvisos; g: G; cambiar: () => void; cerrar: () => void }) {
  const guarda = useGuarda(), { avisar } = usar(), vacio = g.criterio.de === 'lista' && !g.criterio.sistemas.length
  const borra = () => { if (mirando) return negar(); borraGrupo(g.id); cerrar(); avisar(`${g.nombre}, borrado`, vacio ? undefined : () => ponGrupo(null, { nombre: g.nombre, criterio: g.criterio, regla: g.regla }, true)) }
  return <div className="cl-h avs-h"><div><h2 className="titular">{g.nombre}</h2>{g.criterio.de === 'filtro' && <p className="tinta2">{diceCriterio(g.criterio)}</p>}</div>
    {/* Una lista vacía no se puede guardar: antes hay que ponerle alguno. */}
    {vacio ? <p className="etiqueta">Ya no ves ninguno de sus sistemas.</p> : <EditaRegla key={g.id} A={A} regla={g.regla} antes={g.regla} poner={(r, seguro) => guarda.grupo(g, r, seguro)} />}
    <div className="fila avs-b"><button type="button" className="bt chico tono" onClick={cambiar}>Cambiar sistemas o nombre</button><button type="button" className="bt chico tono cu-quitar" onClick={borra}>Borrar</button></div>
    {!vacio && <Quienes c={g.criterio} />}</div>
}

export function FormaGrupo({ A, b, poner, cerrar }: { A: MisAvisos; b: Borrador; poner: (b: Borrador) => void; cerrar: () => void }) {
  const { papel, avisar } = usar(), S = sistemasAvisan(), pon = (d: Partial<Borrador>) => poner({ ...b, ...d }), F = b.filtro, filtra = !!(F.tipo || F.provincia || F.tecnicoId)
  const criterio: Criterio = b.de === 'lista' ? { de: 'lista', sistemas: [...b.lista] } : { de: 'filtro', ...(F.tipo && { tipo: F.tipo }), ...(F.provincia && { provincia: F.provincia }), ...(F.tecnicoId && { tecnicoId: F.tecnicoId }) }
  const provincias = useMemo(() => [...new Set(S.flatMap((s) => s.provincia ?? []))].sort((x, y) => x.localeCompare(y, 'es')), [S]), vale = b.nombre.trim().length > 0 && (b.de === 'lista' ? b.lista.size > 0 : filtra), antes = A.grupos.find((g) => g.id === b.id)?.regla ?? null
  const guarda = () => { if (!vale) return; if (mirando) return negar(); ponGrupo(b.id, { nombre: b.nombre.trim(), criterio, regla: b.regla }, b.seguro || callaFallas(A, b.regla, antes)); avisar(b.id ? 'Grupo guardado' : 'Grupo creado'); cerrar() }
  return <form className="cl-h avs-h" onSubmit={(e) => { e.preventDefault(); guarda() }}><h2 className="titular">{b.id ? 'Cambiar grupo' : 'Grupo nuevo'}</h2>
    <label className="cl-c"><span>Nombre</span><input className="vi-in" value={b.nombre} maxLength={40} autoComplete="off" onChange={(e) => pon({ nombre: e.target.value })} /></label>
    <div className="cl-c"><span id="avs-de">Sistemas</span><div className="grupo" role="radiogroup" aria-labelledby="avs-de">{([['lista', 'A mano'], ['filtro', 'Por filtro']] as const).map(([k, t]) => <button type="button" role="radio" key={k} aria-checked={b.de === k} aria-pressed={b.de === k} onClick={() => pon({ de: k })}>{t}</button>)}</div></div>
    {b.de === 'lista' ? <><b className="subtitulo avs-c" role="status">{b.lista.size ? cuantos(b.lista.size) : 'Ninguno elegido'}</b><Elegir on={b.lista} alterna={(s) => { const L = new Set(b.lista); if (!L.delete(s.id)) L.add(s.id); pon({ lista: L }) }} marca={(L) => pon({ lista: new Set([...b.lista, ...L.map((s) => s.id)]) })} /></>
      : <><div className="avs-fi"><Elige que="Tipo" v={F.tipo ?? ''} poner={(v) => pon({ filtro: { ...F, tipo: (v || undefined) as typeof F.tipo } })} de={TIPOS} /><Elige que="Provincia" v={F.provincia ?? ''} poner={(v) => pon({ filtro: { ...F, provincia: v || undefined } })} de={provincias.map((v) => ({ v, t: v }))} />{papel === 'admin' && <Elige que="Técnico" v={F.tecnicoId ?? ''} poner={(v) => pon({ filtro: { ...F, tecnicoId: v || undefined } })} de={tecnicosDeFlota().map((t) => ({ v: t.id, t: t.nombre }))} />}</div>{filtra ? <><p className="etiqueta tinta2">Los sistemas nuevos que encajen entran solos.</p><Quienes c={criterio} /></> : <p className="etiqueta tinta2">Elige al menos uno.</p>}</>}
    {!b.id && <><h3 className="subtitulo avs-c">Qué llega</h3><EditaRegla A={A} regla={b.regla} antes={b.seguro ? b.regla : null} poner={(regla, seguro) => pon({ regla, seguro: seguro || b.seguro })} /></>}
    <div className="vi-hb"><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={!vale}>Guardar</button></div></form>
}
