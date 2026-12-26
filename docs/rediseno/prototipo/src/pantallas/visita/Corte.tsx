import { useState } from 'react'
import { num, reloj } from '../../datos/modelo.ts'
import { faltaHueco, MOTIVOS, type Hueco, type Puesto } from '../../datos/visita.ts'
import { DibujoEquipo } from '../../dibujos/equipos'
import { Icono } from '../../iconos'
import { Grupo } from '../../ui/base'
import type { Vis } from './Campos'
import { Breaker } from './dibujos'

const SEGURO: [string, string, 'guantes' | 'multimetro'][] = [['guantes', 'Guantes puestos', 'guantes'], ['pinza', 'La pinza marca en algo vivo', 'multimetro']]
const APAGADO = ['Falta una pieza', 'No es seguro encender', 'Lo pidió el cliente']
/** Abrir, bloquear, comprobar el cero; y, al terminar, encender en orden contrario. Lo de tocar bornes está cerrado hasta el cero. */
export function Corte({ L, ...o }: Vis & { L: Puesto[] }) {
  const { d, hacer } = o, t = d.t, A = d.corte!.abre!, e = d.estadoCorte, [escribe, poner] = useState(''), [deja, dejar] = useState(false), seguro = SEGURO.every(([k]) => t.seguro.includes(k)), abiertos = A.filter((a) => t.abierto[a.id] !== undefined).length, dentro = L.filter((q) => q.K.length), queda = dentro.flatMap((q) => q.K).filter((h: Hueco) => faltaHueco(h, t).length), cortado = e === 'cortado'
  const orden = cortado || e === 'encendido' ? [...A].reverse() : A, cerrados = Object.keys(t.cerrado).length, u = d.corte!.cero!.u, tecla = (k: string) => poner((q) => (k === '⌫' ? q.slice(0, -1) : k === '.' ? (q.includes('.') ? q : (q || '0') + '.') : (q === '0' ? '' : q) + k).slice(0, 6))
  const fila = (a: (typeof A)[number], i: number) => {
    const ab = t.abierto[a.id] !== undefined, ce = t.cerrado[a.id] !== undefined, volver = cortado || e === 'encendido', toca = volver ? !ce && i === cerrados : seguro && !ab && i === abiertos
    return <button type="button" key={a.id} data-clave={a.id} className={`celda vi-br ${toca ? 'toca-ya' : ''} ${volver ? (ce ? 'hecho' : '') : ab ? 'hecho' : ''}`} disabled={!toca && !(!volver && ab && t.cero === null) && !(volver && ce && e !== 'encendido')} onClick={() => (volver ? hacer.enciende(a.id, !ce) : hacer.corta(a.id, !ab))}>
      <Breaker abierto={ab && !ce} giro={a.id === 'dc'} t={82} /><span className="crece"><b>{a.nombre}</b><small>{ce ? `Encendido, ${reloj(t.cerrado[a.id]!)}` : ab ? `Abierto y con candado, ${reloj(t.abierto[a.id]!)}` : toca ? 'Abrir y poner candado' : !seguro && !volver && i === 0 ? 'Primero, guantes y pinza' : volver ? 'Después' : 'Después del anterior'}</small></span>{toca && <span className="vi-br-t">{volver ? 'Encender' : 'Abrir'}</span>}</button>
  }
  return <>
    {!cortado && e !== 'encendido' && !t.apagado && <section className="bloque vi-seg" data-clave="seguro" aria-label="Antes de abrir">{SEGURO.map(([k, n, q]) => <button type="button" key={k} className="celda" aria-pressed={t.seguro.includes(k)} onClick={() => hacer.seguro(k)}><DibujoEquipo n={q} t={62} /><span className="crece vi-p">{n}</span><i><Icono n="hecho" t={26} /></i></button>)}</section>}
    {cortado && queda.length > 0 && <section className="bloque"><div className="celda bien"><b className="titular">Ya puedes tocar</b></div>{dentro.filter((q) => q.K.some((h) => faltaHueco(h, t).length)).map((q) => <button type="button" key={q.id} className="celda vi-ir" onClick={() => hacer.paso(q.id)}><span className="crece"><b>{q.nombre}</b><small>{q.K.filter((h) => faltaHueco(h, t).length).map((h) => h.etiqueta.toLowerCase()).slice(0, 3).join(', ')}</small></span><Icono n="derecha" /></button>)}</section>}
    <section className="bloque" aria-label={cortado ? 'Volver a encender' : 'Abrir y bloquear'}>{cortado && <div className="celda vi-op-t"><h2 className="vi-p">Volver a encender, en este orden</h2></div>}{orden.map(fila)}</section>
    {(e === 'cortando' || e === 'vivo') && abiertos === A.length && <section className={`bloque vi-cero ${e === 'vivo' ? 'vivo' : ''}`} data-clave="cero"><div className={`celda ${e === 'vivo' ? 'vi-vivo' : ''}`}><div className="fila entre"><b className="vi-p">{e === 'vivo' ? 'Hay corriente: no toques nada' : d.corte!.cero!.que}</b>{e === 'vivo' && <Icono n="peligro" t={34} style={{ ['--rayo' as string]: 'var(--fallaViva)' }} />}</div><output className="vi-t-n"><span>{escribe || (t.cero === null ? '—' : num(t.cero, 1))}</span><i /><span className="u">{u}</span></output>{e === 'vivo' && <p>Revisa qué quedó cerrado y vuelve a medir.</p>}</div>
      <div className="celda"><div className="vi-t-k">{['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'].map((k) => <button type="button" key={k} aria-label={k === '⌫' ? 'Borrar' : k === '.' ? 'Punto' : k} onClick={() => tecla(k)}>{k === '⌫' ? <Icono n="izquierda" t={28} /> : k}</button>)}</div><button type="button" className="bt en-sol vi-ancho" disabled={!escribe || escribe === '.'} onClick={() => { hacer.cero(+escribe); poner('') }}>Esto marca la pinza</button></div></section>}
    {e === 'encendido' && <Vuelve {...o} />}
    {(cortado || t.apagado) && <section className="bloque">{t.apagado ? <div className="celda mala"><div className="fila entre"><span className="crece"><b className="vi-p">Queda apagado</b><small>{t.apagado}</small></span><button type="button" className="bt tono" onClick={() => hacer.apagado(undefined)}>Quitar</button></div></div> : !deja ? <button type="button" className="celda vi-ir" onClick={() => dejar(true)}><span className="crece"><b>Dejarlo apagado</b></span><Icono n="derecha" /></button> : <div className="celda"><b className="vi-p">Por qué se queda apagado</b><div className="vi-chips" style={{ marginTop: 12 }}>{APAGADO.map((m) => <button type="button" key={m} onClick={() => { hacer.apagado(m); dejar(false) }}>{m}</button>)}</div></div>}</section>}
  </>
}
/** Lo que cambió: la primera lectura de la visita contra la de después de encender. */
function Vuelve({ d, hacer }: Vis) {
  const L = d.t.lecturas, a = L[0]?.valores, b = L.length > 1 ? L.at(-1)!.valores : null, M = ([['pv.potencia', 'Paneles', 'kW', 2], ['inversor.temperatura', 'Inversor', '°C', 0], ['red.frecuencia', 'La calle', 'Hz', 2], ['bateria.soc', 'Batería', '%', 0]] as const).filter(([k]) => a?.[k] !== undefined)
  return <section className="bloque"><div className="celda bien"><b className="titular">Encendido</b><span>{reloj(Math.max(...Object.values(d.t.cerrado)))}</span></div>{d.lee === 'sin-link' && !b ? null : <button type="button" className="celda vi-ir" disabled={d.lee !== 'si'} onClick={() => hacer.leer(true)}><Icono n="link" t={26} /><span className="crece"><b>{d.leyendo ? 'Leyendo el inversor' : b ? 'Volver a leer' : 'Leer el inversor'}</b><small>{d.lee === 'sin-senal' ? 'Sin señal: compruébalo en la pantalla del inversor' : b ? `Última lectura, ${reloj(L.at(-1)!.h)}` : 'Comprueba que vuelve a dar'}</small></span><Icono n="derecha" /></button>}
    {b && a && <div className="vi-comp">{M.map(([k, n, u, dec]) => <div className="celda" key={k}><small className="tinta2">{n}</small><span><s>{num(a[k]!, dec)}</s><b>{b[k] === undefined ? '—' : num(b[k], dec)}</b><span className="u">{u}</span></span></div>)}</div>}</section>
}
export { Grupo, MOTIVOS }
