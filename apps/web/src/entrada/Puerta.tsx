/**
 * Lo que hay antes y alrededor de las pantallas: entrar con cuenta, la sesión que vence, la cuenta y la falta de conexión.
 * No existe en el prototipo; está hecho con sus piezas y es nuestro, así que un parche del diseñador no lo toca.
 */
import { Component, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import emblema from '../../marca/emblema-color.svg'
import logoB from '../../marca/logo-blanco.svg'
import logo from '../../marca/logo-color.svg'
import { cuentaDe, falloFlota, hayFlota, reintentar, respaldo, segunFalla, servidorMal, sinRedDe } from '../datos/app.ts'
import { FLOTA } from '../datos/flota.ts'
import { usePedido } from '../datos/vinculo.ts'
import { sol } from '../datos/modelo.ts'
import { Cielo } from '../escena/Cielo'
import { Vista } from '../escena/Escena'
import { abrir, decir, dejarDeMirar, dejarEnlace, demo, dirDe, entrar, entrarComo, mirarAcceso, mirarServicio, otraCuenta, ponerClave, refrescar, salir, useEntrada, useMotor, verDe, type Mal, type Papel } from '../fuentes/motor.ts'
import { Icono } from '../iconos'
import { quieto, useMedia } from '../movimiento'
import { Contar } from '../pantallas/problemas/Contar'
import { BotonIcono, Carga, Insignia } from '../ui/base'
import { anotaError } from '../ui/errores.ts'
import { yaSeVe } from '../nativo/app.ts'
import { tacto } from '../nativo/tacto.ts'
import { cieloArriba, useBarra } from '../nativo/barras.ts'
import { mirando, NOMBRE_COMO } from '../ui/mirar.ts'
import { abreProblema } from '../ui/problema.tsx'
import { Capa, RUTAS } from '../ui/Navegacion'
import type { Corte } from '../ui/reintento.ts'
import { useTemaPuesto } from '../ui/tema.ts'
import { AvisoCorte, Falla, useReintento, useUna } from './Corte'
import './entrada.css'

const PAPELES: [Papel, string][] = [['cliente', 'Cliente'], ['tecnico', 'Técnico'], ['admin', 'Administración']]
let abierta = false
const esCorte = (m: Mal | null): Corte | null => (m?.que === 'internet' || m?.que === 'servidor' ? m.que : null)

const PIDE_ENLACE = 'Hola. Necesito un enlace nuevo para entrar a la app de Electsun.'
const conWhats = (wa: string) => `https://wa.me/${wa}?text=${encodeURIComponent(PIDE_ENLACE)}`

/** Correo y clave. Con `de`, vuelve a entrar quien ya estaba. */
function Formulario({ de }: { de?: string }) {
  const [correo, ponerCorreo] = useState(de ?? ''), [clave, ponerClave] = useState(''), [ve, verla] = useState(false), [mal, fallar] = useState<Mal | null>(null), [va, ir] = useState(false), primero = useRef<HTMLInputElement>(null), aviso = useRef<HTMLDivElement>(null)
  useEffect(() => primero.current?.focus({ preventScroll: true }), [])
  const E = useEntrada(), vincular = usePedido()
  /** Lo que se pidió y no llegó. Sale solo al volver, mientras no se toque lo escrito. */
  const [espera, esperar] = useState<{ hace: () => Promise<Mal | null> } | null>(null), pedido = useRef(espera)
  const deja = (f: (() => Promise<Mal | null>) | null) => { pedido.current = f && { hace: f }; esperar(pedido.current) }
  const manda = useUna(async (f: () => Promise<Mal | null>): Promise<Corte | null> => { ir(true); const m = await f(), c = esCorte(m); ir(false); if (c) return c; deja(null); if (m) tacto('rechaza'); fallar(m); return null })
  const R = useReintento(async () => (await mirarServicio()) ?? (pedido.current ? manda(pedido.current.hace) : null))
  const intenta = async (f: () => Promise<Mal | null>) => { if (va) return; R.corta(); fallar(null); deja(f); const c = await manda(f); if (!c) return R.bien(); R.falla(c); setTimeout(() => aviso.current?.scrollIntoView({ block: 'nearest', behavior: quieto() ? 'auto' : 'smooth' }), 60) }
  const lleno = !!correo.trim() && !!clave, escribe = (pon: (t: string) => void) => (e: ChangeEvent<HTMLInputElement>) => { pon(e.target.value); if (mal && mal.que !== 'espera') fallar(null); if (pedido.current) deja(null) }
  const envia = (e: FormEvent) => { e.preventDefault(); if (lleno) void intenta(() => entrar(correo.trim(), clave)); else if (R.corte) R.ya() }
  return <form className="pu-f" onSubmit={envia} noValidate>
    {!de && vincular && <p className="tinta2">Entra para vincular el Link.</p>}
    <AvisoCorte ref={aviso} E={R} entra={espera ? 'Entras en cuanto vuelva.' : undefined} />
    <label className="pu-c"><span>Correo</span><input ref={de ? undefined : primero} type="email" name="correo" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={correo} onChange={escribe(ponerCorreo)} aria-invalid={mal?.que === 'clave' || mal?.que === 'correo'} /></label>
    <label className="pu-c"><span>Clave</span><input ref={de ? primero : undefined} type={ve ? 'text' : 'password'} name="clave" autoComplete="current-password" required value={clave} onChange={escribe(ponerClave)} aria-invalid={mal?.que === 'clave'} /><BotonIcono n={ve ? 'ojono' : 'ojo'} nombre={ve ? 'Ocultar la clave' : 'Ver la clave'} chico claro onClick={() => verla(!ve)} /></label>
    <Falla mal={mal} />
    <button type="submit" className="bt" disabled={R.corte ? R.va || va : va || !lleno}>{R.corte ? (R.va || va ? 'Probando' : 'Probar ahora') : va ? 'Entrando' : 'Entrar'}</button>
    <p className="pu-o etiqueta tinta2">¿Perdiste la clave? Pide un enlace nuevo a la oficina.{E.whatsapp && <> <a href={conWhats(E.whatsapp)} target="_blank" rel="noreferrer">WhatsApp</a></>}</p>
    {E.demo && <div className="pu-d" role="group" aria-label="Demostración, sin clave"><span className="etiqueta tinta2">Demostración, sin clave</span>{PAPELES.map(([p, t]) => <button type="button" key={p} className="bt chico tono" disabled={va} onClick={() => void intenta(() => entrarComo(p))}>{t}</button>)}</div>}
  </form>
}
/** La página del enlace que mandó la oficina o el técnico: una clave nueva y dentro. Antes de pedirla se mira si el enlace vale. */
function PonerClave({ sin }: { sin: boolean }) {
  const [clave, poner] = useState(''), [ve, verla] = useState(false), [mal, fallar] = useState<Mal | null>(null), [gastado, gastar] = useState(sin), [va, ir] = useState(false), [vale, valer] = useState<{ nombre: string | null } | null>(null), [espera, esperar] = useState(false), pedida = useRef<string | null>(null), campo = useRef<HTMLInputElement>(null), E = useEntrada()
  useEffect(() => { if (vale && !gastado) campo.current?.focus({ preventScroll: true }) }, [!!vale, gastado])
  const deja = (k: string | null) => { pedida.current = k; esperar(k !== null) }
  const guarda = useUna(async (k: string): Promise<Corte | null> => {
    ir(true); const r = await ponerClave(k); if (!r) { setTimeout(() => decir(`Listo. Para entrar: ${cuentaDe('cliente').correo}`), 400); return null }
    ir(false); const c = esCorte(r.mal); if (c) return c
    deja(null); if (r.gastado) gastar(true); else fallar(r.mal); return null
  })
  const R = useReintento(async () => {
    if (sin || gastado) return mirarServicio()
    if (pedida.current !== null) return guarda(pedida.current)
    if (vale) return mirarServicio()
    const r = await mirarAcceso(); if ('corte' in r) return r.corte
    if ('gastado' in r) { gastar(true); return mirarServicio() }
    valer(r); return null
  })
  const manda = async (e: FormEvent) => {
    e.preventDefault(); if (va) return; if (!vale || (R.corte && !clave)) return R.ya()
    if (clave.length < 8) return fallar({ que: 'clave', t: 'Usa 8 caracteres o más.' })
    R.corta(); fallar(null); deja(clave); const c = await guarda(clave); if (c) R.falla(c); else R.bien()
  }
  if (gastado) return <><h1 className="titular">{sin ? 'Falta el enlace' : 'Ese enlace ya no sirve'}</h1><p className="tinta2">{sin ? 'Abre otra vez el que te mandaron.' : 'Venció o ya se usó. Si ya pusiste tu clave, entra con ella; si no, pide otro.'}</p><button type="button" className="bt" onClick={dejarEnlace}>Entrar</button>{E.whatsapp && <a className="bt tono" href={conWhats(E.whatsapp)} target="_blank" rel="noreferrer">Pedir otro por WhatsApp</a>}</>
  if (!vale && !R.corte) return <><h1 className="titular">Pon tu clave</h1><div className="pu-mira"><Carga t={56} gira /></div></>
  return <><h1 className="titular">Pon tu clave</h1>{vale?.nombre && <p className="tinta2">Para la cuenta de {vale.nombre}.</p>}{vale && E.usuario && <p className="tinta2">En este aparato está abierta la cuenta de {E.usuario.nombre}. Al seguir, sale.</p>}<form className="pu-f" onSubmit={(e) => void manda(e)} noValidate>
    <AvisoCorte E={R} entra={espera ? 'Se guarda en cuanto vuelva.' : !vale ? 'No cierres esta página: tu enlace sigue aquí.' : undefined} />
    {vale && <><label className="pu-c"><span>Clave nueva, 8 caracteres o más</span><input ref={campo} type={ve ? 'text' : 'password'} name="clave-nueva" autoComplete="new-password" minLength={8} maxLength={200} required value={clave} onChange={(e) => { poner(e.target.value); fallar(null); if (pedida.current !== null) deja(null) }} aria-invalid={mal?.que === 'clave'} /><BotonIcono n={ve ? 'ojono' : 'ojo'} nombre={ve ? 'Ocultar la clave' : 'Ver la clave'} chico claro onClick={() => verla(!ve)} /></label>
    <Falla mal={mal} /></>}
    <button type="submit" className="bt" disabled={va || R.va || (!!vale && !R.corte && !clave)}>{R.corte ? (va || R.va ? 'Probando' : 'Probar ahora') : va ? 'Guardando' : 'Guardar y entrar'}</button></form></>
}
/** Cielo de esta hora con la casa, y lo que haga falta delante. */
function Portal({ children }: { children: ReactNode }) {
  const { ahora } = useMotor(), noche = useTemaPuesto(ahora, 'puerta', false) === 'noche'
  useBarra(cieloArriba(ahora, 0.12))
  return <main className="puerta"><Cielo h={ahora} nubes={0.12} /><div className="pu-e"><Vista escena="villa" tipo="hibrido" hora={ahora} ancho={1100} zoom={1.05} /></div>
    <section className="bloque pu-b"><div className="celda pu-t"><img src={noche ? logoB : logo} alt="Electsun" height={42} />{children}</div></section></main>
}
function Cuenta({ papel }: { papel: Papel }) {
  const [abre, abrirla] = useState(false), ancha = useMedia('(min-width: 1120px)'), u = cuentaDe(papel)
  useEffect(() => { const f = () => abrirla(true); addEventListener('cuenta', f); return () => removeEventListener('cuenta', f) }, [])
  return <Capa abierta={abre} cerrar={() => abrirla(false)} lado={ancha ? 'der' : 'abajo'} nombre="Tu cuenta" clase="pu-cu"><div className="hoja-m"><div className="fila pu-q"><span className="pu-i"><Insignia de="galleta9" a="flor" t={56} fondo="var(--sol)" /><b>{u.ini}</b></span><span className="crece"><b className="titular">{u.nombre}</b><small className="tinta2">{u.de}{u.correo && <><br /><span className="copia">{u.correo}</span></>}</small></span><BotonIcono n="cerrar" nombre="Cerrar" chico claro onClick={() => abrirla(false)} /></div>
    <button type="button" className="bt tono pu-s" onClick={() => { abrirla(false); void salir() }}><Icono n="salir" t={20} />Salir</button></div></Capa>
}
/** Un fallo nuestro no deja la pantalla en blanco: lo dice y ofrece volver. */
class Red extends Component<{ children: ReactNode; /** Quien atiende puede contarlo desde aquí; el cliente pide servicio. */ cuenta: boolean }, { mal: boolean }> {
  state = { mal: false }
  static getDerivedStateFromError() { return { mal: true } }
  componentDidCatch(e: unknown) { anotaError(e) }
  render() { return this.state.mal ? <main className="pu-espera" data-roto><img src={emblema} alt="" height={56} /><p>Algo falló en esta pantalla.</p>{this.props.cuenta && <button type="button" className="bt" onClick={() => abreProblema('roto')}>Contar qué pasó</button>}<button type="button" className="bt tono" onClick={() => location.assign('/')}>Volver al inicio</button></main> : this.props.children }
}
/** Un enlace a un sistema que esta cuenta no tiene, o a una página que no existe, no enseña otra cosa en su lugar sin decirlo. */
function useEnlace(listo: boolean, papel: Papel) {
  const visto = useRef(false)
  if (!listo || visto.current) return
  visto.current = true; if (demo) return
  const v = verDe(location), mal = v.id === 'sistema' ? (FLOTA.some((x) => x.id === v.de) ? null : 'Ese sistema no está en tu lista') : v.id === 'inicio' || RUTAS[papel].includes(v.id) ? null : 'Esa página no existe'
  if (mal) { history.replaceState(null, '', dirDe({ id: 'inicio' })); setTimeout(() => decir(mal), 400) }
}
/** Al pie: no se está hablando con Electsun, o algo no se pudo poner al día. */
function Rotulo() {
  const sin = sinRedDe(), caido = servidorMal(), quien = segunFalla('telefono', 'electsun')
  if (sin && quien === 'telefono') return <p className="pu-red" role="status"><Icono n="sindatos" t={16} />Sin conexión, datos de {sin}</p>
  return sin || caido ? <p className="pu-red" role="status"><Icono n="sindatos" t={16} /><span>{sin ? <>{segunFalla('')}<small>Datos de {sin}</small></> : caido}</span><button type="button" onClick={reintentar}>Reintentar</button></p> : null
}
/** Para la gente de Electsun, mientras atienda el servidor de respaldo. */
const Respaldo = () => { const t = respaldo(); return t ? <aside className="pu-resp" aria-label="Servidor de respaldo"><Icono n="escudo" t={16} /><b>Servidor de respaldo</b><span>{t}</span></aside> : null }
/** «Ver como»: qué planta se está mirando, como quién, y la salida. */
const Franja = () => mirando ? <aside className="pu-como" aria-label="Ver como"><Icono n="ojo" t={16} /><span><b>{FLOTA.find((x) => x.id === mirando!.sistema)?.nombre ?? 'Mirando'}</b>, como {NOMBRE_COMO[mirando.como]}</span><button type="button" onClick={dejarDeMirar}>Salir</button></aside> : null
/**
 * Las franjas fijas de arriba: la de «Ver como» y la del respaldo, una, las dos o ninguna. Su alto de verdad va en
 * `--franja`, y todo lo que va pegado arriba baja eso.
 */
function Franjas({ children }: { children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const d = caja.current!, raiz = document.documentElement, mide = () => raiz.style.setProperty('--franja', `${d.offsetHeight}px`)
    const o = new ResizeObserver(mide)
    o.observe(d); mide()
    return () => { o.disconnect(); raiz.style.removeProperty('--franja') }
  }, [])
  useBarra(mirando ? 'alReves' : respaldo() ? 'tema' : null, 1)
  return <div ref={caja} className="franjas">{children}</div>
}
function Dentro({ children }: { children: ReactNode }) {
  const { papel } = useMotor(), hay = hayFlota(), mal = falloFlota()
  useEnlace(hay, papel)
  if (!hay) return <main className="pu-espera">{mal ? <><img src={emblema} alt="" height={56} /><div className="pu-nada" role="status"><h1 className="titular">{segunFalla(sinRedDe() ? 'Sin internet' : 'No se pudo cargar')}</h1><p className="tinta2">Se vuelve a probar solo.</p></div><button type="button" className="bt tono" onClick={refrescar}>Probar ahora</button></> : <Carga t={64} gira />}<Franjas><Franja /></Franjas></main>
  return <><Franjas><Franja />{(papel !== 'cliente' || mirando) && <Respaldo />}</Franjas><Red cuenta={papel !== 'cliente'}>{children}</Red><Cuenta papel={papel} /><Contar papel={papel} /><Rotulo /></>
}
export function Puerta({ children }: { children: ReactNode }) {
  const E = useEntrada()
  useEffect(() => { if (!abierta) { abierta = true; void abrir() } }, [])
  // Abierta es que ya se ve algo que no es la espera. Sin señal la espera es larga, y eso no es culpa del paquete.
  useEffect(() => { if (E.fase !== 'abriendo') { yaSeVe(); return } const t = setTimeout(yaSeVe, 8000); return () => clearTimeout(t) }, [E.fase])
  if (E.fase === 'abriendo') return <main className="pu-espera"><Carga t={64} /></main>
  if (E.acceso) return <Portal><PonerClave sin={E.acceso === 'sin'} /></Portal>
  if (E.sinMirar) return <main className="pu-espera"><img src={emblema} alt="" height={56} /><div className="pu-nada" role="status"><h1 className="titular">Hace falta señal</h1><p className="tinta2">Ver como otro no funciona sin conexión.</p></div><button type="button" className="bt" onClick={() => location.reload()}>Probar ahora</button><button type="button" className="bt tono" onClick={dejarDeMirar}>Salir</button></main>
  if (E.fase === 'fuera') return <Portal><h1 className="oculto">Entrar</h1><Formulario /></Portal>
  const vuelve = <><h1 className="titular">Vuelve a entrar</h1>{E.sinAcceso ? <p role="alert">{E.sinAcceso}</p> : <p className="tinta2">Tu sesión venció. Todo sigue como estaba.</p>}<Formulario key="v" de={E.usuario?.correo} /><button type="button" className="bt tono" onClick={() => void otraCuenta()}>Usar otra cuenta</button></>
  if (E.vencida && E.bloqueada) return <Portal>{vuelve}</Portal>
  return <><div inert={E.vencida}><Dentro>{children}</Dentro></div>{E.vencida && <div className="sobre pu-v"><div className="velo" /><section role="dialog" aria-modal="true" aria-label="Vuelve a entrar" className="bloque pu-b"><div className="celda pu-t">{vuelve}</div></section></div>}</>
}
