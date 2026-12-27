import { useState } from 'react'
import { usar } from '../../contexto'
import { cambiaSitio, leeUbicacion, provinciaDe, type Borrador } from '../../datos/alta.ts'
import type { Item } from '../../datos/flota.ts'
import type { EscenaId } from '../../datos/modelo.ts'
import { Vista } from '../../escena/Escena'
import { Mapa } from '../../graficas/Mapa'
import { Icono } from '../../iconos'
import type { Acciones } from '../../instalacion/FichaPieza'
import type { Datos } from '../../instalacion/useInstalacion'
import type { Servicio as ServicioT } from '../../instalacion/motor.ts'
import { BotonIcono, Grupo } from '../../ui/base'
import { Campo, Texto } from './comun'

const ESCENAS: [EscenaId, string][] = [['casa', 'Casa'], ['villa', 'Villa'], ['edificio', 'Edificio'], ['comercio', 'Comercio'], ['fabrica', 'Fábrica'], ['finca', 'Finca']]
const NO = { corto: 'Ese enlace no trae el punto. Ábrelo y copia las coordenadas', fuera: 'Ese punto no está en el país', mal: 'Ahí no hay coordenadas', gps: 'El aparato no dio su ubicación' }
/** Dónde queda: se pega lo que mandó el cliente por WhatsApp o, estando allí, se toma del aparato. */
export function FichaSitio({ b, x, cerrar }: { b: Borrador; x: Item; cerrar: () => void }) {
  const { ahora } = usar(), s = b.sitio, [t, escribir] = useState(''), [no, falla] = useState<keyof typeof NO | null>(null), [busca, buscar] = useState(false), pon = (q: Partial<typeof s>) => cambiaSitio(b.id, q)
  const punto = (lat: number, lon: number) => { falla(null); escribir(''); pon({ lat, lon, provincia: provinciaDe(lat, lon) ?? s.provincia }) }
  const lee = (v: string) => { escribir(v); if (!v.trim()) return falla(null); const r = leeUbicacion(v); if (r === null) falla(v.length > 7 ? 'mal' : null); else if (typeof r === 'string') falla(r); else punto(r.lat, r.lon) }
  const aqui = () => { buscar(true); const mal = () => { buscar(false); falla('gps') }; if (!navigator.geolocation) return mal(); navigator.geolocation.getCurrentPosition((g) => { buscar(false); lee(`${g.coords.latitude}, ${g.coords.longitude}`) }, mal, { enableHighAccuracy: true, timeout: 12000 }) }
  return <div className="insp al-ficha"><div className="bloque"><div className={`celda al-mapa ${s.lat === null ? 'sin' : ''}`}><Mapa puntos={s.lat === null ? [] : [{ x, f: 'sol', kw: x.kwp }]} sel={x.id} elegir={() => {}} provincia={s.lat === null ? null : s.provincia || null} ponerProvincia={() => {}} margen={[14, 14, 14, 14]} /><BotonIcono n="cerrar" nombre="Cerrar" chico className="insp-x" onClick={cerrar} /></div>
    <div className="celda"><h2 className="titular">Dónde queda</h2><div className="al-serie"><Texto t={s.lat === null ? 'Pega la ubicación' : 'Cambiar la ubicación'} v={t} poner={lee} placeholder={s.lat === null ? 'Enlace o coordenadas' : `${s.lat.toFixed(5)}, ${s.lon!.toFixed(5)}`} autoComplete="off" spellCheck={false} aria-invalid={!!no} /><BotonIcono n="pin" nombre="Tomar la de este aparato" aria-busy={busca} disabled={busca} onClick={aqui} /></div>{no && <p className="al-no" role="alert"><Icono n="alerta" t={18} />{NO[no]}</p>}</div>
    <div className="celda"><Texto t="Nombre del sistema" v={s.nombre} poner={(nombre) => pon({ nombre })} placeholder={x.nombre} maxLength={60} /><Texto t={s.provincia ? `Sector, en ${s.provincia}` : 'Sector'} v={s.sector} poner={(sector) => pon({ sector })} maxLength={60} /><Texto t="Cómo se llega" v={s.referencia} poner={(referencia) => pon({ referencia })} placeholder="Portón verde, frente al parque" maxLength={120} /></div>
    <div className="celda"><Campo t="Se parece a"><div className="al-esc" role="radiogroup" aria-label="Se parece a">{ESCENAS.map(([id, n]) => <button type="button" role="radio" key={id} aria-checked={s.escena === id} onClick={() => pon({ escena: id })}><Vista escena={id} tipo={x.tipo} hora={ahora} ancho={360} zoom={1.25} /><span>{n}</span></button>)}</div></Campo></div></div></div>
}
const VOLTIOS: [NonNullable<ServicioT['voltaje']>, string][] = [['120/240', '120/240'], ['120/208', '120/208'], ['277/480', '277/480']]
/** Lo que llega de la calle o, sin calle, el voltaje con el que trabaja la casa. */
export function FichaServicio({ D, A, aislado, cerrar }: { D: Datos; A: Acciones; aislado: boolean; cerrar: () => void }) {
  const s: ServicioT = { voltaje: null, fases: null, amperios: null, medicionNeta: null, ...D.p.servicio }, pon = (q: Partial<ServicioT>) => A.guardar({ ...D.p, servicio: { ...s, ...q } }, 'Anotado')
  return <div className="insp al-ficha"><div className="bloque"><div className="celda insp-t"><h2 className="titular">{aislado ? 'El voltaje de la casa' : 'La calle'}</h2><BotonIcono n="cerrar" nombre="Cerrar" chico className="insp-x" onClick={cerrar} /></div>
    <div className="celda al-junta"><Campo t="Voltaje"><Grupo bajo nombre="Voltaje" v={s.voltaje ?? ''} poner={(v) => pon({ voltaje: v as '120/240', fases: s.fases ?? (v === '120/240' ? 1 : v === '277/480' ? 3 : null) })} de={VOLTIOS} /></Campo><Campo t="Fases"><Grupo bajo nombre="Fases" v={String(s.fases ?? '')} poner={(v) => pon({ fases: +v as 1 })} de={[['1', 'Una'], ['3', 'Tres']]} /></Campo>
      {!aislado && <Campo t="Medición neta"><Grupo bajo nombre="Medición neta" v={s.medicionNeta === null ? '' : s.medicionNeta ? 'si' : 'no'} poner={(v) => pon({ medicionNeta: v === 'si' })} de={[['si', 'Sí'], ['no', 'No']]} /></Campo>}</div></div></div>
}
