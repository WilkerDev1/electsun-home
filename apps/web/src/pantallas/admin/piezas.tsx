import { AvisoValidar } from './Validar'
import { useId, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { muelles } from '../../../tokens'
import { usar } from '../../contexto'
import { encendida, paginaApagada } from '../../datos/funciones.ts'
import { conQueCompara, esNuevo, huecoDe, kmTexto, llego, lunes, mesDeHoy, sinRinde, tecnicoDeItem } from '../../datos/app.ts'
import { FLOTA, vivoDe, type Item } from '../../datos/flota.ts'
import { num, reloj } from '../../datos/modelo.ts'
import { ABRE, caminoDe, CIERRA, cuando, deQuien, deTecnico, domingo, estadoVisita, fecha, horasDe, itemDe, kmHasta, llevaEsperando, mediaRinde, mesesDinero, NOMBRE_MES, perdidoHoy, porCobrar, rindeDe, sem, SEMANA_H, sumaDe, TECNICOS, tramoDe, TRAMOS, type Contrato, type Moneda, type Visita } from '../../datos/negocio.ts'
import { Trama, useIds } from '../../graficas/comun'
import { Enjambre, type Grano } from '../../graficas/Enjambre'
import { Icono } from '../../iconos'
import { useAncho, useMuelle, useVisto } from '../../movimiento'
import { Cifra, Grupo, Insignia, Llena } from '../../ui/base'
import { VistaItem } from '../tecnico'
import { Avatar, Dinero, enDias, enMoneda, espera, monedaDe, rd, Total, useNegocio, Vacio, verVisita } from './comun'
import { edadDe } from '../../edad'
import { aumento } from '../../nativo/letra.ts'

// ── El equipo en su día ──
const E_VIS = { cerrada: 'hecho', en_curso: 'curso', programada: '', cancelada: 'no' } as const
/** Un carril por técnico, de 8 a 6: sus visitas a su hora y, entre ellas, los kilómetros que le tocan. El sol marca la hora. */
export function EquipoHoy({ abrir, sel }: { abrir: (id: string) => void; sel?: string | null }) {
  const { ahora } = usar(), S = useNegocio(), [d, poner] = useState(ahora > 17.5 ? '1' : '0'), dia = +d, x = (h: number) => `${((h - ABRE) / (CIERRA - ABRE)) * 100}%`, hay = dia === 0 && ahora > ABRE && ahora < CIERRA
  return <div className="celda ad-eq"><div className="cabeza"><h2 className="subtitulo">El equipo</h2><Grupo bajo nombre="Día" v={d} poner={poner} de={[['0', 'Hoy'], ['1', 'Mañana']]} /></div>
    <div className="ad-eq-c">{!TECNICOS.length && <p className="b-nada">Sin técnicos</p>}{TECNICOS.map((t) => { const V = deTecnico(S.visitas, t.id, dia), va = V.find((v) => estadoVisita(v, ahora) === 'en_curso'), libre = V.length === 0; return <div key={t.id} className="ad-car"><span className="ad-quien"><Avatar id={t.id} t={42} activo={!!va} /><span className="crece"><b className="corta">{t.nombre}</b><small className="tinta2 corta">{t.zona}</small></span></span>
      <div className="ad-pista">{libre && <span className="etiqueta tinta2 ad-libre">Sin visitas</span>}
        {V.map((v, i) => { const e = estadoVisita(v, ahora), it = itemDe(v.sistema), a = i ? V[i - 1]! : null, km = kmHasta(S.visitas, v).km; return <span key={v.id} style={{ display: 'contents' }}>{a && v.hora - a.hora - a.dura > 0.7 && <span className={`ad-km ${dia === 0 && ahora > v.hora ? "ya" : ""}`} style={{ left: x(a.hora + a.dura), width: `calc(${x(v.hora - a.hora - a.dura + ABRE)})` }}><small>{kmTexto(km).replace('≈ ', '')}</small></span>}
          <button type="button" className={`ad-vis ${E_VIS[e]}`} aria-pressed={sel === v.id} title={`${it.nombre}, ${reloj(v.hora)}`} aria-label={`${it.nombre}, ${reloj(v.hora)}, ${v.motivo}`} style={{ left: x(v.hora), width: `calc(${x(v.dura + ABRE)} - 3px)` }} data-justa={v.dura < 1.6 || undefined} onClick={() => abrir(v.id)}>{e === 'en_curso' && <i style={{ width: `${((ahora - v.hora) / v.dura) * 100}%` }} />}<b>{it.nombre}</b><small>{e === 'cerrada' ? <Icono n="hecho" t={14} /> : v.tipo === 'Correctiva' ? <Icono n="llave" t={13} /> : null}{reloj(v.hora)}</small></button></span> })}</div></div> })}
      <div className="ad-horas" aria-hidden><span /><div>{[8, 10, 12, 14, 16, 18].map((h) => <span key={h} style={{ left: x(h) }}>{reloj(h, false)}</span>)}</div></div>
      {hay && <div className="ad-ya" aria-hidden><span /><div><i style={{ left: x(ahora) }}><Insignia de="galleta12" a="flor" t={22} fondo="var(--sol)" /></i></div></div>}</div></div>
}

// ── Dinero ──
/** Lo cobrado mes a mes; lo que falta por cobrar, a rayas encima de este mes. */
export function MesesDinero({ alto, elegida, elegir, suyo }: { alto: number; elegida: number | null; elegir: (i: number | null) => void; /** Los de un cliente. Sin decirlo, los de toda la oficina. */ suyo?: { M: ReturnType<typeof mesesDinero>; falta: number; moneda: Moneda } }) {
  const S = useNegocio(), F = useMemo(() => enMoneda(S.facturas), [S.facturas]), todos = useMemo(() => mesesDinero(F), [F]), M = suyo?.M ?? todos, [ref, { w }] = useAncho<HTMLDivElement>(330), [vis, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.espacio.lento), id = useIds(), de = suyo?.moneda ?? monedaDe(F), falta = suyo ? suyo.falta : sumaDe(porCobrar(F)), top = Math.max(1, M[11]!.cobrado + falta, ...M.map((m) => m.cobrado)), H = alto - 22, p = w / 12, a = Math.min(34, p * 0.72), y = (v: number) => (v > 0 ? Math.max(3, (v / top) * (H - 4)) : 0)
  const cual = (e: PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); elegir(Math.min(11, Math.max(0, Math.floor((e.clientX - r.left) / p)))) }
  return <div ref={vis}><div ref={ref} style={{ height: alto }}><svg width={w} height={alto} role="slider" tabIndex={0} aria-label="Cobrado por mes" aria-valuemin={0} aria-valuemax={11} aria-valuenow={elegida ?? 11} aria-valuetext={`${M[elegida ?? 11]!.mes}, ${rd(M[elegida ?? 11]!.cobrado, de)} cobrados`} style={{ display: 'block', touchAction: 'pan-y', borderRadius: 10 }} onKeyDown={(e) => { const q = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (q) { e.preventDefault(); elegir(Math.min(11, Math.max(0, (elegida ?? 11) + q))) } }} onPointerDown={cual} onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && cual(e)} onPointerLeave={() => elegir(null)}>
    <defs><Trama id={id('t')} color="var(--sol)" paso={6} grueso={2.2} /></defs>
    {M.map((m, i) => { const X = i * p + (p - a) / 2, h = y(m.cobrado) * Math.min(1.06, k), on = elegida === i || (elegida === null && i === 11), hf = y(falta) * k; return <g key={m.k}>{i === 11 && <rect x={X} y={H - h - hf - 2} width={a} height={hf} rx="6" fill={`url(#${id('t')})`} stroke="var(--sol)" strokeWidth="1.500" />}<rect x={X} y={H - h} width={a} height={h} rx={Math.min(6, h / 2)} fill={i === 11 ? 'var(--sol)' : 'var(--sobreMarino2)'} opacity={on ? 1 : 0.5} style={{ transition: 'opacity .15s' }} /><text x={X + a / 2} y={alto - 4} textAnchor="middle" className="eje" fontWeight={on ? 700 : 500}>{m.mes}</text></g> })}</svg></div></div>
}
export function CeldaDinero({ al }: { al: (t: 'cobros' | 'cotizaciones' | 'contratos') => void }) {
  const S = useNegocio(), M = useMemo(() => mesesDinero(enMoneda(S.facturas)), [S.facturas]), [i, elegir] = useState<number | null>(null), m = M[i ?? 11]!, hay = llego('facturas'), C = S.contratos.filter((c) => c.vence >= 0)
  const cobros = encendida('cobros')
  const T = ([['cobros', porCobrar(S.facturas), 'por cobrar', hay], ['cotizaciones', S.cotizaciones.filter((c) => c.estado === 'enviada'), 'cotizados', llego('cotizaciones')], ['contratos', C.map((c) => ({ total: c.cuota, moneda: c.moneda })), 'planes, al mes', llego('contratos')]] as const).filter(([k]) => !paginaApagada(k))
  return <>{cobros && <div className="celda mar ad-din"><Dinero v={hay ? m.cobrado : null} de={monedaDe(S.facturas)} className="cifra-l" /><p className="etiqueta tinta2">cobrados en {m.k === 0 ? mesDeHoy() : m.mes}</p><Llena min={70}>{(h) => <MesesDinero alto={h} elegida={i} elegir={elegir} />}</Llena></div>}
    <div className={`${T.length === 3 ? 'tres' : T.length === 2 ? 'dos' : 'bloque'} ad-din-p`}>{T.map(([k, L, t, sabe]) => <button type="button" key={k} className="celda dato" onClick={() => al(k)}><Total L={[...L]} sabe={sabe} className="cifra-s" /><span className="etiqueta tinta2">{t}</span></button>)}</div></>
}

// ── Solicitudes ──
const N_SOL = { problema: 'alerta', revision: 'pulso', mantenimiento: 'gota', expansion: 'panel', garantia: 'escudo', otro: 'ayuda' } as const
export function ListaSolicitudes({ sel, abrir, estado = 'enviada' }: { sel?: string | null; abrir: (id: string) => void; estado?: 'enviada' | 'en_proceso' | 'cerrada' }) {
  const { ahora } = usar(), S = useNegocio(), L = S.solicitudes.filter((q) => q.estado === estado).sort((a, b) => b.espera - a.espera)
  return <ul className="ad-sol">{L.map((q) => { const x = itemDe(q.sistema), h = llevaEsperando(q, ahora); return <li key={q.id}><button type="button" aria-pressed={sel === q.id} data-id={q.id} onClick={() => abrir(q.id)}><span className="fil-v"><VistaItem x={x} zoom={1.3} ancho={360} /><i><Icono n={N_SOL[q.tipo]} t={15} /></i></span><span className="crece"><b>{x.nombre}</b><small className="tinta2">{q.detalle}</small></span><span className={`pildora ${estado !== 'enviada' ? 'gris' : h >= 24 ? 'aviso' : 'gris'}`}>{estado === 'cerrada' ? 'Lista' : espera(h)}</span></button></li> })}{!L.length && !(estado === 'enviada' && S.sinDia.length) && <li><Vacio sabe={llego('solicitudes')} t="Todo atendido" /></li>}</ul>
}
/** Las que perdieron el día, con quién las soltó y por qué. Tocar una le busca hueco. Sin ninguna no sale. */
export function AvisoSinDia() {
  const c = usar(), L = useNegocio().sinDia
  return L.slice(0, 3).map((q) => <button type="button" key={q.id} className="ad-ya-va" onClick={() => verVisita(c, q.id)}><span className="crece"><b>{itemDe(q.sistema).nombre}, sin día</b><small className="tinta2">{q.nota ?? q.motivo}</small></span><Icono n="derecha" t={20} /></button>)
}
export const CeldaSolicitudes = ({ abrir }: { abrir: (id: string) => void }) => { const n = useNegocio().solicitudes.filter((q) => q.estado === 'enviada').length; return <div className="celda ad-sol-c"><div className="cabeza"><Insignia n="ayuda" de="galleta6" a="galleta9" t={36} /><h2>Solicitudes</h2><span className="cifra-s"><Cifra v={llego('solicitudes') ? n : null} dec={0} /></span></div><AvisoValidar abrir={abrir} /><AvisoSinDia /><ListaSolicitudes abrir={abrir} /></div> }

// ── Cotizaciones ──
/** Cada cotización enviada es un punto: a la derecha, las que tienen más días; el tamaño, lo que vale. */
export function CeldaCotizado({ abrir }: { abrir: (id: string) => void }) {
  const S = useNegocio(), L = S.cotizaciones.filter((c) => c.estado === 'enviada').sort((a, b) => a.vence - b.vence), sabe = llego('cotizaciones'), [sel, elegir] = useState<string | null>(null), top = Math.max(1, ...L.map((c) => c.total))
  const G = useMemo<Grano[]>(() => L.map((c) => ({ id: c.id, v: c.vence, c: c.vence <= 5 ? 'var(--sol)' : 'var(--bateria)', nombre: `${deQuien(c)}, ${rd(c.total, c.moneda)}, vence ${enDias(c.vence)}`, r: 8 + 24 * Math.sqrt(c.total / top), dentro: `${num(c.total / 1000, 0)} mil` })), [S.cotizaciones]) // eslint-disable-line
  return <div className="celda vence ad-cz"><div className="cabeza"><Insignia n="factura" de="cuadrado" a="galleta4" t={36} /><h2>Cotizaciones</h2><Total L={L} sabe={sabe} className="cifra-s" /></div><div className="hueco"><Llena min={90}>{(h) => <Enjambre crece d={G} a={0} b={30} alto={h} marcas={[{ v: 0, t: 'Hoy' }, { v: 10, t: '10 días' }, { v: 20, t: '20' }, { v: 30, t: '30' }]} nombre="Cotizaciones por el día en que vencen" sel={sel} elegir={elegir} leer={(g) => { const c = L.find((q) => q.id === g.id)!; return <>{deQuien(c)}<b>{rd(c.total, c.moneda)}</b></> }} />}</Llena></div>
    <ul className="pronto">{L.slice(0, 3).map((c) => <li key={c.id}><button type="button" onClick={() => abrir(c.id)}><b className={c.vence <= 5 ? 'ad-ojo' : ''}>{fecha(c.vence)}</b><span className="crece corta">{deQuien(c)}</span><span className="junto">{rd(c.total, c.moneda)}</span></button></li>)}</ul></div>
}

// ── Cobros ──
const T_TRAMO = ['var(--bateria)', 'var(--sol)', 'var(--fallaViva)']
/** Lo que falta por cobrar, repartido por lo vieja que es la factura. */
export function BarraTramos({ f, filtrar }: { f?: number | null; filtrar?: (i: number | null) => void }) {
  const L = enMoneda(porCobrar(useNegocio().facturas)), de = monedaDe(L), T = TRAMOS.map((t, i) => ({ ...t, v: sumaDe(L.filter((q) => tramoDe(q) === i)) })), total = sumaDe(L) || 1
  return <div className="ad-tram" role={filtrar ? 'group' : undefined} aria-label="Por antigüedad">{T.map((t, i) => t.v > 0 && <button type="button" key={t.id} disabled={!filtrar} aria-pressed={filtrar ? f === i : undefined} style={{ flexGrow: Math.max(0.16, t.v / total), ['--c' as string]: T_TRAMO[i] }} onClick={() => filtrar?.(f === i ? null : i)}><i /><b className="junto">{rd(t.v, de)}</b><small className="tinta2">{t.nombre}</small></button>)}</div>
}
export function CeldaCobros({ abrir }: { abrir: (id: string) => void }) {
  const L = porCobrar(useNegocio().facturas), V = [...L].sort((a, b) => a.emitida - b.emitida).slice(0, 4)
  return <div className="celda vence ad-cob"><div className="cabeza"><Insignia n="billete" de="pastilla" a="galleta4" t={36} /><h2>Por cobrar</h2><Total L={L} sabe={llego('facturas')} className="cifra-s" /></div><BarraTramos />{!L.length && <Vacio sabe={llego('facturas')} t="Nada por cobrar" />}<ul className="pronto">{V.map((f) => <li key={f.id}><button type="button" onClick={() => abrir(f.id)}><span className="crece corta"><span className="corta" style={{ display: 'block', fontWeight: 600 }}>{itemDe(f.sistema).nombre}</span><small className="tinta2 etiqueta">{f.concepto || f.numero}</small></span><span style={{ textAlign: 'right' }}><span className="junto" style={{ display: 'block', fontWeight: 600 }}>{rd(f.total, f.moneda)}</span><small className={`etiqueta ${tramoDe(f) === 2 ? 'ad-mal' : 'tinta2'}`}>{edadDe(f)}</small></span></button></li>)}</ul></div>
}

// ── Contratos: el año en redondo ──
/** Un año alrededor del centro. Cada rayo es un contrato, en el mes en que vence y tan largo como su cuota. Los de este mes, en sol. */
export function AnilloContratos({ t, sel, elegir }: { t: number; sel?: string | null; elegir?: (id: string) => void }) {
  const S = useNegocio(), [vis, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.espacio.lento), [sobre, pasar] = useState<string | null>(null), C = S.contratos, sabe = llego('contratos'), top = Math.max(1, ...C.map((c) => c.cuota || 0)), ang = (d: number) => (d / 365) * Math.PI * 2 - Math.PI / 2, R0 = 60, id = useId()
  // Los que caen juntos se abren lo justo para que se vean los dos rayos.
  const A = useMemo(() => { const L = [...C].sort((a, b) => a.vence - b.vence).map((c) => ({ c, a: Math.min(364, Math.max(-9, c.vence)) })); for (let n = 0; n < 40; n++) for (let i = 1; i < L.length; i++) { const e = 7.4 - (L[i]!.a - L[i - 1]!.a); if (e > 0) { L[i]!.a += e / 2; L[i - 1]!.a -= e / 2 } } return L }, [C])
  const ve = C.find((c) => c.sistema === (sobre ?? sel)), pt = (r: number, a: number) => `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`
  return <div ref={vis} className="ad-ani" style={{ width: t, height: t }}><svg viewBox="-132 -132 264 264" width={t} height={t} role="group" aria-labelledby={id}><title id={id}>Contratos por el mes en que vencen</title>
    <path d={`M${pt(R0 - 6, ang(0))}A${R0 - 6} ${R0 - 6} 0 0 1 ${pt(R0 - 6, ang(30))}`} fill="none" stroke="var(--sol)" strokeWidth="5" strokeLinecap="round" />
    {Array.from({ length: 12 }, (_, i) => { const a = ang((i / 12) * 365 + 4); return <text key={i} x={Math.cos(a) * 121} y={Math.sin(a) * 121 + 4} textAnchor="middle" className="eje" fontWeight={i === 0 ? 700 : 500}>{NOMBRE_MES((12 - i) % 12)}</text> })}
    {A.map(({ c, a }) => { const r = R0 + (12 + 36 * (Number.isFinite(c.cuota) ? Math.sqrt(c.cuota / top) : 0.5)) * Math.min(1.08, k), on = ve?.sistema === c.sistema, q = ang(a); return <g key={c.sistema} role={elegir ? 'button' : undefined} tabIndex={-1} aria-label={`${itemDe(c.sistema).nombre}, vence ${enDias(c.vence)}`} style={{ cursor: elegir ? 'pointer' : undefined }} onClick={() => elegir?.(c.sistema)} onPointerEnter={() => pasar(c.sistema)} onPointerLeave={() => pasar(null)}><path d={`M${pt(R0, q)}L${pt(R0 + 50, q)}`} stroke="transparent" strokeWidth="13" /><path d={`M${pt(R0 + 2, q)}L${pt(r, q)}`} stroke={c.vence < 0 ? 'var(--fallaViva)' : c.vence <= 30 ? 'var(--sol)' : 'var(--casa)'} strokeWidth={on ? 8.5 : 5.5} strokeLinecap="round" opacity={ve && !on ? 0.35 : c.vence <= 30 ? 1 : 0.62} style={{ transition: 'opacity .15s, stroke-width .15s' }} /></g> })}</svg>
    <span className="centro ad-ani-c">{ve ? <span><b className="subtitulo">{itemDe(ve.sistema).nombre}</b><small className="tinta2">{Number.isFinite(ve.cuota) && <>{rd(ve.cuota, ve.moneda)}<br /></>}{ve.vence < 0 ? 'venció ' : ''}{enDias(ve.vence)}</small></span> : <span><b className="cifra-m">{sabe ? C.length : '—'}</b><small className="tinta2">{sabe && C.length === 1 ? 'plan' : 'planes'}</small></span>}</span></div>
}
export function CeldaContratos({ abrir }: { abrir: (id: string) => void }) {
  const S = useNegocio(), P = S.contratos.filter((c) => c.vence <= 30).sort((a, b) => a.vence - b.vence), [ref, { w }] = useAncho<HTMLDivElement>(300)
  return <div className="celda vence ad-con"><div className="cabeza"><Insignia n="documento" de="cuadrado" a="galleta4" t={36} /><h2>Contratos</h2></div><div className="hueco" ref={ref}><Llena min={120}>{(h) => <div className="ad-con-m"><AnilloContratos t={Math.min(h, w)} elegir={abrir} /></div>}</Llena></div><ul className="pronto">{P.map((c) => <li key={c.sistema}><FilaContrato c={c} al={() => abrir(c.sistema)} /></li>)}</ul></div>
}
const FilaContrato = ({ c, al }: { c: Contrato; al: () => void }) => <button type="button" onClick={al}><b className={c.vence < 0 ? 'ad-mal' : 'ad-ojo'}>{fecha(c.vence)}</b><span className="crece corta">{itemDe(c.sistema).nombre}</span><span className="tinta2 etiqueta">{c.vence < 0 ? 'vencido' : enDias(c.vence)}</span></button>

// ── Rendimiento ──
const tono = (v: number) => Math.min(1, Math.max(0, (v - 0.68) / 0.3))
/** Al tocarlo dice con qué se compara el rendimiento: así un 110 % no parece un error. */
export function ConQue({ className, children }: { className: string; children: ReactNode }) {
  const { avisar } = usar(), t = conQueCompara(); return t ? <button type="button" className={`${className} ad-que`} title={t} onClick={() => avisar(t)}>{children}</button> : <span className={className}>{children}</span>
}
export type OrdenRinde = 'peor' | 'nombre' | 'tecnico'
/** Sistemas contra días. Cuanto más sol le falta a la celda, menos rindió. A rayas, no hubo lecturas; hueca, llegó una parte del día; un punto, aún no estaba conectado. */
export function MatrizRinde({ alto, sel, elegir, orden = 'peor', nombres, solo, sin }: { alto: number; sel?: string | null; elegir: (id: string) => void; orden?: OrdenRinde; nombres?: boolean; /** Cuántos sistemas; sin esto, todos. */ solo?: number; /** Los que no se pintan. */ sin?: Set<string> }) {
  const { ahora } = usar(), [ref, { w }] = useAncho<HTMLDivElement>(700), id = useIds(), [q, poner] = useState<[number, number] | null>(null)
  const R = useMemo(() => { const L = FLOTA.filter((x) => !sin?.has(x.id)).map((x) => { const r = rindeDe(x, ahora); return { x, r, m: mediaRinde(r) ?? 9 } }), faltan = L.some((f) => f.r.slice(0, 14).some((v) => Number.isNaN(v)))
    // Hasta que estén todos, el orden es el de la semana, que ya vino con la lista: así las filas no saltan con cada respuesta.
    if (faltan) for (const f of L) f.m = vivoDe(f.x, ahora).rinde ?? 9
    return orden === 'nombre' ? L.sort((a, b) => a.x.nombre.localeCompare(b.x.nombre, 'es')) : orden === 'tecnico' ? L.sort((a, b) => TECNICOS.findIndex((t) => t.id === tecnicoDeItem(a.x)) - TECNICOS.findIndex((t) => t.id === tecnicoDeItem(b.x)) || a.m - b.m) : L.sort((a, b) => a.m - b.m).slice(0, solo) }, [ahora, orden, solo, sin])
  const gr = aumento(12.5, 1.2), izq = nombres || solo || w > 520 ? (w > 400 ? 142 : 132) * (1 + (gr - 1) * .6) : 96, pc = 6.7 * gr, der = 46 * gr, fino = w < 420, ch = (alto - 24) / R.length, cw = (w - izq - der) / 15, todo = ch >= 17, cab = Math.max(1, Math.ceil(15 / ch))
  const cual = (e: PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - izq) / cw), j = Math.floor((e.clientY - r.top) / ch); poner(j >= 0 && j < R.length && e.clientX - r.left < w ? [j, Math.min(14, Math.max(-1, i))] : null) }
  // Con el dedo, el primer toque en una celda la lee y el segundo abre el sistema; de lado se recorre la fila. El nombre lo abre a la primera, como el ratón.
  const abre = useRef(true), toca = (e: PointerEvent<SVGSVGElement>) => { e.currentTarget.dataset.dedo = ''; const r = e.currentTarget.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - izq) / cw), j = Math.floor((e.clientY - r.top) / ch); abre.current = e.pointerType === 'mouse' || i < 0 || i > 14 || (q?.[0] === j && q[1] === i); cual(e) }
  // Sin sitio para todos los nombres, salen los que hay que mirar y el que se señala; nunca uno encima de otro.
  const ve = new Set<number>(); if (todo) R.forEach((_, i) => ve.add(i)); else { const pide = [q?.[0] ?? -1, R.findIndex((f) => f.x.id === sel), ...R.map((f, i) => (f.m < 0.93 ? i : -1)), 0]; for (const i of pide) if (i >= 0 && ![...ve].some((k) => Math.abs(k - i) < cab)) ve.add(i) }
  const lee = q && q[1] >= 0 ? R[q[0]]!.r[q[1]] : undefined, dice = (x: Item, i: number, v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? sinRinde(x, i, v) : `${num(v * 100, 0)} %`)
  return <div ref={ref} style={{ height: alto, position: 'relative' }}><svg width={w} height={alto} className="gs" role="listbox" tabIndex={0} aria-label="Rendimiento por sistema y día" aria-activedescendant={sel ? `rin-${sel}` : undefined} onPointerDown={toca} onPointerMove={cual} onPointerLeave={(e) => { if (e.pointerType === 'mouse') poner(null) }} onBlur={(e) => { delete e.currentTarget.dataset.dedo; poner(null) }} onClick={() => q && abre.current && elegir(R[q[0]]!.x.id)} onKeyDown={(e) => { delete e.currentTarget.dataset.dedo; const p = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (p) { e.preventDefault(); elegir(R[Math.min(R.length - 1, Math.max(0, R.findIndex((f) => f.x.id === sel) + p))]!.x.id) } }}>
    <defs><Trama id={id('n')} color="var(--calle)" paso={5} grueso={1.4} /></defs>
    {R.map((f, j) => { const on = f.x.id === sel, so = q?.[0] === j; return <g key={f.x.id} role="option" id={`rin-${f.x.id}`} aria-selected={on} aria-label={`${f.x.nombre}: ${f.m > 8 ? (esNuevo(f.x) ? 'conectado hace poco' : 'sin lecturas') : `${num(f.m * 100, 0)} % en 7 días`}`}>{(on || so) && ve.has(j) && [[-4, izq], [w - der + 2, der + 2]].map(([a, b]) => <rect key={a} x={a} y={j * ch} width={b} height={ch} rx={Math.min(6, ch / 2)} fill={on ? 'var(--bateriaCaja)' : 'color-mix(in srgb, currentColor 7%, transparent)'} />)}
      {ve.has(j) && <text x={4} y={j * ch + ch / 2 + 4.2} className="ad-rn" fontWeight={on || so ? 700 : 500}>{f.x.nombre.length * pc > izq - 6 ? `${f.x.nombre.slice(0, Math.floor((izq - 6) / pc) - 1).trim()}…` : f.x.nombre}</text>}
      {f.r.map((v, i) => { const h = v === null ? huecoDe(f.x, i) : null, so1 = so && q[1] === i ? 'var(--tinta)' : 'none'; if (h === 'antes') return <g key={i}><rect x={izq + i * cw + 0.75} y={j * ch + 0.75} width={cw - 1.5} height={Math.max(2, ch - 1.5)} rx={Math.min(5, ch / 3)} fill="none" stroke={so1} strokeWidth="2" /><circle cx={izq + (i + 0.5) * cw} cy={(j + 0.5) * ch} r="1.6" fill="currentColor" opacity=".28" /></g>; if (h === 'medias') return <rect key={i} x={izq + i * cw + 1.75} y={j * ch + 1.75} width={cw - 3.5} height={Math.max(2, ch - 3.5)} rx={Math.min(4, ch / 3)} fill="color-mix(in srgb, var(--sol) 14%, transparent)" stroke={so1 === 'none' ? 'var(--sol)' : so1} strokeWidth="2" />; return <rect key={i} x={izq + i * cw + 0.75} y={j * ch + 0.75} width={cw - 1.5} height={Math.max(2, ch - 1.5)} rx={Math.min(5, ch / 3)} fill={v === null ? `url(#${id('n')})` : Number.isNaN(v) ? 'var(--celda2)' : 'var(--sol)'} opacity={v === null ? 0.7 : Number.isNaN(v) ? 1 : 0.1 + 0.9 * Math.pow(tono(v), 1.5)} stroke={so1} strokeWidth="2" /> })}{on && <rect x={izq - 0.5} y={j * ch - 0.5} width={cw * 15 + 1} height={ch + 1} rx={Math.min(6, ch / 2.5)} fill="none" stroke="var(--tinta)" strokeWidth="2" />}
      {ve.has(j) && <text x={w - 2} y={j * ch + ch / 2 + 4.2} textAnchor="end" className={f.m > 8 && esNuevo(f.x) ? 'ad-rn' : 'ad-rv'}>{f.m > 8 ? (esNuevo(f.x) ? 'Nuevo' : '—') : `${num(f.m * 100, 0)} %`}</text>}</g> })}
    {(fino ? [0, 7, 14] : [0, 3, 6, 9, 12, 14]).map((i) => <text key={i} x={izq + i * cw + cw / 2 + (fino && i === 14 ? 6 : 0)} y={alto - 5} textAnchor={fino && i === 14 ? 'end' : 'middle'} className="eje" fontWeight={i === 14 ? 700 : 500}>{i === 14 ? 'Hoy' : fecha(i - 14)}</text>)}<text x={w - 2} y={alto - 5} textAnchor="end" className="eje" fontWeight="600">7 días</text></svg>
    {q && q[1] >= 0 && (() => { const d = q[1] === 14 ? 'Hoy' : fecha(q[1] - 14), t = dice(R[q[0]]!.x, q[1], lee), m = (d.length + t.length) * 3.9 + 18; return <span className="globo" style={{ left: Math.min(w - m, Math.max(m, izq + (q[1] + 0.5) * cw)), top: Math.max(26, q[0] * ch - 6) }}>{d}<b>{t}</b></span> })()}</div>
}
export function CeldaRinde({ sel, elegir }: { sel?: string | null; elegir: (id: string) => void }) {
  const { ahora } = usar(), P = useMemo(() => FLOTA.reduce((a, x) => a + perdidoHoy(x, ahora), 0), [ahora])
  return <div className="celda ad-rin"><div className="cabeza"><Insignia n="grafica" de="galleta9" a="flor" t={36} fondo="var(--sol)" tinta="#2B1700" /><h2>Rendimiento, 14 días</h2><ConQue className="fila etiqueta tinta2 ad-esc">70 %<i />100 %</ConQue>{P > 0.5 && <span className="pildora aviso">≈ {num(P, 0)} kWh que faltaron hoy</span>}</div><Llena min={200}>{(h) => <MatrizRinde alto={h} sel={sel} elegir={elegir} />}</Llena></div>
}

// ── Carga ──
/** Horas de la semana: visitas en firme y carretera estimada a rayas, contra las 44 que hay. */
export function BarraCarga({ id, s = 0, ancha }: { id: string; s?: number; ancha?: boolean }) {
  const S = useNegocio(), a = horasDe(S.visitas, id, s), b = caminoDe(S.visitas, id, s) || 0, f = (v: number) => `${Math.min(100, (v / SEMANA_H) * 100)}%`, lleno = a + b > SEMANA_H * 0.85
  return <div className={`ad-carga ${ancha ? 'ancha' : ''}`} role="img" aria-label={`${num(a, 0)} horas de visitas y unas ${num(b, 0)} de carretera, de ${SEMANA_H}`}><i style={{ width: f(a), background: lleno ? 'var(--sol)' : 'var(--casa)' }} /><i className="cam" style={{ width: f(b), ['--c' as string]: lleno ? 'var(--solTrazo)' : 'var(--casa)' }} /></div>
}
export function CeldaCargaEquipo({ abrir }: { abrir: (id: string) => void }) {
  const S = useNegocio(), [s, poner] = useState<'0' | '1'>('0')
  return <div className="celda ad-cel-carga"><div className="cabeza"><Insignia n="personas" de="galleta6" a="flor" t={36} /><h2>Carga</h2><Grupo bajo nombre="Semana" v={s} poner={poner} de={[['0', 'Esta'], ['1', 'La que viene']]} /></div><ul>{TECNICOS.map((t) => { const h = horasDe(S.visitas, t.id, +s) + (caminoDe(S.visitas, t.id, +s) || 0); return <li key={t.id}><button type="button" onClick={() => abrir(t.id)}><Avatar id={t.id} t={38} /><span className="crece"><span className="fila entre"><b>{t.nombre}</b><span className="etiqueta tinta2 junto">≈ {num(h, 0)} de {SEMANA_H} h</span></span><BarraCarga id={t.id} s={+s} /></span></button></li> })}</ul></div>
}
export const DIAS_SEMANA = (s: number) => [0, 1, 2, 3, 4, 5].map((d) => d + lunes() + s * 7)
export const proximosDias = (n = 7) => { const r: number[] = []; for (let d = 0; r.length < n; d++) if (!domingo(d)) r.push(d); return r }
export { cuando, sem, type Visita }
