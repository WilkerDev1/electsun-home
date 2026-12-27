import { desdeCuando } from '../../datos/ficha.ts'
import { cieloArriba, useBarra } from '../../nativo/barras.ts'
import { useState } from 'react'
import { avisaCliente, dibujoDe, kmTexto } from '../../datos/app.ts'
import { aprox } from '../../datos/jornada.ts'
import { comoLlegar } from '../../datos/flota.ts'
import { enPalabras } from '../../datos/dicho.ts'
import { duracion, fraccionDia, reloj, sol } from '../../datos/modelo.ts'
import { DibujoEquipo } from '../../dibujos/equipos'
import { Cielo } from '../../escena/Cielo'
import { Luces, usePaquete } from '../../escena/Escena'
import { Icono } from '../../iconos'
import { useAncho } from '../../movimiento'
import { BotonIcono } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'
import { Furgoneta } from './dibujos'
import { Guardado } from './Guardado'
import type { Vis } from './Campos'
import { BotonProblema } from '../../ui/problema.tsx'

/** La carretera hasta la casa. La furgoneta sale al marcar «Salgo»; no dice dónde va, porque no se sigue a nadie. */
function Camino({ d, alto }: { d: Vis['d']; alto: number }) {
  const [ref, { w }] = useAncho<HTMLDivElement>(390), x = d.item, pq = usePaquete(x.escena), c = pq?.caja ?? [0.15, 0.3, 0.92, 0.85], va = d.t.fase === 'camino', noche = sol(d.ahora).altura < -0.6, suelo = alto - 54, W = Math.min((w * (w > 700 ? 0.44 : 0.72)) / (c[2]! - c[0]!), (w > 700 ? (alto - 150) * 1.200 : alto - 240) / (c[3]! - c[1]!)), H = (W * 1250) / 1500, ox = w - 14 - c[2]! * W, oy = suelo + 12 - c[3]! * H
  useBarra(cieloArriba(d.ahora, 0.25))
  return <div ref={ref} className="vi-camino" style={{ height: alto }} data-va={va} data-noche={noche}><Cielo h={d.ahora} nubes={0.25} corte={70} ancho={w} hasta={noche ? '#0C1626' : '#DCE9F2'} />
    <svg className="vi-lomas" width={w} height={alto} aria-hidden><path d={`M0 ${suelo - 34}C${w * 0.2} ${suelo - 78} ${w * 0.32} ${suelo - 60} ${w * 0.46} ${suelo - 38}S${w * 0.8} ${suelo - 70} ${w} ${suelo - 44}V${alto}H0Z`} fill={noche ? '#14233C' : '#B9D3DC'} /><path d={`M0 ${suelo - 12}C${w * 0.24} ${suelo - 30} ${w * 0.5} ${suelo - 8} ${w} ${suelo - 16}V${alto}H0Z`} fill={noche ? '#1B2E45' : '#A3C4B4'} /></svg>
    <div className="vi-c-casa" style={{ left: ox, top: oy, width: W, height: H }}><Luces escena={x.escena} tipo={x.tipo} d={fraccionDia(d.ahora)} nubes={0.2} gris={x.estado === 'sindatos' ? 0.600 : 0} /></div>
    <div className="vi-via"><i /></div><div className="vi-furgo"><Furgoneta w={w > 700 ? 170 : 118} rueda={va} /></div></div>
}
/** Antes de llegar: a dónde, a qué hora se cuenta contigo, qué pasa allí y qué llevar. Un solo botón grande por momento. */
export function Salida({ d, hacer, abre, volver, ficha, llamar, avisa }: Vis & { volver: () => void; ficha: () => void; llamar: () => void; avisa: (t: string) => void }) {
  const y = d.yo, va = d.t.fase === 'camino', h = y ? aprox(y.h) : null, [ref, { w }] = useAncho<HTMLDivElement>(390), ancha = w >= 700, L = y?.lleva ?? [], hoy = d.dia.some((p) => p.estado === 'hecha' || p.estado === 'sitio' || p.estado === 'camino') || !!y
  const [eligeDia, abreDias] = useState(false), dias = eligeDia ? hacer.otrosDias() : null, dicho = y?.confirmada ? 'El cliente había confirmado' : y?.dicho ? `Se le dijo ${enPalabras(y.dicho)}` : null
  const texto = `Hola, soy ${d.tecnico}, de Electsun. Voy en camino${h === null ? '' : `, llego ≈ ${reloj(h)}`}.`
  return <div ref={ref} className="vi-salida" data-ancha={ancha}>
    <header className="vi-s-b"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} /><Guardado /><span className="vi-s-der"><BotonProblema /><BotonIcono n="telefono" nombre={`Llamar a ${d.item.cliente}`} onClick={llamar} /></span></header>
    <Camino d={d} alto={ancha ? Math.min(430, Math.max(320, Math.round(innerHeight * 0.43))) : 372} />
    <div className="vi-s-h"><span className="cifra-xl">{h === null ? '—' : `≈ ${reloj(h).replace(/\s/, ' ')}`}</span><span className={y?.tarde ? 'tarde' : ''}>{[d.otroDia, y?.dicho && (y.tarde || !va) ? `Se le dijo ${enPalabras(y.dicho)}` : d.otroDia ? null : 'llegas'].filter(Boolean).join('. ')}</span></div>
    <main className="vi-s-c">
      <section className="bloque"><div className="celda"><h1 className="titular">{d.item.nombre}</h1><p className="tinta2">{[d.item.cliente, d.item.sector].filter(Boolean).join(', ')}</p></div>
        {d.caso ? <button type="button" className={`celda vi-ir ${d.caso.tono === 'mal' ? 'mal' : 'sol'}`} onClick={ficha}><Icono n="alerta" t={28} /><span className="crece"><b>{d.caso.titulo}</b><small>{desdeCuando(d.caso.desde)}</small></span><Icono n="derecha" /></button> : <button type="button" className="celda vi-ir" onClick={ficha}><Icono n="visita" t={28} /><span className="crece"><b>{d.titulo}</b><small>{d.motivo}</small></span><Icono n="derecha" /></button>}
        <div className="dos"><a className="celda dato toca" href={comoLlegar(d.item)} target="_blank" rel="noreferrer"><Icono n="ruta" t={24} /><span className="cifra-s">{kmTexto(y?.km ?? null) || '—'}</span><span className="tinta2">Cómo llegar</span></a><div className="celda dato"><Icono n="reloj" t={24} /><span className="cifra-s">{duracion(y?.dura ?? 1.5)}</span><span className="tinta2">{d.tipo}</span></div></div>
        {!va && <button type="button" className="celda vi-ir" onClick={() => abreDias(true)}><Icono n="calendario" t={28} /><span className="crece"><b>Cambiar de día</b></span><Icono n="derecha" /></button>}</section>
      {va ? <section className="bloque"><div className="celda vi-msj"><p>{texto}</p><button type="button" className="bt" onClick={() => { avisa(texto); avisaCliente(d.item, texto) }}><Icono n="telefono" t={22} />Avisar por WhatsApp</button></div></section>
        : L.length > 0 && <section className="bloque"><div className="celda vi-op-t"><h2 className="vi-p">Para llevar</h2><span className="tinta2">{d.t.lleva.length} de {L.length}</span></div><div className="vi-lleva">{L.map((q) => { const on = d.t.lleva.includes(q.id); return <button type="button" key={q.id} className="celda" aria-pressed={on} onClick={() => hacer.lleva(q.id)}>{(() => { const w = dibujoDe(q); return 'd' in w ? <DibujoEquipo n={w.d} t={64} /> : <Icono n={w.i} t={44} /> })()}<b>{q.n > 1 ? `${q.n} ` : ''}{q.nombre}</b><i><Icono n="hecho" t={18} /></i></button> })}</div></section>}
      {d.dia.length > 1 && <section className="bloque" aria-label="Tu día">{d.dia.map((p) => <div key={p.id} className={`celda vi-dia ${p.id === d.id ? 'esta' : ''}`} data-estado={p.estado}><span className="vi-dia-h">{p.real ? '' : '≈ '}{reloj(p.real ? p.h : aprox(p.h))}</span><b className="crece corta">{p.item.nombre}</b>{p.estado === 'hecha' ? <Icono n="hecho" t={22} /> : p.tarde || p.noCabe ? <span className="pildora mal">{p.noCabe ? 'No cabe hoy' : `Se le dijo ${enPalabras(p.dicho!)}`}</span> : <small className="tinta2">{p.item.sector}</small>}</div>)}</section>}
    </main>
    <Capa abierta={eligeDia} cerrar={() => abreDias(false)} lado={ancha ? 'der' : 'abajo'} nombre="Cambiar de día" clase="vi-capa"><div className="vi-hoja"><h2 className="titular">Cambiar de día</h2>{dicho && <p className="pildora aviso"><Icono n="telefono" t={14} />{dicho}: avísale</p>}
      <section className="bloque">{dias?.map((q) => <button type="button" key={q.dia} className="celda vi-ir" onClick={() => { abreDias(false); hacer.mover(q.dia) }}><span className="crece"><b>{q.nombre}</b><small style={q.noCabe ? { color: 'var(--falla)' } : undefined}>{q.noCabe ? 'No cabe' : q.hay ? `${q.hay} ${q.hay === 1 ? 'visita' : 'visitas'}` : 'Libre'}</small></span><span className="cifra-s">{q.h === null ? '—' : `≈ ${reloj(aprox(q.h))}`}</span></button>)}</section></div></Capa>
    <footer className="vi-pie">{d.otra ? <button type="button" className="bt vi-principal" onClick={volver}>Primero cierra {d.otra.item.nombre}</button> : <>{!d.otroDia && <button type="button" className="bt tono vi-lado" aria-label="Tengo un problema" onClick={() => abre({ q: 'problema' })}><Icono n="alerta" t={24} /><span>Tengo un problema</span></button>}{va ? <button type="button" className="bt en-sol vi-principal" onClick={hacer.llegue}><Icono n="chincheta" t={26} />Llegué</button> : <button type="button" className={`bt ${d.otroDia ? 'tono' : 'en-sol'} vi-principal`} onClick={hacer.salgo} disabled={!hoy}><Icono n="ruta" t={26} />{d.otroDia ? 'Ir hoy' : 'Salgo'}</button>}</>}</footer>
  </div>
}
