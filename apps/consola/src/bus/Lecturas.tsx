import { memo, type ReactNode } from 'react'
import { Signo } from '../ui/Signo'
import type { Cinta, Seguido } from './cinta'
import { GRUPOS, grupoDe, ORDEN, type Grupo } from './grupos'
import { averia, valorDe } from './palabras'
import { APODO, type Senal } from './Trama'

export type Filtro = Grupo | 'todo'
/** Cómo ha ido un valor en sus últimas lecturas. */
export function Trazo({ s, ancho = 72, alto = 24 }: { s: Seguido; ancho?: number; alto?: number }) {
  const p = s.serie
  if (p.length < 2) return <svg className="trazo" width={ancho} height={alto} aria-hidden>{p.length ? <><path d={`M1 ${alto / 2}H${ancho - 5}`} className="espera" /><circle cx={ancho - 5} cy={alto / 2} r="2.6" /></> : null}</svg>
  let min = Math.min(...p.map((x) => x.v)), max = Math.max(...p.map((x) => x.v))
  const plano = max - min < 1e-9
  // Un temblor de décimas no se pinta como una montaña.
  const aire = Math.max((max - min) * 0.08, Math.abs(max) * 0.004, 1e-6); min -= aire; max += aire
  const x = (i: number) => (i / (p.length - 1)) * (ancho - 6) + 1, y = (v: number) => (plano ? alto / 2 : alto - 3 - ((v - min) / (max - min)) * (alto - 6)), d = p.map((q, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(q.v).toFixed(1)}`).join('')
  return <svg className="trazo" width={ancho} height={alto} aria-hidden>{plano ? null : <path d={`${d}L${x(p.length - 1)} ${alto}L1 ${alto}Z`} className="bajo" />}<path d={d} /><circle cx={x(p.length - 1)} cy={y(p.at(-1)!.v)} r="2.6" /></svg>
}

export const lista = (c: Cinta, f: Filtro): Seguido[] => [...c.seguidos.values()].filter((s) => s.lectura.clave !== APODO && (f === 'todo' || grupoDe(s.lectura.clave) === f))
  .sort((a, b) => Number(averia(b.lectura)) - Number(averia(a.lectura)) || ORDEN.indexOf(grupoDe(a.lectura.clave)) - ORDEN.indexOf(grupoDe(b.lectura.clave)) || a.lectura.direccion - b.lectura.direccion)
/** Un valor cuyo registro sale de un manual y nadie ha comprobado aún contra un equipo: va subrayado de puntos. */
export const Dudoso = ({ si, children }: { si: boolean; children: ReactNode }) => (si ? <span className="dudoso" title="Sin verificar">{children}<span className="solo-voz">, sin verificar</span></span> : <>{children}</>)

const Fila = memo(function Fila({ s, vivo, fija, real, alSenalar, alFijar }: { s: Seguido; vivo: boolean; fija: boolean; real: boolean; alSenalar: (x: Senal) => void; alFijar: (clave: string) => void }) {
  const l = s.lectura
  return (
    <li data-clave={l.clave} data-grupo={grupoDe(l.clave)} data-vivo={vivo || undefined} data-mal={averia(l) || undefined} onPointerEnter={(e) => { if (e.pointerType === 'mouse') alSenalar({ clave: l.clave }) }}>
      <button type="button" className="lectura" aria-pressed={vivo} onClick={() => alSenalar(vivo ? null : { clave: l.clave })}>
        <span className="nombre"><span>{l.nombre}</span><small>Reg. {l.direccion}</small></span><Trazo s={s} /><b key={s.cambio} data-nuevo={s.cambio > 0 || undefined} data-nada={l.valor === null || undefined}><Dudoso si={real && l.confianza !== 'equipo_real'}>{valorDe(l)}</Dudoso></b>
      </button>
      <button type="button" className="fijar" aria-pressed={fija} aria-label={`${fija ? 'Soltar' : 'Fijar'} ${l.nombre}`} onClick={() => alFijar(l.clave)}><Signo n="fijar" t={16} /></button>
    </li>
  )
})
export const Lecturas = ({ cinta, filtro, senal, fijas, real, alSenalar, alFijar }: { cinta: Cinta; filtro: Filtro; senal: Senal; fijas: readonly string[]; real: boolean; alSenalar: (s: Senal) => void; alFijar: (clave: string) => void }) => (
  <ul className="lecturas">{lista(cinta, filtro).map((s) => <Fila key={s.lectura.clave} s={s} real={real} vivo={!!senal && 'clave' in senal && senal.clave === s.lectura.clave} fija={fijas.includes(s.lectura.clave)} alSenalar={alSenalar} alFijar={alFijar} />)}</ul>
)

export const Fijadas = ({ cinta, fijas, senal, real, alSenalar }: { cinta: Cinta; fijas: readonly string[]; senal: Senal; real: boolean; alSenalar: (s: Senal) => void }) => {
  const l = fijas.flatMap((k) => cinta.seguidos.get(k) ?? [])
  return l.length ? (
    <div className="fijadas" role="group" aria-label="Fijadas">{l.map((s) => { const k = s.lectura.clave, vivo = !!senal && 'clave' in senal && senal.clave === k; return (
      <button key={k} type="button" data-clave={k} data-grupo={grupoDe(k)} aria-pressed={vivo} onClick={() => alSenalar(vivo ? null : { clave: k })}><small><Signo n={GRUPOS[grupoDe(k)].signo} t={13} />{s.lectura.nombre.replace(/ \(.*\)$/, '')}</small><b><Dudoso si={real && s.lectura.confianza !== 'equipo_real'}>{valorDe(s.lectura)}</Dudoso></b><Trazo s={s} ancho={112} alto={26} /></button>
    ) })}</div>
  ) : null
}
export const Filtros = ({ cinta, filtro, alFiltrar }: { cinta: Cinta; filtro: Filtro; alFiltrar: (f: Filtro) => void }) => {
  const cuenta = new Map<Grupo, number>()
  let malas = 0
  for (const s of cinta.seguidos.values()) { const g = grupoDe(s.lectura.clave); cuenta.set(g, (cuenta.get(g) ?? 0) + 1); if (averia(s.lectura)) malas++ }
  return (
    <div className="filtros" role="group" aria-label="Qué lecturas">
      <button type="button" aria-pressed={filtro === 'todo'} onClick={() => alFiltrar('todo')}>Todo</button>
      {ORDEN.filter((g) => cuenta.has(g)).map((g) => <button key={g} type="button" data-grupo={g} aria-pressed={filtro === g} onClick={() => alFiltrar(filtro === g ? 'todo' : g)}><Signo n={GRUPOS[g].signo} t={16} />{GRUPOS[g].nombre}{g === 'avisos' && malas ? <em>{malas}</em> : null}</button>)}
    </div>
  )
}
