import { segunFalla } from '../../datos/app.ts'
import { DeElCliente, tapado } from '../../ui/DeElCliente.tsx'
import { useId, useMemo, useReducer, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { usar } from '../../contexto'
import { anota, caminoDe, codigoD, fechaEn, leePesos, nombreD, TOPE_TARIFA, verDinero, type VistaDinero } from '../../datos/dinero.ts'
import { num } from '../../datos/modelo.ts'
import { dinero } from '../../datos/papeles.ts'
import { Camino } from '../../graficas/Camino'
import { Arco } from '../../graficas/comun'
import { Barras } from '../../graficas/Varias'
import { BotonGrande } from '../../graficas/Zoom'
import { Icono } from '../../iconos'
import { BotonIcono, Cifra, Insignia, Llena } from '../../ui/base'
import { Huella } from '../../ui/Huella'
import { Capa } from '../../ui/Navegacion'
import { useSenal } from '../visita/almacen.ts'
import { Hueco, Lee, Seccion } from './comun'
import { ALaRed, Cuenta, Ofrece, PonLuz, type Eleccion } from './Luz'

const rd = (v: number | null | undefined, aprox = true) => (v === null || v === undefined ? '—' : `${aprox ? '≈ ' : ''}${dinero(Math.round(v))}`)
export const enKwh = (v: number | null) => (v === null ? '— kWh' : `≈ ${num(v, v && v < 10 ? 1 : 0)} kWh`), hay = (v: number | null): v is number => v !== null && v >= 0.05
/** Lo del mes que no es ahorro: la calle (o la planta) que pasó por la batería, y lo que no se sabe de dónde salió. Sin nada de eso, no está. */
export function Aparte({ o, planta }: { o: { enBateria: number | null; sinSaber: number | null }; planta: boolean }) {
  return <>{hay(o.enBateria) && <span className="fila entre dn-ap"><span className="etiqueta tinta2">De la {planta ? 'planta' : 'calle'}, por la batería</span><b>{enKwh(o.enBateria)}</b></span>}{hay(o.sinSaber) && <span className="fila entre dn-ap"><span className="etiqueta tinta2">Sin saber de dónde</span><b>{enKwh(o.sinSaber)}</b></span>}</>
}
/** Un importe grande: el signo de pesos, chico. */
export const Pesos = ({ v, dec = 0, clase = 'cifra-l', aprox = true }: { v: number | null; dec?: number; clase?: string; aprox?: boolean }) => <span className={`${clase} junto`}>{v === null ? '—' : <>{aprox && <span className="rd">≈</span>}<span className="rd">RD$</span><Cifra v={v} dec={dec} /></>}</span>
/** Un campo de dinero o de kWh, del tamaño de lo que pide. */
function Campo({ t, v, poner, antes, detras, grande, mal, foco }: { t: string; v: string; poner: (v: string) => void; antes?: string; detras?: string; grande?: boolean; mal?: boolean; foco?: boolean }) {
  const id = useId(); return <div className={`dn-c ${grande ? 'grande' : ''}`}><label htmlFor={id}>{t}</label><span data-mal={mal || undefined}>{antes && <i>{antes}</i>}<input id={id} autoFocus={foco} inputMode="decimal" autoComplete="off" value={v} aria-invalid={mal || undefined} onChange={(e) => poner(e.target.value.replace(/[^\d.,]/g, '').slice(0, 13))} />{detras && <i>{detras}</i>}</span></div>
}
/** A cuánto sale el kWh, para quien tiene otra tarifa o prefiere su precio. `vivo` recibe lo que se va escribiendo, para que las cifras respondan. */
export function PonTarifa({ actual, antigua, guarda, vivo, foco, senal = true }: { senal?: boolean; actual: number | null; antigua: number | null; guarda: (v: number, nota: string | null) => void; vivo?: (v: number | null) => void; foco?: boolean }) {
  const [t, escribe] = useState(actual ? String(actual) : ''), v = leePesos(t), alta = v !== null && v > 150, bien = v !== null && v <= TOPE_TARIFA
  return <form className="dn-f" onSubmit={(e) => { e.preventDefault(); if (bien && senal) guarda(v, null) }}>
    <Campo grande foco={foco} t="Precio de un kWh" antes="RD$" v={t} mal={alta} poner={(x) => { escribe(x); const n = leePesos(x); vivo?.(n !== null && n <= TOPE_TARIFA ? n : null) }} />
    {alta && <p className="dn-ojo" role="alert"><Icono n="alerta" t={18} />Va el precio de un solo kWh, no el total</p>}
    {antigua !== null && actual === null && !t && <button type="button" className="bt chico tono" disabled={!senal} onClick={() => guarda(antigua, null)}>Sigue en RD$ {num(antigua, 2)}</button>}
    <button type="submit" className="bt en-sol" disabled={!senal || !bien || v === actual}>{senal ? 'Guardar' : segunFalla('Sin conexión')}</button></form>
}
export function PonCosto({ actual, guarda, foco, senal = true }: { senal?: boolean; actual: number | null; guarda: (v: number | null) => void; foco?: boolean }) {
  const [t, escribe] = useState(actual ? num(actual, 0) : ''), v = leePesos(t)
  return <form className="dn-f" onSubmit={(e) => { e.preventDefault(); if (v && senal) guarda(v) }}><Campo grande foco={foco} t="Todo lo que pagaste por el sistema" antes="RD$" v={t} poner={escribe} /><button type="submit" className="bt en-sol" disabled={!senal || !v || v === actual}>{senal ? 'Guardar' : segunFalla('Sin conexión')}</button>{actual !== null && <button type="button" className="bt chico tono" disabled={!senal} onClick={() => guarda(null)}>Quitarlo</button>}</form>
}

/** Mes a mes. Sin tarifa, en kWh: es lo que se sabe. */
function PorMes({ d, vivo, ancha, cuenta }: { d: VistaDinero; vivo: number | null; ancha: boolean; cuenta?: (mes: string) => void }) {
  const [sel, elegir] = useState<number | null>(null), enPesos = !!d.tarifa || vivo !== null, M = d.porDia ?? d.meses, suyo = (m: typeof M[number]) => (d.tarifa ? m.ahorro : vivo === null ? m.propio : m.propio === null ? null : m.propio * vivo), pago = (m: typeof M[number]) => (d.tarifa ? m.pago : vivo === null || m.calle === null ? null : m.calle * vivo), q = M[Math.min(sel ?? M.length, M.length - 1)]!, u = enPesos ? 'RD$' : 'kWh', kwh = (x: number | null) => (x === null ? '—' : `${num(x, 0)} kWh`)
  const abre = d.porDia ? null : d.meses[Math.min(sel ?? d.meses.length, d.meses.length - 1)]?.cuenta ?? null
  const lee = <div className="sc-lees"><b className="sc-lee-t">{q.largo}</b><Lee c="var(--sol)" t={enPesos ? 'Ahorrado' : 'Autoconsumo'} texto={enPesos ? rd(suyo(q)) : kwh(q.propio)} />{d.haycalle && <Lee c="var(--calle)" t={d.luz?.tarifa ? 'Factura' : 'Importado de la red'} texto={enPesos ? rd(pago(q)) : kwh(q.calle)} />}</div>
  const pinta = (h: number) => <Barras d={M.map((m) => ({ t: m.t, largo: m.largo, v: suyo(m) }))} alto={h} u={u} elegida={sel} elegir={elegir} />
  return <div className="celda sc-pral"><div className="fila sc-pral-h"><h2 className="crece sc-h2">{enPesos ? (d.porDia ? 'Día a día' : 'Mes a mes') : d.haycalle ? 'Lo que no importaste de la red' : 'Energía solar aprovechada'}</h2>{M.length > 2 && <BotonGrande titulo={d.porDia ? 'Ahorro día a día' : 'Ahorro mes a mes'} lectura={lee}>{pinta}</BotonGrande>}</div>{lee}{ancha ? <Llena min={180}>{pinta}</Llena> : pinta(220)}{cuenta && abre && <button type="button" className="bt chico tono lz-ver" onClick={() => cuenta(abre)}>Ver la cuenta de {q.largo.toLowerCase()}</button>}</div>
}
/** Este mes, con paneles y sin ellos: dos barras en la misma escala. */
function ConYSin({ d, cuenta }: { d: VistaDinero; cuenta?: () => void }) {
  const a = d.mes.ahorro, c = d.mes.calle, sin = a === null || c === null ? null : a + c, x = sin && sin > 0 ? Math.min(100, (c! / sin) * 100) : 0
  return <div className="celda dn-cs"><h2 className="sc-h2">Electricidad de {d.mes.nombre.toLowerCase()}</h2>
    <div><span className="fila entre"><span className="etiqueta tinta2">Sin paneles</span><b>{rd(sin)}</b></span><i className="dn-b sin" /></div>
    <div><span className="fila entre"><span className="etiqueta tinta2">Con paneles</span><b>{rd(c)}</b></span><i className="dn-b"><em style={{ width: `${Math.max(1.5, x)}%` }} /></i></div>
    <span className="fila entre dn-ap"><span className="etiqueta tinta2">De tus paneles</span><b>{enKwh(d.mes.propio)}</b></span><Aparte o={d.mes} planta={false} />{cuenta && <button type="button" className="bt chico tono lz-ver" onClick={cuenta}>Ver la cuenta</button>}</div>
}
function Inversion({ d, pide, alto, guarda, senal }: { senal: boolean; d: VistaDinero; pide: () => void; alto?: number; /** Con sitio de sobra, se escribe ahí mismo. */ guarda?: (v: number | null) => void }) {
  const r = d.recupera; if (!r) return null
  if ('falta' in r && r.falta === 'costo' && guarda) return <div className="celda mar dn-inv escribe"><Insignia n="billete" de="galleta7" a="galleta12" t={52} fondo="var(--sol)" tinta="#2B1700" /><h2 className="titular">¿Cuándo lo recuperas?</h2><PonCosto senal={senal} actual={null} guarda={guarda} /></div>
  if ('falta' in r && r.falta === 'costo') return <button type="button" className="celda mar dn-inv pide" onClick={pide}><Insignia n="billete" de="galleta7" a="galleta12" t={48} fondo="var(--sol)" tinta="#2B1700" /><span className="crece"><b className="subtitulo">¿Cuánto costó tu sistema?</b><span className="etiqueta tinta2">Con eso sale cuándo lo recuperas</span></span><Icono n="derecha" t={20} /></button>
  const p = r.parte, ya = 'ya' in r && r.ya
  return <div className="celda mar dn-inv"><div className="fila entre"><h2 className="sc-h2">{ya ? 'Ya lo recuperaste' : 'Recuperado'}</h2><BotonIcono n="ajustes" nombre="Cambiar lo que costó" chico onClick={pide} /></div>
    <Arco v={p === null ? 0 : Math.min(1, p)} alto={alto ?? 150} n={40}><span className="cifra-l"><Cifra v={p === null ? null : p * 100} dec={0} u="%" /></span></Arco>
    <div className="dn-inv-p"><span><small>De</small><b>{dinero(d.costo!)}</b></span><span><small>{ya ? 'Desde' : 'Se completa'}</small><b>{'fecha' in r ? `${ya ? '' : '≈ '}${ya ? r.fecha : r.entre ?? r.fecha}` : r.falta === 'historia' ? 'Con un mes de datos' : '—'}</b></span></div></div>
}
function LaTarifa({ d, cambia }: { d: VistaDinero; cambia: () => void }) {
  const t = d.tarifa!, quien = `${t.quien === 'cliente' ? 'lo pusiste' : 'lo puso Electsun'} ${/^\d/.test(t.anotada) ? 'el ' : ''}${t.anotada}`, L = d.luz?.tarifa
  if (L) return <div className="celda dn-t"><span className="crece"><span className="etiqueta tinta2">Te cobra la luz</span><span className="cifra-m">{nombreD(L.distribuidora)}</span><span className="etiqueta tinta2">{[codigoD(L.codigo), d.luz!.neta === null ? null : d.luz!.neta ? 'con medición neta' : 'sin medición neta', quien].filter(Boolean).join(', ')}</span></span><button type="button" className="bt chico tono" onClick={cambia}>Cambiar</button></div>
  return <div className="celda dn-t"><span className="crece"><span className="etiqueta tinta2">Un kWh</span><span className="cifra-m junto"><span className="rd">RD$</span><Cifra v={t.v} dec={2} /></span><span className="etiqueta tinta2">{[t.nota, quien].filter(Boolean).join(', ')}</span></span><button type="button" className="bt chico tono" onClick={cambia}>Cambiar</button></div>
}
const Dato = ({ t, children }: { t: string; children: ReactNode }) => <div className="celda sc-g"><span className="etiqueta tinta2 corta">{t}</span>{children}</div>

export interface DineroP { d: VistaDinero; ancha: boolean; /** Sin conexión se mira todo, pero no se anota. */ senal: boolean; negocio: boolean; ponTarifa: (v: number, nota: string | null) => void; ponLuz: (e: Eleccion) => void; ponNeta: (neta: boolean) => void; ponCosto: (v: number | null) => void }
export function DineroVista({ d, ancha, senal, negocio, ponTarifa, ponLuz, ponNeta, ponCosto }: DineroP) {
  const [hoja, abrir] = useState<'tarifa' | 'costo' | 'cuenta' | null>(null), [mes, verMes] = useState(''), [precio, aPrecio] = useState(false), [vivo, ponVivo] = useState<number | null>(null), c = useMemo(() => caminoDe(d), [d]), cierra = () => abrir(null), cambia = () => { aPrecio(false); abrir('tarifa') }, porLuz = !!d.luz?.prueba && !precio, laCuenta = (m: string) => { verMes(m); abrir('cuenta') }, cuentas = d.luz?.cuentas ?? [], deAhora = cuentas.at(-1), titulo = hoja === 'costo' ? 'Costo del sistema' : hoja === 'cuenta' ? 'La cuenta' : porLuz ? '¿Quién te cobra la luz?' : 'Precio del kWh', gr = ancha ? 'cifra-l' : 'cifra-m'
  const cambio = createPortal(<Capa abierta={!!hoja} cerrar={cierra} lado={ancha ? 'der' : 'abajo'} entera nombre={titulo} clase={`dn-capa ${hoja === 'cuenta' ? 'lz-capa' : ''}`}><div className="dn-hoja">{hoja !== 'cuenta' && <h2 className="titular">{titulo}</h2>}{hoja === 'costo' ? <PonCosto senal={senal} foco={ancha} actual={d.costo} guarda={(v) => { ponCosto(v); cierra() }} /> : hoja === 'cuenta' ? <Cuenta luz={d.luz!} mes={mes} ir={verMes} /> : hoja && porLuz ? <PonLuz luz={d.luz!} negocio={negocio} senal={senal} otra={() => aPrecio(true)} guarda={(e) => { ponLuz(e); cierra() }} /> : hoja && <PonTarifa senal={senal} foco={ancha} actual={d.luz?.tarifa ? null : d.tarifa?.v ?? null} antigua={d.antigua} guarda={(v, n) => { ponTarifa(v, n); cierra() }} />}</div></Capa>, document.body)
  // Sin tarifa, anotarla es la pantalla. Al escribirla, lo de al lado ya responde en pesos.
  if (!d.tarifa) return <Seccion titulo="Ahorro" clase="sc-dinero sin"><div className="bloque dn-pide"><div className="celda mar"><Insignia n="billete" de="galleta7" a="galleta12" t={60} fondo="var(--sol)" tinta="#2B1700" /><h2 className="titular">{porLuz ? '¿Quién te cobra la luz?' : '¿A cuánto te sale el kWh?'}</h2>{porLuz ? <PonLuz luz={d.luz!} negocio={negocio} senal={senal} otra={() => aPrecio(true)} guarda={ponLuz} /> : <PonTarifa senal={senal} foco={ancha} actual={null} antigua={d.antigua} guarda={ponTarifa} vivo={ponVivo} />}</div></div>
    <div className="bloque sc-a"><div className={d.porDia ? '' : 'dos'}>{/* En el primer mes, las dos dirían lo mismo. */}{!d.porDia && <Dato t={d.mes.nombre}>{vivo === null ? <span className={gr}><Cifra v={d.mes.propio} dec={0} u="kWh" /></span> : <Pesos clase={gr} v={d.mes.propio === null ? null : d.mes.propio * vivo} />}<Aparte o={d.mes} planta={!d.haycalle} /></Dato>}<Dato t={d.total.t}>{vivo === null ? <span className={gr}><Cifra v={d.total.kwh} dec={0} u="kWh" /></span> : <Pesos clase={gr} v={d.total.kwh === null ? null : d.total.kwh * vivo} />}</Dato></div><PorMes d={d} vivo={vivo} ancha={ancha} /></div></Seccion>
  const inv = <Inversion d={d} senal={senal} pide={() => abrir('costo')} guarda={ancha ? ponCosto : undefined} />, tarifa = <LaTarifa d={d} cambia={cambia} />, red = d.luz && <><Ofrece luz={d.luz} abre={cambia} /><ALaRed luz={d.luz} dice={ponNeta} senal={senal} /></>, cys = <ConYSin d={d} cuenta={deAhora && (() => laCuenta(deAhora.mes))} />, porMes = <PorMes d={d} vivo={null} ancha={ancha} cuenta={laCuenta} />
  const fecha = (a: number) => fechaEn(d, a), traza = c && ((h: number) => <Camino {...c} alto={h} pesos={(v) => dinero(Math.round(v))} fecha={fecha} nombre="El camino hasta recuperar la inversión" />)
  const suyos = <span className="etiqueta tinta2">{enKwh(d.total.kwh)} de tus paneles</span>
  // Sin calle no hay «con y sin»: lo de este mes va en su celda.
  const aislado = !d.haycalle && <div className="celda dn-cs"><span className="fila entre dn-ap"><span className="etiqueta tinta2">De tus paneles este mes</span><b>{enKwh(d.mes.propio)}</b></span><Aparte o={d.mes} planta /></div>
  const datos = <div className={d.porDia ? 'dos' : 'tres'}>{!d.porDia && <Dato t={d.mes.nombre}><Pesos v={d.mes.ahorro} clase={ancha ? 'cifra-l' : 'cifra-m'} /></Dato>}<Dato t={d.total.t}><Pesos v={d.total.v} clase={ancha ? 'cifra-l' : 'cifra-m'} />{suyos}</Dato><Dato t="Al año"><Pesos v={d.anual} clase={ancha ? 'cifra-l' : 'cifra-m'} /></Dato></div>
  const camino = traza && <div className="celda sc-med"><div className="cabeza"><h2>Hasta recuperarlo</h2><BotonGrande titulo="Hasta recuperarlo">{traza}</BotonGrande></div>{ancha ? <Llena min={170}>{traza}</Llena> : traza(230)}</div>
  const co2 = d.huella && <div className="hi-hu"><Huella h={d.huella} t={32} /></div>
  if (!ancha) return <Seccion titulo="Ahorro" clase="sc-dinero"><div className="bloque"><div className="celda sol dn-gr"><span className="etiqueta tinta2">Ahorrado {d.total.t[0]!.toLowerCase() + d.total.t.slice(1)}</span><Pesos v={d.total.v} clase="cifra-xl" /><span className="etiqueta">{enKwh(d.total.kwh)} de tus paneles</span></div><div className="dos"><Dato t={d.mes.nombre}><Pesos v={d.mes.ahorro} clase="cifra-m" /></Dato><Dato t="Al año"><Pesos v={d.anual} clase="cifra-m" /></Dato></div>{porMes}</div>
    <div className="bloque">{inv}{camino}</div><div className="bloque">{d.haycalle ? cys : aislado}{red}{tarifa}{co2}</div>{cambio}</Seccion>
  return <Seccion titulo="Ahorro" clase={`sc-dinero ${camino ? '' : 'corto'}`}><div className="bloque sc-a">{datos}{porMes}</div><div className="bloque sc-b">{inv}{red}{tarifa}{aislado}{!d.haycalle && co2}</div>
    {d.haycalle ? <div className="bloque sc-c">{camino}<div className="dn-pie">{cys}{co2}</div></div> : <div className="bloque sc-c solo">{camino}</div>}{cambio}</Seccion>
}
export function Dinero() {
  const { ancha, sistema: s, dia, ahora, avisar } = usar(), { senal } = useSenal(), [, otra] = useReducer((n: number) => n + 1, 0), { d, falta } = verDinero(s, dia, ahora)
  if (tapado()) return <Seccion titulo="Ahorro" clase="sc-libre"><DeElCliente /></Seccion>
  if (!d) return <Seccion titulo="Ahorro" clase="sc-libre"><Hueco f={falta ?? 'cargando'} que="Tu ahorro" /></Seccion>
  const pon = async (c: Parameters<typeof anota>[1], t: string) => { const r = await anota(s, c); otra(); if ('mal' in r) avisar(r.mal); else { const { deshace } = r; avisar(t, deshace ? () => void deshace().then((mal) => { otra(); if (mal) avisar(mal) }) : undefined) } }
  return <DineroVista key={s.id} d={d} ancha={ancha} senal={senal} ponTarifa={(v, nota) => void pon({ tarifa: { v, nota } }, 'Precio guardado')} negocio={s.escena === 'comercio' || s.escena === 'fabrica'} ponLuz={({ neta, ...luz }) => void pon({ luz, neta }, 'Guardado')} ponNeta={(neta) => void pon({ neta }, 'Guardado')} ponCosto={(costo) => void pon({ costo }, costo ? 'Costo guardado' : 'Costo quitado')} />
}
