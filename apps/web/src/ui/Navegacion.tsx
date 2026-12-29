import { mirando } from './mirar.ts'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, type ReactNode } from 'react'
import { muelles } from '../../tokens'
import { type Quieto, usarQuieto, type Papel } from '../contexto'
import { AGENDA, cuentaDe, verAvisos } from '../datos/app.ts'
import { paginaApagada } from '../datos/funciones.ts'
import { haLeido, hayClima } from '../datos/hogar.ts'
import { SISTEMAS, type Sistema } from '../datos/sistemas.ts'
import { Vista } from '../escena/Escena'
import { Icono, type NombreIcono } from '../iconos'
import { quieto } from '../movimiento'
import { BotonIcono, Insignia } from './base'
import { useBarra } from '../nativo/barras.ts'
import { useApkNuevo } from '../nativo/novedad.ts'
import { Hoja, useAtrapa } from './Hoja'
import { abreProblema } from './problema.tsx'
import { Logo } from './Marca'
import { useCuentas } from '../pantallas/admin/comun'

export type Destino = { id: string; n: NombreIcono; nombre: string; cuenta?: number; mal?: boolean }
export const NAV: Record<Papel, { grupo: string; de: Destino[] }[]> = {
  cliente: [
    { grupo: 'Tu energía', de: [{ id: 'inicio', n: 'inicio', nombre: 'Inicio' }, { id: 'energia', n: 'grafica', nombre: 'Energía' }, { id: 'equipos', n: 'equipos', nombre: 'Equipos' }, { id: 'calle', n: 'poste', nombre: 'Red eléctrica' }, { id: 'clima', n: 'sol', nombre: 'Clima' }, { id: 'dinero', n: 'hoja', nombre: 'Ahorro' }] },
    { grupo: 'Servicio', de: [{ id: 'visitas', n: 'visita', nombre: 'Visitas e informes' }, { id: 'cotizaciones', n: 'factura', nombre: 'Cotizaciones' }, { id: 'facturas', n: 'billete', nombre: 'Facturas' }, { id: 'garantias', n: 'escudo', nombre: 'Garantías' }, { id: 'documentos', n: 'documento', nombre: 'Documentos' }] },
  ],
  tecnico: [
    { grupo: 'Operación', de: [{ id: 'inicio', n: 'inicio', nombre: 'Inicio' }, { id: 'sistemas', n: 'casa', nombre: 'Sistemas' }, { id: 'agenda', n: 'calendario', nombre: 'Agenda' }, { id: 'alertas', n: 'alerta', nombre: 'Alertas', mal: true }, { id: 'links', n: 'link', nombre: 'Electsun Link' }] },
    { grupo: 'Trabajo', de: [{ id: 'visitas', n: 'visita', nombre: 'Visitas' }, { id: 'garantias', n: 'escudo', nombre: 'Por vencer' }, { id: 'equipos', n: 'equipos', nombre: 'Catálogo' }] },
  ],
  admin: [
    { grupo: 'Operación', de: [{ id: 'inicio', n: 'inicio', nombre: 'Inicio' }, { id: 'sistemas', n: 'casa', nombre: 'Sistemas' }, { id: 'clientes', n: 'cliente', nombre: 'Clientes' }, ...(AGENDA ? [{ id: 'agenda', n: 'calendario', nombre: 'Agenda' } as const] : []), { id: 'tecnicos', n: 'personas', nombre: 'Técnicos' }, { id: 'alertas', n: 'alerta', nombre: 'Alertas', mal: true }, { id: 'garantias', n: 'escudo', nombre: 'Por vencer' }, { id: 'rendimiento', n: 'grafica', nombre: 'Rendimiento' }] },
    { grupo: 'Negocio', de: [{ id: 'solicitudes', n: 'ayuda', nombre: 'Solicitudes' }, { id: 'cotizaciones', n: 'factura', nombre: 'Cotizaciones' }, { id: 'cobros', n: 'billete', nombre: 'Cobros' }, { id: 'contratos', n: 'documento', nombre: 'Contratos' }, { id: 'equipos', n: 'equipos', nombre: 'Catálogo' }] },
  ],
}
const AYUDA: Destino = { id: 'ayuda', n: 'ayuda', nombre: 'Ayuda' }, AJUSTES: Destino = { id: 'ajustes', n: 'ajustes', nombre: 'Ajustes' }
/** Lo del final del menú. La oficina es quien ayuda: no se llama a sí misma. */
export const OTROS: Record<Papel, Destino[]> = { cliente: [AYUDA, AJUSTES], tecnico: [AYUDA, AJUSTES], admin: [AJUSTES] }
/** Lo del final del menú, con la versión de la app que espera un sí. */
export function useOtros(papel: Papel) { const n = useApkNuevo(); return OTROS[papel].map((d) => (n && d.id === 'ajustes' ? { ...d, cuenta: 1 } : d)) }
/**
 * El menú sin lo apagado. A la oficina sin nada de negocio le quedaría un grupo de dos: se reparte de nuevo, para que se vea hecho
 * así y no recortado.
 */
export function menuDe(papel: Papel): { grupo: string; de: Destino[] }[] {
  const M = NAV[papel].map((g) => ({ ...g, de: g.de.filter((d) => !paginaApagada(d.id)) }))
  if (papel !== 'admin' || M[1]!.de.length >= 3) return M
  const todos = M.flatMap((g) => g.de), deja = (ids: string[]) => ids.flatMap((id) => todos.filter((d) => d.id === id))
  return [{ grupo: 'Operación', de: deja(['inicio', 'sistemas', 'clientes', 'agenda', 'solicitudes', 'alertas']) }, { grupo: 'Gestión', de: deja(['tecnicos', 'garantias', 'rendimiento', 'cotizaciones', 'cobros', 'contratos', 'equipos']) }]
}
/** Lo que se encuentra con el buscador: lo mismo que hay en el menú, menos el inicio. */
export const enBuscador = (papel: Papel): Destino[] => [...menuDe(papel).flatMap((g) => g.de), ...OTROS[papel]].filter((d) => d.id !== 'inicio')
/** Lo que se abre encima de lo que haya y no es una pantalla. La cuenta la pinta `entrada/Puerta` en todos; los avisos y pedir servicio, `cliente/Capas` en el cliente. */
export type Encima = 'cuenta' | 'avisos' | 'pedir'
export const irA = (id: Encima) => { if (id === 'cuenta') dispatchEvent(new Event('cuenta')); else dispatchEvent(new CustomEvent('ir', { detail: id, cancelable: true })) }
/** Las pantallas de cada papel, además del inicio. Las pinta `pantallas/mapa.tsx`; `pruebas/menus.test.ts` comprueba que cada entrada del menú tiene la suya. */
/** Lo que se abre desde una alerta, sea quien sea: solo si la API le deja ver ese sistema. Y qué le avisa el teléfono, que se abre desde Ajustes y desde las alertas. */
const DE_TODOS = ['momento', 'alerta', 'misavisos']
export const RUTAS: Record<Papel, string[]> = { cliente: [...DE_TODOS, 'energia', 'calle', 'clima', 'equipos', 'dinero', 'visitas', 'cotizaciones', 'facturas', 'garantias', 'documentos', 'ayuda', 'ajustes'], tecnico: [...DE_TODOS, 'sistemas', 'taller', 'agenda', 'visita', 'alertas', 'links', 'visitas', 'garantias', 'equipos', 'ayuda', 'ajustes'], admin: [...DE_TODOS, 'sistemas', 'taller', 'clientes', 'cliente', 'alta', ...(AGENDA ? ['agenda'] : []), 'tecnicos', 'alertas', 'garantias', 'rendimiento', 'solicitudes', 'cotizaciones', 'cobros', 'contratos', 'equipos', 'ajustes', 'problemas'] }
/** Ir a una pantalla de ese papel, o abrir lo que va encima. */
export const navega = (c: Quieto, id: string, _nombre?: string) => { if (id === 'pedir' || id === 'cuenta') irA(id); else if (id === 'avisos') abreAvisos(c); else if ((id === 'inicio' || RUTAS[c.papel].includes(id)) && (c.ver.id !== id || c.ver.de)) c.ir({ id }) }
/** La campana: al cliente, sus avisos encima; a quien atiende, las alertas. */
export const abreAvisos = (c: Quieto): void => { if (c.papel === 'cliente') return irA('avisos'); verAvisos(); navega(c, 'alertas') }
/** Lo que ese sistema no tiene no sale en el menú: la calle de una casa aislada, la energía de una que nunca se ha leído, el clima de una zona sin él. */
export const cabeEnMenu = (id: string, s: Sistema) => (id === 'calle' ? s.tipo !== 'aislado' && haLeido(s) : id === 'energia' || id === 'dinero' ? haLeido(s) : id !== 'clima' || hayClima(s))
/** El menú de un papel con sus cuentas: solo lo que pide hacer algo hoy, y lo mismo que se ve primero al entrar. Bajan solas al resolverlo. */
export function useMenu(papel: Papel) { const n = useCuentas(papel); return menuDe(papel).map((g) => ({ ...g, de: g.de.map((d) => (d.id in n ? { ...d, cuenta: n[d.id] || undefined } : d)) })) }

/** Lo que se pone encima de la pantalla: de lado es un panel; de abajo, una `Hoja`, que tiene sus propias alturas. */
export function Capa({ lado, ...q }: { abierta: boolean; cerrar: () => void; lado: 'izq' | 'der' | 'abajo'; nombre: string; children: ReactNode; clase?: string; /** Desde abajo, abre a toda su altura. */ entera?: boolean }) { return lado === 'abajo' ? <Hoja {...q} /> : <Lateral lado={lado} {...q} /> }
function Lateral({ abierta, cerrar, lado, nombre, children, clase = '' }: { abierta: boolean; cerrar: () => void; lado: 'izq' | 'der'; nombre: string; children: ReactNode; clase?: string }) {
  const ref = useRef<HTMLDivElement>(null), fuera = { x: lado === 'izq' ? '-104%' : '104%' }, q = quieto()
  useAtrapa(abierta, ref, cerrar, lado); useBarra(abierta && lado === 'izq' ? 'tema' : null, 2)
  return <AnimatePresence>{abierta && <div className="sobre"><motion.div className="velo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: q ? 0 : 0.2 }} onClick={cerrar} />
    <motion.div ref={ref} role="dialog" aria-modal="true" aria-label={nombre} tabIndex={-1} className={`capa-${lado} ${clase}`} initial={q ? { opacity: 0 } : fuera} animate={q ? { opacity: 1 } : { x: 0 }} exit={q ? { opacity: 0 } : { ...fuera, transition: { type: 'spring', ...muelles.efecto.lento } }} transition={{ type: 'spring', stiffness: 380, damping: 34 }}>{children}</motion.div></div>}</AnimatePresence>
}
/** Menú lateral del móvil: sistemas con su vista viva, secciones y cuenta. */
export function MenuMovil() {
  const c = usarQuieto(), { menu, ponerMenu, papel, sistema, ponerSistema, ahora } = c, M = useMenu(papel), otros = useOtros(papel), u = cuentaDe(papel), cierra = () => ponerMenu(false)
  return <Capa abierta={menu} cerrar={cierra} lado="izq" nombre="Menú"><div className="menu"><div className="fila entre" style={{ padding: '4px 4px 14px 8px' }}><Logo alto={30} /><BotonIcono n="cerrar" nombre="Cerrar el menú" onClick={cierra} /></div>
    {papel === 'cliente' && !!sistema.id && <div className="menu-sis" role="group" aria-label="Tus sistemas">{SISTEMAS.map((s) => <button type="button" key={s.id} aria-pressed={s.id === sistema.id} onClick={() => { ponerSistema(s.id); cierra() }}><Vista escena={s.escena} tipo={s.tipo} hora={ahora} ancho={360} zoom={1.25} /><span>{s.nombre}</span></button>)}</div>}
    {M.map((g) => <nav key={g.grupo} aria-label={g.grupo}><p className="etiqueta tinta2 menu-g">{g.grupo}</p>{g.de.filter((d) => papel !== 'cliente' || cabeEnMenu(d.id, sistema)).map((d) => <button type="button" key={d.id} className="menu-i" aria-current={d.id === (c.ver.id === 'cliente' ? 'clientes' : c.ver.id) ? 'page' : undefined} onClick={() => { cierra(); navega(c, d.id, d.nombre) }}><Icono n={d.n} /><span className="crece">{d.nombre}</span>{d.cuenta && <b className={d.mal ? 'mal' : ''}>{d.cuenta}</b>}</button>)}</nav>)}
    <nav aria-label="Más" className="menu-fin">{!mirando && <button type="button" className="menu-i" onClick={() => { cierra(); /* La página donde se está, si es de las que se cambian; si no, el inicio. */ if (!document.querySelector('.cr')) c.ir({ id: 'inicio' }); setTimeout(() => dispatchEvent(new Event('personalizar')), 260) }}><Icono n="personalizar" /><span>Personalizar</span></button>}{papel !== 'cliente' && <button type="button" className="menu-i" onClick={() => { cierra(); abreProblema() }}><Icono n="chat" /><span>Reportar problema</span></button>}{otros.map((d) => <button type="button" key={d.id} className="menu-i" aria-current={d.id === (c.ver.id === 'problemas' || c.ver.id === 'misavisos' ? 'ajustes' : c.ver.id) ? 'page' : undefined} onClick={() => { cierra(); navega(c, d.id, d.nombre) }}><Icono n={d.n} /><span className="crece">{d.nombre}</span>{!!d.cuenta && <b>{d.cuenta}</b>}</button>)}</nav>
    <button type="button" className="menu-c" onClick={() => { cierra(); irA('cuenta') }}><Insignia de="galleta9" a="flor" t={48} fondo="var(--sol)" /><span className="ini">{u.ini}</span><span className="crece"><span className="subtitulo" style={{ display: 'block' }}>{u.nombre}</span><span className="etiqueta tinta2">{u.de}</span></span><Icono n="derecha" t={20} /></button>
  </div></Capa>
}
