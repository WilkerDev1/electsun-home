import { usarQuieto } from '../../contexto'
import { dentroDe, hitosDe } from '../../datos/historial.ts'
import { num } from '../../datos/modelo.ts'
import { trazo, type Forma } from '../../formas'
import { Onda } from '../../graficas/comun'
import { Icono } from '../../iconos'
import { Carga, Cifra, Insignia } from '../../ui/base'
import { Huella } from '../../ui/Huella'

/** Los hitos, en MWh: 1, 2, 5, 10, 20, 50… sin fin. */
const hito = (i: number) => [1, 2, 5][i % 3]! * 10 ** Math.floor(i / 3), FORMAS: Forma[] = ['galleta9', 'gema', 'flor', 'galleta6', 'galleta12']
const enMwh = (v: number) => (v >= 1000 ? { v: v / 1000, u: 'GWh' } : { v, u: 'MWh' }), dice = (v: number) => { const q = enMwh(v); return `${num(q.v, 0)} ${q.u}` }
/** Tres años: más allá, una fecha sería inventarla. */
const LEJOS = 1100

/** Lo producido por todos los sistemas, el próximo hito y lo que evitó. */
export function CeldaHitos() {
  usarQuieto(); const h = hitosDe()
  if (typeof h === 'string') return <div className="celda hito-0">{h === 'cargando' ? <Carga t={40} /> : <><Icono n="sindatos" t={28} />{h === 'nada' ? 'Aún no hay energía que contar' : 'No se pudo cargar'}</>}</div>
  const mwh = h.huella.kwh / 1000, k = (() => { let i = 0; while (hito(i) <= mwh) i++; return i })(), de = k ? hito(k - 1) : 0, a = hito(k), dias = h.porDia ? (a - mwh) * 1000 / h.porDia : null, q = enMwh(mwh), L = Array.from({ length: Math.min(4, k) }, (_, j) => k - Math.min(4, k) + j)
  return <><div className="celda hito-a"><div className="cabeza"><Insignia n="hoja" de="galleta9" a="flor" t={36} fondo="var(--bienCaja)" tinta="var(--sobreBien)" /><h2>Hitos de Electsun</h2></div>
    <div className="hito-v"><span className="cifra-xl"><Cifra v={q.v} dec={q.v < 100 ? 1 : 0} u={q.u} /></span><span className="etiqueta tinta2">{`de sol, con ${h.sistemas === h.de ? `${h.de}` : `${h.sistemas} de ${h.de}`} ${h.de === 1 ? 'sistema' : 'sistemas'}`}</span></div>
    <div className="hito-m" aria-label={`Hitos alcanzados: ${L.map((i) => dice(hito(i))).join(', ') || 'ninguno'}. Próximo: ${dice(a)}`} role="img">{[...L, k].map((i) => <span key={i} data-ya={i < k}><svg viewBox="-50 -50 100 100" aria-hidden><path d={trazo(FORMAS[i % FORMAS.length]!, undefined, 0, 46)} /></svg><b>{num(enMwh(hito(i)).v, 0)}</b><small>{enMwh(hito(i)).u}</small></span>)}</div>
    <div><Onda v={(mwh - de) / (a - de)} color="var(--sol)" /><div className="fila entre etiqueta"><span className="tinta2">Faltan {dice2(a - mwh)}</span>{dias !== null && dias < LEJOS && <b>≈ {dentroDe(dias)}</b>}</div></div></div>
    <Huella h={h.huella} t={38} /></>
}
/** Lo que falta, con decimales mientras sea poco. */
const dice2 = (mwh: number) => (mwh < 1 ? `${num(mwh * 1000, 0)} kWh` : mwh < 1000 ? `${num(mwh, mwh < 10 ? 1 : 0)} MWh` : `${num(mwh / 1000, 1)} GWh`)
