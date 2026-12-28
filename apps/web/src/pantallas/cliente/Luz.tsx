/** Quién te cobra la luz, la cuenta de cada mes línea a línea y lo que pasa con lo que mandas a la red. */
import { useState, type ReactNode } from 'react'
import { segunFalla } from '../../datos/app.ts'
import { codigoD, DISTRIBUIDORAS, esEsteMes, mesCorto, mesLargo, nombreD, type CuentaMes, type Distribuidora, type Luz } from '../../datos/dinero.ts'
import { num } from '../../datos/modelo.ts'
import { dinero } from '../../datos/papeles.ts'
import { BotonIcono, Grupo } from '../../ui/base'

const rd = (v: number) => dinero(Math.round(v)), kwh = (v: number) => `${num(v, 0)} kWh`
type Clase = 'casa' | 'negocio' | 'potencia'
export interface Eleccion { distribuidora: Distribuidora; codigo: string; neta: boolean | null }

/** Se elige quién cobra y si hay medición neta; al lado, lo que habría salido el mes pasado con eso. */
export function PonLuz({ luz, negocio, guarda, otra, senal }: { luz: Luz; /** Lo normal en un negocio es otra tarifa. */ negocio: boolean; guarda: (e: Eleccion) => void; otra: () => void; senal: boolean }) {
  const op = luz.prueba?.opciones ?? [], era = luz.tarifa, [d, ponD] = useState<Distribuidora | null>(era?.distribuidora ?? luz.propuesta), claseEra = op.find((o) => o.distribuidora === era?.distribuidora && o.codigo === era?.codigo)?.clase
  const [clase, ponClase] = useState<Clase>(claseEra ?? (negocio ? 'negocio' : 'casa')), [cod, ponCod] = useState(era?.codigo ?? ''), [neta, ponNeta] = useState<'si' | 'no' | 'nose'>(luz.neta === null ? 'nose' : luz.neta ? 'si' : 'no')
  const suyas = op.filter((o) => o.distribuidora === d), hay = (['casa', 'negocio', 'potencia'] as const).filter((k) => suyas.some((o) => o.clase === k)), k = hay.includes(clase) ? clase : hay[0] ?? 'casa', L = suyas.filter((o) => o.clase === k), x = L.find((o) => o.codigo === cod) ?? L[0]
  const p = luz.prueba, n = neta === 'nose' ? null : neta === 'si', igual = !!era && x?.distribuidora === era.distribuidora && x.codigo === era.codigo && n === luz.neta, valor = x ? (neta === 'si' ? x.con : x.sin) : null
  return <form className="dn-f lz-f" onSubmit={(e) => { e.preventDefault(); if (x && senal && !igual) guarda({ distribuidora: x.distribuidora, codigo: x.codigo, neta: n }) }}>
    <div className="lz-d" role="group" aria-label="Quién te cobra la luz">{DISTRIBUIDORAS.map((q) => <button type="button" key={q} aria-pressed={d === q} onClick={() => ponD(q)}>{nombreD(q)}</button>)}</div>
    {d && hay.length > 1 && <div className="lz-q"><span className="etiqueta">Tu contrato</span><Grupo bajo nombre="Tu contrato" v={k} poner={ponClase} de={hay.map((q) => [q, { casa: 'Casa', negocio: 'Negocio', potencia: 'Con potencia' }[q]] as const)} />
      {k === 'potencia' && <>{L.length > 1 && <Grupo bajo nombre="Tarifa" v={x!.codigo} poner={ponCod} de={L.map((o) => [o.codigo, codigoD(o.codigo)] as const)} />}<small className="tinta2">Solo la energía. Lo que cobran por potencia no se cuenta.</small></>}</div>}
    <div className="lz-q"><span className="etiqueta">¿Tienes medición neta?</span><Grupo bajo nombre="Medición neta" v={neta} poner={ponNeta} de={[['si', 'Sí'], ['no', 'No'], ['nose', 'No sé']]} /></div>
    {p && x && <div className="lz-v"><span className="etiqueta">{p.entero ? mesLargo(p.mes) : `${mesLargo(p.mes)}, hasta hoy`}</span><b className="cifra-m">{valor === null ? '—' : `≈ ${rd(valor)}`}</b>{valor === null && <small>No se ha leído lo que mandaste a la red ese mes</small>}{p.precio !== null && !era && <small>Con tu precio, ≈ {rd(p.precio)}</small>}{neta === 'nose' && p.mandaKwh !== null && p.mandaKwh >= 1 && <small>Sin contar los {kwh(p.mandaKwh)} que mandaste a la red</small>}</div>}
    <button type="submit" className="bt en-sol" disabled={!senal || !x || igual}>{senal ? 'Guardar' : segunFalla('Sin conexión')}</button>
    <button type="button" className="bt chico tono" onClick={otra}>Prefiero poner el precio</button></form>
}

const Fila = ({ t, v, clase = '' }: { t: ReactNode; v: ReactNode; clase?: string }) => <span className={`lz-l ${clase}`}><span>{t}</span><b>{v}</b></span>
function Factura({ t, c, lado }: { t: string; c: CuentaMes; lado: 'sin' | 'con' }) {
  const f = c[lado], uso = lado === 'con' ? c.con.usoDeRed : null
  return <section className={`lz-c ${lado}`}><h3 className="subtitulo">{t}</h3>
    {lado === 'sin' ? <Fila t="Tu consumo" v={kwh(c.gastoKwh)} /> : <><Fila t="Compraste" v={kwh(c.compraKwh)} />{c.mandaKwh > 0 && <Fila t="Mandaste a la red" v={`−${kwh(c.mandaKwh)}`} />}{c.creditoAntesKwh > 0 && <Fila t="Crédito que traías" v={`−${kwh(c.creditoAntesKwh)}`} />}{(c.mandaKwh > 0 || c.creditoAntesKwh > 0) && <Fila t="Te cobran" v={kwh(c.netoKwh)} clase="junta" />}</>}
    <div className="lz-p">{f.energia.map((l) => <Fila key={l.precio} t={`${kwh(l.kwh)} a ${num(l.precio, 2)}`} v={rd(l.rd)} />)}<Fila t="Cargo fijo" v={f.fijo === null ? '—' : rd(f.fijo)} />{uso && <Fila t={`Uso de la red, ${kwh(c.mandaKwh)} a ${num(uso.precio, 2)}`} v={rd(uso.rd)} />}</div>
    <Fila t="Total" v={`≈ ${rd(f.total)}`} clase="total" />{lado === 'con' && c.creditoDespuesKwh >= 1 && <Fila t={c.mes.endsWith('-12') ? 'Crédito al cierre del año' : 'Pasa al mes siguiente'} v={kwh(c.creditoDespuesKwh)} />}</section>
}
/** Las dos facturas de un mes, la que llegaría sin paneles y la de ahora. */
export function Cuenta({ luz, mes, ir }: { luz: Luz; mes: string; ir: (mes: string) => void }) {
  const L = luz.cuentas, i = Math.max(0, L.findIndex((q) => q.mes === mes)), c = L[i]; if (!c) return null
  const q = c.cuadro, parcial = c.leidos < c.de - 0.5, cargo = luz.neta ? luz.cargo : null
  return <><div className="fila entre lz-m"><BotonIcono n="izquierda" nombre="Mes anterior" chico disabled={!i} onClick={() => ir(L[i - 1]!.mes)} /><h2 className="titular">{mesLargo(c.mes)}</h2><BotonIcono n="derecha" nombre="Mes siguiente" chico disabled={i === L.length - 1} onClick={() => ir(L[i + 1]!.mes)} /></div>
    {parcial && <p className="etiqueta tinta2 lz-ce">{esEsteMes(c.mes) ? 'El mes entero, si sigue como va' : `El mes entero, con ${num(c.leidos, 0)} de ${c.de} días leídos`}</p>}
    <div className="lz-dos"><Factura t="Sin paneles" c={c} lado="sin" /><Factura t="Con paneles" c={c} lado="con" /></div>
    <div className="lz-a"><span className="etiqueta">{c.ahorro < 0 ? 'Te costó' : 'Ahorro'}</span><b className="cifra-l">≈ {rd(Math.abs(c.ahorro))}</b></div>
    {(c.casaKwh !== null || c.redKwh !== null) && <div className="lz-k">{c.casaKwh !== null && <Fila t="Cada kWh solar usado en casa" v={`≈ RD$ ${num(c.casaKwh, 2)}`} />}{c.redKwh !== null && <Fila t="Cada kWh mandado a la red" v={`≈ RD$ ${num(c.redKwh, 2)}`} />}</div>}
    <p className="etiqueta tinta2">{[luz.tarifa && `${nombreD(luz.tarifa.distribuidora)}, ${codigoD(luz.tarifa.codigo)}`, `resolución ${q.resolucion}`].filter(Boolean).join(', ')}. {q.estado === 'vigente' ? '' : q.estado === 'caducado' ? `Precios hasta ${mesCorto(q.hasta)}: aún no tenemos los de después. ` : `Precios desde ${mesCorto(q.desde)}: no tenemos los de antes. `}{luz.tarifa?.potencia && 'Falta lo que cobran por potencia. '}{cargo && !cargo.ya && (cargo.desde ? `El cargo por uso de la red te tocaría desde ${mesCorto(cargo.desde)}. ` : `${luz.tarifa ? nombreD(luz.tarifa.distribuidora) : 'Tu distribuidora'} no ha dicho desde cuándo cobra el uso de la red. `)}Va por mes de calendario y con lo que mide tu inversor: tu factura puede variar.</p></>
}

/** Lo que manda a la red este mes: lo que le cuesta y el crédito que lleva. Sin saber si tiene medición neta, se pregunta. */
export function ALaRed({ luz, dice, senal }: { luz: Luz; dice: (neta: boolean) => void; senal: boolean }) {
  const m = luz.manda, c = luz.credito, k = luz.cargo; if (!luz.tarifa) return null
  if (luz.neta === null) return m !== null && m >= 1 ? <div className="celda lz-r"><h2 className="sc-h2">¿Tienes medición neta?</h2><span className="etiqueta tinta2">Este mes mandaste {kwh(m)} a la red y no están contados.</span><div className="fila"><button type="button" className="bt chico en-sol" disabled={!senal} onClick={() => dice(true)}>Sí</button><button type="button" className="bt chico tono" disabled={!senal} onClick={() => dice(false)}>No</button></div></div> : null
  if (!luz.neta || ((m ?? 0) < 1 && !c?.ahora)) return null
  return <div className="celda lz-r"><h2 className="sc-h2">A la red este mes</h2><Fila t="Mandaste" v={m === null ? '—' : kwh(m)} />{k?.ya && m !== null && <><Fila t="Te cobran por mandarlo" v={`≈ ${rd(m * k.precio)}`} /><small className="tinta2">Lo que uses de día en vez de mandarlo no paga ese cargo.</small></>}{!!c?.ahora && <Fila t="Crédito que llevas" v={`≈ ${kwh(c.ahora)}`} />}{c?.cierre && c.cierre.kwh > 0 && <Fila t={`Te pagarían en enero por ${kwh(c.cierre.kwh)}`} v={c.cierre.pago === null ? '—' : `≈ ${rd(c.cierre.pago)}`} />}</div>
}
/** A quien tiene un precio escrito se le enseñan las dos cifras. No se le cambia solo. */
export function Ofrece({ luz, abre }: { luz: Luz; abre: () => void }) {
  const p = luz.prueba, x = p?.opciones.find((o) => o.distribuidora === luz.propuesta && o.clase === 'casa'), suyo = x ? (luz.neta ? x.con : x.sin) : null; if (luz.tarifa || !p) return null
  return <div className="celda lz-r"><h2 className="sc-h2">¿Quién te cobra la luz?</h2>{x && p.precio !== null ? <><Fila t={`${mesLargo(p.mes)}, con tu precio`} v={`≈ ${rd(p.precio)}`} /><Fila t={`Con los precios de ${nombreD(x.distribuidora)}`} v={suyo === null ? '—' : `≈ ${rd(suyo)}`} /></> : <span className="etiqueta tinta2">Con sus precios, tu ahorro sale más exacto.</span>}<button type="button" className="bt chico en-sol" onClick={abre}>Elegir</button></div>
}
