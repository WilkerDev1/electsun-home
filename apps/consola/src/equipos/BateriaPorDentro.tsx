import type { CSSProperties, ReactNode } from 'react'
import { energia } from '@/formato'
import { Dudoso } from '../bus/Lecturas'
import { di, vatios } from '../palabras'
import { Signo } from '../ui/Signo'
import type { NombreSigno } from '../ui/signos'

/** Un dato de la batería. `cuenta`: no lo dice nadie, se deduce, y lleva «≈». */
export interface Cosa { n: number; dudoso?: boolean; edad?: ReactNode; cuenta?: boolean }
type Q = Cosa | null
export interface Reserva { soc: number; kwh: number }
export interface Bateria {
  /** kWh. */
  guardado: Q; capacidad: Q
  /** Hasta dónde baja en un apagón, y los kWh que se quedan ahí. Nula, no se sabe: entonces no se dice cuánto dura. */
  reserva: Reserva | null
  /** Lo que gasta la casa ahora, en W. */
  gasta: Q
  tension: Q; corte: Q; tope: Q; celdaMax: Q; celdaMin: Q; /** Cuántas lleva en serie; si no se sabe, las que caben en el tope. */ celdas?: number
  temperatura: Q; temperaturaMax: Q; temperaturaMin: Q
  salud: Q; ciclos: Q
  /** Desde que se puso, en kWh. */
  cargado: Q; usado: Q
  /** Lo más que admite al cargar y al usarla, ya dicho. */
  admite: { n: string; dudoso?: boolean } | null; da: { n: string; dudoso?: boolean } | null
  /** Horas en marcha del inversor. */
  horas: Q
}

/** Desde cuántos milivoltios de diferencia se avisa, y desde cuántos grados. Supuestos: ninguna ficha de estas baterías lo dice. */
export const SEPARADAS_MV = 50, CALIENTE_C = 50
const miles = (n: number, dec = 0) => n.toLocaleString('en-US', { maximumFractionDigits: dec })

/** `capacidad`: los kWh que le caben hoy, ya con su salud. */
export const reservaDe = (capacidad: number | null, soc: number | null): Reserva | null => (capacidad === null || soc === null ? null : { soc, kwh: (capacidad * soc) / 100 })
/** Lo que guarda siempre la frase de la app, en %. */
const DE_LA_APP = 10
/** Lo que se le cuenta a la frase de la app para que su «hasta las…» respete la reserva de esta batería. Sin saberla, no pone hora. */
export function paraLaFrase(soc: number | null, capacidad: number | null, reserva: number | null): { soc: number | null; bateriaKwh: number } {
  if (capacidad === null || reserva === null) return { soc, bateriaKwh: Number.MIN_VALUE }
  const k = (100 - reserva) / (100 - DE_LA_APP)
  return { soc: soc === null ? null : Math.max(0, DE_LA_APP + (soc - reserva) / k), bateriaKwh: capacidad * k }
}

/** Cuánto daría luz a la casa con lo que gasta ahora mismo, en minutos: hasta la reserva, que esa no la suelta. */
export function duraMin(b: Pick<Bateria, 'guardado' | 'gasta' | 'reserva'>): number | null {
  if (!b.guardado || !b.gasta || !b.reserva || b.gasta.n < 20) return null
  return Math.max(0, Math.round(((b.guardado.n - b.reserva.kwh) * 60_000) / b.gasta.n))
}
/** Ciclos completos: los que diga la batería o, si no, cuántas veces se ha usado entera. */
export const ciclosDe = (dichos: Q, usado: Q, capacidad: Q): Q => dichos ?? (usado && capacidad && capacidad.n > 0 ? { n: usado.n / capacidad.n, cuenta: true, dudoso: usado.dudoso } : null)

/** Sin más precisión de la que tiene la cuenta: «40 min», «9 h», «3 días». */
export const masOMenos = (min: number) => (min < 90 ? `${Math.round(min / 5) * 5} min` : min < 72 * 60 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} días`)

const Va = ({ x, children }: { x: Cosa; children: ReactNode }) => <><Dudoso si={!!x.dudoso}>{x.cuenta ? '≈ ' : ''}{children}</Dudoso>{x.edad}</>

/** La batería y sus celdas en la misma regla: del corte de descarga al tope de carga. */
function Regla({ b }: { b: Bateria }) {
  const { tension: v, corte, tope, celdaMax: a, celdaMin: z } = b
  if (!v && !(a && z)) return null
  const celdas = b.celdas ?? (tope ? Math.max(1, Math.round(tope.n / 3.65)) : 16), conLimites = !!corte && !!tope && tope.n > corte.n
  const en = (x: number) => (conLimites ? Math.max(0, Math.min(1, (x - corte.n) / (tope.n - corte.n))) : 0), mv = a && z ? Math.round((a.n - z.n) * 1000) : null, lejos = mv !== null && mv >= SEPARADAS_MV, seca = conLimites && !!v && en(v.n) < 0.04
  return (
    <section className="regla-bateria" aria-label="Tensión de la batería y de sus celdas">
      {v ? <div className="renglon" data-mal={seca || undefined}><span>{seca ? <Signo n="alerta" t={16} /> : null}Tensión</span><b><Va x={v}>{v.n.toFixed(1)} V</Va></b></div> : null}
      {conLimites ? (
        <>
          <div className="via" aria-hidden data-seca={seca || undefined}>
            {v ? <i className="relleno" style={{ width: `${en(v.n) * 100}%` }} /> : null}
            {v ? <i className="punta" style={{ left: `${en(v.n) * 100}%` }} /> : null}
          </div>
          {a && z ? <div className="via hilera" aria-hidden data-lejos={lejos || undefined}><i className="trecho" style={{ left: `${en(z.n * celdas) * 100}%`, width: `${(en(a.n * celdas) - en(z.n * celdas)) * 100}%` }} /><i className="punta" style={{ left: `${en(z.n * celdas) * 100}%` }} /><i className="punta" style={{ left: `${en(a.n * celdas) * 100}%` }} /></div> : null}
          <div className="extremos"><span>Corte <Va x={corte}>{corte.n.toFixed(1)} V</Va></span><span>Tope <Va x={tope}>{tope.n.toFixed(1)} V</Va></span></div>
        </>
      ) : null}
      {a && z ? (
        <dl className="celdas-dichas">
          <div><dt>Celda más baja</dt><dd><Va x={z}>{z.n.toFixed(3)} V</Va></dd></div>
          <div data-mal={lejos || undefined}><dt>{lejos ? <Signo n="alerta" t={14} /> : null}Diferencia</dt><dd><Dudoso si={!!a.dudoso || !!z.dudoso}>{mv} mV</Dudoso></dd></div>
          <div><dt>Celda más alta</dt><dd><Va x={a}>{a.n.toFixed(3)} V</Va></dd></div>
        </dl>
      ) : null}
    </section>
  )
}

/** Todo lo que se sabe de una batería, sea de verdad o simulada. Lo que no se sabe no sale. */
export function BateriaPorDentro({ b }: { b: Bateria }) {
  const dura = duraMin(b), { guardado: g, capacidad: c, temperaturaMax: tx, temperaturaMin: tn } = b, t = tx ?? b.temperatura, abrasa = !!t && t.n >= CALIENTE_C, gr = (n: number) => n.toFixed(0)
  const losa = (n: NombreSigno, nombre: string, valor: ReactNode, o: { lleno?: number; mal?: boolean } = {}) => ({ n, nombre, valor, ...o })
  const losas = [
    t && losa(abrasa ? 'alerta' : 'temperatura', 'Temperatura', tx && tn && gr(tx.n) !== gr(tn.n) ? <Va x={tx}>{gr(tn.n)} a {gr(tx.n)} °C</Va> : <Va x={t}>{gr(t.n)} °C</Va>, { mal: abrasa }),
    b.salud && losa('salud', 'Salud', <Va x={b.salud}>{gr(b.salud.n)}%</Va>, { lleno: b.salud.n / 100 }),
    b.cargado && losa('atras', 'Cargado en total', <Va x={b.cargado}>{miles(b.cargado.n)} kWh</Va>), b.usado && losa('delante', 'Usado en total', <Va x={b.usado}>{miles(b.usado.n)} kWh</Va>),
    b.ciclos && losa('ciclos', 'Ciclos completos', <Va x={b.ciclos}>{miles(b.ciclos.n, b.ciclos.n < 10 ? 1 : 0)}</Va>), b.horas && losa('reloj', 'Inversor en marcha', <Va x={b.horas}>{miles(b.horas.n)} h</Va>),
    b.admite && losa('arriba', 'Admite al cargar', <Dudoso si={!!b.admite.dudoso}>{b.admite.n}</Dudoso>), b.da && losa('abajo', 'Puede dar', <Dudoso si={!!b.da.dudoso}>{b.da.n}</Dudoso>),
  ].filter((x) => !!x)
  return (
    <>
      {g || dura !== null ? (
        <section className="guardada" aria-label="Lo que queda">
          {g ? <span><b><Va x={g}>{energia(g.n).valor}<i>kWh</i></Va></b><small>{c ? `guardados, de ${di(energia(c.n))}` : 'guardados'}</small></span> : null}
          {dura !== null ? <span><b>≈ {masOMenos(dura)}</b><small>con los {di(vatios(b.gasta!.n))} de la casa, hasta el {b.reserva!.soc}%</small></span> : null}
        </section>
      ) : null}
      <Regla b={b} />
      {losas.length ? <section className="maquina" aria-label="Cómo está la batería"><dl>{losas.map((x) => <div key={x.nombre} data-mal={x.mal || undefined}><dt><Signo n={x.n} t={16} />{x.nombre}</dt><dd>{x.valor}</dd>{x.lleno === undefined ? null : <i aria-hidden style={{ '--v': Math.min(1, x.lleno) } as CSSProperties} />}</div>)}</dl></section> : null}
    </>
  )
}
