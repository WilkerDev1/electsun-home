import { useMemo, useState } from 'react'
import { ConSistema, usar } from '../../contexto'
import { num } from '../../datos/modelo.ts'
import type { Sistema } from '../../datos/sistemas.ts'
import { vistaEnergia, type Falta, type Periodo, type VistaEnergia } from '../../datos/secciones.ts'
import { Balance } from '../../graficas/Balance'
import { horaEje } from '../../graficas/comun'
import { useAncho } from '../../movimiento'
import { FichasDia, GraficaDia, type Serie } from '../../graficas/Dia'
import { Doble } from '../../graficas/Doble'
import { RelojCasa } from '../../graficas/RelojCasa'
import { Calor } from '../../graficas/Varias'
import { BotonGrande } from '../../graficas/Zoom'
import { BotonIcono, Grupo, Llena } from '../../ui/base'
import { useSenal } from '../visita/almacen.ts'
import { Frente, Grande, Hueco, Lee, Seccion } from './comun'

const PERIODOS = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['anio', 'Año']] as const
const kwh = (v: number | null) => (v !== null && v >= 100 ? 0 : 1)

/** La gráfica que manda: las curvas de un día, o barras de lo producido contra lo gastado. */
function Principal({ d, sistema, pasar, entrar, ancha }: { d: VistaEnergia; sistema: Sistema; pasar: (n: number) => void; entrar: (i: number) => void; ancha: boolean }) {
  const { ahora, estado } = usar(), [vistas, ver] = useState<Serie[]>(['pv', 'casa']), [sel, elegir] = useState<number | null>(null), q = sel === null ? null : d.tramos[sel] ?? null, unDia = !!d.curvas
  const o = q ? q.origen : d.balance && { sol: d.balance.solCasa, bateria: d.balance.bateriaCasa, calle: d.balance.calleCasa }, casa = q ? q.casa : d.total.casa, parte = (v: number | undefined) => (v === undefined || !casa ? null : (v / casa) * 100), aprox = q ? q.calculada : d.total.calculada
  const lee = unDia ? <FichasDia vistas={vistas} poner={ver} /> : <div className="sc-lees"><Lee c="var(--sol)" t="Producido" v={q ? q.pv : d.total.pv} dec={kwh(q ? q.pv : d.total.pv)} u="kWh" /><Lee c="var(--tinta)" forma="hueco" t="Lo normal" aprox v={q ? q.esperado : d.frente && d.total.pv !== null ? d.total.pv / d.frente : null} dec={kwh(q ? q.esperado : 100)} u="kWh" /><span className="sc-corte" /><Lee c="var(--sol)" t="Del sol" v={parte(o?.sol)} u="%" />{d.bateria && <Lee c="var(--bateria)" t="De la batería" v={parte(o?.bateria)} u="%" />}{d.calle && <Lee c="var(--calle)" forma="trama" t="De la calle" v={parte(o?.calle)} u="%" />}</div>
  const pinta = (alto: number) => (unDia ? <GraficaDia alto={alto} vistas={vistas} acercar /> : <Doble d={d.tramos} alto={alto} sel={sel} elegir={elegir} calle={d.calle} bateria={d.bateria} />)
  const C = { pv: q ? q.pv : d.total.pv, casa, comprado: q ? q.comprado : d.total.comprado, vendido: q ? q.vendido : d.total.vendido }, F = q ? null : d.cambio, hay = d.total.pv !== null
  const dentro = <><div className={`${d.calle ? 'sc-cuatro' : 'dos'}`}>
    <Grande n="sol" c="var(--sol)" t="Producido" v={C.pv} dec={kwh(C.pv)} u="kWh" pie={q ? null : d.previsto !== null ? <span className="sc-fr">≈ <b>{num(d.previsto, 0)}</b> hoy</span> : F && <Frente v={F.pv} con={F.con} />} />
    <Grande n="casa" c="var(--casa)" t="Gastado" v={C.casa} aprox={aprox} dec={kwh(C.casa)} u="kWh" pie={F && <Frente v={F.casa} con={F.con} />} />
    {d.calle && <><Grande n="entrada" c="var(--calle)" t="Comprado" v={C.comprado} dec={kwh(C.comprado)} u="kWh" pie={q || !hay ? null : <span className="sc-fr"><b>{num(parte(d.total.comprado ?? 0), 0)} %</b> de lo gastado</span>} /><Grande n="salida" c="var(--calle)" t="Entregado" v={C.vendido} dec={kwh(C.vendido)} u="kWh" pie={q || !d.total.pv ? null : <span className="sc-fr"><b>{num(((d.total.vendido ?? 0) / d.total.pv) * 100, 0)} %</b> del sol</span>} /></>}
  </div>
    <div className="celda sc-pral"><div className="fila sc-pral-h"><div className="sc-paso"><BotonIcono n="izquierda" nombre="Antes" chico claro disabled={!d.hayAntes} onClick={() => { elegir(null); pasar(1) }} /><b aria-live="polite">{q ? q.largo : d.titulo}</b><BotonIcono n="derecha" nombre="Después" chico claro disabled={!d.paso} onClick={() => { elegir(null); pasar(-1) }} /></div>
      {q && q.pv !== null && <button type="button" className="bt chico tono sc-entra" onPointerDown={(e) => e.preventDefault()} onClick={() => { entrar(sel!); elegir(null) }}>{d.periodo === 'anio' ? 'Ver el mes' : 'Ver el día'}</button>}<BotonGrande titulo={d.titulo} lectura={lee}>{pinta}</BotonGrande></div>
      {lee}{ancha ? <Llena min={210}>{pinta}</Llena> : pinta(unDia ? 250 : 300)}</div></>
  // Un día que ya pasó acaba a medianoche; hoy, en este momento.
  return d.curvas ? <ConSistema sistema={sistema} dia={d.curvas} estado={d.paso ? 'normal' : estado} ahora={d.paso ? 23.99 : ahora}><div className="bloque sc-a">{dentro}</div></ConSistema> : <div className="bloque sc-a">{dentro}</div>
}
function DeDonde({ d, ancha }: { d: VistaEnergia; ancha: boolean }) {
  return <div className="bloque sc-b"><div className="celda"><div className="cabeza"><h2>De dónde y adónde</h2><span className="etiqueta tinta2">kWh</span></div>{d.balance ? <div className={`hueco ${d.balance.sol + d.balance.calleCasa >= 10000 ? 'sc-miles' : ''}`} style={{ marginTop: 12 }}>{ancha ? <Llena min={220}>{(h) => <Balance key={d.titulo} alto={h} de={d.balance!} />}</Llena> : <Balance key={d.titulo} alto={250} de={d.balance} />}</div> : <p className="sc-nada tinta2">—</p>}</div>
    <div className="tres apretada"><Grande t={d.pico ? `Pico, ${d.pico.cuando}` : 'Pico'} v={d.pico?.kw ?? null} u="kW" /><Grande t="Sol pleno" v={d.pleno} dec={d.pleno !== null && d.pleno >= 100 ? 0 : 1} u="h" /><Grande t={d.record ? `Récord, ${d.record.cuando}` : 'Récord'} v={d.record?.kwh ?? null} dec={0} u="kWh" /></div></div>
}
/** A qué hora gasta la casa, y quién se lo da. */
function Horas({ d, ancha }: { d: VistaEnergia; ancha: boolean }) {
  const { ahora } = usar(), [sel, elegir] = useState<number | null>(null), H = d.reloj.horas, hay = H.some((q) => q && q.kw > 0), kw = H.map((q) => q?.kw ?? null), nums = kw.filter((v): v is number => v !== null), menos = kw.indexOf(Math.min(...nums)), mas = kw.indexOf(Math.max(...nums)), q = sel === null ? null : H[sel], T = H.reduce((a, x) => ({ kw: a.kw + (x?.kw ?? 0), sol: a.sol + (x?.sol ?? 0), bateria: a.bateria + (x?.bateria ?? 0), calle: a.calle + (x?.calle ?? 0) }), { kw: 0, sol: 0, bateria: 0, calle: 0 }), b = q ?? T, p = (v: number) => (b.kw ? (v / b.kw) * 100 : null)
  const [ref, { w, h }] = useAncho<HTMLDivElement>(400), /** El reloj crece con su celda, hasta donde se sigue leyendo de un vistazo; si sobra más alto que ancho, los datos van debajo. */ pila = ancha && h > 430 && h > w * 0.8, t = !ancha ? 272 : pila ? Math.min(340, w - 12, h - 176) : Math.min(310, Math.max(218, Math.min(h - 8, w - 236)))
  return <div className="celda sc-reloj"><div className="cabeza"><h2>A qué hora gastas</h2><span className="etiqueta tinta2">{d.reloj.dias === 1 ? '1 día' : `media de ${d.reloj.dias} días`}</span></div>{hay ? <div className="sc-reloj-c" data-pila={pila || undefined} ref={ref}><RelojCasa d={H} ahora={ahora} sel={sel} elegir={elegir} calle={d.calle} bateria={d.bateria} t={t} />
    <div className="sc-reloj-d"><button type="button" className="sc-pt" aria-pressed={sel === mas} onClick={() => elegir(sel === mas ? null : mas)}><b>{horaEje(mas)}</b><span>máximo</span></button><button type="button" className="sc-pt" aria-pressed={sel === menos} onClick={() => elegir(sel === menos ? null : menos)}><b>{horaEje(menos)}</b><span>mínimo</span></button><div className="sc-lees v"><Lee c="var(--sol)" t="Del sol" v={p(b.sol)} u="%" />{d.bateria && <Lee c="var(--bateria)" t="De la batería" v={p(b.bateria)} u="%" />}{d.calle && <Lee c="var(--calle)" forma="trama" t="De la calle" v={p(b.calle)} u="%" />}</div></div></div> : <p className="sc-nada tinta2">—</p>}</div>
}
/** Cada hora de los últimos días. */
function Rejilla({ d, ancha }: { d: VistaEnergia; ancha: boolean }) {
  const [que, poner] = useState<'casa' | 'pv'>('casa'), R = d.calor[que], alto = Math.min(R.filas.length * 26 + 22, 360), dias = R.filas.map((f) => f.t), pinta = (h: number) => <Calor key={que} d={R.filas.map((f) => f.horas)} dias={dias} alto={R.filas.length < 5 ? alto : h} top={R.max} desde={0} n={24} color={que === 'pv' ? 'var(--sol)' : 'var(--casa)'} />
  return <div className="celda sc-rej"><div className="cabeza"><h2>Hora a hora</h2><Grupo bajo nombre="Qué se ve" v={que} poner={poner} de={[['casa', 'Gastado'], ['pv', 'Producido']]} /></div><div className="hueco" style={{ marginTop: 12 }}>{ancha ? <Llena min={190}>{pinta}</Llena> : pinta(alto)}</div></div>
}
/** Las ocho cifras de energía propia: hoy, el mes, el año y desde siempre. */
function Propia({ d }: { d: VistaEnergia }) {
  return <div className="celda sc-propia"><div className="cabeza"><h2>Energía propia</h2><span className="etiqueta tinta2">{d.dicho ? '%' : '% ≈'}</span></div><div className="propia">{([['casa', 'Consumo sin la calle'], ['sol', 'Sol que se queda']] as const).map(([k, t]) => <div key={k} className={`p-${k}`}><h3 className="etiqueta tinta2">{t}</h3><div>{d.propia.map((q) => <span key={q.t}><b>{q[k] === null ? '—' : num(q[k]! * 100, 0)}</b><i><em style={{ height: `${(q[k] ?? 0) * 100}%` }} /></i><small className="tinta2">{q.t}</small></span>)}</div></div>)}</div></div>
}
export interface EnergiaP { d: VistaEnergia | null; falta: Falta; periodo: Periodo; sistema: Sistema; ponerPeriodo: (p: Periodo) => void; pasar: (n: number) => void; /** Abre el día o el mes de esa barra. */ entrar: (k: number) => void; ancha: boolean }
export function EnergiaVista({ d, falta, periodo, sistema, ponerPeriodo, pasar, entrar, ancha }: EnergiaP) {
  return <Seccion titulo="Energía" clase="sc-energia" barra={<Grupo bajo={ancha} nombre="Periodo" v={periodo} poner={ponerPeriodo} de={PERIODOS} />}>
    {!d ? <Hueco f={falta ?? 'cargando'} alto={420} /> : <><Principal key={periodo} d={d} sistema={sistema} pasar={pasar} ancha={ancha} entrar={(i) => entrar(d.tramos[i]!.k)} /><DeDonde d={d} ancha={ancha} />
      <div className={`bloque sc-c ${d.calle ? '' : 'par'}`}><Horas d={d} ancha={ancha} /><Rejilla d={d} ancha={ancha} />{d.calle && <Propia d={d} />}</div></>}
  </Seccion>
}
/** El periodo y cuántos hacia atrás van en la dirección: `?ver=energia&de=mes&eq=1`. */
export function Energia() {
  const { ancha, sistema: s, dia, ahora, estado, ver, ir } = usar(), { senal } = useSenal(), periodo = (PERIODOS.some(([p]) => p === ver.de) ? ver.de : 'dia') as Periodo, paso = Math.max(0, Math.round(+(ver.eq ?? 0)) || 0), a = (de: Periodo, eq = 0, cambia = true) => ir({ id: 'energia', de: de === 'dia' && !eq ? undefined : de, eq: eq ? String(eq) : undefined }, cambia)
  // Sin conexión solo está lo último que se vio de cada periodo.
  const falta: Falta = !senal && paso > 0 ? 'sinred' : null, d = useMemo(() => (falta ? null : vistaEnergia(s, dia, ahora, estado, periodo, paso)), [s, dia, ahora, estado, periodo, paso, falta])
  return <EnergiaVista d={d} falta={falta} periodo={periodo} sistema={s} ancha={ancha} ponerPeriodo={(p) => a(p)} pasar={(n) => a(periodo, Math.max(0, paso + n))} entrar={(k) => a(periodo === 'anio' ? 'mes' : 'dia', k, false)} />
}
