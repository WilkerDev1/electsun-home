import { useEffect, useMemo, useState } from 'react'
import { muelles } from '../../tokens'
import { usar } from '../contexto'
import { horaDe, N, num, PONE, reloj, SALE, type Van } from '../datos/modelo.ts'
import { trazo } from '../formas'
import { useAncho, useMedia, useMuelle } from '../movimiento'
import { area, Asas, franja, horaEje, linea, redondo, Trama, useIds } from './comun'
import { ponDetalle } from './detalle.ts'
import { useFinas, useZoom } from './useZoom'
import { cadaHora, conPuntos, DIA, esDia, hastaFina, horaFina, minimoDe, type Ventana } from './ventana.ts'
import { Ventanita } from './Zoom'
import { deCuantos } from '../ui/van.ts'
import { Faltan } from '../ui/base'

export const SERIES = [
  { id: 'pv', nombre: 'Sol', color: 'var(--sol)', trazo: 'var(--solTrazo)' }, { id: 'casa', nombre: 'Casa', color: 'var(--casa)', trazo: 'var(--casa)' },
  { id: 'bateria', nombre: 'Batería', color: 'var(--bateria)', trazo: 'var(--bateriaTrazo)' }, { id: 'calle', nombre: 'La calle', color: 'var(--calle)', trazo: 'var(--calle)' },
] as const
export type Serie = (typeof SERIES)[number]['id']
/** Donde falta algún inversor, lo que suman los demás: a trazos, porque no es el total. */
const parcial = (V: (Van | null)[], x: (i: number) => number, y: (v: number) => number, hasta: number) => V.map((q, i) => (!q || q.v === null || i > hasta ? '' : `${V[i - 1]?.v != null ? 'L' : 'M'}${x(i)} ${y(q.v)}${V[i - 1]?.v == null ? 'h.01' : ''}`)).join('')
const GALLETA = trazo('galleta12', 'galleta12', 0, 10)

/** Fichas que son leyenda, interruptor y lectura a la vez: al arrastrar cambian de número en vez de abrir un globo. */
export function FichasDia({ vistas, poner }: { vistas: Serie[]; poner: (v: Serie[]) => void }) {
  const { m, dia } = usar()
  return <Fichas vistas={vistas} poner={poner} hay={(k) => dia[k].some((x) => x !== null) || !!m.van?.[k as 'pv']} lee={(k) => m[k]} van={m.van} estimado={m.estimado} />
}
/** Lo mismo con las cifras de otra gráfica. */
export function Fichas({ vistas, poner, hay, lee, van, estimado }: { vistas: Serie[]; poner: (v: Serie[]) => void; hay: (k: Serie) => boolean; lee: (k: Serie) => number | null; van?: { pv?: Van; bateria?: Van; casa?: Van } | null; estimado?: boolean }) {
  const { sistema } = usar(), m = { van, estimado }
  return <div className="fichas-dia">{SERIES.filter((s) => (s.id !== 'calle' || sistema.tipo !== 'aislado') && (s.id !== 'bateria' || sistema.tipo !== 'inyeccion') && hay(s.id)).map((s) => { const on = vistas.includes(s.id), v = lee(s.id); return (
    <button type="button" key={s.id} className="ficha-serie" aria-pressed={on} onClick={() => poner(on ? (vistas.length > 1 ? vistas.filter((x) => x !== s.id) : vistas) : [...vistas, s.id])}>
      <svg width="16" height="12" aria-hidden>{s.id === 'pv' ? <rect y="1" width="16" height="10" rx="4" fill={s.color} /> : <path d="M2 6h12" stroke={s.color} strokeWidth="4" strokeLinecap="round" strokeDasharray={s.id === 'calle' ? '3 5' : undefined} />}</svg>{s.nombre}<b>{v === null ? '—' : `${m.estimado && s.id === 'pv' ? '≈' : ''}${num(v, 1)}`}</b><Faltan van={m.van?.[s.id as 'pv']} />
    </button>) })}</div>
}
export function GraficaDia({ alto = 190, vistas, acercar, izq: margen, zona: zonaDe, ponerZona: zonaA, ayer }: { alto?: number; vistas: Serie[]; acercar?: boolean; izq?: number; zona?: [number, number]; ponerZona?: (z: [number, number]) => void; ayer?: (number | null)[] | null }) {
  const { sistema, dia, ahora, mirada, mirar, h, m, estado, fin: corte } = usar(), [ref, { w }] = useAncho<HTMLDivElement>(340), id = useIds(), [zonaI, zonaP] = useState<Ventana>(DIA), zona = zonaDe ?? zonaI, ponerZona = zonaA ?? zonaP, [A, B] = zona, cerca = !esDia(zona), asas = useMedia('(pointer: coarse)') && cerca, pill = asas ? 50 : 36
  const curvas = useMemo(() => Object.fromEntries(SERIES.flatMap((s) => (dia[s.id].some((v) => v !== null) ? [[s.id, dia[s.id]]] : []))), [dia]), finas = useFinas(sistema.id, curvas, zona, corte), hay = Object.keys(finas).length > 0
  useEffect(() => { ponDetalle(sistema.id, hay ? finas : null); return () => ponDetalle(sistema.id, null) }, [sistema.id, finas, hay])
  const izq = margen ?? (acercar ? 34 : 4), der = 6, arr = 30, aba = 24, W = w - izq - der, H = alto - arr - aba
  const ic = Math.round(corte * 6), neg = vistas.includes('bateria') || vistas.includes('calle')
  const topeD = redondo(Math.max(...dia.esperado.map((v, i) => (v ?? 0) + (dia.margen[i] ?? 0)), ...dia.casa.map((v) => v ?? 0), ...dia.pv.map((v) => v ?? 0), ...(dia.van?.pv.map((v) => v?.v ?? 0) ?? [])) * 1.04), pisoD = neg ? -redondo(Math.max(1, ...dia.bateria.map((v) => -(v ?? 0)), ...(vistas.includes('calle') ? dia.calle.map((v) => -(v ?? 0)) : [0])) * 1.02) : 0
  // Acercada, el alto es para lo que se ve; el cero se queda, porque aquí todo es energía que va o viene.
  const i0 = Math.max(0, Math.floor(A * 6)), i1 = Math.ceil(B * 6) + 1, V = cerca ? [...vistas.flatMap((k) => { const f = conPuntos(finas[k]); return f ? [f.v, f.min ?? [], f.max ?? []].flatMap((L) => L.filter((_, i) => { const q = horaFina(f, i); return q >= A && q <= B })) : dia[k].slice(i0, Math.min(i1, ic + 1)) }), ...(vistas.includes('pv') ? dia.esperado.map((v, i) => (i >= ic - 1 && v !== null ? v + (dia.margen[i] ?? 0) : null)).slice(i0, i1) : [])].filter((v): v is number => v !== null) : [], tope = V.length ? redondo(Math.max(0.2, ...V) * 1.05) : topeD, piso = V.length ? (Math.min(0, ...V) < -0.05 ? -redondo(-Math.min(...V) * 1.05) : 0) : pisoD
  const Y0 = useMuelle(piso, muelles.efecto.lento), Y1 = useMuelle(tope, muelles.efecto.lento), xh = (q: number) => izq + ((q - A) / (B - A)) * W, x = (i: number) => xh(horaDe(i)), y = (v: number) => arr + (1 - (v - Y0) / (Y1 - Y0 || 1)) * H, cero = y(0)
  const Z = useZoom<SVGSVGElement>({ v: zona, pon: ponerZona, izq, W, mirar, mirada, cursor: h, tope: 23.8, ahora, minimo: minimoDe(vistas.map((k) => finas[k])) }), { marco } = Z
  const paso = cadaHora(zona, W), ini = Math.ceil((A + 0.001) / paso) * paso, horas = Array.from({ length: 48 }, (_, i) => ini + i * paso).filter((q) => q < B - 0.01 && xh(q) > izq + 14 && xh(q) < w - (q % 1 ? 30 : 20)), marcas = [...new Set([tope, tope / 2, 0, ...(piso ? [piso] : [])])]
  const futuro = dia.esperado.map((v, i) => (i >= ic - 1 ? v : null)), xc = xh(h), cx = Math.min(w - der - pill + 2, Math.max(izq + pill - 2, xc)), ve = (k: Serie) => vistas.includes(k), pvAqui = m.pv
  /** La línea del día y, en lo que cubre, el detalle, con la franja de lo que se movió. */
  const tira = (k: Serie, que: typeof linea) => { const f = conPuntos(finas[k]); return f ? que(dia[k], x, y, 0, Math.min(ic, Math.round(f.desde * 6))) + que(f.v, (i) => xh(horaFina(f, i)), y) + (hastaFina(f) * 6 < ic - 0.5 ? que(dia[k], x, y, Math.round(hastaFina(f) * 6), ic) : '') : que(dia[k], x, y, 0, ic) }
  const mueve = (k: Serie, color: string) => { const f = conPuntos(finas[k]); return f?.min && f.max ? <path className="franja" d={franja(f.min, f.max, (i) => xh(horaFina(f, i)), y)} fill={color} opacity=".3" /> : null }
  const apagones: [number, number][] = []; dia.sinLuz.forEach((s, i) => { if (s && i <= ic) { const u = apagones.at(-1); if (u && u[1] === i - 1) u[1] = i; else apagones.push([i, i]) } })
  return (
    <div ref={ref} className="gdia" style={{ height: alto }}>
      <svg ref={Z.ref} width={w} height={alto} role="slider" tabIndex={0} aria-label="Potencia de hoy por hora" aria-valuemin={0} aria-valuemax={24} aria-valuenow={+h.toFixed(1)} aria-valuetext={`${reloj(h)}: sol ${num(m.pv)} kW${m.van?.pv ? `, ${deCuantos(m.van.pv)} inversores` : ''}, casa ${num(m.casa)} kW, batería ${num(m.bateria)} kW, la calle ${num(m.calle)} kW`} onKeyDown={Z.tecla} data-tramo={`${A.toFixed(2)}-${B.toFixed(2)}`}
        style={{ touchAction: 'pan-y', cursor: acercar ? 'crosshair' : 'ew-resize', display: 'block', overflow: 'visible', borderRadius: 12 }} {...Z.raton}>
        <defs>
          <linearGradient id={id('s')} x1="0" y1={arr} x2="0" y2={cero} gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="var(--sol)" stopOpacity=".95" /><stop offset="1" stopColor="var(--sol)" stopOpacity=".28" /></linearGradient>
          <linearGradient id={id('b')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--bateria)" stopOpacity=".55" /><stop offset="1" stopColor="var(--bateria)" stopOpacity=".3" /></linearGradient>
          <Trama id={id('m')} color="var(--sol)" paso={5} grueso={1.4} /><Trama id={id('n')} color="var(--calle)" paso={7} grueso={2.4} />
          <clipPath id={id('c')}><rect x={izq} y={0} width={W} height={alto} /></clipPath>
        </defs>
        {marcas.map((v) => <g key={v}><path d={`M${izq} ${y(v)}H${w - der}`} stroke={v === 0 ? 'var(--linea)' : 'var(--rejilla)'} strokeWidth={v === 0 ? 1.5 : 1} />{acercar ? <text x={izq - 8} y={y(v) + 4} textAnchor="end" className="eje">{num(Math.abs(v), v % 1 ? 1 : 0)}</text> : v === tope && <text x={cx > w - 130 ? izq : w - der} y={y(v) - 5} textAnchor={cx > w - 130 ? 'start' : 'end'} className="eje">{num(v, 0)} kW</text>}</g>)}
        <g clipPath={`url(#${id('c')})`}>
          {[[0, SALE], [PONE, 24]].map(([a, b]) => <rect key={a} x={xh(a!)} y={arr} width={Math.max(0, xh(b!) - xh(a!))} height={H} rx="10" fill="var(--casa)" opacity=".055" />)}
          {ve('calle') && <><path d={tira('calle', area)} fill={`url(#${id('n')})`} opacity=".55" />{mueve('calle', 'var(--calle)')}<path d={tira('calle', linea)} fill="none" stroke="var(--calle)" strokeWidth="2" strokeLinejoin="round" /></>}
          {ve('pv') && <>
            {dia.esperado.some((v) => v !== null) && <path d={linea(dia.esperado.map((v, i) => (i >= ic - 1 && v !== null ? v + (dia.margen[i] ?? 0) : null)), x, y) + linea([...dia.esperado].map((v, i) => (i >= ic - 1 && v !== null ? Math.max(0, v - (dia.margen[i] ?? 0)) : null)).reverse(), (i) => x(N - 1 - i), y).replace('M', 'L') + 'Z'} fill={`url(#${id('m')})`} opacity=".6" />}
            <path d={linea(futuro, x, y)} fill="none" stroke="var(--solTrazo)" strokeWidth="2.500" strokeDasharray=".1 6.500" strokeLinecap="round" />
            <path d={tira('pv', area)} fill={`url(#${id('s')})`} />{mueve('pv', 'var(--solTrazo)')}<path d={tira('pv', linea)} fill="none" stroke="var(--solTrazo)" strokeWidth="2" strokeLinejoin="round" />
            {dia.van && <path className="van-l" d={parcial(dia.van.pv, x, y, ic)} fill="none" stroke="var(--solTrazo)" strokeWidth="2" strokeDasharray="3 4" strokeLinecap="round" />}
          </>}
          {ve('bateria') && <><path d={tira('bateria', area)} fill={`url(#${id('b')})`} />{mueve('bateria', 'var(--bateriaTrazo)')}<path d={tira('bateria', linea)} fill="none" stroke="var(--bateriaTrazo)" strokeWidth="2" strokeLinejoin="round" /></>}
          {ve('casa') && <>{mueve('casa', 'var(--casa)')}<path d={tira('casa', linea)} fill="none" stroke="var(--celda)" strokeWidth="5" strokeLinejoin="round" opacity=".6" /><path d={tira('casa', linea)} fill="none" stroke="var(--casa)" strokeWidth="2.400" strokeLinejoin="round" /></>}
          {ayer && <path d={linea(ayer, x, y)} fill="none" stroke="var(--tinta)" strokeWidth="1.500" strokeDasharray="6 4" opacity=".55" />}
          {apagones.map(([a, b]) => <path key={a} d={`M${x(a) + 3} ${cero}H${Math.max(x(a) + 4, x(b) - 1)}`} stroke="var(--fallaViva)" strokeWidth="7" strokeLinecap="round" />)}
          {estado === 'sindatos' && <><rect x={xh(corte)} y={arr} width={Math.max(0, xh(ahora) - xh(corte))} height={H} fill="none" stroke="var(--calle)" strokeWidth="1.500" strokeDasharray="4 5" rx="6" /></>}
        </g>
        {horas.map((q) => <text key={q.toFixed(3)} x={xh(q)} y={alto - 6} textAnchor="middle" className="eje">{Math.abs(q - Math.round(q)) > 0.001 ? reloj(q) : horaEje(Math.round(q))}</text>)}
        <g style={{ pointerEvents: 'none' }}>
          <path d={`M${xc} ${arr - 4}V${arr + H}`} stroke="var(--tinta)" strokeWidth="1.500" opacity={mirada === null ? 0.28 : 0.8} />
          {SERIES.filter((s) => ve(s.id) && s.id !== 'pv' && m[s.id] !== null && h <= corte + 0.1).map((s) => <circle key={s.id} cx={xc} cy={y(m[s.id]!)} r="5" fill={s.color} stroke="var(--celda)" strokeWidth="2.500" />)}
          {ve('pv') && pvAqui !== null && <g transform={`translate(${xc} ${y(pvAqui)}) scale(${mirada === null ? 1 : 1.250})`}><path d={GALLETA} fill="var(--sol)" stroke="var(--celda)" strokeWidth="2.500" className="gira" /></g>}
          <g transform={`translate(${cx} 11)`}><rect x={-pill} y="-11" width={pill * 2} height="22" rx="11" fill={mirada === null ? 'var(--celda3)' : 'var(--flotante)'} />{asas && <Asas x={pill - 7} color={mirada === null ? 'var(--tinta)' : undefined} />}<text textAnchor="middle" y="4.500" fontSize="12.500" fontWeight="600" fill={mirada === null ? 'var(--tinta)' : 'var(--sobreFlotante)'}>{reloj(h)}</text></g>
          {marco && <rect x={Math.min(xh(marco[0]), xh(marco[1]))} y={arr} width={Math.abs(xh(marco[1]) - xh(marco[0]))} height={H} rx="6" fill="var(--bateria)" opacity=".22" />}
        </g>
      </svg>
      <Ventanita v={zona} pon={ponerZona} clase="encima dia" />
    </div>
  )
}
