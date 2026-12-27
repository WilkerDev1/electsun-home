import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as PE, type ReactNode } from 'react'
import { num } from '../datos/modelo.ts'
import { ConVida, Corriente, useVida } from '../escena/Corriente'
import { Icono } from '../iconos'
import { FotoEstudio } from '../pantallas/estudio'
import { tubo } from '../diagrama/plano'
import { useLienzo, type Margen } from '../diagrama/useLienzo'
import type { Id, Instalacion } from './motor.ts'
import type { Esquema, Grupo } from './grupos.ts'
import { cabe, FILAS, llevaSimbolo, ordena, PASO, type Disposicion, type Forma, type Orden, type Tarjeta } from './orden.ts'
import type { Cifra, Fila, Lente, Parte, Pintura } from './pintura.ts'
import { CON_FOTO, letraPara, monta, type Geos, type Tendido } from './montaje.ts'
import { Cables, COLOR, Corrientes, Equipo, Rotulos, type Marca } from './Montaje'
import { Simbolo, SimboloPanel } from './simbolos'
import { colorDe } from './useInstalacion'

/** Una cifra con su unidad. «≈» si hubo que suponer algo; «de» si es lo que aguanta y no lo que pasa. */
export const Valor = ({ c }: { c: Cifra }) => (c.texto !== undefined ? <b className={`dj-tx ${c.mal ? 'mal' : ''} ${c.texto.length > 9 ? 'larga' : ''}`}>{c.texto}</b> : <b className={`dj-v ${c.v === null ? 'sin-v' : ''} ${Math.abs(c.v ?? 0) >= 10000 ? 'larga' : ''} ${c.tope ? 'tope' : ''} ${c.mal ? 'mal' : ''}`}>{c.v === null ? '—' : <>{c.aprox && <i>≈</i>}{c.tope && <i>de</i>}{num(c.v, c.dec)}<small>{c.u}</small>{c.van && <small className="van">{c.van}</small>}</>}</b>)
/** Qué foto lleva cada tarjeta: la del equipo puesto, o la de su clase. La casa la pone quien la conoce. */
export interface Foto { pieza?: string; estado?: string; pantalla?: boolean; luz?: 'bien' | 'aviso' | 'falla' | null; carga?: number | null; /** Una imagen propia, como la casa. */ propia?: (alto: number, ancho: number, entera?: boolean) => ReactNode; /** Cuánta luz les da a los paneles. */ brillo?: number; /** Aún no se sabe qué equipo es. */ vacia?: boolean }
/** Reducido a lo alto, hacer sitio a los rótulos también lo hace más alto: hasta aquí compensa. */
const LETRA_ALTO = 1.2
/** El inversor, según la pantalla: 160 px como mucho a 900 de alto, 200 a 1080 y 220 de ahí en adelante. */
const TECHO = (alto: number) => Math.min(0.92, alto * 0.0014)
export interface Mando { encaja: () => void; acerca: (f: number) => void; centra: (id: Id) => void }
interface Editar { /** Se soltó una tarjeta donde cabe: dónde quedan todas. */ mover: (d: Disposicion) => void; deshacer: () => void; rehacer: () => void }
interface Props {
  inst: Instalacion; forma: Forma; disp: Disposicion; pintura: Pintura; foto: (g: Grupo) => Foto; modo: 'real' | 'plano'; nombre: string
  sel: Id | null; elegir: (id: Id | null) => void; margen: Margen; editar?: Editar; mando?: (m: Mando) => void
  /** Sin tocar ni mover: la vista pequeña de la página. */ mini?: boolean; quieto?: boolean
  /** Enseña a trazos lo que falta por anotar. */ falta?: boolean
  /** El paso que se está mirando: se marca en su pieza, sin tapar nada. */ mira?: { en: Id; rot: string; peligro?: boolean } | null; /** Se busca un cable: las piezas se apartan y los cables se ofrecen. */ pide?: boolean
  /** Solo para el montaje: las bornas de cada foto, lo que se está leyendo y los pasos, cada uno en su sitio. */ geos?: Geos; lente?: Lente; marcas?: Marca[]; /** Es una parte de la planta, no la planta. */ dentro?: boolean; /** Lo más que crece con todo a la vista. */ tope?: number; children?: ReactNode
}
export function Dibujo({ inst, forma, disp, pintura, foto, modo, nombre, sel, elegir, margen, editar, mando, mini, quieto: fijo, falta, mira, pide, geos, lente = 'kw', marcas, dentro, tope, children }: Props) {
  const color = useMemo(() => colorDe(inst), [inst])
  // Lo que mide un píxel de rótulo con todo a la vista: con poco ancho, el montaje se encoge y sus rótulos no.
  const grande = forma === 'montaje', [letra, ponerLetra] = useState(1), pon = (d: Disposicion, e?: Esquema): Orden => (grande ? monta(inst, d, geos!, letra, e) : ordena(inst, forma, d, e))
  const base = useMemo(() => pon(disp), [inst, forma, disp, geos, letra]), // eslint-disable-line
    [lleva, llevar] = useState<{ id: Id; x: number; y: number; px: number; py: number; mal: boolean } | null>(null), agarre = useRef<{ id: Id; x: number; y: number; ox: number; oy: number; k: number; o: Orden } | null>(null)
  const todas = (o: Orden): Record<Id, [number, number]> => Object.fromEntries(o.tarjetas.filter((t) => !t.g.union).map((t) => [t.g.id, [t.x / PASO, t.y / PASO]]))
  // Mientras se lleva una tarjeta, los cables ya van a donde caería.
  const o = useMemo(() => (lleva ? pon({ ...todas(base), [lleva.id]: [lleva.x / PASO, lleva.y / PASO] }, base.e) : base), [base, lleva?.id, lleva?.x, lleva?.y]) // eslint-disable-line
  const L = useLienzo(base.w, base.h, margen, [1.55, 2.7], grande ? 0 : editar ? 0.84 : 1, tope), [vis, viva] = useVida<HTMLDivElement>(), [voz, decir] = useState('')
  const zona = (id: Id) => { const t = o.tarjetas.find((q) => q.g.id === id); if (t) return t; const h = o.trazos.find((q) => q.h.id === id), c = h?.simbolo ?? h?.pts[Math.floor(h.pts.length / 2)]; return c ? { x: c[0] - 60, y: c[1] - 60, w: 120, h: 120 } : null }
  useEffect(() => { mando?.({ encaja: () => L.encaja(), acerca: (f) => L.acerca(f), centra: (id) => { const z = zona(id); if (z) L.centra({ x: z.x - 30, y: z.y - 30, w: z.w + 60, h: z.h + 60 }, 1) } }) }, [o]) // eslint-disable-line

  /** Con menos sitio el dibujo se encoge y sus rótulos no: se le hace más hueco a la letra hasta que las dos cuentas cuadran. */
  useEffect(() => { const c = L.caja.current; if (!grande || !c) return; let antes = ''; const pasos = (v: number) => Math.ceil(v * 20 - 0.6) / 20, m = () => { const aw = Math.max(200, c.clientWidth - margen.l - margen.r), ah = Math.max(160, c.clientHeight - margen.t - margen.b), k = `${Math.round(aw / 12)}|${Math.round(ah / 12)}`; if (k === antes) return; antes = k; ponerLetra(letraPara(inst, disp, geos!, aw, ah, base.e)) }; m(); const q = new ResizeObserver(m); q.observe(c); return () => q.disconnect() }, [grande, inst, disp, geos, margen.t, margen.b]) // eslint-disable-line
  // ── Mover ──
  const suelta = (id: Id, x: number, y: number) => { if (!editar) return; const D = todas(base); if (D[id]![0] === x / PASO && D[id]![1] === y / PASO) return; editar.mover({ ...D, [id]: [x / PASO, y / PASO] }) }
  const baja = (e: PE<HTMLElement>, t: Tarjeta) => { if (!editar || e.button) return; e.stopPropagation(); const k = L.mundo.current!.getBoundingClientRect().width / base.w; agarre.current = { id: t.g.id, x: e.clientX, y: e.clientY, ox: t.x, oy: t.y, k, o: base }; e.currentTarget.setPointerCapture(e.pointerId) }
  const mueve = (e: PE<HTMLElement>) => {
    const a = agarre.current; if (!a) return; e.stopPropagation(); const dx = (e.clientX - a.x) / a.k, dy = (e.clientY - a.y) / a.k; if (!lleva && Math.hypot(dx, dy) < 5) return
    const px = a.ox + dx, py = a.oy + dy, x = Math.round(px / PASO) * PASO, y = Math.round(py / PASO) * PASO, bien = cabe(a.o, a.id, x, y); llevar((q) => ({ id: a.id, px, py, x: bien ? x : q?.x ?? a.ox, y: bien ? y : q?.y ?? a.oy, mal: !bien }))
  }
  const sube = (e: PE<HTMLElement>) => { const a = agarre.current; if (!a) return; e.stopPropagation(); agarre.current = null; if (lleva) { arrastro.current = performance.now(); suelta(lleva.id, lleva.x, lleva.y); llevar(null) } }
  /** Soltar una tarjeta no es tocarla. */
  const arrastro = useRef(0), toca = (id: Id | null) => { if (performance.now() - arrastro.current > 350) elegir(id) }
  const cancela = () => { agarre.current = null; llevar(null) }
  const tecla = (e: KeyboardEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id, d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (editar && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? editar.rehacer() : editar.deshacer() }
    if (editar && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); return editar.rehacer() }
    if (e.key === 'Escape' && lleva) { e.stopPropagation(); return cancela() }
    if (e.key === '+' || e.key === '=') return L.acerca(1.35); if (e.key === '-') return L.acerca(1 / 1.35); if (e.key === '0') return L.encaja()
    if (!d) return; e.preventDefault(); const t = id && base.tarjetas.find((q) => q.g.id === id)
    if (editar && t) { // Si delante hay otra tarjeta, salta al otro lado.
      for (let n = 1; n < 60; n++) { const x = t.x + d[0]! * PASO * n, y = t.y + d[1]! * PASO * n; if (cabe(base, t.g.id, x, y)) { suelta(t.g.id, x, y); decir(''); return } } decir('No cabe más allá'); return
    }
    const yo = (e.target as HTMLElement).closest<HTMLElement>('[data-id]'); if (!yo) return L.desplaza(-d[0]! * 80, -d[1]! * 80)
    const a = yo.getBoundingClientRect(), p = { x: a.x + a.width / 2, y: a.y + a.height / 2 }; let mejor: HTMLElement | null = null, md = 1e9
    for (const q of L.mundo.current!.querySelectorAll<HTMLElement>('button[data-id]')) { if (q === yo) continue; const r = q.getBoundingClientRect(), x = r.x + r.width / 2 - p.x, y = r.y + r.height / 2 - p.y, av = x * d[0]! + y * d[1]!, lat = Math.abs(x * d[1]!) + Math.abs(y * d[0]!); if (av > 8 && av + lat * 2.2 < md) { md = av + lat * 2.2; mejor = q } }
    mejor?.focus({ preventScroll: true })
  }
  const plano = modo === 'plano', deMira = mira?.en ?? null, mover = { onPointerMove: mueve, onPointerUp: sube, onPointerCancel: cancela, 'data-agarra': '' }, calla = grande && Object.values(pintura.h).some((q) => q.calla), holgura = grande && L.escala && L.caja.current ? Math.max(0, Math.floor((L.caja.current.clientWidth - margen.l - margen.r) / L.escala - base.w) / 2) : 0, crece = Math.min(1.16, Math.max(1, L.escala ** 0.45))
  return <ConVida value={viva && !fijo && !editar}><div ref={(n) => { L.caja.current = n; vis.current = n }} className={`dg dj ${grande ? 'dm' : ''} ${mini ? 'mini' : ''}`} data-nivel={grande ? L.nivel : undefined} data-modo={modo} data-dentro={!!dentro} data-editar={!!editar} data-pide={!!pide} data-forma={forma} tabIndex={mini ? -1 : 0} role="application" aria-label={`${plano ? 'Plano' : 'Montaje'} de ${nombre}. ${editar ? 'Flechas para mover la pieza elegida.' : 'Flechas para moverse, más y menos para acercar.'}`} onKeyDown={tecla} onClick={(e) => { if (!(e.target as Element).closest('button, [role=button], .dg-ui')) elegir(null) }}>
    {grande ? <div ref={L.mundo} className={`dg-mundo ${calla ? 'gris' : ''}`} style={{ width: base.w, height: base.h, ['--crece' as string]: crece, ['--panel' as string]: `url(${new URL(`${import.meta.env.BASE_URL}escenas/equipos/panel-bifacial/480/frontal.webp`, location.href)})` }} inert={mini}>
      <svg className="dj-cables" viewBox={`0 0 ${base.w} ${base.h}`} fill="none" strokeLinecap="round" strokeLinejoin="round"><Cables o={o as Tendido} pintura={pintura} sel={sel} elegir={toca} falta={!!falta} nombre={(h) => `Cable de ${nombreCorto(o, h.de)} a ${nombreCorto(o, h.a)}`} /></svg>
      {!lleva && <Corrientes o={o as Tendido} pintura={pintura} falta={!!falta} />}
      {o.tarjetas.map((t) => { const p = pintura.t[t.g.id]!, f = foto(t.g), aire = lleva?.id === t.g.id ? lleva : null; return t.g.union ? <i key={t.g.id} className="dj-u" style={{ left: t.x + t.w / 2, top: t.y + t.h / 2 }} /> : t.m!.que === 'carta' ? <Pieza key={t.g.id} color={color} k={letra} t={t} p={p} f={t.g.clase === 'carga' ? {} : f} plano={t.g.clase === 'carga'} on={sel === t.g.id} falta={!!falta} mira={null} mirada={null} sel={sel} elegir={toca} editar={!!editar} aire={aire} baja={baja} mueve={mueve} sube={sube} cancela={cancela} /> : <Equipo key={t.g.id} t={t} p={p} partes={['panel', 'inversor'].includes(t.g.clase) ? pintura.t['inversor']?.partes : undefined} f={f} on={sel === t.g.id} sel={sel} falta={!!falta} elegir={toca} editar={!!editar} aire={aire} nivel={L.nivel} dice={dice(t, p, !!falta)} manos={editar ? { ...mover, onPointerDown: (e: PE<HTMLElement>) => baja(e, t) } : {}} /> })}
      {!pide && <Rotulos color={color} o={o as Tendido} pintura={pintura} lente={lente} z={L.z * crece} letra={letra} nivel={L.nivel} marcas={editar ? undefined : marcas} sel={sel} elegir={toca} falta={!!falta} quietos={!!lleva} holgura={holgura} />}
      {lleva && (() => { const t = o.tarjetas.find((q) => q.g.id === lleva.id)!; return <i className={`dj-hueco ${lleva.mal ? 'mal' : ''}`} style={{ left: t.x, top: t.y, width: t.w, height: t.h }} /> })()}
    </div> : <div ref={L.mundo} className="dg-mundo" style={{ width: base.w, height: base.h }} inert={mini}>
      <svg className="dj-cables" viewBox={`0 0 ${base.w} ${base.h}`} fill="none" strokeLinecap="round" strokeLinejoin="round">
        {o.trazos.map(({ h, pts }) => { const v = pintura.h[h.id]!, d = tubo(pts, plano ? 3 : 10), on = sel === h.id || deMira === h.id, dato = v.color === 'nada', hay = Math.abs(v.kw ?? 0) > 0.04; return <g key={h.id} role="button" tabIndex={-1} data-hilo={h.id} aria-label={`Cable de ${nombreCorto(o, h.de)} a ${nombreCorto(o, h.a)}`} className={`dj-h ${dato ? 'dato' : ''} ${on ? 'on' : ''} ${v.mal ? 'mal' : ''}`} onClick={(e) => { e.stopPropagation(); elegir(h.id) }}>
          <path d={d} stroke="transparent" strokeWidth="30" />{on && <path d={d} className="dj-luz" strokeWidth="14" />}
          {plano ? <path d={d} stroke="currentColor" strokeWidth={dato ? 1.3 : 2} strokeDasharray={dato || (falta && v.falta) ? '5 4' : undefined} /> : <><path d={d} className="dj-funda" strokeWidth={dato ? 3 : falta && v.falta ? 5 : 7} strokeDasharray={falta && v.falta ? '9 9' : undefined} /><path d={d} stroke={v.cortado || v.calla ? '#EA4C3A' : dato ? (v.noEsta ? '#8A96AA' : COLOR.nada) : v.abierto ? COLOR.calle : hay ? COLOR[v.color] : '#66738A'} strokeWidth={dato ? 1.3 : 2.8} strokeDasharray={v.cortado ? '1.500 8' : v.calla ? '2 6' : dato ? '5 4' : falta && v.falta ? '9 9' : undefined} /></>}</g> })}
      </svg>
      {!plano && !lleva && o.trazos.map(({ h, pts }) => { const v = pintura.h[h.id]!; return !v.cortado && !v.abierto && v.color !== 'nada' && !(falta && v.falta) && <Corriente key={h.id} d={tubo(pts, 10)} kw={v.kw} color={COLOR[v.color]} alReves={v.alReves} ancho={base.w} alto={base.h} r={2.6} cada={42} /> })}
      {o.trazos.map((q) => { const { h } = q, v = pintura.h[h.id]!, simbolo = v.abierto ? abre(o, q) : llevaSimbolo(h) ? q.simbolo : null; if (!simbolo) return null; const on = sel === h.id, paso = deMira === h.id; return <button type="button" key={h.id} data-id={h.id} className={`dj-s ${on ? 'on' : ''} ${v.abierto && !paso ? 'abre' : v.mal || paso ? 'mal' : (v.uso ?? 0) > 0.8 ? 'aviso' : ''} ${falta && v.falta ? 'falta' : v.duda ? 'duda' : ''}`} style={{ left: simbolo[0], top: simbolo[1] }} aria-label={`${v.abierto ? 'Desconectado, con tensión y sin corriente, ' : v.cuantas > 1 ? `${v.cuantas} protecciones` : 'Protección'} entre ${nombreCorto(o, h.de)} y ${nombreCorto(o, h.a)}${v.uso !== null ? `, ${num(v.uso * 100, 0)} %` : ''}${falta && v.falta ? ', falta anotar' : ''}`} aria-pressed={on} onClick={() => elegir(h.id)}>{paso ? <b>{mira!.rot}</b> : v.abierto ? <Icono n="suelto" t={22} /> : <Simbolo clase={v.clase!} t={18} />}</button> })}
      {o.tarjetas.map((t) => (t.g.union ? <i key={t.g.id} className="dj-u" style={{ left: t.x + t.w / 2, top: t.y + t.h / 2 }} /> : <Pieza key={t.g.id} color={color} t={t} prop={geos?.(t.g)?.prop} partes={t.g.clase === 'panel' ? pintura.t['inversor']?.partes : undefined} p={pintura.t[t.g.id]!} f={foto(t.g)} plano={plano} on={sel === t.g.id} falta={!!falta} mira={deMira === t.g.id || (t.g.clase === 'panel' && !!deMira && t.g.piezas.some((q) => q.id === deMira)) ? mira! : null} mirada={deMira} sel={sel} elegir={toca} editar={!!editar} aire={lleva?.id === t.g.id ? lleva : null} baja={baja} mueve={mueve} sube={sube} cancela={cancela} />))}
      {lleva && (() => { const t = o.tarjetas.find((q) => q.g.id === lleva.id)!; return <i className={`dj-hueco ${lleva.mal ? 'mal' : ''}`} style={{ left: t.x, top: t.y, width: t.w, height: t.h }} /> })()}
    </div>}
    {grande && !mini && !L.lejos && <svg className="dg-mapa dg-ui" viewBox={`0 0 ${base.w} ${base.h}`} aria-hidden>{o.trazos.map((t) => <path key={t.h.id} d={tubo(t.pts, 10)} fill="none" stroke="currentColor" strokeOpacity=".4" strokeWidth="5" />)}{o.tarjetas.map((t) => <rect key={t.g.id} x={t.x} y={t.y} width={t.w} height={t.h} rx="10" fill="currentColor" opacity=".5" />)}<rect ref={L.visor} rx="10" fill="var(--sol)" fillOpacity=".16" stroke="var(--sol)" strokeWidth="7" /></svg>}
    <span className="oculto" aria-live="polite">{voz}</span>
    {children}
  </div></ConVida>
}
/** Dónde se dice que el inversor está suelto: en el cable que llega con tensión, lo más cerca de él que quepa. */
function abre(o: Orden, h: Orden['trazos'][number]): [number, number] {
  if (h.simbolo) return h.simbolo
  const P = o.tarjetas.find((t) => t.g.id === h.h.a)?.g.clase === 'inversor' ? [...h.pts].reverse() : h.pts, S = P.slice(1).map((b, i) => ({ a: P[i]!, b, w: Math.abs(b[0] - P[i]![0]) + Math.abs(b[1] - P[i]![1]) })), q = S.find((s) => s.w >= 32) ?? [...S].sort((x, y) => y.w - x.w)[0]!
  return [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]
}
const nombreCorto = (o: Orden, id: Id) => o.tarjetas.find((t) => t.g.id === id)?.g.piezas[0]?.nombre.toLowerCase() ?? 'la derivación'
const dice = (t: Tarjeta, p: Pintura['t'][string], falta: boolean) => `${t.g.piezas.length > 1 ? (p.cifra?.van ? `${p.cifra.van} inversores` : p.nombre) : t.g.piezas[0]!.nombre}${p.junto ? `, ${p.junto}` : ''}${p.modo ? `, ${p.modo}` : ''}${p.cifra ? `, ${p.cifra.texto ?? (p.cifra.v === null ? 'sin dato' : `${p.cifra.aprox ? 'más o menos ' : ''}${num(p.cifra.v, p.cifra.dec)} ${p.cifra.u}${p.cifra.van ? `, ${p.cifra.van} inversores` : ''}`)}` : ''}${falta && p.falta ? ', falta anotar' : ''}`
interface PiezaP { /** El de cada string. */ color: (id: Id) => string | null; partes?: Parte[]; /** Ancho entre alto de su foto. */ prop?: number; /** En el montaje la tarjeta crece con sus letras. */ k?: number; t: Tarjeta; p: Pintura['t'][string]; f: Foto; plano: boolean; on: boolean; falta: boolean; mira: { rot: string; peligro?: boolean } | null; mirada: Id | null; sel: Id | null; elegir: (id: Id) => void; editar: boolean; aire: { px: number; py: number; mal: boolean } | null; baja: (e: PE<HTMLElement>, t: Tarjeta) => void; mueve: (e: PE<HTMLElement>) => void; sube: (e: PE<HTMLElement>) => void; cancela: () => void }
/** Una tarjeta: su foto o su símbolo, su nombre y una cifra. La de los paneles lleva una fila por string. */
function Pieza({ color, k = 1, partes, prop = 1, t, p, f, plano, on, falta, mira, mirada, sel, elegir, editar, aire, baja, mueve, sube, cancela }: PiezaP) {
  const { g } = t, filas = g.clase === 'panel' && p.filas!.length <= FILAS, n = g.piezas.length, marco: CSSProperties = { left: t.x, top: t.y, width: t.w / k, height: t.h / k, ...(k > 1 && { scale: String(k), transformOrigin: '0 0', ['--k' as string]: k }), ...(aire && { transform: `translate(${(aire.px - t.x) / k}px, ${(aire.py - t.y) / k}px) scale(1.03)` }) }
  const manos = editar ? { onPointerDown: (e: PE<HTMLElement>) => baja(e, t), onPointerMove: mueve, onPointerUp: sube, onPointerCancel: cancela, 'data-agarra': '' } : {}, clase = `dj-t c-${g.clase} ${on ? 'on' : ''} ${p.mal ? 'mal' : ''} ${mira ? 'mira' : ''} ${falta && p.falta ? 'falta' : ''} ${p.noEsta ? 'noesta' : ''} ${f.vacia ? 'porpon' : ''} ${aire ? 'aire' : ''} ${aire?.mal ? 'nocabe' : ''}`
  /** Varios equipos apaisados: si no, se salen de su tarjeta y tapan la de al lado. */
  const ancha = n > 1 && !plano && prop * (t.foto - 6) > 74 ? 78 : 0
  const pasoN = mira && <span className="dj-paso">{mira.peligro ? <Icono n="peligro" t={14} /> : null}{mira.rot}</span>
  if (filas) return <div className={`${clase} dj-filas`} style={marco} data-id={g.id} tabIndex={editar ? 0 : -1} role="group" aria-label={p.nombre} {...manos}>{p.filas!.map((q) => <button type="button" key={q.id} data-id={q.id} className={`dj-fila ${q.mal ? 'mal' : ''} ${sel === q.id || mirada === q.id ? 'on' : ''}`} tabIndex={editar ? -1 : 0} aria-pressed={sel === q.id} aria-label={`String ${q.n}, ${q.paneles} paneles${q.v === null ? '' : `, ${num(q.v, q.dec)} ${q.u}`}`} onClick={() => elegir(q.id)}><span className="dj-num" style={q.mal || !color(q.id) ? undefined : { ['--cs' as string]: color(q.id)! }}>{mirada === q.id && mira ? mira.rot : q.n}</span><Tira q={q} plano={plano} />{p.cifra || q.u ? <Valor c={q} /> : null}</button>)}</div>
  return <button type="button" className={clase} style={marco} data-id={g.id} aria-pressed={on} aria-label={dice(t, p, falta)} onClick={() => elegir(g.id)} {...manos}>
    <span className="dj-f" style={{ height: t.foto }}>{g.clase === 'panel' ? <Barras filas={p.filas!} partes={partes} plano={plano} /> : plano || f.vacia ? <Simbolo clase={g.clase} de={g.piezas[0]} t={Math.min(t.foto, 62)} /> : f.propia ? f.propia(t.foto, t.w - 8) : f.pieza ?? CON_FOTO[g.clase] ? <span className={`dj-pila n${Math.min(3, n)}`}>{Array.from({ length: Math.min(3, n) }, (_, i) => <span key={i} style={ancha && i ? { marginLeft: -(ancha - 14) } : undefined}><FotoEstudio id={f.pieza ?? CON_FOTO[g.clase]!} vista="frontal" alto={Math.min(ancha ? ancha / prop : t.foto - (n > 1 ? 6 : 0), (t.w - 8) / prop / (1 + 0.7 * (Math.min(3, n) - 1)))} estado={f.estado} pantalla={f.pantalla} luz={f.luz} carga={f.carga} interior={false} nitida /></span>)}</span> : <Simbolo clase={g.clase} de={g.piezas[0]} t={t.foto} />}</span>
    <span className="dj-n">{p.junto && g.clase !== 'panel' ? <><span className="corta">{g.clase === 'bateria' ? '' : p.nombre}</span>{p.flecha && <Icono n={p.flecha === 'sube' ? 'arriba' : 'abajo'} t={14} />}<b>{p.junto}</b></> : <><span className="corta">{partes && p.cifra?.van ? `${p.cifra.van} inversores` : p.nombre}</span>{p.junto && <b className="mal">{p.junto}</b>}</>}</span>
    {p.cifra ? p.cifra.texto === undefined && p.cifra.v === null && g.clase === 'bypass' ? <b className="dj-v sin-v">—</b> : <Valor c={partes && p.cifra.van ? { ...p.cifra, van: undefined } : p.cifra} /> : null}{pasoN}
  </button>
}
/** Los paneles de un string, en fila. */
function Tira({ q, plano }: { q: Fila; plano: boolean }) { const n = Math.min(q.paneles, 20), w = Math.min(12, (q.tope || q.aprox ? 78 : 98) / Math.max(1, n)); return <span className="dj-tira" style={{ ['--w' as string]: `${w}px` }}>{Array.from({ length: n }, (_, i) => (plano ? <SimboloPanel key={i} w={Math.max(4, w - 1.5)} h={18} /> : <i key={i} />))}</span> }
/** Cuando son muchos: una barra por string, todas a la misma medida. */
function Barras({ filas: F, partes, plano }: { filas: Fila[]; /** Con varios inversores, una barra por cada uno. */ partes?: Parte[]; plano: boolean }) { const filas: Pick<Fila, 'id' | 'v' | 'paneles' | 'mal' | 'nota'>[] = partes ? partes.map((q) => ({ id: q.id, v: q.cifra.v, paneles: q.filas.reduce((a, z) => a + z.paneles, 0), mal: q.filas.some((z) => z.mal), nota: q.sin ? 'sin' : q.mal ? 'bajo' : 'bien' })) : F, top = Math.max(0.001, ...filas.map((q) => (q.v ?? 0) / Math.max(1, q.paneles))); return <span className="dj-barras" data-plano={plano} style={{ ['--n' as string]: filas.length }}>{filas.map((q) => <i key={q.id} className={q.mal ? 'mal' : q.nota === 'bajo' ? 'bajo' : q.nota === 'sin' ? 'sin' : ''}><em style={{ height: `${q.v === null ? 0 : (q.v / Math.max(1, q.paneles) / top) * 100}%` }} /></i>)}</span> }
