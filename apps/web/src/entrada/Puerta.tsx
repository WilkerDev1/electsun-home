/**
 * Lo que hay antes y alrededor de las pantallas: entrar con cuenta, la sesión que vence, la cuenta y la falta de conexión.
 * No existe en el prototipo; está hecho con sus piezas y es nuestro, así que un parche del diseñador no lo toca.
 */
import { Component, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import emblema from '../../marca/emblema-color.svg'
import logoB from '../../marca/logo-blanco.svg'
import logo from '../../marca/logo-color.svg'
import { cuentaDe, falloFlota, hayFlota, sinRedDe } from '../datos/app.ts'
import { FLOTA } from '../datos/flota.ts'
import { sol } from '../datos/modelo.ts'
import { Cielo } from '../escena/Cielo'
import { Vista } from '../escena/Escena'
import { abrir, decir, demo, entrar, entrarComo, mirarDemo, otraCuenta, refrescar, salir, useEntrada, useMotor, verDe, type Papel } from '../fuentes/motor.ts'
import { Icono } from '../iconos'
import { useMedia } from '../movimiento'
import { BotonIcono, Carga, Insignia } from '../ui/base'
import { Capa } from '../ui/Navegacion'
import './entrada.css'

/** Papeles con pantallas conectadas a los datos de verdad. Los demás llegan en las siguientes entregas. */
const LISTOS: Papel[] = ['tecnico', 'admin']
const PAPELES: [Papel, string][] = [['cliente', 'Cliente'], ['tecnico', 'Técnico'], ['admin', 'Administración']]
let abierta = false

/** Correo y clave. Con `de`, vuelve a entrar quien ya estaba. */
function Formulario({ de }: { de?: string }) {
  const [correo, ponerCorreo] = useState(de ?? ''), [clave, ponerClave] = useState(''), [ve, verla] = useState(false), [mal, fallar] = useState<string | null>(null), [va, ir] = useState(false), primero = useRef<HTMLInputElement>(null)
  useEffect(() => primero.current?.focus({ preventScroll: true }), [])
  const E = useEntrada(), intenta = async (f: () => Promise<string | null>) => { if (va) return; ir(true); fallar(null); const m = await f(); if (m) { fallar(m); ir(false) } }, manda = (e: FormEvent) => { e.preventDefault(); void intenta(() => entrar(correo.trim(), clave)) }
  useEffect(() => void mirarDemo(), [])
  return <form className="pu-f" onSubmit={manda} noValidate>
    <label className="pu-c"><span>Correo</span><input ref={de ? undefined : primero} type="email" name="correo" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={correo} onChange={(e) => ponerCorreo(e.target.value)} aria-invalid={!!mal} /></label>
    <label className="pu-c"><span>Clave</span><input ref={de ? primero : undefined} type={ve ? 'text' : 'password'} name="clave" autoComplete="current-password" required value={clave} onChange={(e) => ponerClave(e.target.value)} aria-invalid={!!mal} /><BotonIcono n={ve ? 'ojono' : 'ojo'} nombre={ve ? 'Ocultar la clave' : 'Ver la clave'} chico claro onClick={() => verla(!ve)} /></label>
    <p className="pu-m" role="alert">{mal && <><Icono n="alerta" t={18} />{mal}</>}</p>
    <button type="submit" className="bt" disabled={va || !correo.trim() || !clave}>{va ? 'Entrando' : 'Entrar'}</button>
    {E.demo && <div className="pu-d" role="group" aria-label="Demostración, sin clave"><span className="etiqueta tinta2">Demostración, sin clave</span>{PAPELES.map(([p, t]) => <button type="button" key={p} className="bt chico tono" disabled={va} onClick={() => void intenta(() => entrarComo(p))}>{t}</button>)}</div>}
  </form>
}
/** Cielo de esta hora con la casa, y lo que haga falta delante. */
function Portal({ children }: { children: ReactNode }) {
  const { ahora } = useMotor(), noche = sol(ahora).altura < -0.6
  useEffect(() => { document.documentElement.dataset.tema = noche ? 'noche' : 'dia' }, [noche])
  return <main className="puerta"><Cielo h={ahora} nubes={0.12} /><div className="pu-e"><Vista escena="villa" tipo="hibrido" hora={ahora} ancho={1100} zoom={1.05} /></div>
    <section className="bloque pu-b"><div className="celda pu-t"><img src={noche ? logoB : logo} alt="Electsun" height={42} />{children}</div></section></main>
}
function Cuenta({ papel }: { papel: Papel }) {
  const [abre, abrirla] = useState(false), ancha = useMedia('(min-width: 1120px)'), u = cuentaDe(papel)
  useEffect(() => { const f = () => abrirla(true); addEventListener('cuenta', f); return () => removeEventListener('cuenta', f) }, [])
  return <Capa abierta={abre} cerrar={() => abrirla(false)} lado={ancha ? 'der' : 'abajo'} nombre="Tu cuenta" clase="pu-cu"><div className="hoja-m"><div className="fila pu-q"><span className="pu-i"><Insignia de="galleta9" a="flor" t={56} fondo="var(--sol)" /><b>{u.ini}</b></span><span className="crece"><b className="titular">{u.nombre}</b><small className="tinta2">{u.de}{u.correo && <><br />{u.correo}</>}</small></span><BotonIcono n="cerrar" nombre="Cerrar" chico claro onClick={() => abrirla(false)} /></div>
    <button type="button" className="bt tono pu-s" onClick={() => { abrirla(false); void salir() }}><Icono n="salir" t={20} />Salir</button></div></Capa>
}
/** Un fallo nuestro no deja la pantalla en blanco: lo dice y ofrece volver. */
class Red extends Component<{ children: ReactNode }, { mal: boolean }> {
  state = { mal: false }
  static getDerivedStateFromError() { return { mal: true } }
  render() { return this.state.mal ? <main className="pu-espera"><img src={emblema} alt="" height={56} /><p>Algo falló en esta pantalla.</p><button type="button" className="bt tono" onClick={() => location.assign('/')}>Volver al inicio</button></main> : this.props.children }
}
/** Un enlace a un sistema que esta cuenta no tiene no enseña otro en su lugar. */
function useEnlace(listo: boolean) {
  const visto = useRef(false)
  if (listo && !visto.current) { visto.current = true; const v = verDe(location); if (!demo && v.id === 'sistema' && !FLOTA.some((x) => x.id === v.de)) { history.replaceState(null, '', '/'); setTimeout(() => decir('Ese sistema no está en tu lista'), 400) } }
}
function Dentro({ children }: { children: ReactNode }) {
  const { papel } = useMotor(), hay = hayFlota(), mal = falloFlota(), sin = sinRedDe()
  useEnlace(hay)
  if (!demo && !LISTOS.includes(papel)) return <Portal><h1 className="titular">Tus pantallas llegan en una próxima entrega</h1><button type="button" className="bt tono" onClick={() => void salir()}>Salir</button></Portal>
  if (!hay) return <main className="pu-espera">{mal ? <><img src={emblema} alt="" height={56} /><p>{mal}</p><button type="button" className="bt tono" onClick={refrescar}>Probar otra vez</button></> : <Carga t={64} />}</main>
  return <><Red>{children}</Red><Cuenta papel={papel} />{sin && <p className="pu-red" role="status"><Icono n="sindatos" t={16} />Sin conexión, datos de {sin}</p>}</>
}
export function Puerta({ children }: { children: ReactNode }) {
  const E = useEntrada()
  useEffect(() => { if (!abierta) { abierta = true; void abrir() } }, [])
  if (E.fase === 'abriendo') return <main className="pu-espera"><Carga t={64} /></main>
  if (E.fase === 'fuera') return <Portal><h1 className="oculto">Entrar</h1><Formulario /></Portal>
  const vuelve = <><h1 className="titular">Vuelve a entrar</h1><p className="tinta2">Tu sesión venció. Todo sigue como estaba.</p><Formulario key="v" de={E.usuario?.correo} /><button type="button" className="bt tono" onClick={() => void otraCuenta()}>Usar otra cuenta</button></>
  if (E.vencida && E.bloqueada) return <Portal>{vuelve}</Portal>
  return <><div inert={E.vencida}><Dentro>{children}</Dentro></div>{E.vencida && <div className="sobre pu-v"><div className="velo" /><section role="dialog" aria-modal="true" aria-label="Vuelve a entrar" className="bloque pu-b"><div className="celda pu-t">{vuelve}</div></section></div>}</>
}
