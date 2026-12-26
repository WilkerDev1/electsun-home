import { AnimatePresence, motion, useDragControls } from 'motion/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { muelles } from '../../../tokens'
import { usar, type Papel } from '../contexto'
import { SISTEMAS } from '../datos/sistemas.ts'
import { Vista } from '../escena/Escena'
import { Icono, type NombreIcono } from '../iconos'
import { quieto } from '../movimiento'
import { BotonIcono, Insignia } from './base'
import { Logo } from './Marca'
import { useCuentas } from '../pantallas/admin/comun'

export type Destino = { id: string; n: NombreIcono; nombre: string; cuenta?: number; mal?: boolean }
export const NAV: Record<Papel, { grupo: string; de: Destino[] }[]> = {
  cliente: [
    { grupo: 'Tu energía', de: [{ id: 'inicio', n: 'inicio', nombre: 'Inicio' }, { id: 'energia', n: 'grafica', nombre: 'Energía' }, { id: 'equipos', n: 'equipos', nombre: 'Equipos' }, { id: 'calle', n: 'poste', nombre: 'La calle' }, { id: 'clima', n: 'sol', nombre: 'Clima' }, { id: 'dinero', n: 'hoja', nombre: 'Ahorro' }] },
    { grupo: 'Servicio', de: [{ id: 'visitas', n: 'visita', nombre: 'Visitas e informes', cuenta: 1 }, { id: 'cotizaciones', n: 'factura', nombre: 'Cotizaciones', cuenta: 1 }, { id: 'facturas', n: 'billete', nombre: 'Facturas' }, { id: 'garantias', n: 'escudo', nombre: 'Garantías' }, { id: 'documentos', n: 'documento', nombre: 'Documentos' }] },
  ],
  tecnico: [
    { grupo: 'Operación', de: [{ id: 'inicio', n: 'inicio', nombre: 'Inicio' }, { id: 'sistemas', n: 'casa', nombre: 'Sistemas' }, { id: 'agenda', n: 'calendario', nombre: 'Agenda' }, { id: 'alertas', n: 'alerta', nombre: 'Alertas', mal: true }, { id: 'diagnostico', n: 'pulso', nombre: 'Diagnóstico' }, { id: 'links', n: 'link', nombre: 'Electsun Link' }] },
    { grupo: 'Trabajo', de: [{ id: 'visitas', n: 'visita', nombre: 'Visitas' }, { id: 'garantias', n: 'escudo', nombre: 'Por vencer' }, { id: 'equipos', n: 'equipos', nombre: 'Catálogo' }] },
  ],
  admin: [
    { grupo: 'Operación', de: [{ id: 'inicio', n: 'inicio', nombre: 'Inicio' }, { id: 'sistemas', n: 'casa', nombre: 'Sistemas' }, { id: 'agenda', n: 'calendario', nombre: 'Agenda' }, { id: 'tecnicos', n: 'personas', nombre: 'Técnicos' }, { id: 'alertas', n: 'alerta', nombre: 'Alertas', mal: true }, { id: 'rendimiento', n: 'grafica', nombre: 'Rendimiento' }] },
    { grupo: 'Negocio', de: [{ id: 'clientes', n: 'cliente', nombre: 'Clientes' }, { id: 'solicitudes', n: 'ayuda', nombre: 'Solicitudes' }, { id: 'cotizaciones', n: 'factura', nombre: 'Cotizaciones' }, { id: 'cobros', n: 'billete', nombre: 'Cobros' }, { id: 'contratos', n: 'documento', nombre: 'Contratos' }, { id: 'equipos', n: 'equipos', nombre: 'Catálogo' }] },
  ],
}
const OTROS: Destino[] = [{ id: 'ayuda', n: 'ayuda', nombre: 'Ayuda' }, { id: 'ajustes', n: 'ajustes', nombre: 'Ajustes' }]
export const CUENTA = { cliente: { nombre: 'Laura Méndez', ini: 'LM', de: 'Cliente' }, tecnico: { nombre: 'Rafael Peña', ini: 'RP', de: 'Técnico' }, admin: { nombre: 'Marisol Then', ini: 'MT', de: 'Administradora' } }
export const irA = (avisar: (t: string) => void, id: string, nombre: string) => { if (id !== 'inicio') avisar(`${nombre} llega en la próxima entrega`) }
/** Pantallas que ya existen en cada papel. */
export const RUTAS: Record<Papel, string[]> = { cliente: [], tecnico: ['sistemas', 'agenda', 'visita'], admin: ['sistemas', 'agenda', 'tecnicos', 'rendimiento', 'clientes', 'cliente', 'solicitudes', 'cotizaciones', 'cobros', 'contratos'] }
/** Qué renglón del menú se marca en cada pantalla: una ficha marca su lista. */
export const enMenu = (id: string) => (id === 'sistema' ? 'sistemas' : id === 'cliente' ? 'clientes' : id)
/** Ir a una pantalla del menú; si aún no está hecha, lo dice. */
export const navega = (c: ReturnType<typeof usar>, id: string, nombre: string) => { if (id === 'inicio' || RUTAS[c.papel].includes(id)) { if (c.ver.id !== id || c.ver.de) c.ir({ id }) } else irA(c.avisar, id, nombre) }
/** El menú de un papel con sus cuentas: solo lo que pide hacer algo hoy, y lo mismo que se ve primero al entrar. Bajan solas al resolverlo. */
export function useMenu(papel: Papel) { const n = useCuentas(papel); return papel === 'cliente' ? NAV[papel] : NAV[papel].map((g) => ({ ...g, de: g.de.map((d) => (d.id in n ? { ...d, cuenta: n[d.id] || undefined } : d)) })) }

export function Capa({ abierta, cerrar, lado, nombre, children, clase = '' }: { abierta: boolean; cerrar: () => void; lado: 'izq' | 'der' | 'abajo'; nombre: string; children: ReactNode; clase?: string }) {
  const ref = useRef<HTMLDivElement>(null), tira = useDragControls(), fuera = lado === 'izq' ? { x: '-104%' } : lado === 'der' ? { x: '104%' } : { y: '104%' }, eje = lado === 'abajo' ? 'y' : 'x', q = quieto(), cierra = useRef(cerrar); cierra.current = cerrar
  useEffect(() => {
    if (!abierta) return
    const antes = document.activeElement as HTMLElement | null, tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); cierra.current() } if (e.key === 'Tab') { const f = [...(ref.current?.querySelectorAll<HTMLElement>('button, input, textarea, a[href], [tabindex="0"]') ?? [])].filter((x) => x.offsetParent !== null || x instanceof SVGElement); if (!f.length) return; const [a, z] = [f[0]!, f.at(-1)!]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus() } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus() } } }
    document.addEventListener('keydown', tecla, true); document.documentElement.style.overflow = 'hidden'; requestAnimationFrame(() => ref.current?.focus({ preventScroll: true }))
    return () => { document.removeEventListener('keydown', tecla, true); document.documentElement.style.overflow = ''; antes?.focus?.({ preventScroll: true }) }
  }, [abierta]) // solo al abrir y al cerrar: si dependiera de `cerrar`, cada redibujo le quitaría el foco a lo que se está usando
  return <AnimatePresence>{abierta && <div className="sobre"><motion.div className="velo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: q ? 0 : 0.2 }} onClick={cerrar} />
    <motion.div ref={ref} role="dialog" aria-modal="true" aria-label={nombre} tabIndex={-1} className={`capa-${lado} ${clase}`} initial={q ? { opacity: 0 } : fuera} animate={q ? { opacity: 1 } : { x: 0, y: 0 }} exit={q ? { opacity: 0 } : { ...fuera, transition: { type: 'spring', ...muelles.efecto.lento } }} transition={{ type: 'spring', stiffness: 380, damping: 34 }}
      drag={q ? false : eje} dragListener={false} dragControls={tira} dragConstraints={{ top: 0, bottom: 0, left: 0, right: 0 }} dragElastic={lado === 'izq' ? { left: 0.9, right: 0.05 } : lado === 'der' ? { right: 0.9, left: 0.05 } : { bottom: 0.9, top: 0.05 }} onDragEnd={(_, i) => { const v = lado === 'izq' ? -i.offset.x : lado === 'der' ? i.offset.x : i.offset.y; if (v > 90) cerrar() }}>
      {lado === 'abajo' && <div className="asa" onPointerDown={(e) => tira.start(e)}><i /></div>}{children}</motion.div></div>}</AnimatePresence>
}
/** Menú lateral del móvil: sistemas con su vista viva, secciones y cuenta. */
export function MenuMovil() {
  const c = usar(), { menu, ponerMenu, papel, sistema, ponerSistema, avisar, ahora } = c, M = useMenu(papel), u = CUENTA[papel], cierra = () => ponerMenu(false)
  return <Capa abierta={menu} cerrar={cierra} lado="izq" nombre="Menú"><div className="menu"><div className="fila entre" style={{ padding: '4px 4px 14px 8px' }}><Logo alto={38} /><BotonIcono n="cerrar" nombre="Cerrar el menú" onClick={cierra} /></div>
    {papel === 'cliente' && <div className="menu-sis" role="group" aria-label="Tus sistemas">{SISTEMAS.map((s) => <button type="button" key={s.id} aria-pressed={s.id === sistema.id} onClick={() => { ponerSistema(s.id); cierra() }}><Vista escena={s.escena} tipo={s.tipo} hora={ahora} ancho={360} zoom={1.25} /><span>{s.nombre}</span></button>)}</div>}
    {M.map((g) => <nav key={g.grupo} aria-label={g.grupo}><p className="etiqueta tinta2 menu-g">{g.grupo}</p>{g.de.filter((d) => d.id !== 'calle' || sistema.tipo !== 'aislado').map((d) => <button type="button" key={d.id} className="menu-i" aria-current={d.id === enMenu(c.ver.id) ? 'page' : undefined} onClick={() => { cierra(); navega(c, d.id, d.nombre) }}><Icono n={d.n} /><span className="crece">{d.nombre}</span>{d.cuenta && <b className={d.mal ? 'mal' : ''}>{d.cuenta}</b>}</button>)}</nav>)}
    <nav aria-label="Más" className="menu-fin"><button type="button" className="menu-i" onClick={() => { cierra(); if (c.ver.id !== 'inicio') c.ir({ id: 'inicio' }); setTimeout(() => dispatchEvent(new Event('ordenar-inicio')), 260) }}><Icono n="personalizar" /><span>Ordenar el inicio</span></button>{OTROS.map((d) => <button type="button" key={d.id} className="menu-i" onClick={() => { cierra(); irA(avisar, d.id, d.nombre) }}><Icono n={d.n} /><span>{d.nombre}</span></button>)}</nav>
    <button type="button" className="menu-c" onClick={() => { cierra(); irA(avisar, 'cuenta', 'Tu cuenta') }}><Insignia de="galleta9" a="flor" t={48} fondo="var(--sol)" /><span className="ini">{u.ini}</span><span className="crece"><span className="subtitulo" style={{ display: 'block' }}>{u.nombre}</span><span className="etiqueta tinta2">{u.de}</span></span><Icono n="derecha" t={20} /></button>
  </div></Capa>
}
export { OTROS }
