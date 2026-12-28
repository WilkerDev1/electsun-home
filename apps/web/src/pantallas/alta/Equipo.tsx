import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { EN_SERIE_MAX } from '@electsun/instalacion'
import { usar } from '../../contexto'
import { anotaUso, usoDe } from '../../datos/bateria.ts'
import { Demora } from '../../ui/demora.ts'
import type { Item } from '../../datos/flota.ts'
import { cambia, conFoto, puestoDe, serieDe, type Perfil } from '../../datos/instalacion.ts'
import { num } from '../../datos/modelo.ts'
import { atajosDe, cuantasEntradas, equiposDe, igualesA, pinzaDe, ponCantidad, ponEquipo, ponIguales, ponPinzaDe, ponPuesto, ponSerie, ponStrings, quitaEquipo, stringsDe, tensionDe, TOPE, totales, type QueEquipo, type StringT } from '../../datos/taller.ts'
import { Icono } from '../../iconos'
import type { Acciones } from '../../instalacion/FichaPieza'
import type { Datos } from '../../instalacion/useInstalacion'
import { BotonIcono, Cifra, Grupo } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'
import { Escaner } from '../visita/Camara'
import { BotonFoto, Campo, TextoG, useDemora } from './comun'
import { Contador, Elegir, Foto, Q } from './Equipos'
import { FotoApi } from '../../ui/FotoApi.tsx'
import { FilaCamara } from '../../ui/FilaCamara.tsx'

// ── Los strings ──
const dice = (L: StringT[]) => { const c = new Map<number, number>(); for (const q of L) c.set(q.enSerie, (c.get(q.enSerie) ?? 0) + 1); return [...c].map(([s, k]) => `${k} de ${s}`).join(' y ') }
const suma = (L: StringT[]) => L.reduce((a, q) => a + q.enSerie, 0), igual = (a: StringT[], b: StringT[]) => a.length === b.length && a.every((q, i) => q.enSerie === b[i]!.enSerie && q.mppt === b[i]!.mppt && q.inversorId === b[i]!.inversorId)
/** Con más de estos se ve el resumen, y uno por uno si se pide. */
const MUCHOS = 8
/** Cuántos van en cada string y a qué entrada llega. Los atajos escriben lo que se ve en el techo: no dicen cómo montarlo. */
function Reparto({ p, panel, total, inversores, puede, guardar }: { p: Perfil; panel: string; total: number; inversores: string[]; puede: boolean; guardar: (p: Perfil) => void }) {
  const [L, pon] = useDemora(stringsDe(p, panel), (n) => guardar(ponStrings(p, panel, n)), panel), A = useMemo(() => atajosDe(p, panel), [p, panel]), [todos, ver] = useState(false), falta = total - suma(L), varios = inversores.length > 1, muchos = L.length > MUCHOS && !todos
  const cambia1 = (i: number, q: Partial<StringT>) => pon(L.map((z, j) => (j === i ? { ...z, ...q } : z))), largo = Math.max(0, ...L.map((q) => q.enSerie)), frio = largo ? tensionDe(p, panel, { enSerie: largo, inversorId: L.find((q) => q.enSerie === largo)!.inversorId }).frio : null
  /** Con lo que se empieza a contar el primero: que no nazca ya pasado de voltaje. */
  const caben = (inv: string | null) => { const t = tensionDe(p, panel, { enSerie: 1, inversorId: inv }); return t.frio && t.tope ? Math.max(1, Math.min(10, Math.floor(t.tope / t.frio))) : 10 }
  const otro = () => { const u = L.at(-1), inv = u?.inversorId ?? (varios ? null : inversores[0] ?? null), n = cuantasEntradas(p, inv); pon([...L, { id: null, enSerie: Math.max(1, Math.min(falta > 0 ? falta : 1, u?.enSerie ?? caben(inv), EN_SERIE_MAX)), mppt: u ? (u.mppt % n) + 1 : 1, inversorId: inv }]) }
  return <div className="bloque al-re"><div className="celda"><div className="cabeza"><h3>Strings</h3>{L.length > 0 && falta !== 0 && <span className="pildora aviso">{falta > 0 ? `Faltan ${falta}` : `Sobran ${-falta}`}</span>}</div>
    {puede && A.length > 0 && <div className="al-c"><span>Cómo están puestos</span><div className="al-chips">{A.map((q, i) => <button type="button" key={i} aria-pressed={igual(q, L)} onClick={() => pon(q)}>{dice(q)}</button>)}</div></div>}
    {muchos ? <div className="al-s-m"><b className="cifra-m">{L.length}<span className="u">strings</span></b>{frio !== null && <span className="tinta2">≈ {num(frio, 0)} V el más largo</span>}<button type="button" className="bt chico tono" onClick={() => ver(true)}>Uno por uno</button></div>
      : L.map((q, i) => { const t = tensionDe(p, panel, q), f = t.frio !== null && t.tope ? t.frio / t.tope : null, bajo = t.trabaja !== null && t.min !== null && t.trabaja < t.min, n = f !== null && f > 1 ? 'mal' : bajo || (f !== null && f > 0.95) ? 'aviso' : 'bien'; return <div className={`al-s ${varios ? 'inv' : ''}`} key={i} role="group" aria-label={`String ${i + 1}`}><b className="al-s-n">{i + 1}</b>{puede && q.enSerie <= EN_SERIE_MAX ? <Contador nombre={`Paneles del string ${i + 1}`} v={q.enSerie} max={EN_SERIE_MAX} poner={(v) => cambia1(i, { enSerie: v })} /> : <b className="cifra-s">{q.enSerie}</b>}
        <span className="al-s-v" data-n={n}><span><b>{t.frio === null ? '—' : <>≈ {num(t.frio, 0)} V</>}</b><small className="tinta2">{f !== null && f > 1 ? `pasa de ${num(t.tope, 0)}` : bajo ? `mínimo ${num(t.min, 0)}` : t.tope ? `hasta ${num(t.tope, 0)}` : ''}</small></span>{f !== null && <i><em style={{ width: `${Math.min(1, f) * 100}%` }} /></i>}</span>
        {varios && <Que t="Inversor" de={inversores.map((id, k) => [id, String(k + 1)])} v={q.inversorId} puede={puede} nombre={`Inversor del string ${i + 1}`} poner={(v) => cambia1(i, { inversorId: v, mppt: Math.min(q.mppt, cuantasEntradas(p, v)) })} />}
        <Que t="MPPT" de={Array.from({ length: Math.max(q.mppt, cuantasEntradas(p, q.inversorId)) }, (_, k) => [String(k + 1), String(k + 1)])} v={String(q.mppt)} puede={puede} nombre={`Entrada del string ${i + 1}`} poner={(v) => cambia1(i, { mppt: +v })} />
        {puede && <BotonIcono n="cerrar" chico claro nombre={`Quitar el string ${i + 1}`} onClick={() => pon(L.filter((_, j) => j !== i))} />}</div> })}
    {puede && !muchos && (falta > 0 || !L.length) && total > 0 && <button type="button" className="bt chico tono" onClick={otro}><Icono n="mas" t={18} />{L.length ? 'Otro string' : 'Un string'}</button>}</div></div>
}
const Que = ({ t, de, v, poner, puede, nombre }: { t: string; de: [string, string][]; v: string | null; poner: (v: string) => void; puede: boolean; nombre: string }) => <label className="al-s-e"><small>{t}</small><select aria-label={nombre} value={v ?? ''} disabled={!puede} onChange={(e) => poner(e.target.value)}>{(v === null || !de.some(([k]) => k === v)) && <option value="">—</option>}{de.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>

// ── La ficha ──
/** Qué equipo es lo que se tocó en el dibujo: el inversor de esa pieza o los paneles de ese string. */
export const equipoEn = (D: Datos, id: string | null): string | null => (!id ? null : id.startsWith('string:') ? D.p.inst.strings.find((s) => s.id === id.slice(7))?.panelId ?? null : D.p.inst.piezas.find((q) => q.id === id)?.equipo ?? null)
/** Los inversores de un sistema, los de un techo de dos modelos, las baterías: cuáles son, cuántos, su serie y su placa. Sin modelo abre directo el catálogo. */
export function FichaEquipo({ q, en, x, D, A, elegir, cerrar }: { q: QueEquipo; /** La pieza que se tocó. */ en: string | null; x: Item; D: Datos; A: Acciones; elegir: (id: string) => void; cerrar: () => void }) {
  const { avisar, sistema: s } = usar(), p = D.p, E = equiposDe(p, q), toco = equipoEn(D, en), [cual, ver] = useState(toco), [pone, poner] = useState<'este' | 'otro' | null>(null), [lee, leer] = useState(false)
  useEffect(() => { if (toco) { ver(toco); poner(null) } }, [toco])
  const e = E.find((z) => z.id === cual) ?? E[0], k = e ? E.indexOf(e) : -1, hay = !!e?.modelo, elige = pone === 'otro' ? 'otro' : !hay ? 'este' : pone, T = totales(p), desde = x.sinLink ? puestoDe(x.id, equiposDe(p, 'inversor').find((z) => z.id !== e?.id)?.id ?? '') : null
  const inv = q === 'inversor', iguales = e && inv ? igualesA(p, e.id).length : 0, [n, contar] = useDemora(inv ? iguales : e?.cantidad ?? 1, (v) => e && A.guardar(inv ? ponIguales(p, x.id, e.id, v, puestoDe(x.id, e.id)) : ponCantidad(p, e.id, v), 'Guardado'), e?.id ?? '')
  const [v, u, t] = q === 'inversor' ? [T.kw, 'kW', 'en total'] : q === 'panel' ? [T.kwp, 'kWp', 'en total'] : [T.kwh, 'kWh', 'en total'], pieza = e && D.p.inst.piezas.find((z) => z.equipo === e.id), fotos = (p.fotos ?? []).filter((f) => pieza && f.pieza === pieza.id), serie = e ? serieDe(x.id, e.id) ?? '' : ''
  const cual_ = (id: string) => { ver(id); poner(null); const z = p.inst.piezas.find((w) => w.equipo === id); if (inv && z) elegir(z.id) }
  const guarda = (f: { catalogoId: string | null; modelo: string }) => { const [sigue, id] = ponEquipo(p, q, elige === 'otro' ? null : e?.id ?? null, f, { desde }); A.guardar(sigue, 'Guardado'); ver(id); poner(null) }
  return <div className="insp al-ficha"><div className="bloque"><div className={`celda al-cara ${elige ? 'sin' : ''}`}>{!elige && <Foto q={q} cat={e!.catalogoId} tipo={x.tipo} alto={118} />}<BotonIcono n="cerrar" nombre="Cerrar" chico className="insp-x" onClick={cerrar} /><div><h2 className="titular">{elige ? Q[q].cual : e!.modelo}</h2>{!elige && <small className="tinta2">{e!.marca ?? 'Sin datos de catálogo'}</small>}</div>{!elige && A.puede && <div className="al-cara-b"><button type="button" className="bt chico tono" onClick={() => poner('este')}>Corregir</button>{!inv && <button type="button" className="bt chico tono" onClick={() => poner('otro')}><Icono n="mas" t={18} />Otro modelo</button>}</div>}</div>
      {!elige && E.length > 1 && <div className="celda al-cual"><div className="fp-tira" role="group" aria-label={`Cuál de ${inv ? 'los inversores' : q === 'panel' ? 'los paneles' : 'las baterías'}`} data-propio>{E.map((z, i) => <button type="button" key={z.id} aria-pressed={z === e} onClick={() => cual_(z.id)}>{inv ? `${i + 1}` : `${z.cantidad} × ${z.modelo || '—'}`}</button>)}</div></div>}
      {!elige && <div className="dos"><div className="celda al-cu">{A.puede && n <= TOPE[q] ? <Contador key={e!.id} nombre={`Cantidad de ${Q[q].varios}`} v={n} max={TOPE[q]} poner={contar} /> : <b className="cifra-m">{n}</b>}<small className="tinta2">{n === 1 ? Q[q].uno : Q[q].varios}{E.length > (inv ? iguales : 1) ? ' así' : ''}</small></div><div className="celda dato"><span className="cifra-m"><Cifra v={v} dec={v !== null && v % 1 ? 1 : 0} u={u} /></span><span className="etiqueta tinta2">{t}</span></div></div>}</div>
    {elige && A.puede && <Elegir q={q} tipo={x.tipo} puesto={elige === 'este' ? e?.catalogoId ?? null : null} poner={guarda} cerrar={hay ? () => poner(null) : undefined} />}
    {!elige && e && <>
      {q === 'panel' && <Reparto key={`${e.id}${D.h.atras.length < 1 ? 0 : 1}`} p={p} panel={e.id} total={n} inversores={equiposDe(p, 'inversor').map((z) => z.id)} puede={A.puede} guardar={(z) => A.guardar(z, 'Strings anotados')} />}
      {q === 'bateria' && x.tipo !== 'inyeccion' && <div className="bloque"><div className="celda"><Campo t="Está para"><Grupo bajo nombre="La batería está para" v={usoDe(s) ?? ''} poner={(uso) => { anotaUso(s, uso as 'respaldo', (f) => avisar(f)) }} de={[['respaldo', 'Cortes de red'], ['diario', 'A diario']]} /></Campo></div></div>}
      {inv && x.tipo !== 'aislado' && A.puede && <div className="bloque"><div className="celda"><Campo t="La pinza va"><Grupo bajo nombre="La pinza va" v={p.como.pinza ?? ''} poner={(z) => A.guardar(cambia(p, { pinza: z as 'no' }), 'Guardado')} de={[['inversor', 'En el inversor'], ['entrada', 'En la entrada'], ['no', 'No lleva']]} /></Campo>
        {p.como.pinza === 'entrada' && E.length > 1 && <label className="al-c"><span>La lee el inversor</span><select value={pinzaDe(p) ?? ''} onChange={(z) => z.target.value && A.guardar(ponPinzaDe(p, z.target.value), 'Guardado')}><option value="">—</option>{E.map((z, i) => <option key={z.id} value={z.id}>{i + 1}</option>)}</select></label>}</div></div>}
      <div className="bloque"><div className="celda al-pla">{q !== 'panel' && (A.puede ? <div className="al-serie"><TextoG key={e.id} t={E.length > 1 && inv ? `Serie del ${k + 1}` : 'Serie'} v={serie} guarda={(z) => A.guardar(ponSerie(p, e.id, z), 'Serie anotada')} limpia={(z) => z.toUpperCase()} placeholder="—" autoCapitalize="characters" spellCheck={false} maxLength={60} /><BotonIcono n="escanear" nombre="Leer la serie con la cámara" onClick={() => leer(true)} /></div> : <Campo t="Serie"><b>{serie || '—'}</b></Campo>)}
        <TextoG key={`d${e.id}`} t="Puesto el" type="date" v={puestoDe(x.id, e.id) ?? ''} readOnly={!A.puede} guarda={(z) => A.guardar(ponPuesto(p, e.id, z), 'Guardado')} />
        {fotos.length > 0 && <div className="al-fotos">{fotos.slice(0, 6).map((f) => <FotoApi key={f.id} src={f.url} alt={f.rotulo} loading="lazy" />)}</div>}
        {pieza && A.puede && q !== 'panel' && <BotonFoto t={fotos.length ? 'Otra foto' : 'Foto de la placa'} hecho={(z) => A.guardar(conFoto(p, pieza.id, 'placa', `Placa de ${e.modelo}`.slice(0, 120), z), 'Foto guardada')} />}{pieza && A.puede && q !== 'panel' && <FilaCamara />}</div></div>
      {A.puede && <button type="button" className="bt chico tono al-quita" onClick={() => { Demora.olvidaTodo(); A.guardar(quitaEquipo(p, e.id), 'Quitado'); ver(null); if (E.length === 1) cerrar() }}><Icono n="cerrar" t={18} />{q === 'panel' ? 'Quitar estos paneles' : q === 'bateria' ? 'Quitar esta batería' : 'Quitar este inversor'}</button>}</>}
    {createPortal(<Capa abierta={lee} cerrar={() => leer(false)} lado="abajo" nombre="Leer la serie"><div className="hoja-m">{lee && e && <Escaner hecho={(z) => { leer(false); A.guardar(ponSerie(p, e.id, z.toUpperCase()), 'Serie anotada') }} cerrar={() => leer(false)} />}</div></Capa>, document.body)}</div>
}
