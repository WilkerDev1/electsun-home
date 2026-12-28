import { usar, useResumen } from '../contexto'
import { puestoDe, rangoRed, topesDe } from '../datos/hogar.ts'
import { bateriaDe } from '../datos/bateria.ts'
import { DibujoEquipo } from '../dibujos/equipos'
import { fraccionDia, num, roza, type Van } from '../datos/modelo.ts'
import { calleDe, lecturas, limitesDe, linkDe, type Equipo } from '../datos/sistemas.ts'
import { Luces, usePaquete } from '../escena/Escena'
import { Onda, Rango } from '../graficas/comunRe'
import { trazo, type Forma } from '../formas'
import { Icono, type NombreIcono } from '../iconos'
import { Cifra } from '../ui/base'
import { FotoEstudio, piezaDe, usePieza } from './estudio'
import { cuanto } from './sistema/plazos.ts'
import { fijo } from '../nativo/letra.ts'

export const ICONO: Record<Equipo['id'], NombreIcono> = { paneles: 'panel', inversor: 'inversor', bateria: 'bateria', medidor: 'medidor', link: 'link' }
const FORMA: Record<Equipo['id'], Forma> = { paneles: 'soleada', inversor: 'galleta4', bateria: 'cuadrado', medidor: 'galleta9', link: 'galleta6' }
/** Imagen del equipo. Por orden: la de estudio si ya llegó, el recorte vivo de la escena a esta hora, o el dibujo. */
export function ImagenEquipo({ id, alto = 150, dibujo }: { id: Equipo['id']; alto?: number; dibujo?: boolean }) {
  const { sistema: s, h, m, estado } = usar(), pq = usePaquete(s.escena), base = usePieza(id), e = s.equipos.find((q) => q.id === id), foto = base && e ? piezaDe(e, s.tipo) : id, pieza = base, gris = estado === 'sindatos'
  if (pieza && !dibujo) return <div className="img-eq estudio" style={{ height: alto }}><svg viewBox="-50 -50 100 100" aria-hidden><path d={trazo(FORMA[id], FORMA[id], 0, 50)} fill="currentColor" opacity=".08" /></svg><div className="img-eq-f" style={{ gap: alto * 0.05 }}>
    {id === 'paneles' && alto > 90 && <FotoEstudio id={foto} alto={alto * 0.8} estado="dorso" style={{ marginRight: -alto * 0.2, zIndex: -1 }} />}<FotoEstudio id={foto} alto={alto * (alto > 90 ? 0.86 : 0.88)} luz={id === 'link' ? (gris ? 'falla' : 'bien') : gris ? null : id === 'inversor' && estado === 'falla' ? 'falla' : 'bien'} pantalla={!gris} interior={id === 'bateria' && alto > 90} carga={id === 'bateria' ? m.soc : null} />{id === 'bateria' && alto > 90 && (s.equipos.find((e) => e.id === 'bateria')?.cantidad ?? 1) > 1 && <FotoEstudio id={foto} alto={alto * 0.8} luz={gris ? null : 'bien'} interior carga={m.soc} />}</div></div>
  if (dibujo || id === 'link' || !pq) return <div className="img-eq estudio" style={{ height: alto }}><svg viewBox="-50 -50 100 100" aria-hidden><path d={trazo(FORMA[id], FORMA[id], 0, 50)} fill="currentColor" opacity=".08" /></svg><DibujoEquipo n={id} t={alto * 0.86} vivo={id !== 'link' || linkDe(s, 'normal').enLinea} /></div>
  const r = pq.detalle.recorte, a = pq.anclajes[id === 'medidor' ? 'medidor' : id], enDet = id !== 'paneles', W = id === 'paneles' ? 760 : id === 'medidor' ? alto * 5.4 : id === 'inversor' ? alto * 4.6 : alto * 3.9
  const x = enDet ? (a.x * 1500 - r[0]!) / r[2]! : a.x, y = enDet ? (a.y * 1250 - r[1]!) / r[3]! : a.y, H = enDet ? (W * pq.detalle.alto) / pq.detalle.ancho : (W * 1250) / 1500, cy = Math.min(H - alto / 2, Math.max(alto / 2, y * H))
  return <div className="img-eq" style={{ height: alto }}><div style={{ position: 'absolute', left: `calc(50% - ${x * W}px)`, top: alto / 2 - cy, width: W, height: H }}><Luces escena={s.escena} tipo={s.tipo} d={fraccionDia(h)} nubes={0.15} detalle={enDet} ancho={enDet ? undefined : 1100} /></div></div>
}
/** Años que quedan; por debajo de uno, meses o días. */
export const garantia = (e: Equipo) => { const d = e.garantia * 365; return !Number.isFinite(d) ? 'Sin anotar' : d < 0 ? 'Vencida' : d >= 328 ? `${num(e.garantia, 0)} ${Math.round(e.garantia) === 1 ? 'año' : 'años'}` : d >= 45 ? `${Math.round(d / 30.4)} meses` : `${Math.round(d)} días` }
export const Senal = ({ n, t = 22 }: { n: number | null; t?: number }) => n === null ? null : <svg width={t} height={t} viewBox="0 0 22 22" role="img" aria-label={`Señal ${n} de 4`}>{[0, 1, 2, 3].map((i) => <rect key={i} x={2 + i * 5} y={15 - i * 4} width="3.600" height={5 + i * 4} rx="1.800" fill="currentColor" opacity={i < n ? 1 : 0.2} />)}</svg>

interface Lectura { nombre: string; v: number | null; dec: number; u: string; /** De la red: «<0.1» en vez de cero. */ roza?: boolean; /** Ya escrito, si no es una cifra con su unidad. */ texto?: string; rango?: { a: number; b: number; bueno?: [number, number]; visto?: [number, number] } }
export function lecturasDe(id: Equipo['id'], c: ReturnType<typeof usar>): Lectura[] {
  const { sistema: s, dia, h, estado, m, ahora } = c, L = lecturas(s, dia, h, estado), red = calleDe(s, h, m.sinLuz, m.suelto), sin = m.pv === null, q = (v: number | null) => (sin ? null : v), lim = limitesDe(s), tope = topesDe(s)
  switch (id) {
    case 'paneles': return [...L.strings.flatMap((x, i) => [{ nombre: x.nombre, v: q(x.v), dec: 0, u: 'V', rango: lim.vMax === null ? undefined : { a: 0, b: lim.vMax, bueno: lim.mppt ?? undefined } }, { nombre: `${x.nombre}, corriente`, v: q(x.a), dec: 1, u: 'A', rango: tope.corriente(i) === null ? undefined : { a: 0, b: Math.max(18, tope.corriente(i)! * 1.15), bueno: [0, tope.corriente(i)!] as [number, number] } }])]
    case 'inversor': return [{ nombre: 'Potencia', v: q(L.inversorKw), dec: 1, u: 'kW', rango: { a: 0, b: s.planta.inversorKw * 1.15, bueno: [0, s.planta.inversorKw] } }, { nombre: 'Temperatura', v: q(L.inversorTemp), dec: 0, u: '°C', rango: { a: 0, b: 90, bueno: tope.temperatura === null ? undefined : [0, tope.temperatura] } }, ...(L.disipadorTemp === null && !sin ? [] : [{ nombre: 'Disipador', v: q(L.disipadorTemp), dec: 0, u: '°C', rango: { a: 0, b: 100, bueno: tope.disipador === null ? undefined : [0, tope.disipador] as [number, number] } }])]
    // Al cliente, lo que le dice algo; tensiones, celdas y temperaturas son para quien la revisa.
    case 'bateria': { const B = bateriaDe(s, L, m.soc, dia, ahora); return [{ nombre: 'Carga', v: m.soc, dec: 0, u: '%', rango: { a: 0, b: 100, bueno: s.planta.reserva === undefined ? undefined : [s.planta.reserva, 100] as [number, number] } }, ...(B.guardada === null ? [] : [{ nombre: 'Guardados', v: B.guardada, dec: 1, u: 'kWh', texto: `≈ ${num(B.guardada)} kWh` }]), ...(B.dura === null ? [] : [{ nombre: 'Dura con este consumo', v: B.dura, dec: 0, u: 'h', texto: `≈ ${cuanto(B.dura)}` }]), ...(B.salud === null ? [] : [{ nombre: 'Salud', v: B.salud, dec: 0, u: '%' }])] }
    case 'medidor': return [{ nombre: 'Tensión', v: q(red.tension), dec: 0, u: 'V', rango: { a: 200, b: 270, bueno: [216, 254], ...rangoRed(s, h), visto: red.min === null || red.max === null ? undefined : [red.min, red.max] } }, { nombre: 'Frecuencia', v: q(red.frecuencia), dec: 2, u: 'Hz', rango: { a: 58, b: 62, bueno: [59.3, 60.5] } }, { nombre: roza(m.calle) ? 'Red' : (m.calle ?? 0) < 0 ? 'Exportando' : 'Importando', v: m.calle === null ? null : Math.abs(m.calle), dec: 1, u: 'kW', roza: !m.sinLuz }]
    case 'link': { const k = linkDe(s, estado); return [...(k.via === 'Ethernet' ? [] : [{ nombre: 'Señal', v: k.dbm, dec: 0, u: 'dBm', rango: { a: -110, b: -30, bueno: [-85, -30] as [number, number] } }]), { nombre: 'Lecturas que llegaron hoy', v: k.llegan, dec: 1, u: '%', rango: { a: 80, b: 100, bueno: [97, 100] } }, { nombre: 'Guardadas en el aparato', v: k.cola, dec: 0, u: '' }] }
  }
}
/** La lectura que resume cada equipo en su tarjeta. */
export function resumenEquipo(e: Equipo, c: ReturnType<typeof usar>, b: ReturnType<typeof useResumen>['b']): { v: number | null; dec: number; u: string; van?: Van | null } {
  const { m, sistema: s, dia, h, estado } = c, L = lecturas(s, dia, h, estado)
  return e.id === 'paneles' ? { v: m.pv, dec: 1, u: 'kW', van: m.van?.pv } : e.id === 'inversor' ? { v: m.pv === null ? null : L.inversorTemp, dec: 0, u: '°C' } : e.id === 'bateria' ? { v: m.soc, dec: 0, u: '%' } : e.id === 'medidor' ? { v: b.solCalle, dec: 1, u: 'kWh' } : { v: linkDe(s, estado).dbm, dec: 0, u: 'dBm' }
}
/** Ficha de un equipo: hoja en el móvil, panel lateral en el escritorio. */
export function FichaEquipo({ id }: { id: Equipo['id'] }) {
  const c = usar(), { sistema: s, estado } = c, e = s.equipos.find((x) => x.id === id), k = linkDe(s, estado), pu = puestoDe(s, id); if (!e) return null
  return (
    <div className="ficha-eq">
      <div className="bloque"><div className={`celda ${id === 'bateria' ? 'bat' : id === 'paneles' ? 'sol' : 'cal'}`} style={{ padding: 0 }}><ImagenEquipo id={id} alto={228} />{id === 'link' && <span className="sello-link"><i className={k.enLinea ? 'on' : ''} />{k.enLinea ? k.via ?? 'En línea' : 'Sin conexión'}<Senal n={k.barras} t={20} /></span>}</div>
        <div className="celda">{(e.modelos ?? [{ modelo: e.modelo, marca: e.marca, n: e.cantidad }]).map((q, i) => <div key={i} style={i ? { marginTop: 12 } : undefined}><p className="titular" style={{ fontSize: fijo(24, 1.2) }}>{q.n > 1 ? `${q.n} × ` : ''}{q.modelo}</p><p className="tinta2 etiqueta" style={{ marginTop: 2 }}>{q.marca}</p></div>)}</div></div>
      <div className="bloque">{lecturasDe(id, c).map((l) => <div className="celda lectura" key={l.nombre}><div className="fila entre"><span className="etiqueta tinta2">{l.nombre}</span><span className="cifra-s">{l.texto ?? <Cifra v={l.v} dec={l.dec} u={l.u} roza={l.roza} />}</span></div>{l.rango && <Rango v={l.v} {...l.rango} u={l.u} dec={l.dec > 1 ? 1 : 0} />}</div>)}</div>
      <div className="bloque" style={{ gridTemplateColumns: '1fr 1fr' }}><div className="celda" style={{ gridColumn: '1/-1' }}><div className="fila entre"><span className="etiqueta tinta2 fila"><Icono n="escudo" t={20} />Garantía</span><span className="cifra-s">{!Number.isFinite(e.garantia) || e.garantia < 0.9 || !Number.isFinite(e.de) ? garantia(e) : <>{num(e.garantia, 0)}<span className="u">de {e.de} años</span></>}</span></div>{Number.isFinite(e.garantia) && Number.isFinite(e.de) && <Onda v={Math.max(0, e.garantia / e.de)} color="var(--bien)" />}</div>
        <div className="celda baja"><span className="etiqueta tinta2">Serie</span><span className="subtitulo copia">{pu.serie ?? '—'}</span></div><div className="celda baja"><span className="etiqueta tinta2">Instalado</span><span className="subtitulo">{pu.puesto ?? '—'}</span></div></div>
    </div>
  )
}
