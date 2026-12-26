import type { ReactNode } from 'react'
import type { DatosInforme } from '../../datos/informe.ts'
import { duracion, num, reloj } from '../../datos/modelo.ts'
import { Vista } from '../../escena/Escena'
import { Icono, type NombreIcono } from '../../iconos'
import { Insignia } from '../../ui/base'
import { SelloNivel } from '../visita/Campos'
import { Foto } from '../visita/Camara'
import { Trazos } from '../visita/dibujos'

const ICONO: Record<string, NombreIcono> = { paneles: 'panel', strings: 'equipos', inversor: 'inversor', bateria: 'bateria', tablero: 'escudo', medidor: 'poste', link: 'link' }
/** El informe tal como lo recibe el cliente. Lo ven a la vez el técnico mientras escribe, quien firma y, después, el cliente en su app. */
export function Informe({ d, pide, corto }: { d: DatosInforme; /** El cliente pide el precio de una propuesta; sin esto no hay botón. */ pide?: (que: string) => void; /** Para firmar: solo lo que la persona tiene que saber. */ corto?: boolean }) {
  const F = { item: d.item, equipos: d.equipos, ahora: 12 }, bien = !d.pendientes && !d.apagado, top = Math.max(...d.strings, 1)
  return <article className={`informe ${corto ? 'corto' : ''}`} aria-label={`Informe: ${d.titulo}, ${d.fecha}`}>
    {!corto && <div className="inf-e"><Vista escena={d.item.escena} tipo={d.item.tipo} hora={11.5} ancho={960} zoom={1.150} /></div>}
    <div className="bloque"><div className={`celda inf-c ${bien ? 'bien' : 'sol'}`}><Insignia n={bien ? 'hecho' : 'alerta'} de={bien ? 'galleta12' : 'pentagono'} a="circulo" t={64} fondo={bien ? 'var(--bien)' : 'var(--sol)'} tinta={bien ? 'var(--celda)' : '#2B1700'} icono={34} /><span className="crece"><h2 className="titular">{d.apagado ? 'Queda apagado' : bien ? 'Todo queda bien' : d.pendientes === 1 ? 'Queda una cosa pendiente' : `Quedan ${d.pendientes} cosas pendientes`}</h2><p>{d.titulo}, {d.fecha}</p></span></div>
      <div className="celda"><p className="inf-r">{d.resumen || '—'}</p><p className="inf-t"><span className="inf-ini">{d.tecnico.ini}</span>{d.tecnico.nombre}{d.dura !== null && `, ${duracion(d.dura)}`}</p></div></div>
    {d.averias.length > 0 && <div className="bloque">{d.averias.map((h) => <div className="celda inf-a" key={h.id}><div className="fila" style={{ gap: 12 }}><SelloNivel n={h.severidad} t={40} /><span className="crece"><b className="subtitulo">{h.titulo}</b>{h.nota && <small className="tinta2">{h.nota}</small>}</span><span className={`pildora ${h.queda === 'aqui' ? 'bien' : 'aviso'}`}>{h.queda === 'aqui' ? 'Arreglada' : 'Pendiente'}</span></div>{h.fotos.length > 0 && <div className="inf-f">{h.fotos.slice(0, 3).map((f) => <Foto key={f.id} f={f} d={F} alto={h.fotos.length > 1 ? 120 : 170} crece={h.fotos.length === 1} />)}</div>}</div>)}</div>}
    <div className="bloque"><div className="inf-g">{d.revisado.map((q) => <div className="celda" key={q.id}><span className={`inf-i ${q.nota}`}><Icono n={ICONO[q.id] ?? 'hecho'} t={24} /><i><Icono n={q.nota === 'bien' || q.nota === 'aviso' ? 'hecho' : 'alerta'} t={13} /></i></span><b>{q.nombre}</b><small className="tinta2">{q.dice}</small></div>)}</div>
      {d.strings.length > 1 && !corto && <div className="celda"><div className="fila entre"><b className="subtitulo">Lo que da cada grupo de paneles</b><span className="etiqueta tinta2">A</span></div><div className="inf-s">{d.strings.map((v, i) => <span key={i}><b>{num(v)}</b><i style={{ height: `${Math.max(3, (v / top) * 100)}%` }} className={v < top * 0.8 ? 'mal' : ''} /><small>{i + 1}</small></span>)}</div></div>}</div>
    {!corto && d.parejas.length > 0 && <div className="bloque">{d.parejas.map((p) => <div className="celda inf-p" key={p.t}><b className="subtitulo">{p.t}</b><div className="inf-d"><figure><Foto f={p.antes} d={F} alto={168} /><figcaption>Antes</figcaption></figure><figure><Foto f={p.despues} d={F} alto={168} /><figcaption>Después</figcaption></figure></div></div>)}</div>}
    {(d.cambios.length > 0 || d.piezas.length > 0) && <div className="bloque">{d.cambios.map((c) => <div className="celda inf-l" key={c.serie}><Icono n="equipos" t={24} /><span className="crece"><b>{c.que}: {c.entra}</b><small className="tinta2">Serie {c.serie}</small></span></div>)}{d.piezas.map((p) => <div className="celda inf-l" key={p.t}><Icono n="llave" t={24} /><b className="crece">{p.t}</b><b className="cifra-s">{p.n}</b></div>)}</div>}
    {d.propuestas.length > 0 && <div className="bloque"><div className="celda"><h3 className="subtitulo">Te recomendamos</h3></div>{d.propuestas.map((p) => <div className="celda inf-l" key={p.que}><span className="crece"><b>{p.que}</b>{p.por && <small className="tinta2">{p.por}</small>}</span>{pide && <button type="button" className="bt chico tono" onClick={() => pide(p.que)}>Pedir precio</button>}</div>)}</div>}
    {(d.proxima || d.firma) && <div className="bloque"><div className={d.proxima && d.firma ? 'dos' : ''}>{d.proxima && <div className="celda"><small className="etiqueta tinta2">Próxima visita</small><b className="cifra-s">{d.proxima}</b></div>}{d.firma && <Firmado f={d.firma} />}</div></div>}
  </article>
}
const Firmado = ({ f }: { f: NonNullable<DatosInforme['firma']> }): ReactNode => <div className="celda inf-x">{'ausente' in f ? <><small className="etiqueta tinta2">Firma</small><b className="cifra-s">No estaba</b></> : <><Trazos L={f.trazo.split('|')} w={200} h={80} nombre={`Firma de ${f.nombre}`} /><small className="etiqueta tinta2">{f.nombre}, {reloj(f.h)}</small></>}</div>
