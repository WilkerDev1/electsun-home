import { useEffect, useState } from 'react'
import { usar } from '../../contexto'
import { escanea, escaneoDe, haceDe, pulsa } from '../../datos/app.ts'
import { linksDe, type LinkUno } from '../../datos/ficha.ts'
import type { Item } from '../../datos/flota.ts'
import { cambia } from '../../datos/instalacion.ts'
import { dichoDe, ponServicio, ponSitio, servicioDe, sitioDe, usaLoDicho, type Dicho, type Sitio } from '../../datos/taller.ts'
import { destinoDe, marchaDe, miraMarcha, ponPedido } from '../../datos/vinculo.ts'
import type { PlantillaId } from '../../datos/alta.ts'
import { Mapa } from '../../graficas/Mapa'
import { Icono } from '../../iconos'
import { Tira, type Acciones } from '../../instalacion/FichaPieza'
import type { Servicio } from '../../instalacion/motor.ts'
import type { Datos } from '../../instalacion/useInstalacion'
import { BotonIcono, Grupo } from '../../ui/base'
import { FotoEstudio } from '../estudio'
import { Campo, Parecidos, PLANTILLAS, Plantillas, TextoG, Ubicacion } from './comun'

/** Dónde queda, cómo se llama y cómo se dibuja. */
export function FichaSitio({ x, cerrar }: { x: Item; cerrar: () => void }) {
  const { avisar } = usar(), s = sitioDe(x), pon = (q: Partial<Sitio>) => { void ponSitio(x, q).then((mal) => mal && avisar(mal)) }; if (!s) return null
  return <div className="insp al-ficha"><div className="bloque"><div className="celda al-mapa"><Mapa puntos={[{ x: { ...x, lat: s.lat, lon: s.lon }, f: 'sol', kw: 60 }]} elegir={() => {}} provincia={null} ponerProvincia={() => {}} encuadre={s.provincia ? [s.provincia] : undefined} margen={[14, 14, 14, 14]} />{s.provincia && <span className="pildora">{s.provincia}</span>}<BotonIcono n="cerrar" nombre="Cerrar" chico className="insp-x" onClick={cerrar} /></div>
    <div className="celda"><h2 className="titular">Dónde queda</h2><Ubicacion lat={s.lat} lon={s.lon} poner={pon} /></div>
    <div className="celda"><TextoG t="Nombre del sistema" v={s.nombre} guarda={(nombre) => nombre && pon({ nombre })} maxLength={60} /><TextoG t="Sector" v={s.sector} guarda={(sector) => pon({ sector })} maxLength={60} /><TextoG t="Cómo se llega" v={s.referencia} guarda={(referencia) => pon({ referencia })} maxLength={300} /></div>
    <div className="celda"><Parecidos v={s.escena} poner={(escena) => pon({ escena })} tipo={x.tipo} /></div></div></div>
}

/** Cómo está conectada la casa. */
export const comoDe = (p: Datos['p']): PlantillaId => (p.como.tipo === 'inyeccion' ? 'inyeccion' : p.como.tipo === 'aislado' ? 'aislado' : p.como.casa === 'respaldo' ? 'respaldo' : 'toda')
export const nombreComo = (p: Datos['p']) => PLANTILLAS.find((q) => q.id === comoDe(p))!.t
export function FichaComo({ x, D, A, cerrar }: { x: Item; D: Datos; A: Acciones; cerrar: () => void }) {
  const v = comoDe(D.p), pon = (q: PlantillaId) => q !== v && A.guardar(cambia(D.p, q === 'inyeccion' || q === 'aislado' ? { tipo: q } : { ...(D.p.como.tipo !== 'hibrido' && { tipo: 'hibrido' }), casa: q }), 'Guardado')
  return <div className="insp al-ficha al-como"><div className="bloque"><div className="celda insp-t"><h2 className="titular">Cómo es</h2><BotonIcono n="cerrar" nombre="Cerrar" chico className="insp-x" onClick={cerrar} /></div></div><Plantillas v={v} poner={pon} generador={!!D.p.como.generador} bypass={!!D.p.como.bypass} escena={x.escena} /></div>
}

const VOLTIOS: [NonNullable<Servicio['voltaje']>, string][] = [['120/240', '120/240'], ['120/208', '120/208'], ['277/480', '277/480']]
const ACOMETIDA = [60, 100, 125, 150, 200, 225, 300, 400, 600, 800, 1000, 1200]
/** Lo que llega de la calle o, sin calle, el voltaje con el que trabaja la casa. */
export function FichaServicio({ D, A, aislado, cerrar }: { D: Datos; A: Acciones; aislado: boolean; cerrar: () => void }) {
  // El voltaje y las fases se guardan juntos: mientras falta uno, el otro espera aquí.
  const s = servicioDe(D.p), [a, medio] = useState<Pick<Servicio, 'voltaje' | 'fases'>>({ voltaje: s.voltaje, fases: s.fases })
  useEffect(() => medio({ voltaje: s.voltaje, fases: s.fases }), [s.voltaje, s.fases])
  const pon = (q: Partial<typeof a>) => { const n = { ...a, ...q }; medio(n); if (n.voltaje && n.fases) A.guardar(ponServicio(D.p, n), 'Anotado') }
  return <div className="insp al-ficha"><div className="bloque"><div className="celda insp-t"><h2 className="titular">{aislado ? 'El voltaje de la casa' : 'Red eléctrica'}</h2><BotonIcono n="cerrar" nombre="Cerrar" chico className="insp-x" onClick={cerrar} /></div>
    <div className="celda"><Campo t="Voltaje"><Grupo bajo nombre="Voltaje" v={a.voltaje ?? ''} poner={(v) => pon({ voltaje: v as '120/240', fases: v === '120/240' ? 1 : v === '277/480' ? 3 : a.fases })} de={VOLTIOS} /></Campo><Campo t="Fases"><Grupo bajo nombre="Fases" v={String(a.fases ?? '')} poner={(v) => pon({ fases: +v as 1 })} de={[['1', 'Una'], ['3', 'Tres']]} /></Campo>
      {!aislado && <Campo t="De cuánto es la acometida"><Tira nombre="Amperios de la acometida" de={ACOMETIDA} v={s.amperios} u=" A" poner={(v) => A.guardar(ponServicio(D.p, { amperios: v }), 'Anotado')} /></Campo>}
      {!aislado && <Campo t="Medición neta"><Grupo bajo nombre="Medición neta" v={s.medicionNeta === null ? '' : s.medicionNeta ? 'si' : 'no'} poner={(v) => A.guardar(ponServicio(D.p, { medicionNeta: v === 'si' }), 'Anotado')} de={[['si', 'Sí'], ['no', 'No']]} /></Campo>}</div></div></div>
}

/** El Link: se vincula en su hoja de siempre, y aquí queda lo que dice el inversor al lado de lo anotado. Al inversor solo se le lee. */
export function FichaLink({ x, cerrar, abrir }: { x: Item; cerrar: () => void; abrir: (id: string) => void }) {
  const d = destinoDe(x.id), luz = d.links.some((l) => marchaDe(x.id, l.linkId).enLinea), F: LinkUno[] = linksDe(x)
  return <div className="insp al-ficha"><div className="bloque"><div className="celda al-cara"><FotoEstudio id="electsun-link" alto={112} luz={!d.links.length ? null : luz ? 'bien' : 'aviso'} /><BotonIcono n="cerrar" nombre="Cerrar" chico className="insp-x" onClick={cerrar} /><div><h2 className="titular">Electsun Link</h2>{!d.links.length && <small className="tinta2">Sin conectar</small>}</div></div>
    {d.cabe && <div className="celda red-b"><button type="button" className={`bt crece ${d.links.length ? 'tono' : 'en-sol'}`} onClick={() => ponPedido({ sistema: x.id })}><Icono n="escanear" t={20} />{d.links.length ? 'Vincular otro' : 'Vincular un Link'}</button></div>}</div>
    {/* Un mismo Link puede leer varios inversores: va una fila por cada uno. */ F.length ? F.map((f, i) => <UnLink key={f.clave} x={x} l={{ linkId: f.id, inversorId: f.inversorId }} fila={f} avisa={i === 0} de={[f.nombre, f.idModbus !== null && `dirección ${f.idModbus}`].filter(Boolean).join(', ')} abrir={abrir} />)
      : d.links.map((l) => <UnLink key={l.linkId} x={x} l={l} fila={null} avisa de={d.inversores.length > 1 ? d.inversores.find((i) => i.id === l.inversorId)?.nombre ?? 'Sin decir de qué inversor' : null} abrir={abrir} />)}</div>
}
const DONDE: [RegExp, string][] = [[/string/i, 'panel'], [/bater|uso/i, 'bateria']]
const estaDe = (f: LinkUno) => (f.hace === '—' ? 'esperando su primera lectura' : !f.enLinea ? `sin conexión, ${haceDe(f.hace)}` : f.calla ? `sin respuesta, ${haceDe(f.hace)}` : haceDe(f.hace))
/** `fila`: con varios inversores leídos, cuál. Si no se sabe de quién es lo que dijo, no se compara con nada. */
function UnLink({ x, l, fila, de, avisa, abrir }: { x: Item; l: { linkId: string; inversorId: string | null }; fila: LinkUno | null; de: string | null; avisa: boolean; abrir: (id: string) => void }) {
  const { avisar } = usar(), m = marchaDe(x.id, l.linkId), E = escaneoDe(x, fila), S = dichoDe(x, de === null ? null : l.inversorId, fila), [va, ir] = useState<string | null>(null)
  useEffect(() => { if (m.leidos && m.detectados) return; const t = setInterval(() => miraMarcha(x.id), 4000); return () => clearInterval(t) }, [x.id, m.leidos && m.detectados]) // eslint-disable-line react/exhaustive-deps
  useEffect(() => { if (!E.va) return; const t = setInterval(pulsa, 1500); return () => clearInterval(t) }, [E.va])
  const usa = async (q: Dicho) => { ir(q.campo); const mal = await usaLoDicho(x, S!.id, [q.campo]); ir(null); avisar(mal ?? 'Corregido') }, lee = async () => { const mal = await escanea(x, fila); if (mal) avisar(mal) }
  return <div className="bloque"><div className="celda al-fila"><span className="crece"><b>{l.linkId}</b><small className="tinta2">{[de, fila ? estaDe(fila) : m.leidos ? `última lectura a las ${m.lectura}` : m.duerme ? 'el inversor descansa sin sol' : 'esperando su primera lectura'].filter(Boolean).join(', ')}</small></span></div>
    {avisa && m.distinto && !S?.L.some((q) => q.cuadra === false) && <p className="celda al-no"><Icono n="alerta" t={18} />{m.distinto}</p>}
    {S && S.L.length > 0 && <ul className="celda al-cmp" aria-label="Lo que dice el inversor">{S.L.map((q) => <li key={q.campo} data-c={q.cuadra === false ? 'no' : q.cuadra === null ? 'nuevo' : 'si'}><i><Icono n={q.cuadra === false ? 'alerta' : q.cuadra === null ? 'mas' : 'hecho'} t={17} /></i><span className="crece"><small className="tinta2">{q.campo}</small><b>{q.dice}</b>{q.cuadra !== true && <small>{q.anotado ? `Anotado: ${q.anotado}` : 'No está anotado'}</small>}</span>
      {q.cuadra !== true && <span className="al-cmp-b">{q.usa ? <button type="button" className="bt chico tono" disabled={!!va} onClick={() => void usa(q)}>{va === q.campo ? 'Guardando' : 'Usar lo que dice'}</button> : q.cuadra === false && <button type="button" className="bt chico tono" onClick={() => abrir(DONDE.find(([r]) => r.test(q.campo))?.[1] ?? 'inversor')}>Corregir</button>}</span>}</li>)}</ul>}
    <div className="celda al-pie-l">{E.error && !E.va && <p className="al-no"><Icono n="alerta" t={18} />{E.error}</p>}<button type="button" className="bt chico tono" disabled={E.va || !(fila ?? m).enLinea} aria-busy={E.va} onClick={() => void lee()}>{E.va ? 'Leyendo el inversor' : S ? `Leerlo otra vez, se leyó el ${S.cuando}` : 'Leer qué inversor es'}</button></div></div>
}
