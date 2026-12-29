/** Las piezas de los avisos: el nivel en cuatro pasos con lo que hace en cada tema, y cómo se guarda. */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { usar } from '../../contexto'
import { cuenta, misAvisos, oye, ponGeneral, ponGrupo, ponSistema, type Grupo, type MisAvisos, type Modo, type Regla, type Tema } from '../../datos/avisos.ts'
import { reloj } from '../../datos/modelo.ts'
import { Icono, type NombreIcono } from '../../iconos'
import { apartados, callaFallas, conModo, conNivel, MODO, modoDe, MODOS, NIVEL, NIVELES, TEMA, temasDe, esDeTrabajo } from '../../ui/avisos.ts'
import { mirando } from '../../ui/mirar.ts'

/** Lo elegido, al día: también lo que se acaba de tocar y aún no ha subido. */
export function useAvisos() { usar(); useSyncExternalStore(oye, cuenta); return misAvisos() }

/** Guarda, lo dice y deja volver atrás. Deshacer vuelve a algo que ya estaba puesto: no pregunta otra vez. */
export function useGuarda() {
  const { avisar } = usar(), di = (t: string, atras: () => void) => { if (!mirando) avisar(t, atras) }
  return {
    general: (A: MisAvisos, d: { general?: Regla; mios?: Regla }, seguro: boolean) => { const de = d.general ? { general: A.general } : { mios: A.mios.regla }, r = (d.general ?? d.mios)!; ponGeneral(d, seguro); di(`${d.general ? 'En general' : 'Los míos'}: ${NIVEL[r.nivel].t}`, () => ponGeneral(de, true)) },
    sistema: (s: { id: string; nombre: string }, regla: Regla | null, antes: Regla | null, seguro: boolean) => { ponSistema(s, { regla }, seguro); di(`${s.nombre}: ${regla ? NIVEL[regla.nivel].t : 'sin nivel propio'}`, () => ponSistema(s, { regla: antes }, true)) },
    mio: (s: { id: string; nombre: string }, mio: boolean) => { ponSistema(s, { mio }); di(mio ? `${s.nombre}, entre los míos` : `${s.nombre} ya no está entre los míos`, () => ponSistema(s, { mio: !mio })) },
    grupo: (g: Grupo, regla: Regla, seguro: boolean) => { const { nombre, criterio } = g; ponGrupo(g.id, { nombre, criterio, regla }, seguro); di(`${nombre}: ${NIVEL[regla.nivel].t}`, () => ponGrupo(g.id, { nombre, criterio, regla: g.regla }, true)) },
  }
}

const PildoraNivel = ({ r }: { r: Regla }) => <span className="pildora avs-n" data-nivel={r.nivel}><Icono n={NIVEL[r.nivel].n} t={15} />{NIVEL[r.nivel].t}</span>
const tantos = (n: number) => `${n} ${n === 1 ? 'tema cambiado' : 'temas cambiados'}`
/** Una regla en la lista: de quién es, su nivel de un vistazo y si algo se aparta. */
export function Fila({ A, n, t, sub, r, general, al }: { A: MisAvisos; n: NombreIcono; t: string; sub?: ReactNode; r: Regla; general?: boolean; al: () => void }) {
  const k = apartados(A, r, general).length
  return <button type="button" className="celda avs-f" onClick={al}><Icono n={n} t={22} /><span className="crece"><b>{t}</b>{sub && <small className="tinta2">{sub}</small>}{k > 0 && <small className="avs-ojo">{tantos(k)}</small>}</span><PildoraNivel r={r} /><Icono n="derecha" t={18} /></button>
}

export const Llave = ({ n, t, sub, on, al }: { n: NombreIcono; t: string; sub?: string | null; on: boolean; al: () => void }) => <div className="mas-m avs-ll"><button type="button" role="switch" aria-checked={on} onClick={al}><Icono n={n} t={22} /><span className="crece">{t}{sub && <small className="tinta2">{sub}</small>}</span><i /></button></div>
export const deA = (n: { desde: number; hasta: number }) => `De ${reloj(n.desde / 60, false)} a ${reloj(n.hasta / 60, false)}`

/** Qué pasa con cada tema. Con `cambia`, sus tres modos. */
function Temas({ temas, modo, pie, apartado, cambia }: { temas: Tema[]; modo: (t: Tema) => Modo; pie?: (t: Tema) => string | null; apartado?: (t: Tema) => boolean; cambia?: (t: Tema, m: Modo) => void }) {
  return <ul className="avs-t">{temas.map((t) => {
    const m = modo(t), dice = [apartado?.(t) && 'Cambiado', pie?.(t)].filter(Boolean).join('. ')
    return <li key={t} className={m}><Icono n={TEMA[t].n} t={20} /><span className="crece"><b>{TEMA[t].t}</b>{dice && <small className={apartado?.(t) ? 'avs-ojo' : 'tinta2'}>{dice}</small>}</span>
      {cambia ? <span className="grupo avs-m" role="radiogroup" aria-label={TEMA[t].t}>{MODOS.map(([k, d, n]) => <button type="button" role="radio" key={k} aria-checked={m === k} aria-label={d} title={d} onClick={() => { if (k !== m) cambia(t, k) }}><Icono n={n} t={19} /></button>)}</span> : <span className="avs-q"><Icono n={MODO[m].n} t={18} />{MODO[m].t}</span>}</li>
  })}</ul>
}

/**
 * Elegir qué llega. `regla` nula: aún no hay una propia y se enseña lo que le toca (`modos`); al elegir un nivel, nace.
 * `antes`: lo guardado, para saber si se callan las fallas. Nulo: sonaban.
 */
export function EditaRegla({ A, regla, antes, modos, general, noche = false, poner }: { A: MisAvisos; regla: Regla | null; antes: Regla | null; modos?: Partial<Record<Tema, Modo>>; general?: boolean; /** Con la que nace una regla nueva. */ noche?: boolean; poner: (r: Regla, seguro: boolean) => void }) {
  const { papel } = usar(), [cambia, cambiar] = useState(false), [pide, pedir] = useState<Regla | null>(null), aviso = useRef<HTMLDivElement>(null)
  useEffect(() => { if (pide) aviso.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [pide])
  const elige = (r: Regla) => { if (!mirando && callaFallas(A, r, antes)) pedir(r); else { pedir(null); poner(r, false) } }
  const T = temasDe(A, !!general), fuera = regla ? apartados(A, regla, general) : [], modo = (t: Tema): Modo => (regla ? modoDe(A, regla, t) : modos?.[t] ?? 'no')
  // El de un sector entero le llega a la oficina con cualquier nivel: solo lo apagan los apagones callados a mano, o «Nada».
  const pie = (t: Tema) => (general && papel === 'admin' && t === 'apagones' && regla!.nivel !== 'nada' && !regla!.cambios.apagones && modo(t) !== 'suena' ? 'Un apagón general, sí suena' : null)
  const lista = (L: Tema[]) => <Temas temas={L} modo={modo} pie={pie} apartado={(t) => fuera.includes(t)} cambia={cambia && regla ? (t, m) => elige(conModo(A, regla, t, m)) : undefined} />
  const trabajo = T.filter(esDeTrabajo)
  return <div className="avs-r">
    <div className="avs-p" role="radiogroup" aria-label="Nivel">{NIVELES.map(([k, t, n]) => <button type="button" role="radio" key={k} aria-checked={(pide ?? regla)?.nivel === k} onClick={() => { if (regla?.nivel !== k || pide) elige(conNivel(regla ?? { nivel: k, cambios: {}, noche }, k)) }}><Icono n={n} t={24} />{t}</button>)}</div>
    {pide && <div className="ad-can" role="alert" ref={aviso}><b className="subtitulo">{modoDe(A, pide, 'fallas') === 'no' ? '¿Que no lleguen las fallas?' : '¿Fallas sin sonido?'}</b><p className="etiqueta">{modoDe(A, pide, 'fallas') === 'no' ? 'No te enterarás de una falla grave.' : 'Una falla grave llegará callada, también de noche.'}</p><div className="fila"><button type="button" className="bt chico tono crece" onClick={() => pedir(null)}>Volver</button><button type="button" className="bt chico ad-roja crece" onClick={() => { const r = pide; pedir(null); poner(r, true) }}>Callarlas</button></div></div>}
    {lista(T.filter((t) => !esDeTrabajo(t)))}
    {trabajo.length > 0 && <><h3 className="etiqueta tinta2 avs-g">Trabajo</h3>{lista(trabajo)}</>}
    {regla && <div className="fila avs-b"><button type="button" className="bt chico tono" aria-expanded={cambia} onClick={() => cambiar(!cambia)}>{cambia ? 'Listo' : 'Cambiar temas'}</button>{fuera.length > 0 && <button type="button" className="bt chico tono" onClick={() => elige({ ...regla, cambios: Object.fromEntries(Object.entries(regla.cambios).filter(([t]) => !T.includes(t as Tema))) })}><Icono n="deshacer" t={18} />Volver a «{NIVEL[regla.nivel].t}»</button>}</div>}
    {regla && A.noche && regla.nivel !== 'nada' && <Llave n="luna" t="Que suene también de noche" sub={deA(A.noche)} on={regla.noche} al={() => poner({ ...regla, noche: !regla.noche }, false)} />}
  </div>
}
