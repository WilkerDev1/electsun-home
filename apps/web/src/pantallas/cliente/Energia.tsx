import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ConSistema, usar } from '../../contexto'
import { num } from '../../datos/modelo.ts'
import { deCuantos, diasFaltan } from '../../ui/van.ts'
import type { Sistema } from '../../datos/sistemas.ts'
import { faltaEnergia, vistaEnergia, type Falta, type Periodo, type VistaEnergia } from '../../datos/secciones.ts'
import { nombreDe } from '../../datos/periodos.ts'
import { Balance } from '../../graficas/Balance'
import { nuevoPeriodo, rotulos } from '../../graficas/Columnas'
import { Composicion } from '../../graficas/Composicion'
import { Hace, horaEje } from '../../graficas/comun'
import { FichasDia, GraficaDia, type Serie } from '../../graficas/Dia'
import { DiasSeguidos, FichasSeguidas, useDiasSeguidos } from '../../graficas/DiasCliente'
import { Doble } from '../../graficas/Doble'
import { RelojCasa } from '../../graficas/RelojCasa'
import { Calor } from '../../graficas/Varias'
import { BotonGrande } from '../../graficas/Zoom'
import { BotonIcono, Grupo, Llena, ModoGrafica } from '../../ui/base'
import { useForma } from '../../ui/forma.ts'
import { Frente, Grande, Hueco, Lee, Seccion } from './comun'

const PERIODOS = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['anio', 'Año']] as const
const kwh = (v: number | null) => (v !== null && v >= 100 ? 0 : 1)

/** La planta eléctrica y lo que nadie midió, solo si cuentan. */
const Demas = ({ planta, sin }: { planta: number | null; sin: number | null }) => <>{(planta ?? 0) >= 0.5 && <Lee c="var(--casa)" t="De la planta" v={planta} u="%" />}{(sin ?? 0) >= 0.5 && <Lee c="var(--tinta2)" forma="trama" t="Sin saber" v={sin} u="%" />}</>
/** La gráfica que manda: las curvas de un día, o barras de lo producido contra lo gastado. */
function Principal({ d, sistema, pasar, ancha, sel, elegir, seguidos, debajo }: { d: VistaEnergia; sistema: Sistema; pasar: (n: number) => void; ancha: boolean; /** La barra abierta. */ sel: number | null; elegir: (i: number | null) => void; /** Los días en línea, no en barras. */ seguidos: boolean; /** De qué está hecha la barra abierta, justo debajo. */ debajo?: ReactNode }) {
  const { ahora, estado } = usar(), [vistas, ver] = useState<Serie[]>(['pv', 'casa']), [sobre, mirar] = useState<number | null>(null), cual = seguidos ? null : sobre ?? sel, q = cual === null ? null : d.tramos[cual] ?? null, unDia = !!d.curvas, n = d.tramos.length, tramo = useMemo(() => nuevoPeriodo(Math.max(1, n)), [d.periodo, d.paso, n]), que = d.periodo === 'anio' ? 'mes' : 'dia'
  const S = useDiasSeguidos(sistema.id, d.tramos[0]?.k ?? 0, n, tramo, vistas, seguidos && !unDia), rotulo = rotulos(n, (i) => nombreDe(que, d.tramos[i]!.k))
  const o = q ? q.origen : d.balance && { sol: d.balance.solCasa, bateria: d.balance.bateriaCasa, calle: d.balance.calleCasa, planta: d.balance.plantaCasa, sin: d.balance.reparto ? d.balance.reparto.sinOrigen.casa : d.balance.sinOrigen }, casa = q ? q.casa : d.total.casa, parte = (v: number | null | undefined) => (v === undefined || v === null || !casa ? null : (v / casa) * 100), aprox = q ? q.calculada : d.total.calculada
  const lee = unDia ? <FichasDia vistas={vistas} poner={ver} /> : seguidos ? <FichasSeguidas S={S} vistas={vistas} poner={ver} /> : <div className="sc-lees"><Lee c="var(--sol)" t="Producido" v={q ? q.pv : d.total.pv} dec={kwh(q ? q.pv : d.total.pv)} u={q?.van ? `kWh, ${deCuantos(q.van)}` : 'kWh'} /><Lee c="var(--tinta)" forma="hueco" t="Lo normal" aprox v={q ? q.esperado : d.frente && d.total.pv !== null ? d.total.pv / d.frente : null} dec={kwh(q ? q.esperado : 100)} u="kWh" /><span className="sc-corte" /><Lee c="var(--sol)" t="Del sol" v={parte(o?.sol)} u="%" />{d.bateria && <Lee c="var(--bateria)" t="De la batería" v={parte(o?.bateria)} u="%" />}{d.calle && <Lee c="var(--calle)" forma="trama" t="De la calle" v={parte(o?.calle)} u="%" />}<Demas planta={parte(o?.planta)} sin={parte(o?.sin)} /></div>
  const pinta = (alto: number) => (unDia ? <GraficaDia alto={alto} vistas={vistas} acercar /> : seguidos ? <DiasSeguidos S={S} vistas={vistas} alto={alto} /> : <Doble d={d.tramos} alto={alto} sel={sel} elegir={elegir} sobre={sobre} mirar={mirar} tramo={tramo} rotulo={rotulo} calle={d.calle} bateria={d.bateria} />)
  const C = { pv: q ? q.pv : d.total.pv, casa, comprado: q ? q.comprado : d.total.comprado, vendido: q ? q.vendido : d.total.vendido }, F = q ? null : d.cambio, hay = d.total.pv !== null, faltan = q ? q.faltan : d.total.faltan
  const dentro = <><div className={`${d.calle ? 'sc-cuatro' : 'dos'}`}>
    <Grande n="sol" c="var(--sol)" t="Producido" v={C.pv} van={q ? q.van : d.total.van} dec={kwh(C.pv)} u="kWh" pie={faltan ? <span className="sc-fr">{diasFaltan(faltan)}</span> : q ? '\u00a0' : d.previsto !== null ? <span className="sc-fr">≈ <b>{num(d.previsto, 0)}</b> hoy</span> : F && !d.total.van && <Frente v={F.pv} con={F.con} />} />
    <Grande n="casa" c="var(--casa)" t="Gastado" v={C.casa} van={C.casa === null ? (q ? q.van : d.total.van) : null} aprox={aprox} dec={kwh(C.casa)} u="kWh" pie={q ? '\u00a0' : F && C.casa !== null && <Frente v={F.casa} con={F.con} />} />
    {d.calle && <><Grande n="entrada" c="var(--calle)" t="Comprado" v={C.comprado} dec={kwh(C.comprado)} u="kWh" pie={q ? '\u00a0' : !hay || d.total.casa === null ? null : <span className="sc-fr"><b>{num(parte(d.total.comprado ?? 0), 0)} %</b> de lo gastado</span>} /><Grande n="salida" c="var(--calle)" t="Entregado" v={C.vendido} dec={kwh(C.vendido)} u="kWh" pie={q ? '\u00a0' : !d.total.pv || d.total.van ? null : <span className="sc-fr"><b>{num(((d.total.vendido ?? 0) / d.total.pv) * 100, 0)} %</b> del sol</span>} /></>}
  </div>
    <div className="celda sc-pral"><div className="fila sc-pral-h"><div className="sc-paso"><BotonIcono n="izquierda" nombre="Antes" chico claro disabled={!d.hayAntes} onClick={() => { elegir(null); pasar(1) }} /><b aria-live="polite">{q ? q.largo : d.titulo}</b><BotonIcono n="derecha" nombre="Después" chico claro disabled={!d.paso} onClick={() => { elegir(null); pasar(-1) }} /></div>
      <BotonGrande titulo={d.titulo} lectura={lee}>{pinta}</BotonGrande></div>
      {lee}{ancha ? <Llena min={210}>{pinta}</Llena> : pinta(unDia ? 250 : 300)}</div>{debajo}</>
  // Un día que ya pasó acaba a medianoche; hoy, en este momento.
  return d.curvas ? <Hace value={d.paso}><ConSistema sistema={sistema} dia={d.curvas} estado={d.paso ? 'normal' : estado} ahora={d.paso ? 23.99 : ahora}><div className="bloque sc-a">{dentro}</div></ConSistema></Hace> : <div className="bloque sc-a">{dentro}</div>
}
function DeDonde({ d, ancha }: { d: VistaEnergia; ancha: boolean }) {
  // Con un solo periodo leído, la energía propia son dos cifras: van aquí y no en una tarjeta suya.
  const sola = d.calle && d.propia.length === 1 ? d.propia[0]! : null
  return <div className="bloque sc-b"><div className="celda"><div className="cabeza"><h2>De dónde y adónde</h2><span className="etiqueta tinta2">kWh</span></div>{d.balance ? <div className={`hueco ${(d.balance.sol ?? 0) + (d.balance.calleCasa ?? 0) >= 10000 ? 'sc-miles' : ''}`} style={{ marginTop: 12 }}>{ancha ? <Llena min={220}>{(h) => <Balance key={d.titulo} alto={h} de={d.balance!} />}</Llena> : <Balance key={d.titulo} alto={250} de={d.balance} />}</div> : <p className="sc-nada tinta2">—</p>}</div>
    {sola && <div className="dos apretada"><Grande t="Sin la calle" aprox={!d.dicho} v={sola.casa === null ? null : sola.casa * 100} dec={0} u="%" /><Grande t="Sol que se queda" aprox={!d.dicho} v={sola.sol === null ? null : sola.sol * 100} dec={0} u="%" /></div>}
    <div className={`${d.record ? 'tres' : 'dos'} apretada`}><Grande t={d.pico ? `Pico, ${d.pico.cuando}` : 'Pico'} v={d.pico?.kw ?? null} u="kW" /><Grande t="Sol pleno" v={d.pleno} dec={d.pleno !== null && d.pleno >= 100 ? 0 : 1} u="h" />{d.record && <Grande t={`Récord, ${d.record.cuando}`} v={d.record.kwh} dec={0} u="kWh" />}</div></div>
}
/** A qué hora gasta la casa, y quién se lo da. */
function Horas({ d, ancha }: { d: VistaEnergia; ancha: boolean }) {
  const { ahora } = usar(), [sel, elegir] = useState<number | null>(null), H = d.reloj.horas, kw = H.map((q) => q?.kw ?? null), nums = kw.filter((v): v is number => v !== null), menos = kw.indexOf(Math.min(...nums)), mas = kw.indexOf(Math.max(...nums)), q = sel === null ? null : H[sel], T = H.reduce((a, x) => ({ kw: a.kw + (x?.kw ?? 0), sol: a.sol + (x?.sol ?? 0), bateria: a.bateria + (x?.bateria ?? 0), calle: a.calle + (x?.calle ?? 0), planta: a.planta + (x?.planta ?? 0), sin: a.sin + (x?.sin ?? 0) }), { kw: 0, sol: 0, bateria: 0, calle: 0, planta: 0, sin: 0 }), b = q ?? T, p = (v: number) => (b.kw ? (v / b.kw) * 100 : null)
  return <div className="celda sc-reloj"><div className="cabeza"><h2>A qué hora gastas</h2>{d.reloj.dias > 0 && <span className="etiqueta tinta2">{d.reloj.dias === 1 ? '1 día' : `media de ${d.reloj.dias} días`}</span>}</div><div className="sc-reloj-c"><RelojCasa d={H} ahora={ahora} sel={sel} elegir={elegir} calle={d.calle} bateria={d.bateria} t={ancha ? 218 : 272} />
    <div className="sc-reloj-d"><button type="button" className="sc-pt" aria-pressed={sel === mas} onClick={() => elegir(sel === mas ? null : mas)}><b>{horaEje(mas)}</b><span>máximo</span></button><button type="button" className="sc-pt" aria-pressed={sel === menos} onClick={() => elegir(sel === menos ? null : menos)}><b>{horaEje(menos)}</b><span>mínimo</span></button><div className="sc-lees v"><Lee c="var(--sol)" t="Del sol" v={p(b.sol)} u="%" />{d.bateria && <Lee c="var(--bateria)" t="De la batería" v={p(b.bateria)} u="%" />}{d.calle && <Lee c="var(--calle)" forma="trama" t="De la calle" v={p(b.calle)} u="%" />}<Demas planta={p(b.planta ?? 0)} sin={p(b.sin ?? 0)} /></div></div></div></div>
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
/** Lo que tiene algo que contar. Con uno o dos días, el mapa de horas repite la gráfica de arriba; el reloj espera a un día entero. */
const abajoDe = (d: VistaEnergia) => { const dias = (['casa', 'pv'] as const).map((k) => d.calor[k].filas.filter((f) => f.horas.some((v) => v !== null)).length); return { horas: d.reloj.horas.some((q) => q && q.kw > 0), rejilla: Math.max(...dias) > 2, propia: d.calle && d.propia.length > 1 } }
export interface EnergiaP { d: VistaEnergia | null; falta: Falta; periodo: Periodo; sistema: Sistema; ponerPeriodo: (p: Periodo) => void; pasar: (n: number) => void; /** Abre el día o el mes de esa barra. */ entrar: (k: number) => void; ancha: boolean }
export function EnergiaVista({ d, falta, periodo, sistema, ponerPeriodo, pasar, entrar, ancha }: EnergiaP) {
  const q = d && abajoDe(d), hay = q ? +q.horas + +q.rejilla + +q.propia : 0, [forma] = useForma(), seguidos = forma === 'lineas' && (periodo === 'semana' || periodo === 'mes'), clave = `${periodo}${d?.paso}${sistema.id}`, [abierta, abrir] = useState<{ de: string; k: number } | null>(null), T = d?.tramos ?? [], i = abierta?.de === clave && !seguidos ? T.findIndex((x) => x.k === abierta.k) : -1, sel = i < 0 ? null : i, elegir = (j: number | null) => abrir(j === null ? null : { de: clave, k: T[j]!.k })
  useEffect(() => { if (seguidos) abrir(null) }, [seguidos])
  const de = sel === null ? null : <Composicion que={periodo === 'anio' ? 'mes' : 'dia'} k={T[sel]!.k} esperado={T[sel]!.esperado} lado={ancha} cerrar={() => elegir(null)} antes={sel ? () => elegir(sel - 1) : undefined} despues={sel < T.length - 1 ? () => elegir(sel + 1) : undefined} entrar={() => entrar(T[sel]!.k)} />
  return <Seccion titulo="Energía" clase={`sc-energia ${d && !hay ? 'sc-una' : ''}`} barra={<div className="per-b"><Grupo bajo={ancha} nombre="Periodo" v={periodo} poner={ponerPeriodo} de={PERIODOS} />{(periodo === 'semana' || periodo === 'mes') && <ModoGrafica bajo={ancha} />}</div>}>
    {!d ? <Hueco f={falta ?? 'cargando'} alto={420} /> : <><Principal key={periodo} d={d} sistema={sistema} pasar={pasar} ancha={ancha} sel={sel} elegir={elegir} seguidos={seguidos} debajo={ancha ? null : de} />{ancha && de ? <div className="bloque sc-b con-cmp">{de}</div> : <DeDonde d={d} ancha={ancha} />}
      {hay > 0 && <div className={`bloque sc-c n${hay} ${q!.horas ? '' : 'sin-r'}`}>{q!.horas && <Horas d={d} ancha={ancha} />}{q!.rejilla && <Rejilla d={d} ancha={ancha} />}{q!.propia && <Propia d={d} />}</div>}</>}
  </Seccion>
}
/** El periodo y cuántos hacia atrás van en la dirección: `?ver=energia&de=mes&eq=1`. */
export function Energia() {
  const { ancha, sistema: s, dia, ahora, estado, ver, ir } = usar(), periodo = (PERIODOS.some(([p]) => p === ver.de) ? ver.de : 'dia') as Periodo, paso = Math.max(0, Math.round(+(ver.eq ?? 0)) || 0), a = (de: Periodo, eq = 0, cambia = true) => ir({ id: 'energia', de: de === 'dia' && !eq ? undefined : de, eq: eq ? String(eq) : undefined }, cambia)
  // Sin conexión solo está lo último que se vio de cada periodo.
  const falta = faltaEnergia(s, periodo, paso), d = useMemo(() => vistaEnergia(s, dia, ahora, estado, periodo, paso), [s, dia, ahora, estado, periodo, paso, falta])
  return <EnergiaVista d={d} falta={falta} periodo={periodo} sistema={s} ancha={ancha} ponerPeriodo={(p) => a(p)} pasar={(n) => a(periodo, Math.max(0, paso + n))} entrar={(k) => a(periodo === 'anio' ? 'mes' : 'dia', k, false)} />
}
