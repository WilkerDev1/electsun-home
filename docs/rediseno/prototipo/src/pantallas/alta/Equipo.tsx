import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { corrige, entradasDe, equipoDe, kwDe, kwhDe, kwpDe, ponEquipo, repartido, reparte, tensionDe, TOPE, type StringR } from '../../datos/alta.ts'
import { busca, fichaDe, type Ficha, type QueEquipo } from '../../datos/catalogo.ts'
import { num, type Tipo } from '../../datos/modelo.ts'
import type { Equipo as EquipoS } from '../../datos/sistemas.ts'
import { Icono } from '../../iconos'
import { HOY_MS } from '../../instalacion/demo.ts'
import type { Item } from '../../datos/flota.ts'
import { FichaPieza, type Acciones } from '../../instalacion/FichaPieza'
import type { Perfil } from '../../instalacion/perfil.ts'
import type { Datos } from '../../instalacion/useInstalacion'
import { BotonIcono, Cifra, Grupo } from '../../ui/base'
import { FotoEstudio, piezaDe, usePiezas } from '../estudio'
import { Escaner } from '../visita/Camara'
import { Campo, Contador } from './comun'

const NOMBRE: Record<QueEquipo, string> = { inversor: 'Inversor', panel: 'Paneles', bateria: 'Batería' }, CUAL: Record<QueEquipo, string> = { inversor: '¿Qué inversor?', panel: '¿Qué paneles?', bateria: '¿Qué batería?' }, ID: Record<QueEquipo, EquipoS['id']> = { inversor: 'inversor', panel: 'paneles', bateria: 'bateria' }
const FotoE = ({ q, cat, tipo, alto }: { q: QueEquipo; cat: string | null | undefined; tipo: string; alto: number }) => { usePiezas(); return <FotoEstudio id={q === 'panel' ? 'panel-bifacial' : piezaDe({ cat: cat ?? undefined, id: ID[q], cantidad: 1 } as EquipoS, tipo) ?? 'inversor-hibrido'} vista={q === 'panel' ? 'tres-cuartos' : 'frontal'} alto={alto} /> }
const mide = (f: Ficha) => (f.v === null ? '' : `${num(f.v, f.v % 1 ? 1 : 0)} ${f.u}`)

/** Buscar en el catálogo: marca, modelo o tamaño. Los que más se ponen, primero. Si no está, se escribe. */
function Elegir({ q, tipo, puesto, poner, cerrar }: { q: QueEquipo; tipo: Tipo; puesto: string | null; poner: (f: { ficha: Ficha } | { aMano: string }) => void; cerrar?: () => void }) {
  const [t, escribir] = useState(''), L = useMemo(() => busca(q, tipo, t), [q, tipo, t]), hay = L.length > 0
  return <div className="bloque al-el"><div className="celda al-el-b"><label className="al-busca"><Icono n="buscar" t={20} /><span className="oculto">{CUAL[q]}</span><input type="search" value={t} placeholder={{ inversor: 'Marca, modelo o kW', panel: 'Marca, modelo o W', bateria: 'Marca, modelo o kWh' }[q]} onChange={(e) => escribir(e.target.value)} /></label>{cerrar && <button type="button" className="bt chico tono" onClick={cerrar}>Cancelar</button>}</div>
    {L.map((f) => <button type="button" key={f.id} className="celda al-f" aria-pressed={f.id === puesto} onClick={() => poner({ ficha: f })}><span className="al-f-i"><FotoE q={q} cat={f.id} tipo={tipo} alto={44} /></span><span className="crece"><b>{f.modelo}</b><small className="tinta2">{f.marca}{f.puestos > 0 ? `, en ${f.puestos} ${f.puestos > 1 ? 'sistemas' : 'sistema'}` : ''}</small></span><b className="al-f-v">{mide(f)}</b></button>)}
    {t.trim().length > 1 ? <button type="button" className="celda al-f al-f-m" onClick={() => poner({ aMano: t.trim() })}><span className="al-f-i"><Icono n="mas" t={22} /></span><span className="crece"><b>{t.trim()}</b><small className="tinta2">Ponerlo así, sin sus datos</small></span></button> : !hay && <p className="celda b-nada">Escribe cuál es</p>}</div>
}

// ── Reparto en strings ──
const VOLT = { bien: 'var(--bien)', aviso: 'var(--sol)', mal: 'var(--fallaViva)' }
/** Repartos parejos que el inversor aguanta. Son atajos para lo que se ve en el techo, no una propuesta de cómo montarlo. */
function atajos(p: Perfil): StringR[][] {
  const n = equipoDe(p, 'panel')?.cantidad ?? 0, m = entradasDe(p), r: StringR[][] = []
  for (let k = 1; k <= Math.min(m * 2, 24) && r.length < 4; k++) { const alto = Math.ceil(n / k), t = tensionDe(p, alto); if (alto > 24 || (t.v !== null && t.tope !== null && t.v > t.tope * 0.97) || (alto < 4 && n >= 4)) continue; r.push(Array.from({ length: k }, (_, i) => ({ enSerie: Math.floor(n / k) + (i < n % k ? 1 : 0), mppt: (i % m) + 1 }))) }
  return r
}
const dice = (L: StringR[]) => { const c = new Map<number, number>(); for (const q of L) c.set(q.enSerie, (c.get(q.enSerie) ?? 0) + 1); return [...c].map(([s, k]) => `${k} de ${s}`).join(' y ') }
const suma = (L: StringR[]) => L.reduce((a, q) => a + q.enSerie, 0), igual = (a: StringR[], b: StringR[]) => a.length === b.length && a.every((q, i) => q.enSerie === b[i]!.enSerie && q.mppt === b[i]!.mppt)
function Reparto({ p, guardar, puede }: { p: Perfil; guardar: (p: Perfil) => void; puede: boolean }) {
  const total = equipoDe(p, 'panel')?.cantidad ?? 0, ya = repartido(p), [L, poner] = useState<StringR[]>(ya), A = useMemo(() => atajos(p), [p]), m = entradasDe(p), falta = total - suma(L), pon = (n: StringR[]) => { poner(n); if (n.length && suma(n) === total) guardar(reparte(p, n)) }
  const muchos = L.length > 8
  return <div className="bloque al-re"><div className="celda"><div className="cabeza"><h3>En strings</h3>{L.length > 0 && falta !== 0 && <span className="pildora aviso">{falta > 0 ? `Faltan ${falta}` : `Sobran ${-falta}`}</span>}</div>
    {puede && <div className="al-chips" role="group" aria-label="Cómo están">{A.map((q) => <button type="button" key={dice(q) + q.length} aria-pressed={igual(q, L)} onClick={() => pon(q)}>{dice(q)}</button>)}</div>}
    {!muchos ? L.map((q, i) => { const t = tensionDe(p, q.enSerie), f = t.v !== null && t.tope ? t.v / t.tope : null, n = f === null ? 'bien' : f > 1 ? 'mal' : f > 0.95 ? 'aviso' : 'bien'; return <div className="al-s" key={i}><b className="al-s-n">{i + 1}</b>{puede ? <Contador nombre={`Paneles del string ${i + 1}`} v={q.enSerie} min={1} max={40} poner={(v) => pon(L.map((z, j) => (j === i ? { ...z, enSerie: v } : z)))} /> : <b className="cifra-s">{q.enSerie}</b>}
      <span className="al-s-v" data-n={n}><span><b>{t.v === null ? '—' : <>≈ {num(t.v, 0)} V</>}</b><small className="tinta2">{t.tope ? `hasta ${num(t.tope, 0)}` : ''}</small></span>{f !== null && <i><em style={{ width: `${Math.min(1, f) * 100}%`, background: VOLT[n] }} /></i>}</span>
      {puede && m > 1 && <button type="button" className="al-s-e" aria-label={`String ${i + 1}, entrada ${q.mppt}. Cambiar`} onClick={() => pon(L.map((z, j) => (j === i ? { ...z, mppt: (z.mppt % m) + 1 } : z)))}><small>MPPT</small><b>{q.mppt}</b></button>}{puede && <BotonIcono n="cerrar" chico claro nombre={`Quitar el string ${i + 1}`} onClick={() => pon(L.filter((_, j) => j !== i))} />}</div> })
      : <p className="al-s-m"><b className="cifra-m">{L.length}<span className="u">strings</span></b><span className="tinta2">≈ {num(tensionDe(p, Math.max(...L.map((q) => q.enSerie))).v ?? 0, 0)} V el más largo</span></p>}
    {puede && !muchos && (falta > 0 || !L.length) && total > 0 && <button type="button" className="bt chico tono" onClick={() => pon([...L, { enSerie: Math.max(1, L.length ? Math.min(falta, L.at(-1)!.enSerie) : Math.min(total, 10)), mppt: (L.length % m) + 1 }])}><Icono n="mas" t={18} />Otro string</button>}</div></div>
}

// ── La ficha ──
const DATOS: Record<QueEquipo, (p: Perfil) => [number | null, string, string]> = { inversor: (p) => [kwDe(p), 'kW', 'en total'], panel: (p) => [kwpDe(p), 'kWp', 'en total'], bateria: (p) => [kwhDe(p), 'kWh', 'en total'] }
const fecha = (ts: number) => new Intl.DateTimeFormat('es-DO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(ts)
/**
 * Un equipo del dibujo: cuál es, cuántos, su serie y su placa. Sin modelo abre directo el catálogo.
 * `registra`: en un sistema que ya funciona, corregir deja dicho qué decía antes, quién lo cambió y cuándo.
 */
export function FichaEquipo({ q, D, A, tipo, registra, cerrar }: { q: QueEquipo; D: Datos; A: Acciones; tipo: Tipo; registra?: boolean; cerrar: () => void }) {
  const p = D.p, e = equipoDe(p, q), hay = !!e?.modelo, [elige, elegir] = useState(false), [lee, leer] = useState(false), f = fichaDe(e?.catalogoId), id = e?.id ?? q, serie = p.series?.[id] ?? '', [v, u, t] = DATOS[q](p), cambios = (p.cambios ?? []).filter((c) => c.id === id).reverse()
  const guardar = (n: Perfil, antes: string | null, d = 'Guardado') => A.guardar(registra && antes ? { ...n, cambios: [...(n.cambios ?? []), { id, antes, quien: A.quien, cuando: HOY_MS }] } : n, d)
  const pone = (x: { ficha: Ficha } | { aMano: string }) => { guardar(ponEquipo(p, q, x), hay ? e!.modelo : null); elegir(false) }, serieA = (s: string) => guardar({ ...p, series: { ...p.series, [id]: s } }, serie || null, 'Serie anotada')
  return <div className="insp al-ficha"><div className="bloque"><div className={`celda al-cara ${hay && !elige ? '' : 'sin'}`}>{hay && !elige && <FotoE q={q} cat={e!.catalogoId} tipo={tipo} alto={128} />}<BotonIcono n="cerrar" nombre="Cerrar" chico className="insp-x" onClick={cerrar} /><div><h2 className="titular">{hay && !elige ? e!.modelo : CUAL[q]}</h2>{hay && !elige && <small className="tinta2">{f ? f.marca : 'Sin datos de catálogo'}</small>}</div>{hay && !elige && A.puede && <button type="button" className="bt chico tono al-cam" onClick={() => elegir(true)}>{registra ? 'Corregir' : 'Cambiar'}</button>}</div>
      {hay && !elige && <div className="dos"><div className="celda al-cu">{A.puede ? <Contador key={q} nombre={NOMBRE[q]} v={e!.cantidad} min={q === 'panel' ? 0 : 1} max={TOPE[q]} poner={(n) => guardar(ponEquipo(p, q, { cantidad: n }), null)} /> : <b className="cifra-m">{e!.cantidad}</b>}<small className="tinta2">{{ inversor: e!.cantidad === 1 ? 'inversor' : 'inversores', panel: e!.cantidad === 1 ? 'panel' : 'paneles', bateria: e!.cantidad === 1 ? 'batería' : 'baterías' }[q]}</small></div><div className="celda dato"><span className="cifra-m"><Cifra v={v} dec={v !== null && v % 1 ? 1 : 0} u={u} /></span><span className="etiqueta tinta2">{t}</span></div></div>}</div>
    {(!hay || elige) && A.puede && <Elegir q={q} tipo={tipo} puesto={e?.catalogoId ?? null} poner={pone} cerrar={elige ? () => elegir(false) : undefined} />}
    {hay && !elige && <>
      {q === 'panel' && e!.cantidad > 0 && <Reparto key={`${e!.cantidad}${D.h.delante.length}`} p={p} puede={A.puede} guardar={(n) => guardar(n, null)} />}
      {q === 'inversor' && tipo !== 'aislado' && A.puede && <div className="bloque"><div className="celda"><Campo t="La pinza va"><Grupo bajo nombre="La pinza va" v={p.como.pinza ?? ''} poner={(n) => guardar({ ...p, como: { ...p.como, pinza: n as 'no' } }, null)} de={[['inversor', 'En el inversor'], ['entrada', 'En la entrada'], ['no', 'No lleva']]} /></Campo></div></div>}
      {q !== 'panel' && <div className="bloque"><div className="celda al-pla"><Serie v={serie} poner={serieA} puede={A.puede} leer={() => leer(true)} />{A.puede && <button type="button" className={`bt chico ${p.placas?.[id] ? 'al-si' : 'tono'}`} aria-pressed={!!p.placas?.[id]} onClick={() => guardar({ ...p, placas: { ...p.placas, [id]: !p.placas?.[id] } }, null)}><Icono n={p.placas?.[id] ? 'hecho' : 'foto'} t={18} />{p.placas?.[id] ? 'Placa con foto' : 'Foto de la placa'}</button>}</div></div>}
      {cambios.length > 0 && <div className="bloque"><ul className="celda al-his">{cambios.map((c, i) => <li key={i}><span>Decía <b>{c.antes}</b></span><small className="tinta2">{c.quien}, {fecha(c.cuando)}</small></li>)}</ul></div>}</>}
    {lee && createPortal(<Escaner hecho={(s) => { leer(false); serieA(s) }} cerrar={() => leer(false)} />, document.body)}</div>
}
function Serie({ v, poner, puede, leer }: { v: string; poner: (s: string) => void; puede: boolean; leer: () => void }) {
  const [t, escribir] = useState<string | null>(null), listo = () => { if (t !== null && t.trim() !== v) poner(t.trim()); escribir(null) }
  return <div className="al-serie"><label className="al-c"><span>Serie</span><input value={t ?? v} readOnly={!puede} placeholder="—" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} onChange={(e) => escribir(e.target.value.toUpperCase())} onBlur={listo} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>{puede && <BotonIcono n="escanear" nombre="Leer la serie con la cámara" onClick={leer} />}</div>
}
/** En un sistema que ya funciona, con el dibujo en edición: los equipos se corrigen con esta misma ficha y lo demás sigue siendo una pieza. */
export function FichaEditada({ x, id, D, A, cerrar }: { x: Item; id: string; D: Datos; A: Acciones; cerrar: () => void }) {
  const q: QueEquipo | null = id.includes('>') ? null : /^(panel|string:)/.test(id) ? 'panel' : /^inversor/.test(id) ? 'inversor' : /^bateria/.test(id) ? 'bateria' : null, L = q ? D.p.equipos.filter((e) => e.tipo === q) : []
  // Con equipos de varios modelos de la misma clase, cada pieza es la suya: aquí no se sabría cuál se corrige.
  if (!A.editando || !q || L.length !== 1 || L[0]!.cantidad > TOPE[q]) return <FichaPieza id={id} D={D} A={A} cerrar={cerrar} />
  return <FichaEquipo q={q} D={D} A={{ ...A, guardar: (p, d) => { A.guardar(p, d); corrige(x.id) } }} tipo={x.tipo} registra cerrar={cerrar} />
}
