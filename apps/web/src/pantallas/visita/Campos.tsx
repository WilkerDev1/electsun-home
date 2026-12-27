import { useState, type ReactNode } from 'react'
import { muelles } from '../../../tokens'
import type { CasoProblema } from '../../datos/jornada.ts'
import { ordenDe } from '../../datos/app.ts'
import { num, reloj } from '../../datos/modelo.ts'
import { bloqueado, esMala, FRASES, noMedido, vacia, visible, type Campo, type HallazgoV, type Hueco, type Respuesta } from '../../datos/visita.ts'
import { Icono } from '../../iconos'
import { useMuelle } from '../../movimiento'
import { Insignia } from '../../ui/base'
import { type AccionesVisita, type DatosVisita, nuevoId } from './datos.ts'
import { conDibujo, DibujoOpcion, Marco } from './dibujos'

export type Hoja = { q: 'teclado'; clave: string } | { q: 'camara'; campo: string } | { q: 'marcar'; foto: string } | { q: 'mano'; puesto: string; nombre: string } | { q: 'averia'; h: HallazgoV; nueva: boolean } | { q: 'cambio'; eq: string } | { q: 'problema'; caso?: CasoProblema } | { q: 'mas' | 'plano' | 'propuesta' | 'firma' | 'faltan' }
/** Lo que recibe cada pieza de la visita: qué se enseña, qué se puede hacer y cómo abrir algo encima. `midiendo` es la medida que tiene el teclado. */
export interface Vis { d: DatosVisita; hacer: AccionesVisita; abre: (h: Hoja) => void; midiendo?: string | null }

/** Cuántos decimales pide una medida: los voltios y las cuentas van enteros; corrientes y potencias, con uno o dos. */
export const decDe = (c: Campo) => (/^(V|W\/m²|%|mV|MΩ|dBm)$/.test(c.unidad ?? '') || !c.unidad ? 0 : c.unidad === 'Hz' || c.unidad === 'kW' ? 2 : 1)
const limpio = (v: number, c: Campo) => num(v, Math.abs(v) >= 1000 ? 0 : decDe(c))
export const valorDe = (v: Respuesta | undefined, c: Campo) => (typeof v === 'number' ? limpio(v, c) : '—')
/** Hay rango cuando salirse de él significa algo; un «0 a 1000 V» solo evita dedazos. */
export const conRango = (c: Campo) => !!c.siFalla?.length && c.min !== undefined
export function ReglaV({ c, v, antes, alta }: { c: Campo; v: number | null; antes?: number; alta?: boolean }) {
  const min = c.min ?? 0, max = c.max ?? min * 3 + 20, l = Math.max(max - min, Math.abs(max) * 0.06, 1), a = min - l * 0.5, b = max + l * 0.5, p = (x: number) => Math.min(100, Math.max(0, ((x - a) / (b - a)) * 100)), k = useMuelle(p(v ?? a), muelles.espacio.normal, 0.05), mala = v !== null && (v < min || v > max)
  return <span className={`vi-regla ${alta ? 'alta' : ''}`} aria-hidden><i style={{ left: `${p(min)}%`, right: `${100 - p(max)}%` }} />{antes !== undefined && <u style={{ left: `${p(antes)}%` }} />}{v !== null && <b style={{ left: `${k}%`, background: mala ? 'var(--fallaViva)' : undefined }} />}{alta && <><small style={{ left: `${p(min)}%` }}>{num(min, min % 1 ? 1 : 0)}</small>{c.max !== undefined && <small style={{ left: `${p(max)}%` }}>{num(max, max % 1 ? 1 : 0)}</small>}</>}</span>
}
const Tag = ({ d, clave }: { d: DatosVisita; clave: string }) => (d.t.del.includes(clave) ? <span className="vi-del"><Icono n="link" t={15} />{reloj(d.t.lecturas.at(-1)?.h ?? d.ahora, false)}</span> : null)

// ── Lo que se pide cuando algo está mal ──
export const averiaNueva = (h?: Hueco): HallazgoV => ({ id: nuevoId('h'), campo: h?.clave, tipo: h?.campo.hallazgo?.tipo ?? 'averia', severidad: h?.campo.hallazgo?.severidad ?? 'media', titulo: h?.campo.hallazgo?.titulo ?? (h ? `${h.etiqueta}, fuera de lo normal` : ''), nota: '', eq: h ? eqDe(h) : 'paneles', queda: null })
const eqDe = (h: Hueco) => { const k = h.campo.hallazgo?.tipo, c = h.clave; return k === 'bateria' || /bater|bms|bornes_ok|soh|celda/.test(c) ? 'bateria' : k === 'inversor' || /inversor|fallas|respaldo/.test(c) ? 'inversor' : k === 'monitoreo' || /link|rs485/.test(c) ? 'link' : /v_l|v_med|calle|protector|breaker|tierra|calientes|antiisla|sobretension/.test(c) ? 'medidor' : 'paneles' }
const NIVEL = { baja: ['circulo', 'var(--celda4)', 'Leve'], media: ['pentagono', 'var(--sol)', 'Media'], alta: ['estallido', 'var(--fallaViva)', 'Grave'] } as const
export const SelloNivel = ({ n, t = 36 }: { n: HallazgoV['severidad']; t?: number }) => <Insignia n="alerta" de={NIVEL[n][0]} a="galleta9" t={t} fondo={NIVEL[n][1]} tinta={n === 'baja' ? 'var(--tinta)' : '#1A0300'} />
export const NIVELES = NIVEL
export const FilaAveria = ({ z, abre }: { z: HallazgoV; abre: (h: Hoja) => void }) => <button type="button" className="vi-av" onClick={() => abre({ q: 'averia', h: z, nueva: false })}><SelloNivel n={z.severidad} /><span className="crece"><b>{z.titulo}</b><small>{[z.queda === 'aqui' ? 'Arreglada' : z.queda === 'pendiente' ? 'Queda pendiente' : 'Falta decir cómo queda', z.nota].filter(Boolean).join('. ')}</small></span><Icono n="derecha" t={22} /></button>
function SiSale({ h, d, hacer, abre }: Vis & { h: Hueco }) {
  const f = h.campo.siFalla!, z = d.t.hallazgos.find((q) => q.campo === h.clave), k = `${h.clave}:nota`, nota = (d.t.r[k] as string | undefined) ?? '', fotos = d.t.fotos.filter((q) => q.campo === h.clave)
  return <div className="vi-mal">
    {f.includes('hallazgo') && (z ? <FilaAveria z={z} abre={abre} /> : <button type="button" className="bt vi-ancho mal" onClick={() => abre({ q: 'averia', h: averiaNueva(h), nueva: true })}><Icono n="alerta" t={22} />Qué pasa</button>)}
    {(f.includes('foto') || (f.includes('hallazgo') && z)) && <button type="button" className={`vi-foto-m ${fotos.length ? 'ya' : ''}`} data-clave={`${h.clave}:foto`} onClick={() => abre({ q: 'camara', campo: h.clave })}>{fotos.length ? <Marco campo={h.clave} x={d.item} equipos={d.equipos} n={fotos.at(-1)!.n} alto={64} hora={fotos.at(-1)!.h} url={fotos.at(-1)!.url} marcas={fotos.at(-1)!.marcas} /> : <span className="vi-foto-v"><Icono n="foto" t={26} /></span>}<b>{fotos.length ? (fotos.length > 1 ? `${fotos.length} fotos` : 'Foto') : 'Falta la foto'}</b><Icono n={fotos.length ? 'mas' : 'derecha'} t={22} /></button>}
    {f.includes('nota') && <div data-clave={k}><Frases L={f.includes('nota') && h.campo.tipo === 'si_no' ? ['Se corrigió', 'Falta material', 'Lo hace el cliente'] : ['Medí dos veces', 'Pasa desde antes', 'Se avisó al cliente']} v={nota} poner={(v) => hacer.responde(k, v || null)} nombre="Por qué" /></div>}
  </div>
}
/** Frases hechas y un renglón para escribir. Con guantes casi siempre basta con tocar. */
export function Frases({ L, v, poner, nombre }: { L: readonly string[]; v: string; poner: (v: string) => void; nombre: string }) {
  const partes = v.split('. ').filter(Boolean), alterna = (t: string) => poner((partes.includes(t) ? partes.filter((q) => q !== t) : [...partes, t]).join('. '))
  return <div className="vi-frases"><div className="vi-chips" role="group" aria-label={nombre}>{L.map((t) => <button type="button" key={t} aria-pressed={partes.includes(t)} onClick={() => alterna(t)}>{t}</button>)}</div><textarea rows={1} value={v} onChange={(e) => poner(e.target.value)} placeholder={nombre} aria-label={nombre} /></div>
}

// ── Lo que no se pudo mirar ──
const PORQUES = ['Sin acceso', 'No era seguro', 'Faltó el equipo', 'No aplica'], CON_TENSION = ['No se cortó la corriente', ...PORQUES]
/** No es ni bien ni mal: se dice por qué. Solo donde la hoja lo admite. */
function usarPorque({ h, d, hacer }: Pick<Vis, 'd' | 'hacer'> & { h: Hueco }) {
  const [ve, ver] = useState(false), v = d.t.r[h.clave], no = noMedido(v) ? v.noMedido : null
  if (!h.campo.noRevisado) return { no, boton: null, lista: null }
  return {
    no, boton: <button type="button" className="vi-nose" aria-label={`${h.etiqueta}: no se pudo`} title="No se pudo" aria-pressed={no !== null} aria-expanded={ve} onClick={() => (no !== null ? hacer.responde(h.clave, null) : ver(!ve))}><Icono n="ojono" t={24} /></button>,
    lista: ve && no === null ? <div className="vi-chips vi-porque" role="group" aria-label="Por qué no se pudo">{(h.campo.peligro ? CON_TENSION : PORQUES).map((m) => <button type="button" key={m} onClick={() => { hacer.responde(h.clave, { noMedido: m }); ver(false) }}>{m}</button>)}</div> : null,
  }
}

// ── Cada tipo de respuesta ──
function SiNo({ h, ...o }: Vis & { h: Hueco }) {
  const { no, boton, lista } = usarPorque({ h, ...o }), { d, hacer, abre } = o, v = d.t.r[h.clave], mala = esMala(h.campo, v), cerrado = bloqueado(h.campo, d.P, d.t), pon = (x: boolean) => { hacer.responde(h.clave, v === x ? null : x); if (v !== x && h.campo.fallaCon?.includes(x ? 'si' : 'no') && h.campo.siFalla?.includes('hallazgo') && !d.t.hallazgos.some((z) => z.campo === h.clave)) abre({ q: 'averia', h: averiaNueva(h), nueva: true }) }
  return <div className={`celda vi-si ${mala ? 'mala' : ''}`} data-clave={h.clave}><div className="vi-si-f"><span className="vi-p">{h.campo.peligro && <Icono n="peligro" t={20} style={{ color: 'var(--sol)', verticalAlign: '-4px', marginRight: 6 }} />}{h.etiqueta}{no !== null ? <small>{no}</small> : !h.campo.obligatorio && <small>Opcional</small>}</span>{boton}<button type="button" className="vi-no" aria-label={`${h.etiqueta}: no`} disabled={cerrado} aria-pressed={v === false} onClick={() => pon(false)}><Icono n="cerrar" t={28} /></button><button type="button" className="vi-ok" aria-label={`${h.etiqueta}: sí`} disabled={cerrado} aria-pressed={v === true} onClick={() => pon(true)}><Icono n="hecho" t={30} /></button></div>{lista}{mala && <SiSale h={h} {...o} />}</div>
}
function Opcion({ h, ...o }: Vis & { h: Hueco }) {
  const { no, boton, lista } = usarPorque({ h, ...o }), { d, hacer, abre } = o, v = d.t.r[h.clave], mala = esMala(h.campo, v), L = h.campo.opciones ?? [], dib = L.some((q) => conDibujo(q.valor))
  const pon = (x: string) => { hacer.responde(h.clave, v === x ? null : x); if (v !== x && h.campo.fallaCon?.includes(x) && h.campo.siFalla?.includes('hallazgo') && !d.t.hallazgos.some((z) => z.campo === h.clave)) abre({ q: 'averia', h: averiaNueva(h), nueva: true }) }
  return <section className="bloque" data-clave={h.clave}><div className="celda vi-op-t"><h2 className="vi-p">{h.etiqueta}{no !== null && <small>{no}</small>}</h2>{boton}</div>{lista && <div className="celda">{lista}</div>}<div className={`vi-op ${dib ? 'dib' : ''} ${L.length === 3 ? 'tres-o' : ''}`} role="group" aria-label={h.etiqueta}>{L.map((q) => <button type="button" key={q.valor} className="celda" aria-pressed={v === q.valor} onClick={() => pon(q.valor)}>{conDibujo(q.valor) && <DibujoOpcion v={q.valor} t={50} />}<span>{q.etiqueta}</span>{v === q.valor && <i><Icono n="hecho" t={18} /></i>}</button>)}</div>{mala && h.campo.siFalla!.some((f) => f !== 'nota' || h.campo.tipo === 'opcion') && <div className="celda mala"><SiSale h={h} {...o} /></div>}</section>
}
function Medida({ h, ...o }: Vis & { h: Hueco }) {
  const { d, abre } = o, v = d.t.r[h.clave], mala = esMala(h.campo, v), a = d.antes[h.clave]
  return <><button type="button" className={`celda vi-med ${mala ? 'mala' : ''} ${o.midiendo === h.clave ? 'midiendo' : ''}`} data-clave={h.clave} onClick={() => abre({ q: 'teclado', clave: h.clave })}><span className="vi-med-t">{h.campo.peligro && <Icono n="peligro" t={20} style={{ color: 'var(--sol)' }} />}{h.etiqueta}</span><span className="vi-med-v">{noMedido(v) ? <em>{v.noMedido}</em> : <><b className={vacia(v) ? 'falta' : ''}>{valorDe(v, h.campo)}</b>{h.campo.unidad && <span className="u">{h.campo.unidad}</span>}</>}<Tag d={d} clave={h.clave} /></span>{conRango(h.campo) ? <ReglaV c={h.campo} v={typeof v === 'number' ? v : null} antes={a?.v} /> : a ? <small className="tinta2">{a.t}: {num(a.v, decDe(h.campo))}</small> : null}{h.campo.espera && <small className="tinta2">{h.campo.espera}</small>}</button>{mala && <div className="celda mala vi-todo-a"><SiSale h={h} {...o} /></div>}</>
}
/** Todos los strings a la vez: el flojo se ve antes de leer un número. Tocar uno abre el teclado en ese. */
function PorString({ H, d, hacer, abre, midiendo }: Vis & { H: Hueco[] }) {
  const c = H[0]!.campo, V = H.map((h) => d.t.r[h.clave]), N = V.filter((v): v is number => typeof v === 'number'), m = [...N].sort((a, b) => a - b)[Math.floor((N.length - 1) / 2)] ?? 0, esp = N.length > 1 ? m : (d.antes[H[0]!.clave]?.v ?? 0), top = Math.max(...N, ...H.map((h) => d.antes[h.clave]?.v ?? 0), 1) * 1.120, flojos = H.filter((_, i) => typeof V[i] === 'number' && esp > 0 && (V[i] as number) < esp * 0.850)
  const a = d.antes[H[0]!.clave], ok = conRango(c)
  return <section className="bloque" data-clave={H[0]!.clave}><div className="celda vi-str"><div className="cabeza"><h2 className="vi-p">{c.peligro && <Icono n="peligro" t={20} style={{ color: 'var(--sol)', verticalAlign: '-4px', marginRight: 6 }} />}{c.etiqueta}{!c.obligatorio && <small>Opcional</small>}</h2><Tag d={d} clave={H.find((h) => d.t.del.includes(h.clave))?.clave ?? ''} />{N.length > 1 && <span className="cifra-s">{limpio(esp, c)}<span className="u">{c.unidad}</span></span>}</div>
    <div className="vi-barras" data-n={H.length > 9 ? 'muchos' : undefined}>{H.map((h, i) => { const v = V[i], w = typeof v === 'number', flojo = flojos.includes(h) || (ok && esMala(c, v)), b = d.antes[h.clave]?.v; return <button type="button" key={h.clave} className={`${w ? '' : 'vacia'} ${flojo ? 'mal' : ''} ${midiendo === h.clave ? 'midiendo' : ''}`} aria-label={`${h.etiqueta}: ${w ? `${limpio(v, c)} ${c.unidad ?? ''}` : noMedido(v) ? v.noMedido : 'sin medir'}`} onClick={() => abre({ q: 'teclado', clave: h.clave })}><b>{w ? limpio(v, c) : noMedido(v) ? 'No' : ''}</b><i>{b !== undefined && !ok && <u style={{ bottom: `${(b / top) * 100}%` }} />}<em style={{ height: `${w ? Math.max(3, Math.min(100, (v / (ok ? Math.max(top, (c.min ?? 0) * 2) : top)) * 100)) : 0}%` }} />{!w && !noMedido(v) && <Icono n="mas" t={18} />}</i><small>{i + 1}</small></button> })}{N.length > 1 && !ok && <span className="vi-media" style={{ ['--y' as string]: esp / top }} aria-hidden />}</div>
    {a && !ok && <span className="vi-ley"><i />{a.t}</span>}</div>
    {c.siFalla && H.filter((h) => esMala(c, d.t.r[h.clave])).map((h) => <div className="celda mala" key={h.clave} data-clave={h.clave}><b className="vi-p">{h.etiqueta}: {limpio(d.t.r[h.clave] as number, c)} {c.unidad}</b><SiSale h={h} d={d} hacer={hacer} abre={abre} /></div>)}
    {flojos.length > 0 && !c.siFalla && c.id === 'string_corriente' && <Desparejo H={flojos} d={d} hacer={hacer} abre={abre} esp={esp} />}</section>
}
/** Un string flojo no está en la plantilla como fallo: se ofrece anotarlo, con el número ya puesto. */
function Desparejo({ H, d, abre, esp }: Vis & { H: Hueco[]; esp: number }) {
  const z = d.t.hallazgos.find((q) => q.campo === 'flojo'), n = H.map((h) => ordenDe(h.de!)), w = d.t.r[H[0]!.clave] as number, t = H.length > 1 ? `Los strings ${n.join(', ')} rinden menos` : `El string ${n[0]} rinde ${Math.round((1 - w / esp) * 100)} % menos`
  return <div className="celda mala">{z ? <FilaAveria z={z} abre={abre} /> : <div className="fila entre"><b className="vi-p">{t}</b><button type="button" className="bt mal" onClick={() => abre({ q: 'averia', nueva: true, h: { ...averiaNueva(), campo: 'flojo', titulo: t, eq: 'paneles', severidad: w < esp * 0.1 ? 'alta' : 'media' } })}><Icono n="mas" t={22} />Anotar</button></div>}</div>
}
/** Una foto que no se pudo hacer. Con la foto hecha no sale. */
function SinFoto({ h, ...o }: Vis & { h: Hueco }) { const { no, boton, lista } = usarPorque({ h, ...o }); return boton && <div className="celda vi-si"><div className="vi-si-f"><span className="vi-p">{no ?? 'No se pudo'}<small>{h.etiqueta}, foto</small></span>{boton}</div>{lista}</div> }
function Fotos({ H, d, abre, ...o }: Vis & { H: Hueco[] }) {
  const faltan = H.filter((h) => h.campo.noRevisado && !d.t.fotos.some((f) => f.campo === h.clave))
  return <><section className={`vi-fotos ${H.length === 1 ? 'una' : ''}`}>{H.map((h) => { const F = d.t.fotos.filter((f) => f.campo === h.clave), n = F.length; return <button type="button" key={h.clave} data-clave={h.clave} className={n ? 'ya' : ''} onClick={() => abre({ q: 'camara', campo: h.clave })} aria-label={`${h.etiqueta}: ${n ? `${n} foto${n > 1 ? 's' : ''}` : 'falta la foto'}`}><span className="vi-f-i"><Marco campo={h.clave} x={d.item} equipos={d.equipos} n={F.at(-1)?.n ?? 0} hora={F.at(-1)?.h ?? d.ahora} url={F.at(-1)?.url} marcas={F.at(-1)?.marcas} tapa={56} /></span><span className="vi-f-p"><b>{h.etiqueta}</b>{n ? <i className="ok"><Icono n="hecho" t={20} />{n > 1 && n}</i> : <i><Icono n="foto" t={24} /></i>}</span></button> })}</section>{faltan.length > 0 && <section className="bloque">{faltan.map((h) => <SinFoto key={h.clave} h={h} d={d} abre={abre} {...o} />)}</section>}</>
}
function Texto({ h, d, hacer }: Vis & { h: Hueco }) {
  const v = (d.t.r[h.clave] as string | undefined) ?? '', L = SUGIERE[h.campo.id] ?? []
  return <div className="celda" data-clave={h.clave}><h2 className="vi-p" style={{ marginBottom: 10 }}>{h.etiqueta}</h2><Frases L={L} v={v} poner={(x) => hacer.responde(h.clave, x || null)} nombre={h.etiqueta} /></div>
}
const SUGIERE: Record<string, string[]> = { reporte_cliente: ['Con corte de red no entra el respaldo', 'Baja la producción', 'No ve datos en la app', 'Hace ruido', 'Todo bien'], codigos: [], trabajo_notas: ['Sellé una filtración', 'Ordené cables', 'Cambié rótulos'], cargas: ['Nevera', 'Luces', 'Internet', 'Bomba de agua', 'Aire'] }
/** Piezas con su cantidad: se cuentan tocando. */
export function Piezas({ d, hacer, titulo = 'Piezas usadas' }: Vis & { titulo?: string }) {
  return <section className="bloque" data-clave="piezas"><div className="celda vi-op-t"><h2 className="vi-p">{titulo}</h2></div>{d.piezas.map((q) => { const n = d.t.piezas[q.valor] ?? 0; return <div key={q.valor} className="celda vi-pz"><span className="vi-p">{q.etiqueta}</span>{n > 0 && <button type="button" aria-label={`Quitar ${q.etiqueta}`} onClick={() => hacer.pieza(q.valor, n - 1)}><Icono n="menos" t={26} /></button>}<b className={n ? '' : 'cero'}>{n || ''}</b><button type="button" className="mas" aria-label={`Añadir ${q.etiqueta}`} onClick={() => hacer.pieza(q.valor, n + 1)}><Icono n="mas" t={26} /></button></div> })}</section>
}

/** Junta lo seguido del mismo tipo: las preguntas de sí o no en una lista, las medidas en baldosas, los strings en una gráfica. */
type Junta = { q: 'si' | 'med' | 'foto'; H: Hueco[] } | { q: 'str'; H: Hueco[] } | { q: 'op' | 'txt' | 'pz'; H: [Hueco] }
/** Ya tienen su sitio en el cierre. */
const APARTE = new Set(['resumen_cliente', 'recomendacion'])
export function juntas(H: Hueco[]): Junta[] {
  const r: Junta[] = []
  for (const h of H) {
    if (APARTE.has(h.campo.id)) continue
    const t = h.campo.tipo, q: Junta['q'] = h.campo.repetirPor === 'string' && t !== 'foto' && t !== 'si_no' ? 'str' : t === 'si_no' ? 'si' : t === 'foto' ? 'foto' : t === 'opcion' ? 'op' : t === 'texto' ? (h.campo.id === 'piezas' ? 'pz' : 'txt') : 'med', u = r.at(-1)
    if (u && u.q === q && (q === 'si' || q === 'med' || q === 'foto' || (q === 'str' && u.H[0]!.campo.id === h.campo.id))) (u.H as Hueco[]).push(h); else r.push({ q, H: [h] } as Junta)
  }
  return r
}
export function Campos({ H: todos, ...o }: Vis & { H: Hueco[] }) {
  const { d } = o, [todas, ver] = useState(false), H = todos.filter((h) => visible(h, d.t.r)), ya = (h: Hueco) => !vacia(d.t.r[h.clave]) || d.t.fotos.some((f) => f.campo === h.clave), pide = H.filter((h) => h.campo.obligatorio || h.campo.tipo === 'texto' && h.campo.id === 'piezas' || ya(h) || (h.campo.metrica && d.lee === 'si') || H.length < 4), resto = H.filter((h) => !pide.includes(h) && !APARTE.has(h.campo.id))
  const pinta = (L: Hueco[]): ReactNode[] => juntas(L).map((j) => { const k = j.H[0]!.clave; return j.q === 'si' ? <section key={k} className="bloque">{j.H.map((h) => <SiNo key={h.clave} h={h} {...o} />)}</section> : j.q === 'med' ? <section key={k} className={`bloque vi-meds ${j.H.length % 2 ? 'impar' : ''}`}>{j.H.map((h) => <Medida key={h.clave} h={h} {...o} />)}</section> : j.q === 'str' ? <PorString key={k} H={j.H} {...o} /> : j.q === 'foto' ? <Fotos key={k} H={j.H} {...o} /> : j.q === 'op' ? <Opcion key={k} h={j.H[0]!} {...o} /> : j.q === 'pz' ? <Piezas key={k} {...o} /> : <Texto key={k} h={j.H[0]!} {...o} /> })
  return <>{pinta(pide)}{resto.length > 0 && (todas ? pinta(resto) : <button type="button" className="bt tono vi-ancho" onClick={() => ver(true)}><Icono n="mas" t={22} />Opcional: {resto.filter((h, i) => resto.findIndex((q) => q.campo.id === h.campo.id) === i).map((h) => h.campo.etiqueta.toLowerCase()).slice(0, 3).join(', ')}{new Set(resto.map((h) => h.campo.id)).size > 3 ? '…' : ''}</button>)}</>
}
export { FRASES }
