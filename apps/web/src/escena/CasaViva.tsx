import { useEffect, useMemo, useState } from 'react'
import { muelles } from '../../tokens'
import { usar, useResumen, type Foco } from '../contexto'
import { respaldoSupuesto } from '../datos/bateria.ts'
import { nombresDe } from '../datos/app.ts'
import { duracion, num, numDe, PONE, sol, type Van } from '../datos/modelo.ts'
import { caidoDe, lecturas } from '../datos/sistemas.ts'
import { trazo } from '../formas'
import { Icono, type NombreIcono } from '../iconos'
import { useAncho, useMuelle } from '../movimiento'
import { cieloArriba, useBarra } from '../nativo/barras.ts'
import { Cifra } from '../ui/base'
import { useBajado } from '../ui/Velo'
import { Cielo, suelo } from './Cielo'
import { ConVida, Corriente, useVida } from './Corriente'
import { Luces, temaDe, usePaquete } from './Escena'
import { copa } from './perfiles'
import { cable, type Paquete } from './revelador'
import { deCuantos } from '../ui/van.ts'
import { aumento, fijo } from '../nativo/letra.ts'

/** El astro cruza de izquierda a derecha de 12 am a 12 am: hasta esta hora está sobre el sitio del tiempo, que se pasa al otro lado. */
export const cieloALaDerecha = (h: number) => h < 8.6
/** El astro es el reloj y el medidor. De día: lo que dan los paneles; su borde se abre con la potencia y sus 18 puntos (los del emblema) son el tope del inversor. De noche: lo que aguanta la batería. */
function Astro({ x, y, r, cifra }: { x: number; y: number; r: number; cifra?: boolean }) {
  const { m, h, sistema: s, estado } = usar(), { autonomia: aut } = useResumen(), noche = sol(h).altura < -0.6, tope = Math.min(s.planta.inversorKw || Infinity, s.planta.kwp || Infinity)
  const f = useMuelle(noche ? (m.soc ?? 0) / 100 : Math.min(1, (m.pv ?? 0) / tope), muelles.espacio.lento), abre = useMuelle(noche ? 0 : 0.25 + 0.75 * Math.min(1, ((m.pv ?? 0) / tope) * 1.3), muelles.espacio.lento), sin = m.pv === null
  const X = useMuelle(x, muelles.espacio.lento, 0.05), Y = useMuelle(y, muelles.espacio.lento, 0.05), n = 18
  const hay = aut !== null && !sin
  return (
    <div className={`astro ${noche ? 'luna' : ''} ${sin ? 'mudo' : ''}`} style={{ transform: `translate(${X - r * 1.5}px, ${Y - r * 1.5}px)`, width: r * 3, height: r * 3 }}>
      {!cifra && <><i className="halo" style={{ background: `radial-gradient(circle, ${noche ? 'rgba(207,226,255,.4), rgba(207,226,255,0) 68%' : 'rgba(255,226,168,.95), rgba(255,212,137,0) 70%'})`, inset: noche ? 0 : `${-9 * f}%`, animation: sin ? 'none' : undefined }} />
        <svg viewBox="-75 -75 150 150" aria-hidden>{Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2, on = i < Math.round(f * n) && !sin; return <circle key={i} cx={Math.cos(a) * 62} cy={Math.sin(a) * 62} r={on ? 3.9 : 2.6} fill={on ? (noche ? '#31B6EF' : '#F28C1B') : noche ? '#fff' : '#0F2C64'} opacity={on ? 1 : noche ? 0.32 : 0.2} /> })}</svg>
        <svg viewBox="-75 -75 150 150" aria-hidden className={sin || noche ? '' : 'rueda'} style={{ animationDuration: `${Math.round(70 - 45 * f)}s` }}><defs><linearGradient id="disco" x1="0" y1="0" x2=".8" y2="1">{noche ? <><stop offset="0" stopColor="#F5F9FF" /><stop offset="1" stopColor="#B9CCEC" /></> : <><stop offset="0" stopColor="#FFC45A" /><stop offset="1" stopColor="#F28C1B" /></>}</linearGradient></defs>
          <path d={sin ? trazo('circulo', 'circulo', 0, 48) : noche ? trazo('circulo', 'galleta12', abre, 50) : trazo('circulo', 'galleta12', abre, 52)} fill={sin ? 'none' : 'url(#disco)'} stroke={sin ? 'currentColor' : 'none'} strokeWidth="2" strokeDasharray="1 7" strokeLinecap="round" />
          {noche && !sin && <g fill="#9DB5DC" opacity=".38"><circle cx="-26" cy="-27" r="6" /><circle cx="30" cy="25" r="8" /><circle cx="31" cy="-26" r="3.500" /></g>}</svg></>}
      {cifra && <div className="astro-cifra">{noche && hay ? <><Icono n="bateria" t={r * 0.3} /><span className="n" style={{ fontSize: fijo(r * 0.42) }}>{respaldoSupuesto(s) ? `≈ ${duracion(aut >= 47 ? 48 : aut >= 3 ? Math.round(aut) : Math.round(aut * 6) / 6)}` : duracion(aut >= 47 ? 48 : Math.round(aut * 6) / 6)}</span></> : <><span className="n" style={{ fontSize: fijo(r * 0.62) }}><Cifra v={m.pv} dec={(m.pv ?? 0) >= 10 ? 0 : 1} /></span><span className="k" style={{ fontSize: fijo(Math.max(11, r * 0.25), 1.2) }}>{estado === 'sindatos' && sin ? 'sin leer' : `${m.estimado ? '≈ ' : ''}kW`}</span>{m.van?.pv && <span className="k" style={{ fontSize: fijo(Math.max(11, r * 0.22), 1.2) }}>{deCuantos(m.van.pv)}</span>}</>}</div>}
    </div>
  )
}

interface Llamada { id: Exclude<Foco, null>; n: NombreIcono; nombre: string; valor: number | null; dec: number; u: string; color: string; x: number; y: number; w: number; lado: 'arriba' | 'abajo' | 'izq' | 'der'; extra?: string; van?: Van | null; entra?: boolean | null; mal?: boolean; /** En vez de la cifra. */ dice?: string }
const ALTO = 58

export function CasaViva({ modo, alAbrir }: { modo: 'movil' | 'panel' | 'ficha'; alAbrir?: (f: Exclude<Foco, null>) => void }) {
  const { sistema: s, m, h, d, estado, dia, foco, enfocar } = usar(), pq = usePaquete(s.escena), [ref, { w, h: alto }] = useAncho<HTMLDivElement>(modo === 'movil' ? 390 : 600), [detalle, pedirDetalle] = useState(false), [vis, vida] = useVida<HTMLDivElement>()
  const L = lecturas(s, dia, h, estado), caja = pq?.caja ?? [0.15, 0.3, 0.92, 0.85], movil = modo === 'movil', A = alto || 560
  // Encuadre: el edificio llena el ancho sin que el techo tape al sol.
  const libreAbajo = movil ? 84 : modo === 'ficha' ? 66 : 86, alturaCaja = (caja[3]! - caja[1]!) * (1250 / 1500), Wtope = Math.min((w * (movil ? 1.0 : modo === 'ficha' ? 0.86 : 0.72)) / (caja[2]! - caja[0]!), (A * (movil ? 0.5 : modo === 'ficha' ? 0.45 : 0.54)) / alturaCaja, 1240)
  // El sitio del texto manda: el tiempo del cielo y la cifra del astro nunca caen sobre las palmeras. Si no caben encima, la escena encoge.
  const r = movil ? 52 : modo === 'ficha' ? 38 : Math.min(56, A * 0.115), alto0 = movil ? 142 : r * 1.32 + 4, sx = r * 1.5 + (Math.min(24, h) / 24) * (w - r * 3), derecha = cieloALaDerecha(h)
  const pone = (W: number) => { const HI = (W * 1250) / 1500; return { W, HI, ox: w / 2 - ((caja[0]! + caja[2]!) / 2) * W, oy: A - libreAbajo - caja[3]! * HI - (movil ? 6 : 0) } }
  const cielo = (q: ReturnType<typeof pone>, a: number, b: number) => q.oy + copa(s.escena, (a - q.ox) / q.W, (b - q.ox) / q.W) * q.HI
  let caben = pone(Wtope); for (let k = 0.97; k > 0.6 && (cielo(caben, sx - r * 0.7, sx + r * 0.7) < alto0 + r * 0.62 || (modo === 'panel' && cielo(caben, derecha ? w - 180 : 14, derecha ? w - 14 : 180) < 106)); k -= 0.03) caben = pone(Wtope * k)
  const { W, HI, ox, oy } = caben
  const p = (k: keyof Paquete['anclajes']) => { const a = pq?.anclajes[k] ?? { x: 0.5, y: 0.6 }; return { x: ox + a.x * W, y: oy + a.y * HI } }
  // Cámara: al tocar un equipo se acerca con el muelle lento.
  const zona = pq?.equipos ?? [0.55, 0.6, 0.7, 0.8], meta = !foco || !pq ? { x: w / 2, y: A / 2, k: 1 } : foco === 'paneles' ? { x: p('paneles').x, y: p('paneles').y + 10, k: 1.7 } : foco === 'casa' ? { x: p('casa').x, y: p('casa').y, k: 1.75 } : { x: ox + ((zona[0]! + zona[2]!) / 2) * W, y: oy + ((zona[1]! + zona[3]!) / 2) * HI, k: Math.min(3.6, (w * (movil ? 0.86 : 0.5)) / ((zona[2]! - zona[0]!) * W)) }
  const cx = useMuelle(meta.x, muelles.espacio.lento, 0.05), cy = useMuelle(meta.y, muelles.espacio.lento, 0.05), ck = useMuelle(meta.k, muelles.espacio.lento)
  const lejos = Math.max(0, 1 - (ck - 1) * 2.2)
  useEffect(() => { if (foco && foco !== 'paneles' && foco !== 'casa') pedirDetalle(true) }, [foco])
  useEffect(() => pedirDetalle(false), [s.id])

  const alt = sol(h).altura, max = 50, techo = Math.min(oy + caja[1]! * HI, cielo(caben, sx - r * 0.7, sx + r * 0.7) + r * 0.2), arriba = alto0
  const nocheK = h > 12 ? (h - PONE) / 13 : (h + 24 - PONE) / 13, sy = alt > -0.6 ? arriba + (1 - Math.min(1, Math.max(0, alt) / max)) * Math.max(0, techo - arriba - r * 0.2) : arriba + (1 - Math.sin(Math.min(1, Math.max(0, nocheK)) * Math.PI)) * 24
  const cobre = (m.calle ?? 0) > 0.05, da = (m.calle ?? 0) < -0.05, carga = (m.bateria ?? 0) < -0.05, usa = (m.bateria ?? 0) > 0.05, sinRed = s.tipo === 'aislado'
  const cw = movil ? Math.min(124, (w - 24 - 12) / (s.tipo === 'inyeccion' || sinRed ? 2 : 3)) : Math.min(150, (w - 44) / (s.tipo === 'hibrido' ? 3 : 2))
  const fila: Llamada[] = [
    { id: 'casa', n: 'casa', nombre: 'Consumo', valor: m.casa, van: m.van?.casa, dec: 1, u: 'kW', color: 'var(--casa)', x: 0, y: 0, w: cw, lado: 'arriba', entra: true },
    ...(s.tipo !== 'inyeccion' ? [{ id: 'bateria' as const, n: 'bateria' as const, nombre: 'Batería', valor: m.soc, dec: 0, u: '%', color: 'var(--bateria)', x: 0, y: 0, w: cw, lado: 'arriba' as const, extra: carga ? `+${num(-(m.bateria ?? 0))}` : usa ? `−${num(m.bateria)}` : undefined, entra: carga ? true : usa ? false : null }] : []),
    ...(sinRed ? [] : [{ id: 'red' as const, n: (m.sinLuz ? 'sinluz' : 'poste') as NombreIcono, nombre: 'Red', valor: m.sinLuz ? null : m.calle === null ? null : Math.abs(m.calle), dec: 1, u: 'kW', color: m.sinLuz ? 'var(--fallaViva)' : 'var(--calle)', x: 0, y: 0, w: cw, lado: 'arriba' as const, entra: da ? true : cobre ? false : null, mal: m.sinLuz, dice: m.suelto ? 'Con red' : undefined }]),
  ]
  const total = fila.length * cw + (fila.length - 1) * (movil ? 6 : 10); fila.forEach((c, i) => { c.x = movil ? (w - total) / 2 + i * (cw + 6) : w / 2 + (i - (fila.length - 1) / 2) * Math.max(cw + 8, w * 0.27) - cw / 2; c.y = A - ALTO - (movil ? 6 : 14) })
  const inv = p('inversor'), rota = estado === 'falla' && (!!s.averia || caidoDe(s) >= 0), ll = movil ? 94 * aumento(14, 1.35) : 0, lado = { x: movil ? w - 10 - ll : Math.min(w - (modo === 'ficha' ? 122 : 146), inv.x + W * 0.2), y: movil ? techo - 26 : modo === 'ficha' ? Math.max(84, techo - 20) : inv.y - HI * 0.36, w: movil ? ll : modo === 'ficha' ? 112 : 132, lado: 'abajo' as const }
  if (sx + r * 1.3 > lado.x && sx - r * 1.3 < lado.x + lado.w) lado.y = Math.max(lado.y, sy + r * 1.3)
  // Si un string se cae, el rótulo se muda al techo: ahí es donde hay que mirar.
  const llamadas: Llamada[] = [...fila, rota && s.averia ? { id: 'inversor', n: 'inversor', nombre: 'Inversor', valor: 0, dec: 1, u: 'kW', color: 'var(--fallaViva)', ...lado, mal: true } : rota ? { id: 'paneles', n: 'panel', nombre: nombresDe(s)[caidoDe(s)] ?? '', valor: alt > 0 ? 0 : null, dec: 1, u: 'A', color: 'var(--fallaViva)', ...lado, mal: true } : { id: 'inversor', n: 'inversor', nombre: 'Inversor', valor: m.pv === null ? null : L.inversorTemp, dec: 0, u: '°C', color: 'var(--sol)', ...lado }]
  const cables = useMemo(() => pq && { paneles: cable(pq, 'paneles_inversor'), bateria: cable(pq, 'bateria_inversor'), casa: cable(pq, 'inversor_casa'), red: cable(pq, 'red_inversor') }, [pq])
  const flujo = (id: keyof NonNullable<typeof cables>, kw: number | null, color: string) => { const v = Math.abs(kw ?? 0); return cables?.[id].map((t, i) => <g key={id + i} style={{ transition: 'opacity .4s' }} opacity={kw === null ? 0 : 1}><path d={t} stroke={color} strokeWidth="5" opacity={v > 0.05 ? 0.85 : 0.2} /></g>) }
  const gotas = (id: keyof NonNullable<typeof cables>, kw: number | null, color: string, alReves: boolean) => cables?.[id].map((t, i) => <Corriente key={id + i} d={t} kw={kw} color={color} alReves={alReves} ancho={1500} alto={1250} r={6.5} cada={42} />)
  const pan = p('paneles'), rayo = Math.min(1, (m.pv ?? 0) / ((s.planta.kwp || 10) * 0.35)), nubes = Math.min(0.85, (s.planta.nubes ?? 0.2) * 0.9), noche = alt < -0.6, bajado = useBajado()
  useBarra(movil && !bajado ? cieloArriba(h, nubes) : null)
  const colorCasa = cobre && (m.pv ?? 0) < 0.1 ? '#9AA8BE' : usa ? '#31B6EF' : '#F7A230'
  return (
    <ConVida value={vida}><div ref={(n) => { (ref as { current: HTMLDivElement | null }).current = n; (vis as { current: HTMLDivElement | null }).current = n }} className={`viva ${modo}`} data-tema={temaDe(h)} data-foco={foco ?? ''} data-vida={vida ? 'si' : 'no'}>
      <Cielo h={h} nubes={nubes} hasta={movil ? undefined : suelo(h)} corte={movil ? 96 : 118} />
      <div style={{ opacity: 0.25 + 0.75 * lejos }}><Astro x={sx} y={sy} r={r} /></div>
      {!noche && (m.pv ?? 0) > 0.15 && <div className="capa" style={{ opacity: rayo * lejos }}>{[-0.13, -0.02, 0.09].map((k, i) => { const X = pan.x + k * W, Y = pan.y + (i - 1) * 8, dx = X - sx, dy = Y - sy, q = Math.hypot(dx, dy); return <Corriente key={i} d={`M${(sx + (dx / q) * r * 1.42).toFixed(0)} ${(sy + (dy / q) * r * 1.42).toFixed(0)}L${X.toFixed(0)} ${Y.toFixed(0)}`} kw={(m.pv ?? 0) / 4} color="#F7A230" ancho={w} alto={A} r={3} cada={16} /> })}</div>}
      <div className="camara" style={{ transform: `translate(${w / 2 - cx * ck}px, ${A / 2 - cy * ck}px) scale(${ck})` }}>
        <div style={{ position: 'absolute', left: ox, top: oy, width: W, height: HI }}>
          <Luces escena={s.escena} tipo={s.tipo} d={d} nubes={nubes} luces={m.sinLuz && !s.planta.bateriaKwh ? 0 : 1} gris={estado === 'sindatos' ? 0.85 : 0} />
          {detalle && pq && <div className="detalle" style={{ position: 'absolute', left: `${(pq.detalle.recorte[0]! / 1500) * 100}%`, top: `${(pq.detalle.recorte[1]! / 1250) * 100}%`, width: `${(pq.detalle.recorte[2]! / 1500) * 100}%`, height: `${(pq.detalle.recorte[3]! / 1250) * 100}%`, opacity: Math.min(1, Math.max(0, (ck - 1.3) * 1.6)) }}><Luces escena={s.escena} tipo={s.tipo} d={d} nubes={nubes} detalle gris={estado === 'sindatos' ? 0.85 : 0} /></div>}
          {pq && <svg viewBox="0 0 1500 1250" className="capa" style={{ width: '100%', height: '100%' }} fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            {flujo('paneles', m.pv, '#F7A230')}{s.tipo !== 'inyeccion' && flujo('bateria', m.bateria, '#31B6EF')}{flujo('casa', m.casa, colorCasa)}{!sinRed && flujo('red', m.sinLuz ? 0 : m.calle, '#9AA8BE')}
            {m.sinLuz && <g transform={`translate(${pq.anclajes.red.x * 1500} ${pq.anclajes.red.y * 1250 - 34})`}><circle r="19" fill="#EA4C3A" /><path d="m-7-7 14 14m0-14-14 14" stroke="#fff" strokeWidth="5" /></g>}
            {m.suelto && <g transform={`translate(${pq.anclajes.red.x * 1500} ${pq.anclajes.red.y * 1250 - 34})`}><circle r="21" fill="#fff" /><path d="M-14 6h6l11-12M8 6h6" stroke="#3B4A66" strokeWidth="4.500" /></g>}
          </svg>}
          {pq && lejos > 0.02 && <>{gotas('paneles', m.pv, '#F7A230', false)}{s.tipo !== 'inyeccion' && gotas('bateria', m.bateria, '#31B6EF', carga)}{gotas('casa', m.casa, colorCasa, false)}{!sinRed && gotas('red', m.sinLuz ? 0 : m.calle, '#9AA8BE', da)}</>}
        </div>
      </div>
      <div style={{ opacity: lejos, pointerEvents: 'none' }}><Astro x={sx} y={sy} r={r} cifra /></div>
      <svg className="capa" width={w} height={A} aria-hidden style={{ opacity: lejos }}>{pq && llamadas.map((c) => { const a = p(c.id), X = c.x + (c.lado === 'abajo' && movil ? 24 : c.w / 2), Y = c.lado === 'arriba' ? c.y : c.y + (c.lado === 'abajo' ? (movil ? 38 : 46) : 0), dir = Math.sign(a.x - X) || 1, q = Math.min(12, Math.abs(a.x - X)), v = c.lado === 'arriba' ? 1 : -1; return <g key={c.id}><path d={`M${X} ${Y}V${a.y + v * q}Q${X} ${a.y} ${X + dir * q} ${a.y}H${a.x - dir * 6}`} fill="none" stroke={noche ? '#fff' : '#0A1B3D'} strokeOpacity={noche ? 0.7 : 0.55} strokeWidth="1.500" strokeDasharray="1 4.500" strokeLinecap="round" /><circle cx={a.x} cy={a.y} r="9" fill={c.color} opacity=".35" /><circle cx={a.x} cy={a.y} r="5" fill={c.color} stroke="#fff" strokeWidth="2.200" /></g> })}</svg>
      {llamadas.some((c) => c.mal) && <div className="capa" style={{ opacity: lejos }}>{llamadas.filter((c) => c.mal).map((c) => <i key={c.id} className="pulso-m" style={{ left: p(c.id).x, top: p(c.id).y }} />)}</div>}
      <div className="llamadas" style={{ opacity: lejos, pointerEvents: foco ? 'none' : undefined }} inert={!!foco}>{llamadas.map((c) => (
        <button type="button" key={c.id} className={`llamada ${c.lado === 'abajo' ? 'mini' : ''} ${c.mal ? 'mal' : ''} ${m.estimado ? 'estimada' : ''} ${c.dice ? 'dice' : ''}`} style={{ left: c.x, top: c.y, width: c.w }} onClick={() => { enfocar(c.id); alAbrir?.(c.id) }} aria-label={`${c.nombre}: ${c.dice ? 'con red, sin conectar' : c.mal && c.id === 'red' ? 'sin red' : `${numDe(c.id === 'red' ? 'calle' : c.id, c.valor, c.dec)} ${c.u}${c.van ? `, ${deCuantos(c.van)} inversores` : ''}`}`}>
          <span className="llam-ic" style={{ background: c.color, color: (c.id === 'casa' && noche) || c.lado === 'abajo' || c.id === 'bateria' ? '#0A1B3D' : '#fff' }}><Icono n={c.n} t={movil ? 18 : 20} /></span>
          <span className="llam-t">{!(movil && c.id === 'inversor') && <small>{c.nombre}{c.entra !== null && c.entra !== undefined && c.id !== 'casa' && <Icono n={c.id === 'bateria' ? (c.entra ? 'arriba' : 'abajo') : 'diagonal'} t={13} style={{ rotate: c.id === 'red' && !c.entra ? '180deg' : undefined }} />}</small>}<b>{c.dice ?? (c.mal && c.id === 'red' ? 'Sin red' : <Cifra v={c.valor} dec={c.dec} roza={c.id === 'red'} u={c.van && c.valor === null ? undefined : c.u} van={c.van} />)}</b></span>
        </button>))}</div>
    </div></ConVida>
  )
}
