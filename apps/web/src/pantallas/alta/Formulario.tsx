import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { usar } from '../../contexto'
import { borradorDe, creaSistema, guardaBorrador, olvidaBorrador, tipoDe, ubicaEnlace, type Borrador, type Creado, type PlantillaId } from '../../datos/alta.ts'
import type { FilaCliente } from '../../datos/clientes.ts'
import type { Item } from '../../datos/flota.ts'
import type { EscenaId } from '../../datos/modelo.ts'
import { TECNICOS } from '../../datos/negocio.ts'
import { Vista } from '../../escena/Escena'
import { Mapa } from '../../graficas/Mapa'
import { Icono } from '../../iconos'
import { BotonIcono } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'
import { Paso } from './Alta'
import { Equipos } from './Equipos'
import { Muestra } from './Muestra'
import { enElPais, leeUbicacion, provinciaDe } from './ubica.ts'

const PLANTILLAS: { id: PlantillaId; t: string; d: string }[] = [
  { id: 'toda', t: 'Toda la casa', d: 'Todo pasa por el inversor' }, { id: 'respaldo', t: 'Un tablero de respaldo', d: 'Lo demás va directo a la calle' },
  { id: 'inyeccion', t: 'Sin batería', d: 'Lo que sobra va a la calle' }, { id: 'aislado', t: 'Sin calle', d: 'Solo paneles y batería' },
]
const ESCENAS: [EscenaId, string][] = [['casa', 'Casa'], ['villa', 'Villa'], ['edificio', 'Edificio'], ['comercio', 'Comercio'], ['fabrica', 'Fábrica'], ['finca', 'Finca']]
const NO = { fuera: 'Ese punto no está en el país', mal: 'Ahí no hay coordenadas', gps: 'El aparato no dio su ubicación' }
export const Texto = ({ t, v, poner, ...r }: { t: string; v: string; poner: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) => <label className="al-c"><span>{t}</span><input value={v} autoComplete="off" onChange={(e) => poner(e.target.value)} {...r} /></label>
const Parte = ({ id, t, mas, children }: { id: string; t: string; mas?: ReactNode; children: ReactNode }) => <section className="al-parte" id={id} aria-label={t}><div className="al-parte-t"><h2 className="titular">{t}</h2>{mas}</div>{children}</section>

export function Formulario({ c }: { c: FilaCliente }) {
  const { ir, avisar, ancha } = usar(), [b, cambiar] = useState<Borrador>(() => borradorDe(c.id)), [va, mandando] = useState(false), [mal, fallar] = useState<string | null>(null), [hecho, poner] = useState<Exclude<Creado, { mal: string }> | null>(null), dentro = useRef(true)
  useEffect(() => { dentro.current = true; return () => { dentro.current = false } }, [])
  const pon = (q: Partial<Borrador>) => { if (va) return; fallar(null); cambiar((a) => { const n = { ...a, ...q }; guardaBorrador(n); return n }) }
  const falta: [string, string] | null = !b.plantilla ? ['al-como', 'Falta cómo es'] : b.lat === null ? ['al-donde', 'Falta dónde queda'] : null
  const abreFicha = (id: string) => ir({ id: 'sistema', de: id }, true)
  const crear = async () => {
    if (va) return; if (falta) { fallar(falta[1]); document.getElementById(falta[0])?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return }
    mandando(true); fallar(null); const r = await creaSistema(b, c.nombre); if (!dentro.current) return; mandando(false)
    if ('mal' in r) return fallar(r.mal)
    if (r.avisos.length) return poner(r); avisar('Sistema creado'); abreFicha(r.id)
  }
  const como = <Parte id="al-como" t="Cómo es" mas={<div className="al-mas" role="group" aria-label="Además">{([['Generador', 'generador'], ['Bypass', 'bypass']] as const).map(([t, k]) => (k === 'bypass' && (b.plantilla === 'inyeccion' || b.plantilla === 'aislado') ? null : <button type="button" key={k} aria-pressed={b[k]} onClick={() => pon({ [k]: !b[k] })}><Icono n={b[k] ? 'hecho' : 'mas'} t={18} />{t}</button>))}</div>}>
    <div className="al-pl" role="radiogroup" aria-label="Cómo es">{PLANTILLAS.map((p) => <button type="button" role="radio" key={p.id} className="al-p" aria-checked={b.plantilla === p.id} onClick={() => pon({ plantilla: p.id })}><Muestra id={p.id} generador={b.generador} bypass={b.bypass} escena={b.escena} /><span className="al-p-t"><b>{p.t}</b><small className="tinta2">{p.d}</small></span>{b.plantilla === p.id && <i className="al-p-s"><Icono n="hecho" t={20} /></i>}</button>)}</div></Parte>
  const mas = <Parte id="al-mas" t="Quién lo atiende"><div className="bloque"><div className="celda al-dos"><label className="al-c"><span>Técnico</span><select value={b.tecnico} onChange={(e) => pon({ tecnico: e.target.value })}><option value="">Sin asignar</option>{TECNICOS.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select></label><Texto t="Funciona desde" type="date" v={b.desde} poner={(desde) => pon({ desde })} /></div></div></Parte>
  const pie = <div className="al-pie">{mal && <p className="al-no" role="alert"><Icono n="alerta" t={18} />{mal}</p>}<div className="fila"><button type="button" className="bt tono" disabled={va} onClick={() => { olvidaBorrador(c.id); ir({ id: 'cliente', de: c.id }, true); avisar('Descartado', () => { guardaBorrador(b); ir({ id: 'alta', de: c.id }) }) }}>Descartar</button><button type="button" className="bt en-sol crece" aria-busy={va} disabled={va} onClick={() => void crear()}>{va ? 'Creando' : 'Crear sistema'}</button></div></div>
  const equipos = <Parte id="al-equipos" t="Qué lleva"><Equipos b={b} pon={pon} /></Parte>, donde = <Donde b={b} pon={pon} nombre={c.nombre} />
  return <Paso titulo="Sistema nuevo" sub={c.nombre}><div className="al-f">{ancha ? <><div className="al-f-c">{como}{equipos}{mas}</div><aside className="al-f-l">{donde}{pie}</aside></> : <>{como}{donde}{equipos}{mas}{pie}</>}</div>
    <Capa abierta={!!hecho} cerrar={() => hecho && abreFicha(hecho.id)} lado={ancha ? 'der' : 'abajo'} nombre="Sistema creado">{hecho && <div className="al-h"><h2 className="titular">Creado, pero mira esto</h2><ul className="al-av">{hecho.avisos.map((a, i) => <li key={i} data-n={a.grave ? 'mal' : ''}><Icono n="alerta" t={20} />{a.texto}</li>)}</ul><button type="button" className="bt en-sol" onClick={() => abreFicha(hecho.id)}>Abrir su ficha</button></div>}</Capa></Paso>
}
/** Dónde queda: se pega lo que mandó el cliente o, estando allí, se toma del aparato. */
function Donde({ b, pon, nombre }: { b: Borrador; pon: (q: Partial<Borrador>) => void; nombre: string }) {
  const { ahora } = usar(), [t, escribir] = useState(''), [no, falla] = useState<keyof typeof NO | null>(null), [delEnlace, ponEnlace] = useState<string | null>(null), [busca, buscar] = useState(false), [abre, abrir] = useState(false), pedido = useRef(''), hay = b.lat !== null
  const punta = (lat: number, lon: number) => { escribir(''); pon({ lat, lon, provincia: provinciaDe(lat, lon) }) }
  // Un enlace sin el punto escrito se abre en el servidor. Si entretanto se escribe otra cosa, lo que conteste ya no vale.
  const abreEnlace = (v: string) => setTimeout(() => { if (pedido.current !== v) return; abrir(true); void ubicaEnlace(v).then((q) => { if (pedido.current !== v) return; abrir(false); if ('mal' in q) ponEnlace(q.mal); else if (enElPais(q.lat, q.lon)) punta(q.lat, q.lon); else falla('fuera') }) }, 400)
  const lee = (v: string) => { escribir(v); pedido.current = v; falla(null); ponEnlace(null); abrir(false); if (!v.trim()) return; const r = leeUbicacion(v); if (r === null) falla(v.trim().length > 7 ? 'mal' : null); else if (r === 'corto') abreEnlace(v); else if (r === 'fuera') falla(r); else punta(r.lat, r.lon) }
  const aqui = () => { const mal = () => { buscar(false); falla('gps') }; if (!navigator.geolocation) return mal(); buscar(true); navigator.geolocation.getCurrentPosition((g) => { buscar(false); lee(`${g.coords.latitude.toFixed(6)}, ${g.coords.longitude.toFixed(6)}`) }, mal, { enableHighAccuracy: true, timeout: 12000 }) }
  const punto = hay ? [{ x: { id: b.id, nombre: b.nombre || nombre, lat: b.lat!, lon: b.lon!, estado: 'bien', kwp: 60 } as Item, f: 'sol' as const, kw: 60 }] : []
  return <Parte id="al-donde" t="Dónde queda"><div className="bloque"><div className={`celda al-mapa ${hay ? '' : 'sin'}`}><Mapa puntos={punto} elegir={() => {}} provincia={null} ponerProvincia={() => {}} encuadre={b.provincia ? [b.provincia] : undefined} margen={[14, 14, 14, 14]} />{b.provincia && <span className="pildora">{b.provincia}</span>}</div>
    <div className="celda"><div className="al-serie"><Texto t={hay ? 'Cambiar la ubicación' : 'Ubicación'} v={t} poner={lee} placeholder={hay ? `${b.lat!.toFixed(5)}, ${b.lon!.toFixed(5)}` : 'Pega el enlace o las coordenadas'} spellCheck={false} aria-invalid={!!(no || delEnlace)} /><BotonIcono n="pin" nombre="Tomar la de este aparato" aria-busy={busca} disabled={busca} onClick={aqui} /></div>{abre && <p className="etiqueta tinta2" role="status">Abriendo el enlace…</p>}{(no || delEnlace) && <p className="al-no" role="alert"><Icono n="alerta" t={18} />{delEnlace ?? NO[no!]}</p>}
      <div className="al-dos"><Texto t="Nombre del sistema" v={b.nombre} poner={(v) => pon({ nombre: v })} placeholder={nombre} maxLength={60} /><Texto t="Sector" v={b.sector} poner={(sector) => pon({ sector })} maxLength={60} /></div><Texto t="Cómo se llega" v={b.referencia} poner={(referencia) => pon({ referencia })} placeholder="Portón verde, frente al parque" maxLength={300} /></div>
    <div className="celda al-c"><span>Se parece a</span><div className="al-esc" role="radiogroup" aria-label="Se parece a">{ESCENAS.map(([id, n]) => <button type="button" role="radio" key={id} aria-checked={b.escena === id} onClick={() => pon({ escena: id })}><Vista escena={id} tipo={b.plantilla ? tipoDe(b.plantilla) : 'hibrido'} hora={ahora} ancho={360} zoom={1.25} /><span>{n}</span></button>)}</div></div></div></Parte>
}
