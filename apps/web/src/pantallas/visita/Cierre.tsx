import { useEffect, useRef, useState } from 'react'
import { muelles } from '../../../tokens'
import { encendida } from '../../datos/funciones.ts'
import type { DatosInforme } from '../../datos/informe.ts'
import { kmTexto, segunFalla } from '../../datos/app.ts'
import { aprox } from '../../datos/jornada.ts'
import { duracion, reloj } from '../../datos/modelo.ts'
import { VistaItem } from '../tecnico'
import { Icono } from '../../iconos'
import { ajusta, dDe, type Trazo } from '../../lapiz'
import { useBarra } from '../../nativo/barras.ts'
import { useAtras } from '../../ui/atras.ts'
import { quieto, useAncho, useMuelle } from '../../movimiento'
import { BotonIcono } from '../../ui/base'
import { abreInforme } from '../cerrada/Cerrada'
import { Informe } from '../informe/Informe'
import { Pizarra } from './Camara'
import { Trazos } from './dibujos'
import { Campos, Frases, Piezas, type Vis } from './Campos'

const FALTO = ['Falta una pieza', 'Falta tiempo', 'Hay que volver con otro técnico', 'Lo decide el cliente']
/** Lo último: cómo queda, qué lee el cliente, qué se cotiza y la firma. Al lado, el informe tal como le va a llegar. */
export function Cierre(o: Vis) {
  const { d, hacer, abre } = o, t = d.t, q = d.L.find((z) => z.id === 'cierre')!, fuera = d.faltan.filter((f) => f.puesto !== 'cierre'), n = new Set(fuera.map((f) => f.puesto)).size, texto = t.resumen ?? d.borrador
  return <>
    {fuera.length > 0 && <button type="button" className="celda vi-antes" onClick={() => abre({ q: 'faltan' })}><span className="crece"><b className="titular">Todavía no se puede cerrar</b><small>{fuera.length === 1 ? 'Falta una cosa' : `Faltan ${fuera.length} cosas`} en {n === 1 ? 'un equipo' : `${n} equipos`}</small></span><Icono n="derecha" /></button>}
    {d.sumados.length > 0 && <section className="bloque" aria-label="Se sumó a la visita">{d.sumados.map((m) => <div className="celda vi-motivo" key={m.id} data-clave={`sumado:${m.id}`}><h2 className="vi-p">{m.texto}<small>¿Quedó hecho?</small></h2><div className="vi-queda" role="group" aria-label={`¿Quedó hecho? ${m.texto}`}><button type="button" className="aqui" aria-pressed={m.quedo === true} onClick={() => hacer.nota(`sumado:${m.id}`, 'si')}><Icono n="hecho" t={26} />Sí</button><button type="button" className="pendiente" aria-pressed={m.quedo === false} onClick={() => hacer.nota(`sumado:${m.id}`, 'no')}><Icono n="reloj" t={26} />No</button></div></div>)}</section>}
    {d.motivos.length > 0 && <section className="bloque" data-clave="motivos">{d.motivos.map((m) => <div className="celda vi-motivo" key={m.id}><h2 className="vi-p">{m.texto}</h2><div className="vi-queda" role="group" aria-label={m.texto}><button type="button" className="aqui" aria-pressed={m.sin === null} onClick={() => hacer.nota(`sin:${m.id}`, '')}><Icono n="hecho" t={26} />Resuelto</button><button type="button" className="pendiente" aria-pressed={m.sin !== null} onClick={() => hacer.nota(`sin:${m.id}`, m.sin || ' ')}><Icono n="reloj" t={26} />Sin resolver</button></div>{m.sin !== null && <Frases L={FALTO} v={m.sin.trimStart()} poner={(v) => hacer.nota(`sin:${m.id}`, v || ' ')} nombre="Qué faltó" />}</div>)}</section>}
    <Campos H={q.H.filter((h) => !/^despues/.test(h.campo.id))} {...o} /><Campos H={q.H.filter((h) => /^despues/.test(h.campo.id))} {...o} />
    <section className="bloque" data-clave="resumen_cliente"><div className="celda"><div className="cabeza"><h2 className="vi-p">Lo que lee el cliente</h2>{t.resumen !== undefined && d.borrador && <button type="button" className="bt chico tono" onClick={() => hacer.resumen(undefined)}><Icono n="deshacer" t={18} />Volver al borrador</button>}</div><Crece v={texto} poner={(v) => hacer.resumen(v)} /></div>
      <button type="button" className="celda vi-ir" onClick={() => abre({ q: 'propuesta' })}><Icono n="factura" t={26} /><span className="crece"><b>{encendida('cotizaciones') ? 'Para cotizar' : 'Recomendar'}</b><small>{t.propuestas.length ? t.propuestas.map((p) => p.que).join(', ') : 'Nada todavía'}</small></span><Icono n={t.propuestas.length ? 'derecha' : 'mas'} /></button></section>
    {!d.P.some((p) => p.id === 'arreglo') && <Piezas {...o} />}
    {t.cambios.length > 0 && <section className="bloque">{t.cambios.map((c) => <div className="celda vi-ir" key={c.id}><span className="crece"><b>{c.que}: {c.entra}</b><small>Serie {c.serie}</small></span><BotonIcono n="cerrar" nombre="Quitar el cambio" claro onClick={() => hacer.quitaCambio(c.id)} /></div>)}</section>}
    <button type="button" className={`celda vi-firma-c ${t.firma ? 'ya' : ''}`} data-clave="firma" onClick={() => abre({ q: 'firma' })}>{t.firma && !('ausente' in t.firma) ? <Trazos L={t.firma.trazo.split('|')} w={200} h={80} /> : <Icono n="personalizar" t={34} />}<span className="crece"><b className="titular">{!t.firma ? `Firma de ${d.item.cliente}` : 'ausente' in t.firma ? 'No estaba para firmar' : t.firma.nombre}</b>{t.firma && <small>{reloj(t.firma.h)}</small>}</span><Icono n="derecha" /></button>
  </>
}
function Crece({ v, poner }: { v: string; poner: (v: string) => void }) { const ref = useRef<HTMLTextAreaElement>(null); useEffect(() => { const n = ref.current!, mide = () => { n.style.height = 'auto'; n.style.height = `${n.scrollHeight + 2}px` }; mide(); void document.fonts.ready.then(() => ref.current && mide()); let w = n.clientWidth; const o = new ResizeObserver(() => { if (n.clientWidth !== w) { w = n.clientWidth; mide() } }); o.observe(n); return () => o.disconnect() }, [v]); return <textarea ref={ref} className="vi-in" value={v} onChange={(e) => poner(e.target.value)} aria-label="Lo que lee el cliente" placeholder="Qué se hizo, en palabras sencillas" /> }
/** Se le pasa la tableta al cliente: a un lado, en corto, lo que va a firmar; al otro, dónde. */
export function Firma({ d, hacer, informe, cerrar }: Vis & { informe: DatosInforme; cerrar: () => void }) {
  const [L, poner] = useState<Trazo[]>([]), [caja, { w, h }] = useAncho<HTMLDivElement>(600), alto = Math.round((200 * Math.max(1, h)) / Math.max(1, w)), [nombre, llamar] = useState(d.item.cliente), ref = useRef<HTMLDivElement>(null); useAtras(true, cerrar, { nodo: ref, que: 'todo' }); useBarra('tema', 2); useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [])
  return <div ref={ref} className="vi-firma" role="dialog" aria-modal="true" aria-label="Firma" tabIndex={-1} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); cerrar() } }}><div className="vi-firma-i"><Informe d={informe} corto /></div>
    <div className="vi-firma-d"><div className="fila entre"><input className="vi-in" style={{ minWidth: 0 }} autoCapitalize="words" value={nombre} onChange={(e) => llamar(e.target.value)} aria-label="Quién firma" /><BotonIcono n="cerrar" nombre="Volver sin firmar" onClick={cerrar} /></div>
      <div ref={caja} className="vi-firma-p"><Pizarra w={200} h={alto} L={L} poner={poner} lapiz="tinta" nombre="Firma aquí" />{!L.length && <span>Firma aquí</span>}<i /></div>
      <div className="vi-hb"><button type="button" className="bt tono" onClick={() => { hacer.firma({ ausente: true, h: d.ahora }); cerrar() }}>No está</button><button type="button" className="bt tono" disabled={!L.length} onClick={() => poner([])}>Borrar</button><button type="button" className="bt en-sol crece" disabled={!L.length || nombre.trim().length < 3} onClick={() => { hacer.firma({ trazo: ajusta(L, 200, 80).map(dDe).join('|'), nombre: nombre.trim(), h: d.ahora }); cerrar() }}>Listo</button></div></div></div>
}
/** El panel entero se enciende: cada celda es una cosa hecha. Es el mismo panel que se fue llenando arriba durante la visita. */
function PanelLleno({ n }: { n: number }) {
  const [ref, { w }] = useAncho<HTMLDivElement>(320), cols = n > 40 ? 12 : 8, filas = Math.ceil(n / cols), a = Math.min(46, (w - 24) / cols), k = useMuelle(1, muelles.espacio.lento, 0.002), [v, ver] = useState(quieto() ? 1 : 0)
  useEffect(() => { if (quieto()) return; const t0 = performance.now(); let q = 0; const f = (t: number) => { const x = Math.min(1, (t - t0) / 1100); ver(x); if (x < 1) q = requestAnimationFrame(f) }; q = requestAnimationFrame(f); return () => cancelAnimationFrame(q) }, [])
  return <div ref={ref} className="vi-lleno"><svg width={cols * a + 16} height={filas * a + 16} aria-hidden style={{ scale: String(0.96 + 0.04 * k) }}><rect x="1" y="1" width={cols * a + 14} height={filas * a + 14} rx="14" fill="#1A2F5E" stroke="#AEB9C7" strokeWidth="2" />{Array.from({ length: cols * filas }, (_, i) => { const c = i % cols, f = Math.floor(i / cols), on = (c + f) / (cols + filas) < v * 1.1; return <rect key={i} x={8 + c * a + 1.500} y={8 + f * a + 1.500} width={a - 3} height={a - 3} rx="5" fill={on ? '#F7A230' : '#22407A'} style={{ transition: 'fill .3s' }} /> })}</svg></div>
}
export function Enviada({ d, informe, sale, siguiente }: { d: Vis['d']; informe: DatosInforme; sale: () => void; siguiente: (id: string) => void }) {
  const [ve, ver] = useState(false), t = d.t, n = d.L.reduce((a, q) => a + d.cuentas[q.id]!.de, 0), s = d.sigue, muestra = 'ausente' in (t.firma ?? {})
  if (ve) return <div className="vi-fin lee"><div className="vi-fin-b"><BotonIcono n="izquierda" nombre="Volver" onClick={() => ver(false)} /><b className="subtitulo">Lo que recibe {d.item.cliente}</b></div><Informe d={informe} />{d.senal && <button type="button" className="bt tono vi-ancho" onClick={() => abreInforme(d.id)}><Icono n="documento" t={24} />Lo anotado</button>}</div>
  return <div className="vi-fin"><div className="vi-fin-c"><PanelLleno n={n} /><h1 className="titular">{d.senal ? 'Visita enviada' : 'Visita guardada'}</h1><p>{d.senal ? 'La oficina la revisa y le llega al cliente' : segunFalla('Sale sola cuando haya señal', 'Sale sola cuando Electsun responda')}{muestra ? '. Quedó sin firma' : ''}</p>
      <div className="vi-fin-d"><span><b>{duracion(Math.max(1 / 60, (t.termino ?? d.ahora) - (t.llego ?? d.ahora)))}</b><small>en el sitio</small></span><span><b>{t.fotos.length}</b><small>fotos</small></span><span><b>{t.hallazgos.length}</b><small>{t.hallazgos.length === 1 ? 'avería' : 'averías'}</small></span></div>
      <button type="button" className="bt tono vi-ancho" onClick={() => ver(true)}><Icono n="documento" t={24} />Ver el informe</button></div>
    <div className="vi-fin-s">{s ? <><button type="button" className="celda vi-sigue" onClick={() => siguiente(s.id)}><span className="vi-sigue-e"><VistaItem x={s.item} zoom={1.300} /></span><span className="vi-sigue-t"><small>Sigue</small><b className="titular">{s.item.nombre}</b><span>{[`≈ ${reloj(aprox(s.h))}`, kmTexto(s.km)].filter(Boolean).join(', ')}</span></span></button><button type="button" className="bt en-sol vi-ancho" onClick={() => siguiente(s.id)}><Icono n="ruta" t={24} />Salir hacia allá</button></> : <div className="celda vi-sigue-n"><b className="titular">Era la última de hoy</b></div>}<button type="button" className="bt tono vi-ancho" onClick={sale}>Ir al inicio</button></div></div>
}
