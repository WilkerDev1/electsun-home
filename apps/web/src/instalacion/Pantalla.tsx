import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usarQuieto } from '../contexto'
import { cuentaDe } from '../datos/app.ts'
import type { Item } from '../datos/flota.ts'
import { deInversor } from '../datos/sistemas.ts'
import { Tiempo } from '../diagrama/Tiempo'
import { Icono, type NombreIcono } from '../iconos'
import { Inspector } from '../pantallas/sistema/Inspector'
import { Ruta } from '../pantallas/sistema/Partes'
import type { useFicha } from '../pantallas/sistema/Sistema'
import { BotonIcono, Grupo } from '../ui/base'
import { useBarra } from '../nativo/barras.ts'
import { useBordes } from '../nativo/bordes.ts'
import { useAtras } from '../ui/atras'
import { Hoja } from '../ui/Hoja'
import { Capa } from '../ui/Navegacion'
import { Dibujo, type Mando } from './Dibujo'
import type { Marca } from './Montaje'
import { FichaPieza, type Acciones } from './FichaPieza'
import type { Clase, Id } from './motor.ts'
import { monta } from './montaje.ts'
import { FILAS, ordena, type Forma } from './orden.ts'
import { cambia, EDITA, mete, seEdita, type Perfil } from '../datos/instalacion.ts'
import { esHueco, incompleto, TALLER } from '../datos/taller.ts'
import type { Lente } from './pintura.ts'
import { NOMBRE_CLASE, Simbolo } from './simbolos'
import { enDibujo, enFicha, esString, useInstalacion, type Datos } from './useInstalacion'

export const LENTES: [Lente, string][] = [['kw', 'kW'], ['v', 'V'], ['a', 'A'], ['c', '°C']]
type Ficha = ReturnType<typeof useFicha>
/** El paso que se está mirando, puesto en su pieza. Los demás están en la lista. */
const pasoDe = (f: Ficha, D: Datos) => { const p = f.caso?.pasos.find((q) => q.n === f.paso), en = p && enDibujo(D.inst, D.e, p.en); return p && en ? { en, rot: String(p.rot), peligro: p.peligro } : null }
/** Todos los pasos, cada uno en su pieza o en su cable, para el montaje. */
export const marcasDe = (f: Ficha, D: Datos): Marca[] | undefined => f.caso?.pasos.flatMap(({ n, rot, tipo, peligro, en, k, j }): Marca[] => {
  const pieza = en.endsWith('!'), viejo = en.replace('!', ''), g = enDibujo(D.inst, D.e, viejo); if (!g) return []
  // «batería», «casa» o «calle» sin más son su cable: el que llega al inversor. Lo que entra a él se cuenta desde la otra punta.
  const de = { casa: 'inversor', salida: 'inversor' }[viejo], clase = D.e.grupos.find((q) => q.id === g)?.clase, h = pieza || k === undefined || /^s\d/.test(viejo) ? undefined : D.e.hilos.find((q) => q.id === g) ?? (de ? D.e.hilos.find((q) => q.de === de) : clase === 'medidor' || clase === 'calle' ? undefined : D.e.hilos.find((q) => (q.de === g && q.a === 'inversor') || (q.a === g && q.de === 'inversor')))
  return [{ n, rot: String(rot), tipo, peligro, en: h?.id ?? g, pieza, k: h && ['calle', 'generador'].includes(viejo) && h.a === 'inversor' ? 1 - k! : k, j, on: f.paso === n }]
})
/** El dibujo en la página: se mira entero y al tocarlo se abre. */
export function MiniInstalacion({ x, f, forma, quieto }: { x: Item; f: Ficha; forma: Forma; quieto: boolean }) {
  const [D] = useInstalacion(x, 'kw', forma), real = forma === 'montaje', o = useMemo(() => (real ? monta(D.inst, D.disp, D.geos, 1, D.e) : ordena(D.inst, forma, D.disp, D.e)), [D.inst, forma, D.disp, D.e, D.geos]), marcas = useMemo(() => (real ? marcasDe(f, D) : undefined), [f.caso, D.inst, D.e, real]) // eslint-disable-line
  return <div className="dj-mini" style={{ aspectRatio: `${o.w + 20} / ${o.h + 16}` }}><Dibujo inst={D.inst} forma={forma} disp={D.disp} pintura={D.pintura} foto={D.foto} modo="real" nombre={x.nombre} sel={null} elegir={() => {}} margen={{ t: 12, r: 10, b: 12, l: 10 }} mini quieto={quieto} geos={D.geos} marcas={marcas} mira={pasoDe(f, D)} /></div>
}
const SOBRE_CABLE: Clase[] = ['breaker', 'seccionador', 'fusible', 'pinza', 'tablero', 'transformador']
/** Lo que se puede añadir: lo que cambia cómo está conectada la casa y lo que va en medio de un cable. */
function Anadir({ D, cambiar, poner }: { D: Datos; cambiar: (p: Perfil, dice: string) => void; poner: (c: Clase) => void }) {
  const c = D.p.como, gen = c.generador ?? null, de: { n: Clase; t: string; on: boolean; hacer: () => void }[] = [
    ...(c.tipo === 'hibrido' ? [{ n: 'bypass' as Clase, t: 'Bypass', on: !!c.bypass, hacer: () => cambiar(cambia(D.p, { bypass: !c.bypass }), c.bypass ? 'Bypass fuera' : 'Bypass puesto') }] : []),
    ...(c.tipo !== 'inyeccion' ? [{ n: 'generador' as Clase, t: c.tipo === 'aislado' ? 'Generador' : 'Generador, en el inversor', on: gen === 'inversor', hacer: () => cambiar(cambia(D.p, { generador: gen === 'inversor' ? null : 'inversor' }), gen === 'inversor' ? 'Generador fuera' : 'Generador puesto') }] : []),
    ...(c.tipo !== 'aislado' ? [{ n: 'transferencia' as Clase, t: 'Generador, con transferencia', on: gen === 'transferencia', hacer: () => cambiar(cambia(D.p, { generador: gen === 'transferencia' ? null : 'transferencia' }), gen === 'transferencia' ? 'Generador fuera' : 'Generador puesto') }] : []),
    ...(c.tipo === 'hibrido' ? [{ n: 'tablero' as Clase, t: 'Solo un tablero de respaldo', on: c.casa === 'respaldo', hacer: () => cambiar(cambia(D.p, { casa: c.casa === 'respaldo' ? 'toda' : 'respaldo' }), c.casa === 'respaldo' ? 'Toda la casa por el inversor' : 'Solo un tablero de respaldo') }] : []),
  ]
  return <div className="hoja-m dj-ana"><h2 className="titular">Añadir</h2><div className="bloque">{de.map((q) => <button type="button" role="switch" aria-checked={q.on} key={q.t} className="celda" onClick={q.hacer}><Simbolo clase={q.n} t={30} /><b className="crece">{q.t}</b><i /></button>)}</div>
    <h3 className="etiqueta tinta2">En un cable</h3><div className="dj-ana-c">{SOBRE_CABLE.map((q) => <button type="button" key={q} onClick={() => poner(q)}><Simbolo clase={q} t={30} />{NOMBRE_CLASE[q]}</button>)}</div></div>
}
/** Lo que falta por anotar se cuenta en el botón que lo abre: el dibujo no se llena de trazos por eso. */
export const porAnotar = (D: Datos) => `Mover y añadir piezas${D.faltan.length ? `, ${D.faltan.length} por anotar` : ''}`
const Herramienta = ({ n, t, ...r }: { n: NombreIcono; t: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" {...r}><Icono n={n} t={24} /><span>{t}</span></button>
/**
 * Lo que comparten el teléfono y el escritorio: qué se lee, qué está elegido y todo lo del modo edición.
 * `sale`: lo que hace Atrás cuando no se edita nada.
 */
export function useMesa(x: Item, f: Ficha, real: Forma, nace = false, /** El plano se ordena aparte: ahí todo son tarjetas. */ plano: Forma = real, /** En el taller se ve también el sitio de lo que falta. */ taller = false) {
  const { papel, avisar, sistema: s, ir } = usarQuieto(), [lente, mirarCon] = useState<Lente>('kw'), [modo, ponerModo] = useState<'real' | 'plano'>('real'), [edita, ponEdita] = useState(nace), [anade, anadir] = useState(false), [pone, poner] = useState<Clase | null>(null), [ve, verFaltas] = useState(false)
  const forma = modo === 'plano' ? plano : real, { sel, elegir } = f, /** Con más de cuatro strings, cada inversor se abre: el dibujo pasa a ser el suyo. */ suyo = useMemo(() => { const L = deInversor(s); return L && L.length > FILAS && new Set(L).size > 1 ? L : null }, [s]), [den, entrar] = useState<number | null>(null), quiere = !suyo || edita || !sel ? null : /^i\d+$/.test(sel) ? +sel.slice(1) : /^s\d+$/.test(sel) ? suyo[+sel.slice(1)] ?? null : sel === 'inversor' ? null : den, [D, H] = useInstalacion(x, lente, forma, quiere, taller), puede = EDITA && papel !== 'cliente' && seEdita(D.p), id = useMemo(() => (sel ? (D.inst.piezas.some((p) => p.id === sel) || D.e.hilos.some((h) => h.id === sel) || D.e.grupos.some((g) => g.id === sel) ? sel : enDibujo(D.inst, D.e, sel)) : null), [sel, D.inst, D.e]), vieja = sel && /^[si]\d+$/.test(sel) ? sel : sel && !sel.includes('>') ? enFicha(id ?? sel, D.inst) ?? (/^(s\d+|i\d+|panel|inversor|link|poste|casa)$/.test(sel) ? sel : null) : null
  if (quiere !== den) entrar(quiere)
  /** Un paso hacia fuera: del string a su inversor, y de él a la planta. */
  const sube = () => elegir(quiere === null || sel === `i${quiere}` ? null : `i${quiere}`)
  useEffect(() => { ponEdita(nace); poner(null); anadir(false); verFaltas(false) }, [x.id]) // eslint-disable-line
  const termina = () => { ponEdita(false); poner(null); H.cerrar(); elegir(null) }, edita_ = () => { if (TALLER) return ir({ id: 'taller', de: x.id }); elegir(null); ponEdita(true) }, /** Editando, el propio dibujo lo enseña y Deshacer está a la vista: un aviso encima solo taparía. */ guardar = (p: Perfil, dice: string) => { H.guardar(p); if (!edita) avisar(dice, H.deshacer) }
  const toca = (q: Id | null) => {
    if (q && pone) { const h = D.e.hilos.find((z) => z.id === q), c = h?.cables.filter((z) => z.puerto !== 'datos' && z.de !== 'calle').at(-1); if (!c || esHueco(D.p, c.id)) return; guardar(mete(D.p, c.id, { clase: pone, nombre: NOMBRE_CLASE[pone], anotado: null })[0], `${NOMBRE_CLASE[pone]} puesto`); poner(null); return elegir(h!.id) }
    // Dentro de un inversor, tocar el fondo no saca de él: se sale por la ruta de arriba.
    if (!q) return elegir(quiere === null ? null : `i${quiere}`)
    if (quiere !== null && (q === 'inversor' || q === 'panel')) return elegir(`i${quiere}`)
    // Muchos strings juntos abren su lista. Pocos, el que no da o, si todos dan, el primero.
    if (q === 'panel') return elegir(D.inst.strings.length > FILAS && !edita ? 'panel' : D.aparte.caidos[0] ? enFicha(`string:${D.aparte.caidos[0]}`, D.inst)! : 's0')
    elegir(edita ? q : enFicha(q, D.inst) ?? q)
  }
  const A: Acciones = { quien: papel === 'admin' ? 'Oficina' : cuentaDe(papel).nombre, puede, editando: edita, abrir: (q) => elegir(q), guardar }
  const cuantas = papel === 'cliente' ? 0 : Object.values(D.pintura.t).filter((q) => q.falta).length + Object.values(D.pintura.h).filter((q) => q.falta).length
  return { forma, D, H, A, id, /** Le falta un equipo o cómo van sus paneles: se completa en el taller. */ incompleto: TALLER && puede && incompleto(D.p), /** En cuántos sitios falta algo por anotar. */ faltan: cuantas, /** Se marcan al pedirlo, y siempre al anotar. */ marca: cuantas > 0 && (ve || edita), verFaltas: () => verFaltas(!ve), vieja, toca, /** El inversor en el que se está, contando desde cero. */ dentro: quiere, sube, lente, mirarCon, modo, ponerModo, edita, editar: edita_, termina, pone, poner, puede,
    dice: pone ? `Toca el cable donde va: ${NOMBRE_CLASE[pone].toLowerCase()}` : 'Arrastra para mover', pide: !!pone, mano: edita && !pone ? { mover: H.mover, deshacer: H.deshacer, rehacer: H.rehacer } : undefined, mira: pasoDe(f, D),
    herramientas: <div className="dj-herr" role="toolbar" aria-label="Editar el dibujo"><Herramienta n="deshacer" t="Deshacer" disabled={!D.h.atras.length} onClick={H.deshacer} /><Herramienta n="rehacer" t="Rehacer" disabled={!D.h.delante.length} onClick={H.rehacer} /><Herramienta n="ordenar" t="Ordenar solo" disabled={!Object.keys(D.disp).length} onClick={H.ordenar} /><Herramienta n="mas" t="Añadir" onClick={() => anadir(true)} /></div>,
    /** Con la hoja de añadir abierta, Escape es suyo. */ anade, anadir: (lado: 'abajo' | 'der') => createPortal(<Capa abierta={anade} cerrar={() => anadir(false)} lado={lado} nombre="Añadir"><Anadir D={D} cambiar={guardar} poner={(c) => { anadir(false); poner(c) }} /></Capa>, document.body) }
}
/** Cuánto queda por anotar. Al tocarla se ve dónde. */
export const Faltan = ({ Q }: { Q: ReturnType<typeof useMesa> }) => Q.incompleto ? <button type="button" className="dj-faltan" onClick={Q.editar}>Completar</button> : <button type="button" className="dj-faltan" aria-pressed={Q.marca} onClick={Q.verFaltas}>{Q.faltan === 1 ? 'Falta' : 'Faltan'} {Q.faltan}<span> por anotar</span></button>
/** El dibujo a pantalla completa: se mira, se toca cada pieza y, en modo edición, se mueve y se completa. */
export function PantallaInstalacion({ x, f, cerrar, forma }: { x: Item; f: Ficha; cerrar: () => void; forma: Forma }) {
  const { papel } = usarQuieto(), Q = useMesa(x, f, forma, new URLSearchParams(location.search).get('editar') === '1', forma === 'montaje' ? 'ancha' : forma), { D, id, vieja, edita, pone, poner, termina, modo } = Q, [tapa, medirTapa] = useState(0), mando = useRef<Mando | null>(null), { sel, elegir } = f, alta = forma === 'alta', marcas = useMemo(() => marcasDe(f, D), [f.caso, f.paso, D.inst, D.e]) // eslint-disable-line
  const den = Q.dentro !== null, sube = den ? Q.sube : () => elegir(null)
  const caja = useRef<HTMLDivElement>(null), b = useBordes(); useBarra('tema', 2)
  useAtras(true, () => (pone ? poner(null) : edita ? termina() : cerrar()), { nodo: caja, que: 'todo', queda: edita }); useAtras(den, Q.sube)
  useEffect(() => { document.documentElement.style.overflow = 'hidden'; const t = (e: KeyboardEvent) => e.key === 'Escape' && !Q.anade && (sel ? sube() : pone ? poner(null) : edita ? termina() : cerrar()); addEventListener('keydown', t); return () => { document.documentElement.style.overflow = ''; removeEventListener('keydown', t) } }, [sel, edita, pone, Q.anade]) // eslint-disable-line
  // Lo que se tocó queda a la vista en el hueco que deja la hoja. En la tableta el dibujo entero cabe en ese hueco.
  useEffect(() => { if (!id) return; const t = setTimeout(() => (alta ? mando.current?.centra(esString(id) || (Q.dentro !== null && id === 'inversor') ? 'panel' : id) : mando.current?.encaja()), 60); return () => clearTimeout(t) }, [id, tapa, Q.dentro]) // eslint-disable-line
  useEffect(() => { if (!id) mando.current?.encaja() }, [!id]) // eslint-disable-line
  return <div ref={caja} className="dg-todo dj-todo" data-edita={edita} role="dialog" aria-modal="true" aria-label={`Diagrama de ${x.nombre}`}>
    <Dibujo key={`${Q.forma}${Q.dentro ?? ''}`} dentro={den} inst={D.inst} forma={Q.forma} geos={D.geos} lente={Q.lente} marcas={marcas} disp={D.disp} pintura={D.pintura} foto={D.foto} modo={modo} nombre={x.nombre} sel={id} elegir={Q.toca} margen={{ t: den || (!edita && (Q.faltan > 0 || Q.incompleto)) ? 126 + b.arriba : 78 + b.arriba, r: 8 + b.der, b: (sel && tapa) || (edita ? 104 : 100) + b.abajo, l: 8 + b.izq }} mando={(m) => { mando.current = m }} falta={Q.marca} mira={Q.mira} editar={Q.mano} pide={Q.pide} />
    <div className="dg-arriba">{edita ? <><b className="subtitulo dj-dice" role="status">{Q.dice}</b><button type="button" className="bt chico en-sol" onClick={() => (pone ? poner(null) : termina())}>{pone ? 'Cancelar' : 'Listo'}</button></>
      : <><BotonIcono n="cerrar" nombre="Cerrar el diagrama" onClick={cerrar} /><Grupo nombre="Qué leer" v={Q.lente} poner={Q.mirarCon} de={LENTES} /><BotonIcono n={modo === 'real' ? 'plano' : 'equipos'} nombre={modo === 'real' ? 'Ver el plano' : 'Ver los equipos'} onClick={() => Q.ponerModo(modo === 'real' ? 'plano' : 'real')} />{Q.puede && <BotonIcono n="mover" nombre={porAnotar(D)} onClick={Q.editar} data-n={D.faltan.length || undefined} />}</>}</div>
    <Ruta dentro={Q.dentro} sel={sel} elegir={elegir} clase="dg-ui en-todo" />
    {!edita && !sel && (Q.faltan > 0 || Q.incompleto) && <div className="dj-faltan-p"><Faltan Q={Q} /></div>}
    {edita && !sel && Q.herramientas}
    {(!edita || sel) && <Hoja abierta={!!sel} cerrar={sube} nombre="Ficha de la pieza" fija={{ cabeza: edita ? <span /> : <Tiempo compacto />, asoma: edita ? 0 : 92 + b.abajo, techo: 72 + b.arriba }} alMedir={(px) => medirTapa(px)}>{sel ? vieja && !edita ? <Inspector x={x} id={vieja} cerrar={sube} elegir={elegir} abrirAnalisis={(ids) => { f.elegirVe(ids); cerrar(); requestAnimationFrame(() => document.getElementById('sec-analisis')?.scrollIntoView({ block: 'start' })) }} /> : id ? <FichaPieza key={id} id={id} D={D} A={Q.A} cerrar={sube} /> : null : null}</Hoja>}
    {Q.anadir('abajo')}
  </div>
}
