import { useState } from 'react'
import { usar } from '../../contexto'
import type { VistaEnergia } from '../../datos/secciones.ts'
import { horaEje } from '../../graficas/comun'
import { RelojCasa } from '../../graficas/RelojCasa'
import { Lee } from './comun'

/** La planta eléctrica y lo que nadie midió, solo si cuentan. */
export const Demas = ({ planta, sin }: { planta: number | null; sin: number | null }) => <>{(planta ?? 0) >= 0.5 && <Lee c="var(--casa)" t="De la planta" v={planta} u="%" />}{(sin ?? 0) >= 0.5 && <Lee c="var(--tinta2)" forma="trama" t="Sin saber" v={sin} u="%" />}</>
/** A qué hora gasta la casa, y quién se lo da. */
export function Horas({ d, ancha }: { d: Pick<VistaEnergia, 'reloj' | 'calle' | 'bateria'>; ancha: boolean }) {
  const { ahora } = usar(), [sel, elegir] = useState<number | null>(null), H = d.reloj.horas, kw = H.map((q) => q?.kw ?? null), nums = kw.filter((v): v is number => v !== null), menos = kw.indexOf(Math.min(...nums)), mas = kw.indexOf(Math.max(...nums)), q = sel === null ? null : H[sel], T = H.reduce((a, x) => ({ kw: a.kw + (x?.kw ?? 0), sol: a.sol + (x?.sol ?? 0), bateria: a.bateria + (x?.bateria ?? 0), calle: a.calle + (x?.calle ?? 0), planta: a.planta + (x?.planta ?? 0), sin: a.sin + (x?.sin ?? 0) }), { kw: 0, sol: 0, bateria: 0, calle: 0, planta: 0, sin: 0 }), b = q ?? T, p = (v: number) => (b.kw ? (v / b.kw) * 100 : null)
  return <div className="celda sc-reloj"><div className="cabeza"><h2>Consumo por hora</h2>{d.reloj.dias > 0 && <span className="etiqueta tinta2">{d.reloj.dias === 1 ? '1 día' : `media de ${d.reloj.dias} días`}</span>}</div><div className="sc-reloj-c"><RelojCasa d={H} ahora={ahora} sel={sel} elegir={elegir} calle={d.calle} bateria={d.bateria} t={ancha ? 218 : 272} />
    <div className="sc-reloj-d"><button type="button" className="sc-pt" aria-pressed={sel === mas} onClick={() => elegir(sel === mas ? null : mas)}><b>{horaEje(mas)}</b><span>máximo</span></button><button type="button" className="sc-pt" aria-pressed={sel === menos} onClick={() => elegir(sel === menos ? null : menos)}><b>{horaEje(menos)}</b><span>mínimo</span></button><div className="sc-lees v"><Lee c="var(--sol)" t="Del sol" v={p(b.sol)} u="%" />{d.bateria && <Lee c="var(--bateria)" t="De la batería" v={p(b.bateria)} u="%" />}{d.calle && <Lee c="var(--calle)" forma="trama" t="De la red" v={p(b.calle)} u="%" />}<Demas planta={p(b.planta ?? 0)} sin={p(b.sin ?? 0)} /></div></div></div></div>
}
