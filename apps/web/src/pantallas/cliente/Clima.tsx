import { useMemo, useState } from 'react'
import { usar } from '../../contexto'
import { num, reloj } from '../../datos/modelo.ts'
import { faltaClima, vistaClima, type DiaV, type Falta, type VistaClima } from '../../datos/secciones.ts'
import type { Cielo } from '../../datos/sistemas.ts'
import { Clima as Dibujo } from '../../dibujos/clima'
import { trazo } from '../../formas'
import { Cielo48 } from '../../graficas/Cielo48'
import { horaEje } from '../../graficas/comun'
import { Techo } from '../../graficas/Techo'
import { BotonGrande } from '../../graficas/Zoom'
import { Cifra, Llena } from '../../ui/base'
import { useSenal } from '../visita/almacen.ts'
import { Hueco, Lee, Seccion } from './comun'

const NOMBRE: Record<Cielo, string> = { despejado: 'Despejado', parcial: 'Sol y nubes', nublado: 'Nublado', lluvia: 'Lluvia', tormenta: 'Tormenta', noche: 'Despejado' }
/** Lo de ahora mismo: el cielo, los grados y el sol en su camino. */
function Ahora({ d, h }: { d: VistaClima; h: number }) {
  const c = d.ahora; if (!c) return <div className="bloque sc-cl-a"><div className="celda sc-hueco"><span className="cifra-l">—</span></div></div>
  const noche = c.cielo === 'noche', q = Math.min(d.pone, Math.max(d.sale, h)), x = (v: number) => 12 + ((v - d.sale) / (d.pone - d.sale)) * 216, y = (v: number) => 62 - Math.sin(Math.min(1, Math.max(0, (v - d.sale) / (d.pone - d.sale))) * Math.PI) * 50
  const D: [string, number | null, string, boolean?, number?][] = [['Sol', c.sol, 'W/m²', true], ['Nubes', c.nubes, '%'], ['Humedad', c.humedad, '%'], ['Viento', c.viento, 'km/h'], ['Sensación', c.sensacion, '°'], ['Rayos UV', c.uv, '']]
  return <div className="bloque sc-cl-a"><div className={`celda clima ${noche ? 'n' : ''}`}><div className="fila entre" style={{ alignItems: 'flex-start' }}><div><span className="etiqueta" style={{ opacity: 0.85 }}>{d.sector}</span><span className="cifra-xl" style={{ display: 'block', marginTop: 2 }}><Cifra v={c.temp} dec={0} /><span className="grado">°</span></span><span className="subtitulo">{NOMBRE[c.cielo]}</span></div><div style={{ marginRight: -6 }}><Dibujo c={c.cielo} t={112} /></div></div>
    <svg viewBox="0 0 240 82" className="arco-sol" role="img" aria-label={`Sale ${reloj(d.sale)}, se pone ${reloj(d.pone)}`}><path d={`M${Array.from({ length: 41 }, (_, i) => { const z = d.sale + ((d.pone - d.sale) * i) / 40; return `${x(z).toFixed(1)} ${y(z).toFixed(1)}` }).join('L')}`} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray=".1 5" strokeLinecap="round" opacity=".55" /><path d="M0 63h240" stroke="currentColor" opacity=".3" />{!noche && <path d={trazo('galleta12', 'galleta12', 0, 8)} transform={`translate(${x(q)} ${y(q)})`} fill="#FFC24F" stroke="#fff" strokeWidth="2" />}<text x="0" y="78" fontSize="11" fontWeight="600" fill="currentColor">{reloj(d.sale)}</text><text x="240" y="78" textAnchor="end" fontSize="11" fontWeight="600" fill="currentColor">{reloj(d.pone)}</text></svg></div>
    <div className="tres sc-cl-d">{D.map(([t, v, u, ap]) => <div key={t} className="celda dato"><span className="etiqueta tinta2">{t}</span><span className="cifra-s junto">{t === 'Viento' && c.rumbo !== null && <svg width="17" height="17" viewBox="-9 -9 18 18" role="img" aria-label={`del ${c.de}`}><path d="M0-7 4.500 6 0 3-4.500 6Z" fill="currentColor" transform={`rotate(${c.rumbo + 180})`} /></svg>}{ap && v !== null && '≈'}<Cifra v={v} dec={0} u={u} /></span></div>)}</div></div>
}
function Horas({ d, ancha }: { d: VistaClima; ancha: boolean }) {
  const [sel, elegir] = useState<number | null>(null), q = d.horas[sel ?? 0], hayTecho = d.horas.some((x) => x.kwh !== null), pinta = (h: number) => <Cielo48 d={d.horas} alto={h} sel={sel} elegir={elegir} />
  if (!q) return <div className="celda sc-hueco"><span className="cifra-m">—</span></div>
  const lee = <div className="sc-lees"><b className="sc-lee-t sc-hora">{q.q >= 24 ? 'Mañana' : 'Hoy'}, {horaEje(q.q % 24)}</b><Lee n="termometro" t="" v={q.temp} u="°" /><Lee n="nube" t="" v={q.nubes === null ? null : q.nubes * 100} u="%" /><Lee n="gota" t="" v={q.mm} dec={1} u="mm" />{hayTecho && <><span className="sc-corte" /><Lee c="var(--sol)" t="Tus paneles" aprox v={q.kwh} dec={1} u="kWh" />{q.casa !== null && <Lee c="var(--casa)" forma="raya" t="Consumo" aprox v={q.casa} dec={1} u="kWh" />}</>}</div>
  return <div className="celda sc-pral"><div className="fila sc-pral-h"><h2 className="crece sc-h2">Hoy y mañana</h2><span className={d.atrasado ? 'pildora gris sc-fuente' : 'etiqueta tinta2 sc-fuente'}>{[d.fuente, d.atrasado].filter(Boolean).join(', ')}</span><BotonGrande titulo="Hoy y mañana" lectura={lee}>{pinta}</BotonGrande></div>{lee}{ancha ? <Llena min={250}>{pinta}</Llena> : pinta(380)}
    {d.sobra.length > 0 && <div className="sc-sobra">{d.sobra.map((s) => <button type="button" key={s.t} onClick={() => elegir(Math.max(0, d.horas.findIndex((x) => x.q === (s.t === 'Hoy' ? 0 : 24) + Math.round((s.desde + s.hasta) / 2))))}><b>{s.t}, {horaEje(s.desde)} a {horaEje(s.hasta)}</b><span>excedente ≈ {num(s.kwh, 0)} kWh</span></button>)}</div>}</div>
}
function Dias({ d, ancha }: { d: VistaClima; ancha: boolean }) {
  const [sel, elegir] = useState<number | null>(null), hoy = d.dias.findIndex((x) => x.en === 0), q: DiaV | undefined = d.dias[sel ?? hoy], pasado = !!q && q.en < 0, pinta = (h: number) => <Techo d={d.dias} alto={h} sel={sel} elegir={elegir} />
  if (!q) return <div className="bloque sc-cl-c"><div className="celda sc-hueco"><span className="cifra-m">—</span></div></div>
  const lee = <div className="sc-lees"><b className="sc-lee-t">{q.largo}</b>{pasado ? <><Lee c="var(--sol)" t="Producido" v={q.fue} u="kWh" /><Lee c="var(--tinta)" forma="raya" t="Previsto" v={q.dicho} u="kWh" /></> : <>{q.fue !== null && <Lee c="var(--sol)" t="Hasta ahora" v={q.fue} u="kWh" />}{q.bajo !== null && q.alto! - q.bajo >= 1 && <Lee c="var(--sol)" forma="trama" t="Entre" texto={`${num(q.bajo, 0)} y ${num(q.alto, 0)} kWh`} />}{q.max !== null && <Lee n="termometro" t="" texto={`${q.min}° a ${q.max}°`} />}{(q.mm ?? 0) > 0.1 && <Lee n="gota" t="" v={q.mm} u="mm" />}</>}</div>
  return <div className="bloque sc-cl-c"><div className="celda sc-pral"><div className="fila sc-pral-h"><h2 className="crece sc-h2">Producción, día a día</h2>{d.margen !== null && <span className="etiqueta tinta2 sc-marg">{ancha ? 'Margen habitual' : 'Margen'} <b>{num(d.margen * 100, 0)} %</b></span>}<BotonGrande titulo="Producción, día a día" lectura={lee}>{pinta}</BotonGrande></div>{lee}{ancha ? <Llena min={200}>{pinta}</Llena> : pinta(290)}</div></div>
}
export function ClimaVista({ d, falta, h, ancha }: { d: VistaClima | null; falta: Falta; h: number; ancha: boolean }) {
  return <Seccion titulo="Clima" clase="sc-clima">{!d ? <Hueco f={falta ?? 'cargando'} alto={420} que="El clima" nada="No hay clima de tu zona" /> : <><Ahora d={d} h={h} /><div className="bloque sc-cl-b"><Horas d={d} ancha={ancha} /></div><Dias d={d} ancha={ancha} /></>}</Seccion>
}
export function Clima() {
  const { ancha, sistema: s, dia, ahora, estado } = usar(), { senal } = useSenal(), falta = faltaClima(s), d = useMemo(() => vistaClima(s, dia, ahora, estado, senal), [s, dia, ahora, estado, senal, falta]) // eslint-disable-line react/exhaustive-deps
  return <ClimaVista d={d} falta={falta} h={ahora} ancha={ancha} />
}
