/**
 * Lo que hay antes y alrededor de las pantallas: entrar con cuenta, la sesión que vence, la cuenta y la falta de conexión.
 * No existe en el prototipo; está hecho con sus piezas y es nuestro, así que un parche del diseñador no lo toca.
 */
import { Component, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import emblema from '../../marca/emblema-color.svg'
import logoB from '../../marca/logo-blanco.svg'
import logo from '../../marca/logo-color.svg'
import { cuentaDe, falloFlota, hayFlota, reintentar, servidorMal, sinRedDe } from '../datos/app.ts'
import { FLOTA } from '../datos/flota.ts'
import { usePedido } from '../datos/vinculo.ts'
import { sol } from '../datos/modelo.ts'
import { Cielo } from '../escena/Cielo'
import { Vista } from '../escena/Escena'
import { abrir, decir, dejarEnlace, demo, entrar, entrarComo, mirarDemo, otraCuenta, ponerClave, refrescar, salir, soporte, useEntrada, useMotor, verDe, type Papel } from '../fuentes/motor.ts'
import { Icono } from '../iconos'
import { useMedia } from '../movimiento'
import { Contar } from '../pantallas/problemas/Contar'
import { BotonIcono, Carga, Insignia } from '../ui/base'
import { anotaError } from '../ui/errores.ts'
import { abreProblema } from '../ui/problema.tsx'
import { Capa } from '../ui/Navegacion'
import { temaA, useTema, viste } from '../ui/tema.ts'
import './entrada.css'

const PAPELES: [Papel, string][] = [['cliente', 'Cliente'], ['tecnico', 'Técnico'], ['admin', 'Administración']]
let abierta = false

/** Correo y clave. Con `de`, vuelve a entrar quien ya estaba. */
function Formulario({ de }: { de?: string }) {
  const [correo, ponerCorreo] = useState(de ?? ''), [clave, ponerClave] = useState(''), [ve, verla] = useState(false), [mal, fallar] = useState<string | null>(null), [va, ir] = useState(false), primero = useRef<HTMLInputElement>(null)
  useEffect(() => primero.current?.focus({ preventScroll: true }), [])
  const E = useEntrada(), vincular = usePedido(), intenta = async (f: () => Promise<string | null>) => { if (va) return; ir(true); fallar(null); const m = await f(); if (m) { fallar(m); ir(false) } }, manda = (e: FormEvent) => { e.preventDefault(); void intenta(() => entrar(correo.trim(), clave)) }
  useEffect(() => void mirarDemo(), [])
  const [wa, ponerWa] = useState<string | null>(null); useEffect(() => void soporte().then(ponerWa), [])
  return <form className="pu-f" onSubmit={manda} noValidate>
    {!de && vincular && <p className="tinta2">Entra para vincular el Link.</p>}
    <label className="pu-c"><span>Correo</span><input ref={de ? undefined : primero} type="email" name="correo" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={correo} onChange={(e) => ponerCorreo(e.target.value)} aria-invalid={!!mal} /></label>
    <label className="pu-c"><span>Clave</span><input ref={de ? primero : undefined} type={ve ? 'text' : 'password'} name="clave" autoComplete="current-password" required value={clave} onChange={(e) => ponerClave(e.target.value)} aria-invalid={!!mal} /><BotonIcono n={ve ? 'ojono' : 'ojo'} nombre={ve ? 'Ocultar la clave' : 'Ver la clave'} chico claro onClick={() => verla(!ve)} /></label>
    <p className="pu-m" role="alert">{mal && <><Icono n="alerta" t={18} />{mal}</>}</p>
    <button type="submit" className="bt" disabled={va || !correo.trim() || !clave}>{va ? 'Entrando' : 'Entrar'}</button>
    <p className="pu-o etiqueta tinta2">¿Perdiste la clave? Pide un enlace nuevo a la oficina.{wa && <> <a href={`https://wa.me/${wa}?text=${encodeURIComponent('Hola. Necesito un enlace nuevo para entrar a la app de Electsun.')}`} target="_blank" rel="noreferrer">WhatsApp</a></>}</p>
    {E.demo && <div className="pu-d" role="group" aria-label="Demostración, sin clave"><span className="etiqueta tinta2">Demostración, sin clave</span>{PAPELES.map(([p, t]) => <button type="button" key={p} className="bt chico tono" disabled={va} onClick={() => void intenta(() => entrarComo(p))}>{t}</button>)}</div>}
  </form>
}
/** La página del enlace que mandó la oficina o el técnico: una clave nueva y dentro. */
function PonerClave({ sin }: { sin: boolean }) {
  const [clave, poner] = useState(''), [ve, verla] = useState(false), [mal, fallar] = useState<string | null>(null), [gastado, gastar] = useState(sin), [va, ir] = useState(false), [wa, ponerWa] = useState<string | null>(null), campo = useRef<HTMLInputElement>(null), E = useEntrada(), corta = clave.length < 8
  useEffect(() => campo.current?.focus({ preventScroll: true }), []); useEffect(() => { if (gastado) void soporte().then(ponerWa) }, [gastado])
  const manda = async (e: FormEvent) => { e.preventDefault(); if (va) return; if (corta) return fallar('Usa 8 caracteres o más.'); ir(true); fallar(null); const r = await ponerClave(clave); if (!r) return void setTimeout(() => decir(`Listo. Para entrar: ${cuentaDe('cliente').correo}`), 400); ir(false); if (r.gastado) gastar(true); else fallar(r.mal) }
  if (gastado) return <><h1 className="titular">{sin ? 'Falta el enlace' : 'Ese enlace ya no sirve'}</h1><p className="tinta2">{sin ? 'Abre otra vez el que te mandaron.' : 'Venció o ya se usó. Si ya pusiste tu clave, entra con ella; si no, pide otro.'}</p><button type="button" className="bt" onClick={dejarEnlace}>Entrar</button>{wa && <a className="bt tono" href={`https://wa.me/${wa}?text=${encodeURIComponent('Hola. Necesito un enlace nuevo para entrar a la app de Electsun.')}`} target="_blank" rel="noreferrer">Pedir otro por WhatsApp</a>}</>
  return <><h1 className="titular">Pon tu clave</h1>{E.usuario && <p className="tinta2">En este aparato está abierta la cuenta de {E.usuario.nombre}. Al seguir, sale.</p>}<form className="pu-f" onSubmit={(e) => void manda(e)} noValidate>
    <label className="pu-c"><span>Clave nueva, 8 caracteres o más</span><input ref={campo} type={ve ? 'text' : 'password'} name="clave-nueva" autoComplete="new-password" minLength={8} maxLength={200} required value={clave} onChange={(e) => { poner(e.target.value); fallar(null) }} aria-invalid={!!mal} /><BotonIcono n={ve ? 'ojono' : 'ojo'} nombre={ve ? 'Ocultar la clave' : 'Ver la clave'} chico claro onClick={() => verla(!ve)} /></label>
    <p className="pu-m" role="alert">{mal && <><Icono n="alerta" t={18} />{mal}</>}</p>
    <button type="submit" className="bt" disabled={va || !clave}>{va ? 'Guardando' : 'Guardar y entrar'}</button></form></>
}
/** Cielo de esta hora con la casa, y lo que haga falta delante. */
function Portal({ children }: { children: ReactNode }) {
  const { ahora } = useMotor(), noche = temaA(useTema(), ahora) === 'noche'
  useEffect(() => viste(noche ? 'noche' : 'dia'), [noche])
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
class Red extends Component<{ children: ReactNode; /** Quien atiende puede contarlo desde aquí; el cliente pide servicio. */ cuenta: boolean }, { mal: boolean }> {
  state = { mal: false }
  static getDerivedStateFromError() { return { mal: true } }
  componentDidCatch(e: unknown) { anotaError(e) }
  render() { return this.state.mal ? <main className="pu-espera"><img src={emblema} alt="" height={56} /><p>Algo falló en esta pantalla.</p>{this.props.cuenta && <button type="button" className="bt" onClick={() => abreProblema('roto')}>Contar qué pasó</button>}<button type="button" className="bt tono" onClick={() => location.assign('/')}>Volver al inicio</button></main> : this.props.children }
}
/** Un enlace a un sistema que esta cuenta no tiene no enseña otro en su lugar. */
function useEnlace(listo: boolean) {
  const visto = useRef(false)
  if (listo && !visto.current) { visto.current = true; const v = verDe(location); if (!demo && v.id === 'sistema' && !FLOTA.some((x) => x.id === v.de)) { history.replaceState(null, '', '/'); setTimeout(() => decir('Ese sistema no está en tu lista'), 400) } }
}
function Dentro({ children }: { children: ReactNode }) {
  const { papel } = useMotor(), hay = hayFlota(), mal = falloFlota(), sin = sinRedDe(), caido = servidorMal()
  useEnlace(hay)
  if (!hay) return <main className="pu-espera">{mal ? <><img src={emblema} alt="" height={56} /><p>{mal}</p><button type="button" className="bt tono" onClick={refrescar}>Probar otra vez</button></> : <Carga t={64} />}</main>
  return <><Red cuenta={papel !== 'cliente'}>{children}</Red><Cuenta papel={papel} /><Contar papel={papel} />{sin ? <p className="pu-red" role="status"><Icono n="sindatos" t={16} />Sin conexión, datos de {sin}</p> : caido && <p className="pu-red" role="status"><Icono n="sindatos" t={16} />{caido}<button type="button" onClick={reintentar}>Reintentar</button></p>}</>
}
export function Puerta({ children }: { children: ReactNode }) {
  const E = useEntrada()
  useEffect(() => { if (!abierta) { abierta = true; void abrir() } }, [])
  if (E.fase === 'abriendo') return <main className="pu-espera"><Carga t={64} /></main>
  if (E.acceso) return <Portal><PonerClave sin={E.acceso === 'sin'} /></Portal>
  if (E.fase === 'fuera') return <Portal><h1 className="oculto">Entrar</h1><Formulario /></Portal>
  const vuelve = <><h1 className="titular">Vuelve a entrar</h1>{E.sinAcceso ? <p role="alert">{E.sinAcceso}</p> : <p className="tinta2">Tu sesión venció. Todo sigue como estaba.</p>}<Formulario key="v" de={E.usuario?.correo} /><button type="button" className="bt tono" onClick={() => void otraCuenta()}>Usar otra cuenta</button></>
  if (E.vencida && E.bloqueada) return <Portal>{vuelve}</Portal>
  return <><div inert={E.vencida}><Dentro>{children}</Dentro></div>{E.vencida && <div className="sobre pu-v"><div className="velo" /><section role="dialog" aria-modal="true" aria-label="Vuelve a entrar" className="bloque pu-b"><div className="celda pu-t">{vuelve}</div></section></div>}</>
}
