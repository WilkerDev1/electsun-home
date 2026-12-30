import { segunFalla } from '../../datos/app.ts'
import type { ReactNode } from 'react'
import { usar } from '../../contexto'
import { num, numDe, reloj, type Van } from '../../datos/modelo.ts'
import type { Falta } from '../../datos/secciones.ts'
import { Icono, type NombreIcono } from '../../iconos'
import { BotonIcono, Carga, Cifra, Insignia } from '../../ui/base'
import type { Mandos } from '../../panel/Panel'
import { Escritorio } from '../../ui/Escritorio'
import { navega } from '../../ui/Navegacion'
import { useSenal } from '../visita/almacen.ts'
import { Capas } from './Capas'

/** La barra de abajo del cliente, la misma del inicio. */
export function BarraCliente() {
  const c = usar(), D: [NombreIcono, string, string][] = [['inicio', 'inicio', 'Inicio'], ['grafica', 'energia', 'Energía'], ['equipos', 'equipos', 'Equipos']]
  // Sin casa anotada no hay dónde ir ni de qué pedir servicio.
  if (!c.sistema.id) return null
  return <nav className="flota" aria-label="Principal"><div className="flota-b">{D.map(([n, id, t]) => <button type="button" key={id} aria-current={id === c.ver.id ? 'page' : undefined} aria-label={t} onClick={() => navega(c, id, t)}><Icono n={n} /><span>{t}</span></button>)}</div>
    <button type="button" className="flota-f" onClick={() => navega(c, 'pedir', 'Pedir servicio')} aria-label="Pedir servicio"><Insignia n="llave" de="cuadrado" a="galleta4" t={64} fondo="var(--sol)" tinta="#2B1700" icono={27} /></button></nav>
}
/** El armazón de una sección del cliente. `barra`: lo que manda en toda la pantalla (el periodo); en el teléfono se queda arriba al bajar. */
export function Seccion({ titulo, barra, clase = '', panel, atras, children }: { titulo: string; /** A dónde lleva «Volver»; sin decirlo, al inicio. */ atras?: () => void; barra?: ReactNode; clase?: string; /** Se puede personalizar. */ panel?: Mandos; children: ReactNode }) {
  const { ancha, ir, ponerMenu, ahora } = usar(), { senal } = useSenal()
  if (ancha) return <Escritorio titulo={titulo} barra={barra} panel={panel}><div className={`sc ${clase}`}>{children}</div><Capas /></Escritorio>
  return <div className="adm-m con-barra sc-m"><header className="adm-mb"><BotonIcono n="izquierda" nombre={atras ? 'Volver' : 'Volver al inicio'} onClick={atras ?? (() => ir({ id: 'inicio' }))} /><h1 className="titular">{titulo}{!senal && <small className="sc-sinred"><Icono n="sindatos" t={13} />{reloj(ahora)}</small>}</h1><BotonIcono n="menu" nombre="Menú" onClick={() => ponerMenu(true)} /></header>
    {barra && <div className="adm-mh">{barra}</div>}<main className={`adm-mc ${clase}`}>{children}</main><BarraCliente /><Capas /></div>
}
const FALTA: Record<Exclude<Falta, null | 'cargando'>, (que: string) => [string, string]> = { sinred: () => ['Sin guardar en este aparato', segunFalla('Sale en cuanto vuelva la conexión.', 'Sale en cuanto Electsun responda.')], fallo: () => ['No se pudo cargar', 'Se vuelve a pedir en un minuto.'], nada: () => ['Aún no hay lecturas', ''] }
/** Cuando lo que se pide no está: aún viene, sin conexión ese trozo no se guardó, el servidor no lo dio o no hay nada que enseñar. */
export const Hueco = ({ f, alto = 260, que = 'Este periodo', nada }: { f: Exclude<Falta, null>; alto?: number; que?: string; /** Qué decir si ese sistema no lo tiene. */ nada?: string }) => <div className="bloque"><div className="celda sc-hueco" style={{ minHeight: alto }}>{f === 'cargando' ? <Carga /> : <><Insignia n="sindatos" de="gema" a="galleta6" t={56} fondo="var(--calleCaja)" tinta="var(--sobreCalle)" /><b className="subtitulo">{(f === 'nada' && nada) || FALTA[f](que)[0]}</b>{FALTA[f](que)[1] && <span className="etiqueta tinta2">{FALTA[f](que)[1]}</span>}</>}</div></div>
/** Lo que se lee de una gráfica: su muestra, su nombre y su cifra. Es la leyenda y la lectura a la vez. */
export const Lee = ({ c, forma = 'lleno', n, t, v, dec = 0, u, aprox, texto, roza }: { /** De la red: «<0.1» en vez de cero. */ roza?: boolean; c?: string; forma?: 'lleno' | 'raya' | 'trama' | 'hueco' | 'vena'; n?: NombreIcono; t: string; v?: number | null; dec?: number; u?: string; aprox?: boolean; texto?: string }) => <span className="sc-lee">{n ? <Icono n={n} t={17} /> : c && <i className={forma} style={{ ['--c' as string]: c }} />}<span>{t}</span><b>{texto ?? <>{aprox && v !== null && v !== undefined ? '≈ ' : ''}{numDe(roza ? 'calle' : '', v, dec)}</>}{u && texto === undefined && v !== null && v !== undefined && <small>{u}</small>}</b></span>
/** Una cifra grande con su nombre debajo y, si hay, contra qué se compara. */
export const Grande = ({ v, dec = 1, u, t, aprox, texto, n, c, pie, van, children }: { van?: Van | null; v?: number | null; dec?: number; u?: string; t: string; aprox?: boolean; texto?: string; n?: NombreIcono; c?: string; pie?: ReactNode; children?: ReactNode }) => <div className="celda sc-g"><span className="fila sc-g-t">{n && <i className="sc-g-i" style={{ ['--c' as string]: c }}><Icono n={n} t={17} /></i>}<span className="etiqueta tinta2 corta">{t}</span></span><span className="cifra-m junto">{texto ?? <>{aprox && v !== null && v !== undefined && '≈'}<Cifra v={v} dec={(v ?? 0) >= 1000 ? 0 : dec} u={v === null || v === undefined ? undefined : u} van={van} /></>}</span>{pie && <span className="sc-g-p">{pie}</span>}{children}</div>
/** Cambio contra el periodo anterior. No es bueno ni malo: solo dice cuánto. */
export const Frente = ({ v, con, corto }: { v: number | null; con: string; corto?: boolean }) => (v === null ? null : <span className="sc-fr">{Math.abs(v) >= 0.005 && <Icono n={v >= 0 ? 'arriba' : 'abajo'} t={13} />}<b>{num(Math.abs(v) * 100, 0)} %</b>{!corto && <span className="corta">{con}</span>}</span>)
