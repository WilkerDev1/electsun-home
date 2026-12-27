import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { usar } from '../../contexto'
import { compara, enLinea, equipoDe, leidoDemo, listo, type Compara, type Leido } from '../../datos/alta.ts'
import { CASO } from '../../datos/casos.ts'
import type { Item } from '../../datos/flota.ts'
import { sol } from '../../datos/modelo.ts'
import { Icono } from '../../iconos'
import type { Acciones } from '../../instalacion/FichaPieza'
import type { Datos } from '../../instalacion/useInstalacion'
import { BotonIcono, Carga } from '../../ui/base'
import { FotoEstudio } from '../estudio'
import { Escaner } from '../visita/Camara'
import { useSenal } from '../visita/almacen.ts'

/**
 * Conectar el Link: se escanea, el inversor dice qué es y se pone al lado de lo anotado. Lo que cuadra pasa solo, lo que nadie había
 * anotado se anota y lo que no cuadra se pregunta. Solo se lee: al inversor no se le manda nada.
 */
export function Conectar({ x, D, A, cerrar, abrir }: { x: Item; D: Datos; A: Acciones; cerrar: () => void; abrir: (id: string) => void }) {
  const { ahora, ir, avisar } = usar(), { senal } = useSenal(), link = D.p.series?.link, [escanea, escanear] = useState(false), [l, leido] = useState<Leido | null>(null), [deja, dejar] = useState<Compara['id'][]>([]), sabe = listo(D.p), noche = sol(ahora).altura < 8
  useEffect(() => { if (!link || !senal || l) return; const t = setTimeout(() => leido(leidoDemo(D.p, x.id, CASO === 'nocuadra', noche)), 1800); return () => clearTimeout(t) }, [link, senal, l]) // eslint-disable-line
  const R = l ? compara(D.p, l) : [], faltan = R.filter((r) => r.cuadra === 'no' && !deja.includes(r.id))
  const usa = (r: Compara) => A.guardar({ ...r.usa!(D.p), cambios: r.anotado ? [...(D.p.cambios ?? []), { id: r.id === 'strings' ? 'paneles' : equipoDe(D.p, 'inversor')!.id, antes: r.anotado, quien: A.quien, cuando: Date.UTC(2027, 0, 12) }] : D.p.cambios }, 'Corregido')
  const pone = () => { const p = R.reduce((q, r) => (r.cuadra === 'nuevo' && r.dice && r.usa ? r.usa(q) : q), D.p); if (p !== D.p) A.guardar(p, 'Anotado'); enLinea(x.id, ahora); avisar(`${x.nombre} está en línea`); ir({ id: 'sistema', de: x.id }) }
  return <div className="insp al-ficha"><div className="bloque"><div className="celda al-cara"><FotoEstudio id="electsun-link" alto={118} luz={l ? 'bien' : link ? 'aviso' : null} /><BotonIcono n="cerrar" nombre="Cerrar" chico className="insp-x" onClick={cerrar} /><div><h2 className="titular">Electsun Link</h2><small className="tinta2">{link ?? 'Sin conectar'}</small></div></div>
    {!link ? <div className="celda red-b"><button type="button" className="bt en-sol crece" disabled={!sabe} onClick={() => escanear(true)}><Icono n="escanear" t={20} />Escanear el Link</button>{!sabe && <p className="etiqueta tinta2">Antes, di qué inversor y cuántos paneles</p>}</div>
      : !l ? <div className="celda al-lee" role="status">{senal ? <><Carga t={44} /><span>Leyendo el inversor</span></> : <><Icono n="sindatos" t={26} /><span>Leerá el inversor cuando haya señal</span></>}</div> : null}</div>
    {l && <div className="bloque"><ul className="celda al-cmp">{R.map((r) => { const no = r.cuadra === 'no' && !deja.includes(r.id); return <li key={r.id} data-c={no ? 'no' : r.cuadra === 'nuevo' ? 'nuevo' : 'si'}><i>{no ? <Icono n="alerta" t={17} /> : <Icono n={r.cuadra === 'nuevo' ? 'mas' : 'hecho'} t={17} />}</i><span className="crece"><small className="tinta2">{r.t}</small><b>{r.dice ?? '—'}</b>{r.cuadra === 'no' && <small>Anotado: {r.anotado}</small>}{r.cuadra === 'nuevo' && r.dice && <small className="tinta2">{r.anotado ? `Anotado: ${r.anotado}` : 'No estaba anotado'}</small>}</span>
      {no && <span className="al-cmp-b">{r.usa && <button type="button" className="bt chico tono" onClick={() => usa(r)}>Usar lo que dice</button>}{!r.usa && ['strings', 'bateria'].includes(r.id) && <button type="button" className="bt chico tono" onClick={() => abrir(r.id === 'strings' ? 'panel' : 'bateria')}>Corregir</button>}<button type="button" className="bt chico tono" onClick={() => dejar([...deja, r.id])}>Dejar lo anotado</button></span>}</li> })}</ul>
      <div className="celda red-b"><button type="button" className="bt en-sol crece" disabled={faltan.length > 0} onClick={pone}>{faltan.length ? `${faltan.length === 1 ? 'Queda una' : `Quedan ${faltan.length}`} por aclarar` : 'Poner en línea'}</button></div></div>}
    {escanea && createPortal(<Escaner hecho={(s) => { escanear(false); A.guardar({ ...D.p, series: { ...D.p.series, link: s.replace('DEMO', 'LINK') } }, 'Link vinculado') }} cerrar={() => escanear(false)} />, document.body)}</div>
}
