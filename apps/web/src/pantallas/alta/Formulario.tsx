import { useEffect, useRef, useState, type ReactNode } from 'react'
import { usar } from '../../contexto'
import { borradorDe, creaSistema, guardaBorrador, olvidaBorrador, tipoDe, type Borrador, type Creado } from '../../datos/alta.ts'
import type { FilaCliente } from '../../datos/clientes.ts'
import type { Item } from '../../datos/flota.ts'
import { TECNICOS } from '../../datos/negocio.ts'
import { Mapa } from '../../graficas/Mapa'
import { Icono } from '../../iconos'
import { Capa } from '../../ui/Navegacion'
import { Paso } from './Alta'
import { Parecidos, Plantillas, Texto, Ubicacion } from './comun'

const Parte = ({ id, t, mas, children }: { id: string; t: string; mas?: ReactNode; children: ReactNode }) => <section className="al-parte" id={id} aria-label={t}><div className="al-parte-t"><h2 className="titular">{t}</h2>{mas}</div>{children}</section>

export function Formulario({ c }: { c: FilaCliente }) {
  const { ir, avisar, ancha } = usar(), [b, cambiar] = useState<Borrador>(() => borradorDe(c.id)), [va, mandando] = useState(false), [mal, fallar] = useState<string | null>(null), [hecho, poner] = useState<Exclude<Creado, { mal: string }> | null>(null), dentro = useRef(true)
  useEffect(() => { dentro.current = true; return () => { dentro.current = false } }, [])
  const pon = (q: Partial<Borrador>) => { if (va) return; fallar(null); cambiar((a) => { const n = { ...a, ...q }; guardaBorrador(n); return n }) }
  const falta: [string, string] | null = !b.plantilla ? ['al-como', 'Falta cómo es'] : b.lat === null ? ['al-donde', 'Falta dónde queda'] : null
  /** Creado, lo que toca es completarlo. */
  const abre = (id: string) => ir({ id: 'taller', de: id }, true)
  const crear = async () => {
    if (va) return; if (falta) { fallar(falta[1]); document.getElementById(falta[0])?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return }
    mandando(true); fallar(null); const r = await creaSistema(b, c.nombre); if (!dentro.current) return; mandando(false)
    if ('mal' in r) return fallar(r.mal)
    if (r.avisos.length) return poner(r); abre(r.id)
  }
  const como = <Parte id="al-como" t="Cómo es" mas={<div className="al-mas" role="group" aria-label="Además">{([['Generador', 'generador'], ['Bypass', 'bypass']] as const).map(([t, k]) => (k === 'bypass' && (b.plantilla === 'inyeccion' || b.plantilla === 'aislado') ? null : <button type="button" key={k} aria-pressed={b[k]} onClick={() => pon({ [k]: !b[k] })}><Icono n={b[k] ? 'hecho' : 'mas'} t={18} />{t}</button>))}</div>}>
    <Plantillas v={b.plantilla} poner={(plantilla) => pon({ plantilla })} generador={b.generador} bypass={b.bypass} escena={b.escena} /></Parte>
  const mas = <Parte id="al-mas" t="Quién lo atiende"><div className="bloque"><div className="celda al-dos"><label className="al-c"><span>Técnico</span><select value={b.tecnico} onChange={(e) => pon({ tecnico: e.target.value })}><option value="">Sin asignar</option>{TECNICOS.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select></label><Texto t="Funciona desde" type="date" v={b.desde} poner={(desde) => pon({ desde })} /></div></div></Parte>
  const pie = <div className="al-pie">{mal && <p className="al-no" role="alert"><Icono n="alerta" t={18} />{mal}</p>}<div className="fila"><button type="button" className="bt tono" disabled={va} onClick={() => { olvidaBorrador(c.id); ir({ id: 'cliente', de: c.id }, true); avisar('Descartado', () => { guardaBorrador(b); ir({ id: 'alta', de: c.id }) }) }}>Descartar</button><button type="button" className="bt en-sol crece" aria-busy={va} disabled={va} onClick={() => void crear()}>{va ? 'Creando' : 'Crear sistema'}</button></div></div>
  const donde = <Donde b={b} pon={pon} nombre={c.nombre} />
  return <Paso titulo="Sistema nuevo" sub={c.nombre}><div className="al-f">{ancha ? <><div className="al-f-c">{como}{mas}</div><aside className="al-f-l">{donde}{pie}</aside></> : <>{como}{donde}{mas}{pie}</>}</div>
    <Capa abierta={!!hecho} cerrar={() => hecho && abre(hecho.id)} lado={ancha ? 'der' : 'abajo'} nombre="Sistema creado">{hecho && <div className="al-h"><h2 className="titular">Creado, pero mira esto</h2><ul className="al-av">{hecho.avisos.map((a, i) => <li key={i} data-n={a.grave ? 'mal' : ''}><Icono n="alerta" t={20} />{a.texto}</li>)}</ul><button type="button" className="bt en-sol" onClick={() => abre(hecho.id)}>Completarlo</button></div>}</Capa></Paso>
}
function Donde({ b, pon, nombre }: { b: Borrador; pon: (q: Partial<Borrador>) => void; nombre: string }) {
  const hay = b.lat !== null, punto = hay ? [{ x: { id: b.id, nombre: b.nombre || nombre, lat: b.lat!, lon: b.lon!, estado: 'bien', kwp: 60 } as Item, f: 'sol' as const, kw: 60 }] : []
  return <Parte id="al-donde" t="Dónde queda"><div className="bloque"><div className={`celda al-mapa ${hay ? '' : 'sin'}`}><Mapa puntos={punto} elegir={() => {}} provincia={null} ponerProvincia={() => {}} encuadre={b.provincia ? [b.provincia] : undefined} margen={[14, 14, 14, 14]} />{b.provincia && <span className="pildora">{b.provincia}</span>}</div>
    <div className="celda"><Ubicacion lat={b.lat} lon={b.lon} poner={pon} />
      <div className="al-dos"><Texto t="Nombre del sistema" v={b.nombre} poner={(v) => pon({ nombre: v })} placeholder={nombre} maxLength={60} /><Texto t="Sector" v={b.sector} poner={(sector) => pon({ sector })} maxLength={60} /></div><Texto t="Cómo se llega" v={b.referencia} poner={(referencia) => pon({ referencia })} placeholder="Portón verde, frente al parque" maxLength={300} /></div>
    <div className="celda"><Parecidos v={b.escena} poner={(escena) => pon({ escena })} tipo={b.plantilla ? tipoDe(b.plantilla) : 'hibrido'} /></div></div></Parte>
}
