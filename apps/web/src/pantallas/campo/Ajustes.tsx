/** Los ajustes de quien está dentro: su cuenta, el tema de este aparato y, en el técnico, su horario. */
import { transita, usar } from '../../contexto'
import { cuentaDe } from '../../datos/app.ts'
import { miHorario } from '../../datos/mio.ts'
import { salir } from '../../fuentes/motor.ts'
import { Icono } from '../../iconos'
import { Insignia } from '../../ui/base'
import { ponTema, useTema, type Tema } from '../../ui/tema.ts'
import { VERSION } from '../../ui/version.ts'
import { Seccion } from '../cliente/comun'
import { Pagina } from './comun'

const TEMAS = [['hora', 'Según la hora', 'reloj'], ['dia', 'Día', 'sol'], ['noche', 'Noche', 'luna']] as const satisfies readonly (readonly [Tema, string, string])[]
/** Quién es y cómo quiere ver la app. La oficina lo lleva encima de las cuentas del equipo. */
export function Mio() {
  const { papel } = usar(), u = cuentaDe(papel), t = useTema()
  return <div className="bloque ca-mio"><div className="celda ca-yo"><span className="ca-ini"><Insignia de="galleta9" a="flor" t={56} fondo="var(--sol)" tinta="#2B1700" /><b>{u.ini}</b></span><span className="crece"><b className="titular corta">{u.nombre}</b><small className="tinta2 corta">{u.de}</small>{u.correo && <small className="tinta2 corta">{u.correo}</small>}</span><button type="button" className="bt chico tono" onClick={() => void salir()}><Icono n="salir" t={18} />Salir</button></div>
    <div className="celda ca-tema"><div className="cabeza"><h2>Tema</h2></div><div className="ca-temas" role="radiogroup" aria-label="Tema de este aparato">{TEMAS.map(([k, d, n]) => <button type="button" role="radio" key={k} aria-checked={t === k} onClick={() => transita(() => ponTema(k))}><Icono n={n} t={24} />{d}</button>)}</div><p className="etiqueta tinta2 ca-ver">Versión {VERSION}<br />Datos del sol: NASA POWER (CC&nbsp;BY&nbsp;4.0)</p></div></div>
}
function Horario() {
  const h = miHorario(); if (!h) return null
  return <section className="bloque" aria-label="Tu horario"><div className="celda ca-hor"><div className="cabeza"><h2>Horario</h2><span className="etiqueta tinta2">{h.propio ? 'El tuyo' : 'El de la empresa'}</span></div><dl className="ca-dat">{h.dias.map((d) => <div key={d.t} className={d.de ? '' : 'libre'}><dt>{d.t}</dt><dd>{d.de ?? 'Libre'}</dd></div>)}</dl></div></section>
}
export function Ajustes() {
  const { papel } = usar()
  return papel === 'cliente' ? <Seccion titulo="Ajustes" clase="ca-pag"><Mio /></Seccion> : <Pagina titulo="Ajustes"><Mio /><Horario /></Pagina>
}
