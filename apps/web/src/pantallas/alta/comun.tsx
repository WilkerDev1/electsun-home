import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { usar } from '../../contexto'
import { ubicaEnlace, type PlantillaId } from '../../datos/alta.ts'
import { deArchivo } from '../../datos/camara.ts'
import type { EscenaId, Tipo } from '../../datos/modelo.ts'
import { Vista } from '../../escena/Escena'
import { Icono } from '../../iconos'
import { BotonIcono } from '../../ui/base'
import { Muestra } from './Muestra'
import { enElPais, leeUbicacion, provinciaDe } from './ubica.ts'

export const Texto = ({ t, v, poner, ...r }: { t: string; v: string; poner: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) => <label className="al-c"><span>{t}</span><input value={v} autoComplete="off" onChange={(e) => poner(e.target.value)} {...r} /></label>
export const Campo = ({ t, children }: { t: string; children: ReactNode }) => <div className="al-c"><span>{t}</span>{children}</div>

/** Varios toques seguidos son un solo cambio: se guarda cuando se para, o al salir de aquí. */
export function useDemora<T>(v: T, guarda: (v: T) => void): [T, (v: T) => void] {
  const [t, pon] = useState<{ v: T } | null>(null), r = useRef<{ t: { v: T } | null; guarda: (v: T) => void; reloj?: ReturnType<typeof setTimeout> }>({ t: null, guarda }); r.current.guarda = guarda
  const suelta = () => { clearTimeout(r.current.reloj); const q = r.current.t; r.current.t = null; if (q) r.current.guarda(q.v); return q }
  useEffect(() => { const sale = () => { if (suelta()) pon(null) }; addEventListener('pagehide', sale); return () => { removeEventListener('pagehide', sale); suelta() } }, []) // eslint-disable-line
  return [t ? t.v : v, (n) => { r.current.t = { v: n }; pon({ v: n }); clearTimeout(r.current.reloj); r.current.reloj = setTimeout(() => { suelta(); pon(null) }, 650) }]
}
/** Se guarda al salir del campo o con Intro. */
export function TextoG({ t, v, guarda, limpia = (q) => q, ...r }: { t: string; v: string; guarda: (v: string) => void; limpia?: (v: string) => string } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [w, escribir] = useState<string | null>(null), listo = () => { if (w !== null && w.trim() !== v) guarda(w.trim()); escribir(null) }
  return <Texto t={t} v={w ?? v} poner={(q) => escribir(limpia(q))} onBlur={listo} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} {...r} />
}
/** Una foto con la cámara del aparato o de sus archivos. */
export function BotonFoto({ t, hecho, on, clase = 'tono' }: { t: string; hecho: (uri: string) => void; /** Ya hay una. */ on?: boolean; clase?: string }) {
  const { avisar } = usar()
  return <label className={`bt chico al-foto ${on ? 'al-si' : clase}`}><Icono n={on ? 'hecho' : 'foto'} t={18} />{t}<input type="file" accept="image/*" capture="environment" className="oculto" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void deArchivo(f).then((u) => (u ? hecho(u) : avisar('Esa imagen no se pudo abrir'))) }} /></label>
}

// ── Cómo es ──
export const PLANTILLAS: { id: PlantillaId; t: string; d: string }[] = [
  { id: 'toda', t: 'Toda la casa', d: 'Todo pasa por el inversor' }, { id: 'respaldo', t: 'Un tablero de respaldo', d: 'Lo demás va directo a la calle' },
  { id: 'inyeccion', t: 'Sin batería', d: 'Lo que sobra va a la calle' }, { id: 'aislado', t: 'Sin calle', d: 'Solo paneles y batería' },
]
export const Plantillas = ({ v, poner, generador, bypass, escena }: { v: PlantillaId | null; poner: (p: PlantillaId) => void; generador: boolean; bypass: boolean; escena: EscenaId }) => <div className="al-pl" role="radiogroup" aria-label="Cómo es">{PLANTILLAS.map((p) => <button type="button" role="radio" key={p.id} className="al-p" aria-checked={v === p.id} onClick={() => poner(p.id)}><Muestra id={p.id} generador={generador} bypass={bypass} escena={escena} /><span className="al-p-t"><b>{p.t}</b><small className="tinta2">{p.d}</small></span>{v === p.id && <i className="al-p-s"><Icono n="hecho" t={20} /></i>}</button>)}</div>

// ── Dónde queda ──
const ESCENAS: [EscenaId, string][] = [['casa', 'Casa'], ['villa', 'Villa'], ['edificio', 'Edificio'], ['comercio', 'Comercio'], ['fabrica', 'Fábrica'], ['finca', 'Finca']]
export function Parecidos({ v, poner, tipo }: { v: EscenaId; poner: (e: EscenaId) => void; tipo: Tipo }) { const { ahora } = usar(); return <Campo t="Se parece a"><div className="al-esc" role="radiogroup" aria-label="Se parece a">{ESCENAS.map(([id, n]) => <button type="button" role="radio" key={id} aria-checked={v === id} onClick={() => poner(id)}><Vista escena={id} tipo={tipo} hora={ahora} ancho={360} zoom={1.25} /><span>{n}</span></button>)}</div></Campo> }
const NO = { fuera: 'Ese punto no está en el país', mal: 'Ahí no hay coordenadas', gps: 'El aparato no dio su ubicación' }
/** Se pega lo que mandó el cliente o, estando allí, se toma del aparato. */
export function Ubicacion({ lat, lon, poner }: { lat: number | null; lon: number | null; poner: (q: { lat: number; lon: number; provincia: string | null }) => void }) {
  const [t, escribir] = useState(''), [no, falla] = useState<keyof typeof NO | null>(null), [delEnlace, ponEnlace] = useState<string | null>(null), [busca, buscar] = useState(false), [abre, abrir] = useState(false), pedido = useRef(''), hay = lat !== null && lon !== null
  const punta = (a: number, o: number) => { escribir(''); poner({ lat: a, lon: o, provincia: provinciaDe(a, o) }) }
  // Un enlace sin el punto escrito se abre en el servidor. Si entretanto se escribe otra cosa, lo que conteste ya no vale.
  const abreEnlace = (v: string) => setTimeout(() => { if (pedido.current !== v) return; abrir(true); void ubicaEnlace(v).then((q) => { if (pedido.current !== v) return; abrir(false); if ('mal' in q) ponEnlace(q.mal); else if (enElPais(q.lat, q.lon)) punta(q.lat, q.lon); else falla('fuera') }) }, 400)
  const lee = (v: string) => { escribir(v); pedido.current = v; falla(null); ponEnlace(null); abrir(false); if (!v.trim()) return; const r = leeUbicacion(v); if (r === null) falla(v.trim().length > 7 ? 'mal' : null); else if (r === 'corto') abreEnlace(v); else if (r === 'fuera') falla(r); else punta(r.lat, r.lon) }
  const aqui = () => { const mal = () => { buscar(false); falla('gps') }; if (!navigator.geolocation) return mal(); buscar(true); navigator.geolocation.getCurrentPosition((g) => { buscar(false); lee(`${g.coords.latitude.toFixed(6)}, ${g.coords.longitude.toFixed(6)}`) }, mal, { enableHighAccuracy: true, timeout: 12000 }) }
  // Al irse, lo que conteste el enlace ya no se guarda en ningún sitio.
  useEffect(() => () => { pedido.current = '' }, [])
  return <><div className="al-serie"><Texto t={hay ? 'Cambiar la ubicación' : 'Ubicación'} v={t} poner={lee} placeholder={hay ? `${lat.toFixed(5)}, ${lon.toFixed(5)}` : 'Pega el enlace o las coordenadas'} spellCheck={false} aria-invalid={!!(no || delEnlace)} /><BotonIcono n="pin" nombre="Tomar la de este aparato" aria-busy={busca} disabled={busca} onClick={aqui} /></div>{abre && <p className="etiqueta tinta2" role="status">Abriendo el enlace…</p>}{(no || delEnlace) && <p className="al-no" role="alert"><Icono n="alerta" t={18} />{delEnlace ?? NO[no!]}</p>}</>
}
