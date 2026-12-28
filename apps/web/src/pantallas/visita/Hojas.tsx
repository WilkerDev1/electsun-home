import { useMemo, useState } from 'react'
import { encendida } from '../../datos/funciones.ts'
import { modelosDe, SUELTA } from '../../datos/app.ts'
import { aprox, type CasoProblema } from '../../datos/jornada.ts'
import { hayCorte } from '../../datos/corte.ts'
import { reloj } from '../../datos/modelo.ts'
import { enPalabras } from '../../datos/dicho.ts'
import { FRASES, type HallazgoV, type PuestoId, type Severidad, type TipoHallazgo } from '../../datos/visita.ts'
import { Icono, type NombreIcono } from '../../iconos'
import { Foto, Escaner } from './Camara'
import { Frases, NIVELES, Piezas, SelloNivel, type Vis } from './Campos'
import { nuevoId } from './datos.ts'

type Cierra = { cerrar: () => void }
export const NOMBRE_EQ: Record<string, string> = { paneles: 'Paneles', strings: 'Strings', inversor: 'Inversor', bateria: 'Batería', tablero: 'Protecciones', medidor: 'Red eléctrica', link: 'Electsun Link', llegada: 'La casa', corte: 'Corte', cierre: 'Cierre' }
const DE_EQ: Partial<Record<string, TipoHallazgo>> = { inversor: 'inversor', bateria: 'bateria', link: 'monitoreo' }
/** Una avería se cuenta tocando: qué tan grave, qué se ve, foto y cómo queda. */
export function Averia({ h, nueva, puesto, cerrar, d, hacer, abre }: Vis & Cierra & { h: HallazgoV; nueva: boolean; puesto: PuestoId }) {
  const [z, poner] = useState<HallazgoV>(() => ({ ...h, eq: h.campo ? h.eq : puesto, tipo: h.campo ? h.tipo : (DE_EQ[puesto] ?? h.tipo), campo: h.campo ?? `+${puesto}:${h.id}` })), F = d.t.fotos.filter((f) => f.campo === z.campo), listo = z.titulo.trim().length > 2 && !!z.queda, guarda = (q = z) => hacer.hallazgo({ ...q, titulo: q.titulo.trim() || 'Avería', foto: F.at(-1)?.id })
  const L = FRASES[z.tipo] ?? FRASES.averia!
  return <div className="vi-hoja"><h2 className="titular">{nueva ? 'Avería' : 'Cambiar la avería'}</h2>
    <input className="vi-in" value={z.titulo} onChange={(e) => poner({ ...z, titulo: e.target.value })} placeholder="Qué está mal" aria-label="Qué está mal" />
    <Frases L={L} v={z.nota} poner={(nota) => poner({ ...z, nota, titulo: z.titulo || (nota ? `${NOMBRE_EQ[puesto]}: ${nota.split('. ')[0]!.toLowerCase()}` : '') })} nombre="Qué se ve" />
    <div className="vi-niveles" role="group" aria-label="Qué tan grave">{(['baja', 'media', 'alta'] as Severidad[]).map((n) => <button type="button" key={n} aria-pressed={z.severidad === n} onClick={() => poner({ ...z, severidad: n })}><SelloNivel n={n} t={48} /><b>{NIVELES[n][2]}</b></button>)}</div>
    <div className="vi-hf">{F.map((f) => <button type="button" key={f.id} onClick={() => { guarda(); abre({ q: 'marcar', foto: f.id }) }} aria-label="Marcar o borrar la foto"><Foto f={f} d={d} alto={104} /></button>)}<button type="button" className="mas" onClick={() => { guarda(); abre({ q: 'camara', campo: z.campo! }) }}><Icono n="foto" t={30} />{F.length ? 'Otra' : 'Foto'}</button></div>
    <div className="vi-queda" role="group" aria-label="Cómo queda">{([['aqui', 'Arreglada', 'hecho'], ['pendiente', 'Queda pendiente', 'reloj']] as const).map(([k, t, n]) => <button type="button" key={k} aria-pressed={z.queda === k} className={k} onClick={() => poner({ ...z, queda: k })}><Icono n={n as NombreIcono} t={28} />{t}</button>)}</div>
    <div className="vi-hb">{!nueva && <button type="button" className="bt tono" onClick={() => { hacer.quitaHallazgo(z.id); cerrar() }}>Quitar</button>}<button type="button" className="bt en-sol crece" disabled={!listo} onClick={() => { guarda(); cerrar() }}>{z.titulo.trim().length < 3 ? 'Di qué está mal' : !z.queda ? 'Di cómo queda' : 'Guardar'}</button></div></div>
}
/** Lo que se le puede proponer al cliente, con el dato que lo justifica. El precio lo pone la oficina. */
export function Propuesta({ d, hacer, cerrar }: Vis & Cierra) {
  const [otra, poner] = useState(''), P = d.t.propuestas
  return <div className="vi-hoja"><h2 className="titular">{encendida('cotizaciones') ? 'Para cotizar' : 'Recomendar'}</h2><div className="bloque">{d.propuestas.map((q) => { const y = P.find((z) => z.que === q.que); return <button type="button" key={q.que} className="celda vi-prop" aria-pressed={!!y} onClick={() => (y ? hacer.quitaPropuesta(y.id) : hacer.propone({ id: nuevoId('p'), tipo: q.tipo, que: q.que, n: 1, por: q.por }))}><i><Icono n={y ? 'hecho' : 'mas'} t={26} /></i><span className="crece"><b>{q.que}</b><small>{q.por}</small></span></button> })}
    {P.filter((p) => !d.propuestas.some((q) => q.que === p.que)).map((p) => <button type="button" key={p.id} className="celda vi-prop" aria-pressed onClick={() => hacer.quitaPropuesta(p.id)}><i><Icono n="hecho" t={26} /></i><span className="crece"><b>{p.que}</b></span></button>)}</div>
    <div className="fila"><input className="vi-in" value={otra} onChange={(e) => poner(e.target.value)} placeholder="Otra cosa" aria-label="Otra propuesta" /><button type="button" className="bt tono" disabled={otra.trim().length < 3} onClick={() => { hacer.propone({ id: nuevoId('p'), tipo: 'mejora', que: otra.trim(), n: 1, por: '' }); poner('') }}><Icono n="mas" t={24} />Añadir</button></div>
    <div className="vi-hb"><button type="button" className="bt en-sol crece" onClick={cerrar}>{P.length ? `Listo, ${P.length}` : 'Listo'}</button></div></div>
}
/** Sale uno y entra otro. La serie se lee con la cámara. */
export function Cambio({ eq, d, hacer, cerrar }: Vis & Cierra & { eq: string }) {
  const e = d.equipos.find((q) => q.id === eq), sale = e ? `${e.marca} ${e.modelo}` : NOMBRE_EQ[eq]!, [entra, poner] = useState(sale), [serie, leida] = useState(''), [lee, leer] = useState(false)
  return <div className="vi-hoja"><h2 className="titular">Cambiar {NOMBRE_EQ[eq]!.toLowerCase()}</h2>
    {lee ? <Escaner hecho={(s) => { leida(s); leer(false) }} cerrar={() => leer(false)} /> : <><div className="vi-sale"><span><small>Sale</small><b>{sale}</b></span><Icono n="derecha" t={28} /><span><small>Entra</small><b>{entra || '—'}</b></span></div>
      <input className="vi-in" value={entra} onChange={(q) => poner(q.target.value)} placeholder="Modelo nuevo" autoCapitalize="characters" spellCheck={false} aria-label="Modelo nuevo" list="vi-modelos" /><datalist id="vi-modelos">{modelosDe(eq).map((m) => <option key={m} value={m} />)}</datalist><div className="fila"><input className="vi-in" value={serie} onChange={(q) => leida(q.target.value.toUpperCase())} placeholder="Serie" autoCapitalize="characters" autoCorrect="off" spellCheck={false} autoComplete="off" aria-label="Serie del equipo nuevo" /><button type="button" className="bt" onClick={() => leer(true)}><Icono n="escanear" t={24} />Leer</button></div>
      <div className="vi-hb"><button type="button" className="bt en-sol crece" disabled={!serie.trim() || !entra.trim()} onClick={() => { hacer.cambio({ id: nuevoId('c'), eq, que: NOMBRE_EQ[eq]!, sale, entra: entra.trim(), serie: serie.trim(), h: d.ahora }); cerrar() }}>{serie.trim() ? 'Guardar el cambio' : 'Falta la serie'}</button></div></>}</div>
}
/** Todo lo que impide cerrar, agrupado por equipo. Tocar lleva justo ahí. */
export function Faltan({ d, ve }: { d: Vis['d']; ve: (puesto: PuestoId, clave: string) => void }) {
  const G = d.L.map((q) => ({ q, F: d.cuentas[q.id]!.F, c: d.cuentas[q.id]! })).filter((g) => g.F.length)
  return <div className="vi-hoja"><h2 className="titular">{d.faltan.length ? `Faltan ${d.faltan.length}` : 'No falta nada'}</h2>{G.map(({ q, F, c }) => <section key={q.id} className="bloque"><div className="celda vi-op-t"><h3 className="vi-p">{q.nombre}</h3>{c.candado && <span className="pildora gris"><Icono n="corte" t={14} />Con el corte hecho</span>}</div>{F.map((f) => <button type="button" key={f.clave + f.texto} className="celda vi-ir" onClick={() => ve(q.id, f.clave)}><span className="crece">{f.texto}</span><Icono n="derecha" t={22} /></button>)}</section>)}</div>
}
const CASOS: [CasoProblema, NombreIcono, string][] = [['nadie', 'casa', 'No hay nadie'], ['pieza', 'llave', 'Falta una pieza'], ['tiempo', 'reloj', 'No me da tiempo'], ['no_puedo', 'pausa', 'No puedo seguir hoy']]
const PORQUE = ['Me siento mal', 'Se dañó el vehículo', 'Emergencia', 'Está lloviendo']
/** «Tengo un problema»: cada caso enseña qué pasa con el resto del día antes de aceptarlo, y se deshace. */
export function Problema({ caso: ini, d, hacer, abre, cerrar, llamar, sale }: Vis & Cierra & { caso?: CasoProblema; llamar: () => void; /** La visita dejó de estar abierta. */ sale: () => void }) {
  const [caso, poner] = useState<CasoProblema | undefined>(ini), [mas, sumar] = useState(1), [suelta, soltar] = useState<string[]>([]), [por, decir] = useState(''), corte = hayCorte(d.estadoCorte) && !d.t.apagado, ef = useMemo(() => (caso ? hacer.prevee(caso, caso === 'tiempo' ? { extra: mas, suelta } : {}) : []), [caso, mas, suelta]) // eslint-disable-line
  const piezas = d.piezas.filter((p) => d.t.piezas[p.valor]).map((p) => p.etiqueta), detalle = caso === 'nadie' ? 'No había nadie' : caso === 'pieza' ? `Falta: ${piezas.join(', ').toLowerCase()}` : caso === 'tiempo' ? `Se alarga ${mas === 0.5 ? 'media hora' : `${mas} h`}` : por, listo = caso === 'pieza' ? piezas.length > 0 : caso === 'no_puedo' ? !!por : true
  if (!caso) return <div className="vi-hoja"><h2 className="titular">Tengo un problema</h2><div className="vi-casos">{CASOS.filter(([k]) => d.t.fase !== 'lista' || k === 'no_puedo' || k === 'tiempo').map(([k, n, t]) => <button type="button" key={k} onClick={() => poner(k)}><Icono n={n} t={32} /><b>{t}</b></button>)}</div></div>
  return <div className="vi-hoja"><div className="fila">{!ini && <button type="button" className="ic claro" aria-label="Volver" onClick={() => poner(undefined)}><Icono n="izquierda" /></button>}<h2 className="titular">{CASOS.find(([k]) => k === caso)![2]}</h2></div>
    {caso === 'nadie' && <button type="button" className="bt vi-ancho" onClick={llamar}><Icono n="telefono" t={24} />Llamar a {d.item.cliente}</button>}
    {caso === 'pieza' && <Piezas d={d} hacer={hacer} abre={abre} titulo="Qué falta" />}
    {caso === 'tiempo' && <div className="vi-mas-h" role="group" aria-label="Cuánto más">{[0.5, 1, 2].map((n) => <button type="button" key={n} aria-pressed={mas === n} onClick={() => sumar(n)}><b>{n === 0.5 ? '30' : n}</b>{n === 0.5 ? 'min' : 'h'}</button>)}</div>}
    {caso === 'no_puedo' && <div className="vi-chips" role="group" aria-label="Por qué">{PORQUE.map((q) => <button type="button" key={q} aria-pressed={por === q} onClick={() => decir(q)}>{q}</button>)}</div>}
    {corte && (caso === 'pieza' || caso === 'no_puedo') && <div className="celda vi-vivo suelta"><b className="vi-p">El sistema está apagado</b><p>Enciéndelo o déjalo apagado a propósito antes de irte.</p><button type="button" className="bt tono" onClick={() => { hacer.paso('corte'); cerrar() }}>Ir al corte</button></div>}
    <section className="bloque" aria-label="Qué pasa con el día">{caso !== 'tiempo' && <div className="celda vi-ef"><span className="crece"><b>{d.item.nombre}</b><small>{caso === 'pieza' ? 'Vuelve a la oficina con todo lo anotado. La segunda visita sigue donde está' : caso === 'nadie' ? 'Vuelve a la oficina para darle otro día' : 'Vuelve a la oficina'}</small></span></div>}
      {ef.map((q) => <div key={q.p.id} className={`celda vi-ef ${q.rompe ? 'rompe' : ''}`}><span className="crece"><b>{q.p.item.nombre}</b><small>{q.ahora === null ? 'Vuelve a la oficina' : `${q.p.dicho && q.p.tarde > 0 ? `Se le dijo ${enPalabras(q.p.dicho)}. ` : ''}Llegas ≈ ${reloj(aprox(q.ahora))}`}</small></span>{SUELTA && caso === 'tiempo' && q.rompe && q.ahora !== null && <button type="button" className="bt tono" onClick={() => soltar([...suelta, q.p.id])}>Soltarla</button>}{q.ahora !== null && !q.rompe && <s>{reloj(aprox(q.antes))}</s>}</div>)}{!ef.length && caso === 'tiempo' && <div className="celda vi-ef"><span className="crece"><b>Lo demás aguanta</b><small>Nadie espera más de lo que se le dijo</small></span></div>}</section>
    <div className="vi-hb"><button type="button" className="bt en-sol crece" disabled={!listo || (corte && caso !== 'tiempo' && caso !== 'nadie')} onClick={() => { hacer.problema(caso, detalle, { extra: caso === 'tiempo' ? mas : undefined, suelta }); cerrar(); if (caso !== 'tiempo') sale() }}>{caso === 'tiempo' ? 'Avisar a la oficina' : caso === 'no_puedo' ? 'Devolver el día' : 'Dejar la visita'}</button></div></div>
}
