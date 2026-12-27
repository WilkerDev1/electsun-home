import { useState, type ReactNode } from 'react'
import { num } from '../datos/modelo.ts'
import { Icono } from '../iconos'
import { BotonFoto } from '../pantallas/alta/comun'
import { FotoEstudio } from '../pantallas/estudio'
import { BotonIcono, Grupo } from '../ui/base'
import type { Hilo } from './grupos.ts'
import { aguantaCable, avisos, ESTANDAR, holgado, limites, PORQUES, preguntas, propuestas, SUPUESTOS, type Cable, type Clase, type Id, type Pasa, type Pieza, type Valor } from './motor.ts'
import { anota, conLectura, DIA_MS, fechaDia, fechaTs as fecha, haceTs as hace, HOY_MS, hoyIso, mete, saca, type Nota, type Perfil } from '../datos/instalacion.ts'
import { nombreDe } from './pintura.ts'
import { NOMBRE_CLASE, Simbolo } from './simbolos'
import type { Datos } from './useInstalacion'

export interface Acciones { guardar: (p: Perfil, dice: string) => void; quien: string; /** Puede anotar y mover: el técnico y la oficina. */ puede: boolean; editando: boolean; abrir: (id: Id) => void }

// ── Una cifra con su porqué ──
/** «≈» se toca y dice qué se supuso; «—» dice por qué falta. */
function Dato({ n, v, u, k = 1, dec = 1 }: { n: string; v: Valor | undefined; u: string; k?: number; dec?: number }) {
  const [ve, ver] = useState(false), S = v && v.valor !== null ? v.supone ?? [] : [], por = v && v.valor === null ? [v.van && `Los ${v.van.leidos} de ${v.van.de} que se leen suman ${num(v.van.valor * k, dec)} ${u}`, PORQUES[v.porque].texto].filter(Boolean).join('. ') : null, abre = S.length > 0 || !!por, x = v && v.valor !== null ? Math.abs(v.valor * k) : null
  return <button type="button" className="celda fp-d" disabled={!abre} aria-expanded={abre ? ve : undefined} onClick={() => ver(!ve)}><span className="cifra-s">{x === null ? <span className="tinta2">{v && v.valor === null && v.van ? <>{num(Math.abs(v.van.valor * k), dec)}<small>{u}</small> <small className="van">{v.van.leidos} de {v.van.de}</small></> : '—'}</span> : <>{S.length > 0 && <i>≈</i>}{num(x, x >= 100 ? 0 : dec)}<small>{u}</small></>}</span><span className="etiqueta tinta2">{n}</span>{ve && <span className="fp-por">{por ?? S.map((q) => <span key={q}>{SUPUESTOS[q]}</span>)}</span>}</button>
}
/** Lo que suman, con lo que se supuso en cualquiera de ellos: si uno lleva «≈», la suma también. */
export const sumaDe = (kw: number | null, V: (Valor | undefined)[]): Valor | undefined => { if (kw === null) return undefined; const supone = [...new Set(V.flatMap((v) => (v && v.valor !== null ? v.supone ?? [] : [])))]; return supone.length ? { valor: kw * 1000, tipo: 'estimado', supone } : { valor: kw * 1000, tipo: 'calculado' } }
/** Varios cables en paralelo que no comparten nada: cada string tiene su tensión y su corriente, y solo la potencia se suma. Tocar uno abre lo suyo. */
function DeCada({ C, D, abrir }: { C: Cable[]; D: Datos; abrir: (id: Id) => void }) {
  const cifra = (v: Valor | undefined, u: string, k = 1, dec = 1) => { if (!v || v.valor === null) return '—'; const x = Math.abs(v.valor * k); return `${v.supone?.length ? '≈' : ''}${num(x, x >= 100 ? 0 : dec)}\u00a0${u}` }
  return <>{C.map((c) => { const a = D.a.cables[c.id], n = D.inst.piezas.find((p) => p.id === c.de)?.nombre ?? '', T = [cifra(a?.potencia, 'kW', 0.001), cifra(a?.tension, 'V'), cifra(a?.corriente, 'A')]; return <button type="button" key={c.id} className="celda fp-cada" aria-label={`${n}: ${T.join(', ')}`} onClick={() => abrir(c.de)}><span className="tinta2">{n}</span>{T.map((t, i) => <b key={i}>{t}</b>)}</button> })}</>
}
/** Cuánto lleva de lo que aguanta. Solo si alguien anotó de cuánto es. En verde, solo si se sabe que no pasa más de lo que se ve. */
function Uso({ p, a, t }: { p: Pasa | undefined; a: number | null | undefined; t?: string }) {
  const v = p?.corriente
  if (!a || !p || !v || v.valor === null) return null; const f = v.valor / a, va = holgado({ ...p, uso: { valor: f, tipo: 'calculado' } })
  return <div className="fp-uso" data-t={f > 1 ? 'mal' : va === false ? 'aviso' : va ? 'bien' : 'nose'}><span className="fila entre"><b>{p.alMenos ? 'Al menos ' : v.supone?.length ? '≈ ' : ''}{num(v.valor, v.valor >= 100 ? 0 : 1)} A</b><span className="tinta2">{t ?? 'de'} {num(a, 0)} A</span></span><i><em style={{ width: `${Math.min(1, f) * 100}%` }} /><s style={{ left: '80%' }} /></i></div>
}
const Anotado = ({ a }: { a: Pieza['anotado'] }) => (a ? <small className="tinta2 fp-q">{a.quien}, {hace(a.cuando)}</small> : null)

// ── Anotar ──
const CALIBRES = ['14 AWG', '12 AWG', '10 AWG', '8 AWG', '6 AWG', '4 AWG', '2 AWG', '1/0 AWG', '2/0 AWG', '3/0 AWG', '4/0 AWG', '250 kcmil', '350 kcmil', '500 kcmil']
/** Los tamaños que hay, en una tira que se pasa con el dedo. */
export function Tira({ de, v, poner, nombre, u = '' }: { de: readonly (string | number)[]; v: string | number | null | undefined; poner: (v: never) => void; nombre: string; u?: string }) {
  return <div className="fp-tira" role="radiogroup" aria-label={nombre} data-propio ref={(n) => { const s = n?.querySelector<HTMLElement>('[aria-checked=true]'); if (n && s && !n.dataset.ya) { n.dataset.ya = '1'; n.scrollLeft = s.offsetLeft - n.clientWidth / 2 + s.clientWidth / 2 } }}>{de.map((q) => <button type="button" role="radio" key={q} aria-checked={v === q} onClick={() => poner(q as never)}>{q}{u}</button>)}</div>
}
const Campo = ({ t, children }: { t: string; children: ReactNode }) => <div className="fp-c"><span>{t}</span>{children}</div>
const Paso = ({ v, poner, u, salto = 1, nombre }: { v: number | null | undefined; poner: (v: number) => void; u: string; salto?: number; nombre: string }) => <div className="fp-paso" role="group" aria-label={nombre}><BotonIcono n="menos" nombre="Menos" onClick={() => poner(Math.max(salto, (v ?? 10) - salto))} /><b>{v == null ? '—' : num(v, v % 1 ? 1 : 0)} <small>{u}</small></b><BotonIcono n="mas" nombre="Más" onClick={() => poner((v ?? 9) + salto)} /></div>
const SI = [['si', 'Sí'], ['no', 'No']] as const
const AMPERIOS = (c: Clase) => (c === 'fusible' ? [10, 12, 15, 20, 25, 30, 32] : c === 'seccionador' ? [16, 25, 32, 40, 63] : c === 'medidor' || c === 'tablero' ? ESTANDAR.filter((a) => a >= 60 && a <= 1200) : ESTANDAR)
/** Los campos de cada clase, y nada más. */
function CamposPieza({ p, n, poner, D }: { p: Pieza; n: Nota; poner: (n: Nota) => void; D: Datos }) {
  const x = { ...p, ...n }, lleva = ['breaker', 'fusible', 'seccionador', 'tablero', 'transferencia', 'bypass', 'medidor'].includes(p.clase)
  return <>
    {p.clase === 'medidor' && <Campo t="¿Cuelga algo antes del inversor?"><Grupo nombre="Cuelga algo antes del inversor" v={x.directo === true ? 'no' : x.directo === false ? 'si' : ''} poner={(v) => poner({ directo: v === 'no' })} de={[['no', 'Nada'], ['si', 'Algo']]} /></Campo>}
    {p.clase === 'medidor' && <Campo t="Qué enseña"><Grupo nombre="Qué enseña el medidor" v={x.registros ?? ''} poner={(v) => poner({ registros: v as 'dos' })} de={[['dos', 'Dos cifras'], ['neto', 'Una sola']]} /></Campo>}
    {p.clase === 'bypass' && <Campo t="¿Está puesto?"><Grupo nombre="Está puesto" v={x.puesto === true ? 'si' : x.puesto === false ? 'no' : ''} poner={(v) => poner({ puesto: v === 'si' })} de={SI} /></Campo>}
    {p.clase === 'transferencia' && <Campo t="Toma de"><Grupo nombre="Toma de" v={x.posicion ?? ''} poner={(v) => poner({ posicion: v })} de={D.inst.cables.filter((c) => c.a === p.id).map((c) => { const q = D.inst.piezas.find((z) => z.id === c.de)!; return [c.de, /generador/.test(c.de) ? 'El generador' : q.clase === 'breaker' || q.clase === 'medidor' ? 'La red' : q.nombre] as [string, string] })} /></Campo>}
    {lleva && <Campo t={p.clase === 'tablero' ? 'De cuánto es la barra' : 'De cuánto es'}><Tira nombre="Amperios" de={AMPERIOS(p.clase)} v={x.amperios} u=" A" poner={(v) => poner({ amperios: v })} /></Campo>}
    {p.clase === 'breaker' && <Campo t="Polos"><Grupo nombre="Polos" v={String(x.polos ?? '')} poner={(v) => poner({ polos: +v as 2 })} de={[['1', '1'], ['2', '2'], ['3', '3']]} /></Campo>}
    {['protector', 'tierra'].includes(p.clase) && <Campo t="Cómo está"><Grupo nombre="Cómo está" v={x.visto?.estado ?? ''} poner={(v) => poner({ visto: { estado: v as 'bien', fecha: hoyIso() } })} de={[['bien', 'Bien'], ['mal', 'Mal']]} /></Campo>}
  </>
}
function CamposCable({ c, n, poner }: { c: Cable; n: Nota; poner: (n: Nota) => void }) {
  const x = { ...c, ...n }, a = aguantaCable(x as Cable)
  return <><Campo t="Calibre"><Tira nombre="Calibre" de={CALIBRES} v={x.calibre} poner={(v) => poner({ calibre: v, material: x.material ?? 'cobre' })} /></Campo>
    <div className="fp-dos"><Campo t="Material"><Grupo bajo nombre="Material" v={x.material ?? ''} poner={(v) => poner({ material: v as 'cobre' })} de={[['cobre', 'Cobre'], ['aluminio', 'Aluminio']]} /></Campo><Campo t="Va"><Grupo bajo nombre="Por dónde va" v={x.va ?? ''} poner={(v) => poner({ va: v as 'tubo' })} de={[['tubo', 'En tubo'], ['aire', 'Al aire']]} /></Campo></div>
    <div className="fp-dos"><Campo t="Largo"><Paso nombre="Largo" v={x.largoM} u="m" poner={(v) => poner({ largoM: v })} /></Campo><Campo t="Por polo"><Grupo bajo nombre="Cables por polo" v={String(x.porPolo ?? 1)} poner={(v) => poner({ porPolo: +v })} de={[['1', '1'], ['2', '2'], ['3', '3']]} /></Campo></div>
    {a && <p className="etiqueta tinta2">{a.tipo === 'estimado' ? '≈ ' : ''}{num(a.valor, 0)} A aguanta</p>}</>
}
/** La hoja de anotar una pieza o un cable. Solo se guarda lo que se tocó. */
function Anotar({ p, c, D, A, cerrar, junto }: { p?: Pieza; c?: Cable; D: Datos; A: Acciones; cerrar: () => void; /** Los que van en paralelo con este, él incluido. */ junto?: Id[] }) {
  const id = (p ?? c)!.id, sin = junto?.filter((q) => gana(D, q)) ?? [], faltan = sin.length > 1 && sin.includes(id), [varios, para] = useState(faltan), a = junto && varios ? (faltan ? sin : junto) : [id]
  const [n, poner] = useState<Nota>({}), mas = (q: Nota) => poner({ ...n, ...q }), prop = p && propuestas(D.inst).find((q) => q.pieza === p.id), usa = prop?.lleva.amperios
  return <div className="celda fp-a">{prop && usa && !p.anotado && <button type="button" className="fp-prop" onClick={() => A.guardar(anota(D.p, id, { amperios: usa, cuantos: prop.lleva.cuantos, dentro: prop.inversor, polos: p.clase === 'breaker' && p.id === 'breaker-bateria' ? 1 : 2 }, A.quien, HOY_MS), 'Anotado')}><Icono n="documento" t={20} /><span className="crece"><b>{prop.lleva.cuantos > 1 ? `${prop.lleva.cuantos} de ` : ''}{usa} A, dentro del inversor</b><small>{prop.fuente.titulo}</small></span><Icono n="hecho" t={20} /></button>}
    {p ? <CamposPieza p={p} n={n} poner={mas} D={D} /> : <CamposCable c={c!} n={n} poner={mas} />}
    {junto && junto.length > 1 && <Campo t="Para"><Grupo bajo nombre="Para cuántos" v={varios ? 'varios' : 'uno'} poner={(v) => para(v === 'varios')} de={[['varios', faltan && sin.length < junto.length ? `Los ${sin.length} que faltan` : `Los ${junto.length}`], ['uno', 'Solo este']]} /></Campo>}
    <div className="fila fp-ab"><button type="button" className="bt chico tono" onClick={cerrar}>Cancelar</button><button type="button" className="bt chico en-sol crece" disabled={!Object.keys(n).length} onClick={() => { A.guardar(a.reduce((q, x) => anota(q, x, n, A.quien, HOY_MS), D.p), 'Anotado'); cerrar() }}>Anotar</button></div></div>
}
/** Lo que marca el medidor ahora: un número y una foto. Con la anterior se sabe si algo se fue por donde el inversor no ve. */
function Marca({ D, A }: { D: Datos; A: Acciones }) {
  const u = D.p.lecturas.at(-1), m = D.aparte.marca, [v, poner] = useState(''), [w, ponerE] = useState(''), [foto, tomar] = useState<string | null>(null), [abre, abrir] = useState(false), cifra = (q: string) => parseInt(q.replace(/\D/g, ''), 10), n = cifra(v), dos = D.inst.piezas.find((q) => q.clase === 'medidor')?.registros === 'dos', e = cifra(w), fuera = () => { abrir(false); poner(''); ponerE(''); tomar(null) }, dif = m && m.valor !== null && Number.isFinite(n) ? n - m.valor : null
  return <div className="bloque"><div className="celda fp-med"><span className="fp-con" aria-label="Lo que debería marcar">{m && m.valor !== null ? <><i>≈</i>{num(m.valor, 0)}<small>kWh</small></> : <span className="tinta2">—<small>kWh</small></span>}</span>{u ? <span className="etiqueta tinta2">{num(u.kwh, 0)} el {fecha(HOY_MS - u.hace * DIA_MS)}, {u.quien}</span> : <span className="etiqueta tinta2">Nadie ha anotado lo que marca</span>}
    {m && m.valor === null && u && <span className="etiqueta tinta2">{PORQUES[m.porque].texto}</span>}</div>
    {A.puede && (abre ? <form className="celda fp-a" onSubmit={(ev) => { ev.preventDefault(); if (!Number.isFinite(n)) return; A.guardar(conLectura(D.p, { kwh: n, entregado: dos && Number.isFinite(e) ? e : null, foto }, A.quien), 'Lectura anotada'); fuera() }}>
      <label className="fp-num"><span className={dos ? 'fp-cual' : 'oculto'}>{dos ? 'Consumido' : 'Lo que marca'}</span><input autoFocus inputMode="numeric" placeholder={m && m.valor !== null ? num(m.valor, 0) : '00 000'} value={v} onChange={(e) => poner(e.target.value.replace(/[^\d ,.]/g, '').slice(0, 9))} /><small>kWh</small></label>
      {dos && <label className="fp-num"><span className="fp-cual">Entregado</span><input inputMode="numeric" placeholder="00 000" value={w} onChange={(q) => ponerE(q.target.value.replace(/[^\d ,.]/g, '').slice(0, 9))} /><small>kWh</small></label>}
      {dif !== null && Math.abs(dif) > 15 && <p className="etiqueta">{dif > 0 ? `${num(dif, 0)} kWh que el inversor no vio` : u && n < u.kwh ? 'Marca menos que la vez anterior' : `${num(-dif, 0)} kWh menos de lo que debía`}</p>}
      <BotonFoto t={foto ? 'Con foto' : 'Foto del medidor'} on={!!foto} hecho={tomar} />
      <div className="fila fp-ab"><button type="button" className="bt chico tono" onClick={fuera}>Cancelar</button><button type="submit" className="bt chico en-sol crece" disabled={!Number.isFinite(n)}>Anotar</button></div></form>
      : <div className="celda fp-b"><button type="button" className="bt chico en-sol crece" onClick={() => abrir(true)}><Icono n="mas" t={18} />Anotar lo que marca</button></div>)}</div>
}

// ── Un cable, estirado ──
const gana = (D: Datos, id: Id) => D.faltan.find((f) => f.donde === id)?.gana
export const datoPieza = (p: Pieza) => (p.clase === 'pinza' ? (p.anotado ? 'puesta' : '—') : p.visto ? `${p.visto.estado === 'bien' ? 'Bien' : 'Mal'} el ${fechaDia(p.visto.fecha)}` : p.amperios ? `${(p.cuantos ?? 1) > 1 ? `${p.cuantos} × ` : ''}${num(p.amperios, 0)} A${p.polos ? `, ${p.polos} ${p.polos > 1 ? 'polos' : 'polo'}` : ''}` : '—')
export const datoCable = (c: Cable) => (c.calibre ? `${(c.porPolo ?? 1) > 1 ? `${c.porPolo} × ` : ''}${c.calibre}${c.largoM ? `, ${num(c.largoM, c.largoM % 1 ? 1 : 0)} m` : ''}` : '—')
function Tramo({ c, junto, n, distintos, g, D, A, abierto, abrir }: { c: Cable; junto: Id[]; n: number; /** Están todos anotados y no dicen lo mismo. */ distintos?: boolean; /** Lo que se gana al anotarlo, si no se ha dicho ya más arriba. */ g?: string; D: Datos; A: Acciones; abierto: Id | null; abrir: (id: Id | null) => void }) {
  const [pone, poner] = useState(false), a = D.a.cables[c.id], tope = limites(D.inst)[c.id]?.[0]?.valor, dato = c.puerto === 'datos', calle = c.de === 'calle', f = !!gana(D, c.id), caida = a?.caida
  if (dato) return <li className="fp-cable dato"><i /><div className="fp-r"><b>RS485</b></div></li>
  return <li className={`fp-cable ${f ? 'falta' : ''}`}><i />{calle ? <div className="fp-r"><span className="tinta2">De la distribuidora</span></div> : <button type="button" className="fp-r" aria-expanded={abierto === c.id} disabled={!A.puede} onClick={() => abrir(abierto === c.id ? null : c.id)}><b>{n > 1 ? `${n} × ` : ''}{distintos ? 'distintos' : datoCable(c)}</b>{caida && caida.valor !== null && caida.valor > 0.002 && <small className="tinta2">≈ {num(caida.valor * 100, 1)} % se pierde</small>}{f && g && <small>{g}</small>}</button>}
    {!calle && tope && a && a.uso.valor !== null && a.uso.valor > 0.8 ? <Uso p={a} a={tope} /> : null}
    {A.editando && !calle && <><button type="button" className="fp-mas" aria-expanded={pone} aria-label="Poner una pieza aquí" onClick={() => poner(!pone)}><Icono n="mas" t={18} /></button>{pone && <div className="fp-pone">{(['breaker', 'seccionador', 'fusible', 'tablero', 'pinza', 'transformador'] as Clase[]).map((q) => <button type="button" key={q} onClick={() => { const [p2, id] = mete(D.p, c.id, { clase: q, nombre: NOMBRE_CLASE[q], anotado: null }); A.guardar(p2, `${NOMBRE_CLASE[q]} puesto`); poner(false); abrir(id) }}><Simbolo clase={q} t={26} />{NOMBRE_CLASE[q]}</button>)}</div>}</>}
    {abierto === c.id && <Anotar c={c} junto={junto} D={D} A={A} cerrar={() => abrir(null)} />}</li>
}
function Protege({ L, calla, D, A, abierto, abrir }: { L: Pieza[]; /** Ya se dijo más arriba lo que se gana. */ calla?: boolean; D: Datos; A: Acciones; abierto: Id | null; abrir: (id: Id | null) => void }) {
  const p = L[0]!, mira = L.find((q) => q.id === abierto) ?? null, a = D.a.piezas[p.id], falta = L.find((q) => gana(D, q.id)), f = !!falta, dicho = new Set(L.map(datoPieza)).size === 1 ? datoPieza(p) : L.every((q) => q.amperios) ? 'distintos' : `${L.filter((q) => q.amperios).length} de ${L.length}`, av = avisos(D.inst, []).filter((q) => L.some((z) => z.id === q.donde)), peor = L.map((q) => D.a.piezas[q.id]).filter((q) => q && q.corriente.valor !== null).sort((x, y) => (y!.corriente.valor ?? 0) - (x!.corriente.valor ?? 0))[0] ?? a
  const borra = saca(D.p, p.id)
  return <li className={`fp-pieza ${f ? 'falta' : ''} ${av.length ? 'aviso' : ''}`}><i className="fp-s"><Simbolo clase={p.clase} t={24} /></i><button type="button" className="fp-r" aria-expanded={L.some((q) => q.id === abierto)} disabled={!A.puede} onClick={() => abrir(mira ? null : (falta ?? p).id)}><span className="fila entre"><b>{L.length > 1 ? `${L.length} × ${NOMBRE_CLASE[p.clase].toLowerCase()}` : p.nombre}</b><span className={p.anotado ? '' : 'tinta2'}>{dicho}</span></span>{falta && !calla && !falta.anotado && <small>{gana(D, falta.id)}</small>}{!f && L.length === 1 && <Anotado a={p.anotado} />}</button>
    {L.every((q) => q.amperios) && p.clase !== 'pinza' && <Uso p={peor} a={p.amperios} />}
    {av.map((q) => <p key={q.que} className="fp-av"><Icono n="alerta" t={18} /><span>{q.texto}<small>{q.fuente.titulo}</small></span></p>)}
    {mira && <><Anotar key={mira.id} p={mira} junto={L.length > 1 ? L.map((q) => q.id) : undefined} D={D} A={A} cerrar={() => abrir(null)} />{L.length > 1 && <div className="fp-otros" role="group" aria-label="Cuál">{L.map((q, i) => <button type="button" key={q.id} aria-pressed={q === mira} onClick={() => abrir(q.id)}>{i + 1}</button>)}</div>}{A.editando && L.length === 1 && borra && <button type="button" className="bt chico tono fp-quita" onClick={() => { A.guardar(borra, `${p.nombre} fuera`); abrir(null) }}><Icono n="cerrar" t={18} />Quitar del dibujo</button>}</>}</li>
}
/** Lo que hay entre dos equipos, en orden: cada cable con su calibre y cada protección con lo que lleva. */
function DeHilo({ h, D, A }: { h: Hilo; D: Datos; A: Acciones }) {
  const [abierto, abrir] = useState<Id | null>(null), G = (id: Id) => D.e.grupos.find((g) => g.id === id)!, punta = (id: Id) => <li className="fp-punta"><i className="fp-s">{G(id).union ? null : <Simbolo clase={G(id).clase} de={G(id).piezas[0]} t={26} />}</i><span className="fp-r"><b>{G(id).union ? 'Se reparte aquí' : nombreDe(G(id))}</b></span></li>
  const nivel: { cables: Cable[]; pieza?: Pieza[] }[] = []; let de = G(h.de).piezas.map((p) => p.id)
  for (const g of [...h.pasa, null]) { const C = h.cables.filter((c) => de.includes(c.de)); nivel.push({ cables: C, pieza: g?.piezas }); if (g) de = g.piezas.map((p) => p.id) }
  const dicho = new Set<string>(), /** Lo que se gana se dice una vez por ficha. */ una = (t?: string) => (!t || dicho.has(t) ? undefined : (dicho.add(t), t))
  const v = D.pintura.h[h.id]!, primera = h.cables.find((c) => G(h.de).piezas.some((p) => p.id === c.de)), a = primera && D.a.cables[primera.id], ultima = nivel.at(-1)!.cables[0], uno = nivel[0]!.cables.length === 1 ? a : ultima && nivel.at(-1)!.cables.length === 1 ? D.a.cables[ultima.id] : null
  const varios = !uno && nivel[0]!.cables.length > 1 ? nivel[0]!.cables : null
  return <>{v.color !== 'nada' && D.aparte.link && varios && <div className="bloque"><Dato n={`Potencia, entre ${varios.length === 2 ? 'los dos' : `los ${varios.length}`}`} v={sumaDe(v.kw, varios.map((c) => D.a.cables[c.id]?.potencia))} u="kW" k={0.001} />{varios.length <= 6 && <DeCada C={varios} D={D} abrir={A.abrir} />}</div>}
    {v.color !== 'nada' && D.aparte.link && !varios && <div className="bloque fp-tres"><Dato n="Potencia" v={uno?.potencia ?? (v.kw === null ? a?.potencia : { valor: v.kw * 1000, tipo: 'calculado' })} u="kW" k={0.001} /><Dato n="Tensión" v={a?.tension} u="V" /><Dato n="Corriente" v={uno?.corriente ?? a?.corriente} u="A" /></div>}
    <div className="bloque" style={{ ['--hilo' as string]: `var(--${{ sol: 'sol', bateria: 'bateria', calle: 'calle', nada: 'bien' }[v.color]})` }}>{v.abierto && <p className="celda fp-suelto"><Icono n="suelto" t={24} /><span><b>Desconectado en el inversor</b>Hay tensión y no pasa corriente</span></p>}<ol className="celda fp-l">{punta(h.de)}{nivel.map((q, i) => { const iguales = new Set(q.cables.map(datoCable)).size === 1, c = (iguales ? null : q.cables.find((z) => gana(D, z.id))) ?? q.cables[0]; return [c && <Tramo key={`c${i}`} c={c} junto={q.cables.map((z) => z.id)} distintos={!iguales && !q.cables.some((z) => gana(D, z.id))} g={una(gana(D, c.id))} n={q.cables.length} D={D} A={A} abierto={abierto} abrir={abrir} />, q.pieza && <Protege key={`p${i}`} L={q.pieza} calla={!una(gana(D, (q.pieza.find((z) => gana(D, z.id)) ?? q.pieza[0]!).id))} D={D} A={A} abierto={abierto} abrir={abrir} />] })}{punta(h.a)}</ol>
      {h.ramas.length > 0 && <ol className="celda fp-l fp-ramas">{h.ramas.map((p) => <Protege key={p.id} L={[p]} D={D} A={A} abierto={abierto} abrir={abrir} />)}</ol>}</div></>
}
const FOTO: Partial<Record<Clase, string>> = { medidor: 'medidor', tablero: 'tablero', generador: 'generador' }
/** La ficha de lo que no tiene una propia: medidor, tableros, bypass, transferencia, generador, y todo lo que va por un cable. */
export function FichaPieza({ id, D, A, cerrar }: { id: Id; D: Datos; A: Acciones; cerrar: () => void }) {
  const [abre, abrir] = useState<Id | null>(null), h = D.e.hilos.find((q) => q.id === id), g = D.e.grupos.find((q) => q.id === id); if (!h && !g) return null
  const n = (q: Id) => { const x = D.e.grupos.find((z) => z.id === q)!; return x.union ? 'Derivación' : nombreDe(x) }, p = g?.piezas[0], a = p && D.a.piezas[p.id], preg = preguntas(D.inst, D.lee).find((q) => q.pieza === id), quita = p && A.editando ? saca(D.p, p.id) : null, faltaAqui = p ? D.faltan.filter((f) => f.donde === p.id && !f.datos.includes('lectura')) : []
  return <div className="insp fp">
    <div className="bloque"><div className={`celda insp-t fp-t ${h ? 'hilo' : ''}`}>{p && <span className="fp-foto">{FOTO[p.clase] ? <FotoEstudio id={FOTO[p.clase]!} estado={p.clase === 'tablero' ? 'abierto' : undefined} vista="tres-cuartos" alto={96} pantalla /> : <Simbolo clase={p.clase} de={p} t={64} />}</span>}<div className="crece"><h2 className="titular">{h ? <>{n(h.de)}<Icono n="derecha" t={20} />{n(h.a)}</> : p!.nombre}</h2>{p && <Anotado a={p.anotado} />}</div><BotonIcono n="cerrar" nombre="Cerrar" chico className="insp-x" onClick={cerrar} /></div></div>
    {preg && A.puede && <div className="bloque"><div className="celda fp-preg"><b className="subtitulo">{preg.texto}</b><div className="fila">{SI.map(([k, t]) => <button type="button" key={k} className="bt chico tono crece" onClick={() => A.guardar(anota(D.p, id, { puesto: k === 'si' }, A.quien, HOY_MS), 'Anotado')}>{t}</button>)}</div></div></div>}
    {h ? <DeHilo h={h} D={D} A={A} /> : <>
      {p!.clase === 'medidor' && <Marca D={D} A={A} />}
      {D.aparte.link && !['bypass'].includes(p!.clase) && <div className="bloque fp-tres"><Dato n="Potencia" v={a?.potencia} u="kW" k={0.001} /><Dato n="Tensión" v={a?.tension} u="V" /><Dato n={a?.alMenos ? 'Corriente, al menos' : 'Corriente'} v={a?.corriente} u="A" /></div>}
      {p!.amperios && a?.corriente.valor !== null ? <div className="bloque"><div className="celda"><Uso p={a} a={p!.amperios} /></div></div> : null}
      {!['carga', 'generador'].includes(p!.clase) && <div className="bloque"><div className="celda fp-que"><dl>{p!.clase !== 'bypass' && p!.clase !== 'transformador' && <div><dt>De cuánto es</dt><dd>{p!.amperios ? `${num(p!.amperios, 0)} A` : '—'}</dd></div>}{p!.clase === 'medidor' && <><div><dt>Antes del inversor</dt><dd>{p!.directo === true ? 'Nada' : p!.directo === false ? 'Cuelga algo' : '—'}</dd></div><div><dt>Enseña</dt><dd>{p!.registros === 'dos' ? 'Consumido y entregado' : p!.registros === 'neto' ? 'Una cifra' : '—'}</dd></div></>}{p!.clase === 'bypass' && <div><dt>Posición</dt><dd>{p!.puesto === true ? 'Puesto' : p!.puesto === false ? 'Sin poner' : '—'}</dd></div>}{p!.clase === 'transferencia' && <div><dt>Toma de</dt><dd>{p!.posicion ? (/generador/.test(p!.posicion) ? 'El generador' : 'La red') : '—'}</dd></div>}</dl>
        {faltaAqui.slice(0, 2).map((f) => <small key={f.gana} className="fp-gana">{f.gana}</small>)}{A.puede && abre !== p!.id && <button type="button" className={`bt chico ${faltaAqui.length ? 'en-sol' : 'tono'}`} onClick={() => abrir(p!.id)}>{p!.anotado ? 'Corregir' : 'Anotar'}</button>}</div>{abre === p!.id && <Anotar p={p!} D={D} A={A} cerrar={() => abrir(null)} />}</div>}
      {g!.ramas.length > 0 && <div className="bloque"><ol className="celda fp-l fp-ramas">{g!.ramas.map((q) => <Protege key={q.id} L={[q]} D={D} A={A} abierto={abre} abrir={abrir} />)}</ol></div>}
      {quita && <button type="button" className="bt chico tono fp-quita" onClick={() => { A.guardar(quita, `${p!.nombre} fuera`); cerrar() }}><Icono n="cerrar" t={18} />Quitar del dibujo</button>}</>}
  </div>
}
