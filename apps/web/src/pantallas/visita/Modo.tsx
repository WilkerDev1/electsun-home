import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { muelles } from '../../../tokens'
import { ConSistema } from '../../contexto'
import { encendida } from '../../datos/funciones.ts'
import { AL_PAUSAR, segunFalla } from '../../datos/app.ts'
import { conTension, diceCero, diceTension, esCero, esString, hayCorte, impide, marca, nombraVivos, pide, sitioDe, lista, mayus, type Donde, type SitioId } from '../../datos/corte.ts'
import { ENTRA } from '../../datos/ficha.ts'
import { diaFlota, estadoDe, sistemaDe } from '../../datos/flota.ts'
import type { DatosInforme } from '../../datos/informe.ts'
import { num, reloj } from '../../datos/modelo.ts'
import { stringsDe } from '../../datos/sistemas.ts'
import { alFinal, bloqueado, corteEn, faltaHueco, vacia, visible, type Cuenta, type Hueco, type Puesto, type PuestoId } from '../../datos/visita.ts'
import { Diagrama, type MarcaCorte } from '../../diagrama/Diagrama'
import { Icono, type NombreIcono } from '../../iconos'
import { cuidaPalma } from '../../lapiz'
import { useMuelle } from '../../movimiento'
import { useGuardado } from '../../panel/guardado'
import { BotonIcono } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'
import { abreProblema } from '../../ui/problema.tsx'
import { FotoEstudio, piezaDe, usePiezas } from '../estudio'
import { Informe } from '../informe/Informe'
import { usePleno } from '../sistema/SistemaMovil'
import { Camara, HOJA, Mano, Marcar } from './Camara'
import { Trazos } from './dibujos'
import { averiaNueva, Campos, FilaAveria, Frases, type Hoja, type Vis } from './Campos'
import { Cierre, Firma } from './Cierre'
import { Corte, CorteSinRevisar, Cuenta as Reloj } from './Corte'
import { Guardado } from './Guardado'
import { Averia, Cambio, Faltan, Problema, Propuesta } from './Hojas'
import { tantosPaneles } from '../../ui/van.ts'
import { Teclado } from './Teclado'

/** Primero la tableta: acostada, diagrama a un lado y trabajo al otro; de pie, uno encima del otro. El teléfono es la versión compacta. */
export type Forma = 'acostada' | 'parada' | 'telefono'
const mide = (): Forma => (innerWidth >= 900 && innerWidth > innerHeight * 1.100 ? 'acostada' : innerWidth >= 600 ? 'parada' : 'telefono')
export const useForma = () => useSyncExternalStore((f) => { addEventListener('resize', f); return () => removeEventListener('resize', f) }, mide)
const ICONO: Record<PuestoId, NombreIcono> = { llegada: 'casa', paneles: 'panel', strings: 'equipos', inversor: 'inversor', link: 'link', bateria: 'bateria', tablero: 'escudo', medidor: 'poste', corte: 'corte', cierre: 'documento' }

/** Cuánto falta en un equipo, de un vistazo y sin leer: el aro se llena, el número baja y al final queda un visto. */
export function Medalla({ c, on, id, t = 54 }: { c: Cuenta; on?: boolean; id: PuestoId; t?: number }) {
  const listo = !c.F.length && !c.candado, k = useMuelle(c.de ? c.hecho / c.de : 1, muelles.espacio.normal), f = Math.min(1, Math.max(0, k))
  return <span className={`vi-med-a ${listo ? 'listo' : ''} ${on ? 'on' : ''} ${c.ojo ? 'ojo' : ''}`} style={{ width: t, height: t }}><svg viewBox="0 0 54 54" aria-hidden><circle cx="27" cy="27" r="23.500" className="p" />{!listo && f > 0.01 && <circle cx="27" cy="27" r="23.500" className="a" strokeDasharray={`${f * 147.650} 200`} transform="rotate(-90 27 27)" />}</svg>{listo ? <Icono n="hecho" t={t * 0.500} /> : c.candado ? <Icono n="corte" t={t * 0.460} /> : c.hecho || id === 'corte' || id === 'cierre' ? (id === 'corte' && !c.hecho ? <Icono n="corte" t={t * 0.460} /> : id === 'cierre' && !c.hecho ? <Icono n="documento" t={t * 0.420} /> : <b>{c.F.length}</b>) : <b>{c.F.length}</b>}{c.ojo && <i><Icono n="alerta" t={13} /></i>}</span>
}
const faltan = (n: number) => (n > 1 ? `Faltan ${n}` : n ? 'Falta 1' : null)
const dice = (q: Puesto, c: Cuenta) => `${q.nombre}: ${!c.F.length ? 'listo' : c.candado ? 'hay que cortar' : `faltan ${c.F.length}`}${c.ojo ? ', con avería' : ''}`
/** En qué puesto cae lo que se toca en el diagrama. */
const puestoEn = (id: string): PuestoId | null => (/^s\d/.test(id) ? 'paneles' : /^bateria/.test(id) ? 'bateria' : ({ inversor: 'inversor', link: 'link', datos: 'link', tablero: 'tablero', medidor: 'medidor', poste: 'medidor', calle: 'medidor', casa: 'llegada' } as Record<string, PuestoId>)[id] ?? null)

function Mapa({ d, hacer, alta }: { d: Vis['d']; hacer: Vis['hacer']; alta: boolean }) {
  const s = useMemo(() => sistemaDe(d.item), [d.item]), n = stringsDe(s).length, hay = hayCorte(d.estadoCorte), aqui = d.puesto.id === 'corte', /* Sin revisar, ni el orden se enseña: los números serían una propuesta. */ k = d.aplazado ? undefined : d.corte?.plan, dia = useMemo(() => { const q = diaFlota(d.item, d.ahora); if (!hay) return q; const cero = (v: (number | null)[]) => v.map(() => 0); return { ...q, pv: cero(q.pv), casa: cero(q.casa), bateria: cero(q.bateria), calle: cero(q.calle) } }, [d.item, d.ahora, hay])
  // En el corte, el diagrama dice dónde está cada breaker y en qué orden; después, qué está abierto y qué midió cero.
  const marcas = useMemo((): MarcaCorte[] => {
    if (!k || !aqui || d.estadoCorte === 'encendido') return []
    const uno = (en: Donde, v: number | null, u: string, ab: boolean, i: number, nombre: string): MarcaCorte => ({ en, nombre, rot: !ab ? String(i + 1) : v === null ? '' : `${num(v, v % 1 ? 1 : 0)} ${u}`, estado: !ab ? 'puesto' : v === null ? 'abierto' : esCero(v, en) ? 'cero' : 'vivo' })
    return [...k.abre.map((a, i) => { const s = a.id as SitioId; return uno(s, k.sitios.includes(s) ? marca(d.t, s) : null, 'V', d.t.abierto[s] !== undefined && d.t.cerrado[s] === undefined, i, a.nombre) }), ...k.strings.flatMap((n) => { const s = `s${n}` as const, v = marca(d.t, s); return v === null ? [] : [uno(s, v, 'A', true, 0, `String ${n + 1}`)] })]
  }, [k, aqui, d.t, d.estadoCorte])
  const DONDE: Partial<Record<PuestoId, { en: string; k?: number; j?: number }>> = { paneles: { en: 'paneles', k: 0.500, j: 0.500 }, strings: { en: `s${Math.floor((n - 1) / 2)}`, k: ENTRA }, inversor: { en: 'inversor!', k: 0.5, j: 0.660 }, bateria: { en: 'bateria!', k: 0.5, j: 0.300 }, link: { en: 'link', k: 0.5, j: 0.420 }, tablero: { en: 'tablero', k: 0.5, j: 0.420 }, medidor: { en: 'medidor', k: 0.5, j: 0.420 }, llegada: { en: 'casa!', k: 0.500, j: 0.480 } }
  const chapas = aqui && k ? [] : d.L.flatMap((q) => { const p = DONDE[q.id]; return p ? [{ id: q.id, ...p, ve: <button type="button" className="vi-chapa" aria-label={dice(q, d.cuentas[q.id]!)} aria-pressed={d.puesto.id === q.id} onClick={(e) => { e.stopPropagation(); hacer.paso(q.id) }}><Medalla id={q.id} c={d.cuentas[q.id]!} on={d.puesto.id === q.id} /></button> }] : [] })
  return <ConSistema sistema={s} dia={dia} estado={estadoDe(d.item)}><div className="vi-mapa" data-cortado={hay}><Diagrama fijo corte={marcas.length || hay ? { vivos: hay ? d.vivos : null, marcas } : undefined} alta={alta} margen={alta ? { t: 18, r: 10, b: 14, l: 10 } : { t: 12, r: 16, b: 12, l: 16 }} sel={null} elegir={(id) => { const p = id && puestoEn(id); if (p && d.L.some((q) => q.id === p)) hacer.paso(p) }} lente="kw" modo="real" chapas={chapas} /></div></ConSistema>
}
/** Cada celda es un equipo, tan ancha como lo que pide. Se llenan de sol. */
function Avance({ d, abre }: Pick<Vis, 'd' | 'abre'>) {
  const n = d.faltan.length
  return <button type="button" className="vi-avance" onClick={() => abre({ q: 'faltan' })} aria-label={n === 1 ? 'Falta una cosa. Ver cuál' : n ? `Faltan ${n} cosas. Ver cuáles` : 'No falta nada'}><span className="vi-celdas" aria-hidden>{d.L.map((q) => { const c = d.cuentas[q.id]!; return <i key={q.id} className={`${d.puesto.id === q.id ? 'on' : ''} ${c.ojo ? 'ojo' : ''}`} style={{ flexGrow: Math.max(2, c.de), ['--v' as string]: c.F.length ? (c.de ? c.hecho / c.de : 0) : 1 }} /> })}</span><b>{faltan(n) ?? 'Listo'}</b></button>
}
function Cabeza({ d }: { d: Vis['d'] }) {
  const q = d.puesto, c = d.cuentas[q.id]!, e = d.equipos.find((z) => z.id === (q.id === 'strings' ? 'paneles' : q.id)); usePiezas()
  const foto = q.id === 'tablero' ? <FotoEstudio id="tablero" alto={74} /> : e && q.id !== 'strings' ? <FotoEstudio id={piezaDe(e, d.item.tipo) ?? e.id} alto={q.id === 'link' ? 48 : 74} luz={q.id === 'link' ? 'bien' : undefined} pantalla={q.id === 'inversor'} /> : null
  return <header className="vi-p-c">{foto && <span className="vi-p-f">{foto}</span>}<span className="crece"><h1>{q.nombre}</h1><p className="tinta2">{q.id === 'llegada' ? [d.item.nombre, d.item.sector].filter(Boolean).join(', ') : q.id === 'corte' ? (d.aplazado ? 'Hoy no se corta' : 'Abrir, esperar y medir antes de tocar') : q.id === 'cierre' ? 'Lo último antes de irte' : q.id === 'strings' ? (() => { const S = stringsDe(sistemaDe(d.item)); return `${S.length} strings${new Set(S).size === 1 ? ` de ${tantosPaneles(S[0]!)}` : ''}` })() : e ? `${e.cantidad > 1 ? `${e.cantidad} × ` : ''}${e.marca} ${e.modelo}` : q.id === 'tablero' ? 'Tablero, tierra y respaldo' : ''}</p></span><Medalla id={q.id} c={c} t={60} /></header>
}
/** Lo que hay que hacer en el equipo elegido: primero con todo andando; aparte, lo que se mide con tensión; lo de tocar bornes, cada cosa cerrada hasta que su sitio da cero; y al final, el después. */
function Trabajo({ o, midiendo }: { o: Vis; midiendo: string | null }) {
  const { d, hacer, abre } = o, q = d.puesto, k = d.corte?.plan, K = q.K.filter((h) => visible(h, d.t.r)), cerrada = (h: Hueco) => bloqueado(h.campo, d.P, d.t), abre1 = K.filter((h) => !cerrada(h)), sep = abre1.filter((h) => pide(h.campo.id, k!).some(esString)), llave = abre1.filter((h) => !sep.includes(h)), ya = K.filter((h) => cerrada(h) && !vacia(d.t.r[h.clave])), no = K.filter((h) => cerrada(h) && vacia(d.t.r[h.clave])), ceros = (H: Hueco[]) => diceCero([...new Set(H.flatMap((h) => pide(h.campo.id, k!)))], k!), z = { ...o, midiendo }, suelta = d.t.hallazgos.filter((h) => h.campo?.startsWith(`+${q.id}:`)), cambios = d.t.cambios.filter((c) => c.eq === q.id), [nota, abreNota] = useState(false), ini = q.H.filter((h) => !alFinal(h)), fin = q.H.filter(alFinal)
  if (q.id === 'corte' && d.aplazado) return <CorteSinRevisar L={d.aplazado} ir={(p) => hacer.paso(p)} />
  if (q.id === 'corte') return <Corte {...o} L={d.L} />
  if (q.id === 'cierre') return <Cierre {...o} />
  const S = d.sabe[q.id], mano = d.t.manos?.[q.id], aMano = () => abre({ q: 'mano', puesto: q.id, nombre: q.nombre })
  return <>
    {S?.frase?.map((f) => <blockquote key={f.de} className="vi-frase"><p>{f.t}</p><footer>{f.de}</footer></blockquote>)}{!!S?.datos?.length && <dl className="vi-sabe">{S.datos.map(([n, v]) => <div key={n}><dt>{n}</dt><dd>{v}</dd></div>)}</dl>}
    {d.lee !== 'sin-link' && q.H.some((h) => h.campo.metrica) && <button type="button" className="celda vi-ir suelta vi-lee" disabled={d.lee !== 'si' || d.leyendo} onClick={() => hacer.leer(d.estadoCorte === 'encendido')}><Icono n="link" t={26} /><span className="crece"><b>{d.leyendo ? 'Leyendo el inversor' : d.t.lecturas.length ? 'Leído del inversor' : 'Leer del inversor'}</b><small>{d.lee === 'sin-senal' ? `${segunFalla('Sin señal')}: escríbelo de la pantalla` : d.t.lecturas.length ? `${reloj(d.t.lecturas.at(-1)!.h)}. Toca para volver a leer` : 'Pone solas las medidas que da el Link'}</small></span></button>}
    <Campos key={`${q.id}a`} H={ini} {...z} />
    {q.V.length > 0 && <><h2 className="vi-sec con-tension"><Icono n="peligro" t={26} /><span>Se mide con tensión<small>{d.t.abierto.dc !== undefined && d.t.cerrado.dc === undefined ? 'Seccionador DC abierto' : 'Con el seccionador DC abierto'}</small></span></h2><Campos key={`${q.id}v`} H={q.V} {...z} /></>}
    {llave.length > 0 && <><h2 className="vi-sec"><Icono n="hecho" t={24} style={{ color: 'var(--bien)' }} />{ceros(llave)}</h2><Campos key={`${q.id}k`} H={llave} {...z} /></>}
    {sep.length > 0 && <><h2 className="vi-sec con-tension"><Icono n="peligro" t={26} /><span>{ceros(sep)}<small>{d.vivos.some((v) => v.de === 'paneles') ? `El cable sigue con tensión, ≈ ${num(Math.max(...d.vivos.filter((v) => v.de === 'paneles').map((v) => v.v ?? 0)), 0)} V` : 'Con luz, el cable vuelve a tener tensión'}</small></span></h2><Campos key={`${q.id}s`} H={sep} {...z} /></>}
    {ya.length > 0 && <Campos key={`${q.id}y`} H={ya} {...z} />}
    {d.aplazado?.filter((a) => a.puesto === q.id).map((a) => <section key={a.puesto} className="vi-candado otro"><Icono n="corte" t={30} /><span className="crece"><b>Para otra visita</b><small>{a.que.join(', ')}</small></span></section>)}
    {no.length > 0 && k && <Candado d={d} H={no} ir={() => hacer.paso('corte')} />}
    {fin.length > 0 && <Campos key={`${q.id}f`} H={fin} {...z} />}
    {(suelta.length > 0 || cambios.length > 0) && <section className="bloque">{suelta.map((h) => <div className="celda mala" key={h.id}><FilaAveria z={h} abre={abre} /></div>)}{cambios.map((c) => <div className="celda vi-ir" key={c.id}><Icono n="equipos" t={26} /><span className="crece"><b>Cambiado: {c.entra}</b><small>Serie {c.serie}</small></span><BotonIcono n="cerrar" nombre="Quitar el cambio" claro onClick={() => hacer.quitaCambio(c.id)} /></div>)}</section>}
    {(nota || d.t.notas[q.id] || mano) && <div className="celda suelta vi-nota"><div className="fila entre"><h2 className="vi-p">Nota</h2>{!mano && <button type="button" className="bt tono chico" onClick={aMano}><Icono n="personalizar" t={20} />A mano</button>}</div>{(nota || d.t.notas[q.id]) && <Frases L={[]} v={d.t.notas[q.id] ?? ''} poner={(v) => hacer.nota(q.id, v)} nombre="Lo que quieras recordar" />}{mano && <button type="button" className="vi-mano" aria-label="Seguir escribiendo a mano" onClick={aMano}><Trazos L={mano} {...HOJA} nombre="Nota escrita a mano" /></button>}</div>}
    <div className="vi-otros"><button type="button" onClick={() => abre({ q: 'camara', campo: `+${q.id}` })}><Icono n="foto" t={26} />Foto</button>{d.equipos.some((e) => e.id === q.id) && <button type="button" onClick={() => abre({ q: 'cambio', eq: q.id })}><Icono n="equipos" t={26} />Cambiarlo</button>}{!d.t.notas[q.id] && !nota && !mano && <button type="button" onClick={() => abreNota(true)}><Icono n="personalizar" t={26} />Nota</button>}</div>
  </>
}

/** Lo que todavía no se puede tocar, y qué le falta. */
function Candado({ d, H, ir }: { d: Vis['d']; H: Hueco[]; ir: () => void }) {
  const k = d.corte!.plan!, e = d.estadoCorte, F = [...new Set(H.flatMap((h) => impide(h.campo.id, k, d.t)))], mal = conTension(k, d.t)[0]
  const [t, b] = e === 'puesto' ? ['Primero, el corte', 'Cortar'] : e === 'abriendo' ? ['Falta abrir', 'Seguir'] : e === 'espera' ? ['Falta la espera', 'Ver'] : e === 'vivo' && mal ? [diceTension(mal, k), 'Medir'] : e === 'mide' ? [d.t.otraVez ? 'Se mide otra vez antes de tocar' : `Falta medir en ${F.length > 2 ? `${F.length} sitios` : lista(F.map((s) => (esString(s) ? `el string ${+s.slice(1) + 1}` : sitioDe(s, k.tipo).en)))}`, 'Medir'] : ['Para tocarlo hay que volver a cortar', 'Ver']
  return <section className={`vi-candado ${e === 'vivo' ? 'vivo' : ''}`}><Icono n={e === 'vivo' ? 'peligro' : 'corte'} t={30} style={e === 'vivo' ? { ['--rayo' as string]: 'var(--fallaViva)' } : undefined} /><span className="crece">{H.map((h) => <i key={h.clave} data-clave={h.clave} />)}<b>{t}</b><small>{mayus([...new Set(H.map((h) => h.campo.etiqueta.toLowerCase()))].join(', '))}</small></span><button type="button" className="bt" onClick={ir}>{b}</button></section>
}
/** Lo que pasa con el corte, en una línea y sin decir más de lo que se midió. */
function dicho(d: Vis['d'], forma: Forma): { t: ReactNode; s?: ReactNode; b: string } | null {
  const k = d.corte?.plan, e = d.estadoCorte; if (!k || !hayCorte(e)) return null
  const n = k.abre.filter((a) => d.t.abierto[a.id] !== undefined).length, c = Object.keys(d.t.cerrado).length, mal = conTension(k, d.t)[0]
  return e === 'abriendo' ? { t: `${n} de ${k.abre.length} abiertos`, b: 'Seguir' } : e === 'espera' ? { t: d.t.esperaMin === undefined && k.espera?.min === null ? 'Falta ver cuánto se espera' : <>Espera <Reloj k={k} t={d.t} /></>, b: 'Ver' } : e === 'vivo' && mal ? { t: diceTension(mal, k), b: 'Medir' } : e === 'mide' ? { t: d.t.otraVez ? 'Se mide otra vez antes de tocar' : 'Falta medir antes de tocar', b: 'Medir' } : e === 'encendiendo' ? { t: `Encendiendo, ${c} de ${k.abre.length}`, b: 'Seguir' }
    : { t: diceCero([...k.sitios, ...k.strings.map((q) => `s${q}` as const)], k), s: forma === 'telefono' ? `Vivo: ${nombraVivos(d.vivos)}` : 'Lo rojo sigue con tensión', b: 'Encender' }
}

export function Modo({ d, hacer, informe, pausa, llamar, ficha, avisa }: { d: Vis['d']; hacer: Vis['hacer']; informe: DatosInforme; pausa: () => void; llamar: () => void; ficha: () => void; avisa: (t: string) => void }) {
  const forma = useForma(), [hoja, abre] = useState<Hoja | null>(null), [zurdo, ponerZurdo] = useGuardado<boolean>('zurdo'), [pleno, ponerPleno] = usePleno(), cuerpo = useRef<HTMLDivElement>(null), q = d.puesto, c = d.cuentas[q.id]!, clave = hoja?.q === 'teclado' ? hoja.clave : null, cerrar = () => abre(null), cortado = d.estadoCorte === 'cortado', vivo = d.estadoCorte === 'vivo', hay = hayCorte(d.estadoCorte), cinta = dicho(d, forma)
  const o: Vis = { d, hacer, abre }, cerrada = (h: Hueco) => bloqueado(h.campo, d.P, d.t), todos = [...q.H, ...q.V, ...q.K.filter((h) => !cerrada(h))].filter((h) => visible(h, d.t.r)), medidas = todos.filter((h) => h.campo.tipo === 'numero' || h.campo.tipo === 'medicion_inversor'), conCandado = cortado && d.L.some((p) => p.K.some((h) => faltaHueco(h, d.t).length)), aqui = q.id === 'corte' && conCandado ? [] : c.F.filter((f) => q.id === 'cierre' || q.id === 'corte' || !q.K.some((h) => h.clave === f.clave.split(':')[0] && cerrada(h) && vacia(d.t.r[h.clave]))), cierra = d.faltan.length === 0
  useEffect(cuidaPalma, [])
  useEffect(() => { hacer.aqui(true); return () => hacer.aqui(false) }, [d.id]) // eslint-disable-line
  useEffect(() => { cuerpo.current?.scrollTo({ top: 0 }); if (clave) abre(null) }, [q.id]) // eslint-disable-line
  useEffect(() => { hacer.entra(forma === 'telefono' ? 'teléfono' : matchMedia('(pointer: coarse)').matches || innerWidth < 1300 ? 'tableta' : 'computadora') }, [forma]) // eslint-disable-line
  const tiraRef = useRef<HTMLElement>(null); useEffect(() => { const n = tiraRef.current, a = n?.querySelector<HTMLElement>('[aria-current]'); if (n && a) n.scrollTo({ left: a.offsetLeft - (n.clientWidth - a.offsetWidth) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, [q.id, forma])
  /** Lleva al sitio exacto de lo que falta y lo hace latir una vez. */
  const lleva = (k: string) => { const n = (k === 'enciende' ? cuerpo.current?.querySelector<HTMLElement>('.vi-br.toca-ya') : null) ?? cuerpo.current?.querySelector<HTMLElement>(`[data-clave="${k}"]`) ?? cuerpo.current?.querySelector<HTMLElement>(`[data-clave="${k.split(':')[0]}"]`) ?? cuerpo.current?.querySelector<HTMLElement>(`[data-clave^="${k.split('#')[0]!.split(':')[0]}"]`); if (!n) return; n.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); cuerpo.current?.querySelectorAll('.llama').forEach((e) => e.classList.remove('llama')); void n.offsetWidth; n.classList.add('llama'); setTimeout(() => n.classList.remove('llama'), 1600); (n.matches('button') ? n : n.querySelector<HTMLElement>('button, input'))?.focus({ preventScroll: true }) }
  const ve = (p: PuestoId, k: string) => { cerrar(); hacer.paso(p); setTimeout(() => lleva(k), 120) }
  useEffect(() => { if (clave) setTimeout(() => cuerpo.current?.querySelector(`[data-clave="${clave}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60) }, [clave])
  // Las fotos de antes no llevan a las de después: esas van al terminar.
  const campo = hoja?.q === 'camara' ? hoja.campo : '', F = d.L.flatMap((p) => [...p.H, ...p.V, ...p.K]), hf = F.find((h) => h.clave === campo), junto = (h: Hueco) => /^despues/.test(h.campo.id) === /^despues/.test(hf?.campo.id ?? ''), cola = hf?.campo.tipo === 'foto' ? todos.filter((h) => h.campo.tipo === 'foto' && junto(h)).map((h) => h.clave) : [campo]
  const nombres = Object.fromEntries([...F.map((h) => [h.clave, h.campo.tipo === 'foto' ? `${h.etiqueta}${/^antes/.test(h.campo.id) ? ', antes' : /^despues/.test(h.campo.id) ? ', después' : ''}` : h.etiqueta]), [campo, hf ? undefined : campo.includes(':') ? 'Avería' : q.nombre]].filter((z): z is [string, string] => !!z[1])), dentro = hoja && ['averia', 'cambio', 'propuesta', 'faltan', 'problema', 'mas', 'plano'].includes(hoja.q) ? hoja : null
  const guantes = q.id === 'corte' && d.estadoCorte === 'puesto' && !d.t.apagado && !d.t.seguro.includes('guantes'), boton: ReactNode = aqui.length ? <button type="button" className="bt vi-principal falta" onClick={() => lleva(guantes ? 'seguro' : aqui[0]!.clave)}><span><small>{aqui.length === 1 ? 'Falta una' : `Faltan ${aqui.length}`}</small>{guantes ? 'Ponerte los guantes' : aqui[0]!.texto}</span><Icono n="abajo" t={26} /></button> : cierra ? <button type="button" className="bt en-sol vi-principal" onClick={hacer.envia}><Icono n="hecho" t={26} />Enviar la visita</button> : d.sigueP ? <button type="button" className="bt en-sol vi-principal" onClick={() => hacer.paso(d.sigueP!.id)}><span><small>Sigue</small>{d.sigueP.nombre}</span><Icono n="derecha" t={26} /></button> : <button type="button" className="bt en-sol vi-principal" onClick={() => abre({ q: 'faltan' })}>Ver qué falta</button>
  const tira = <nav ref={tiraRef} className="vi-tira" aria-label="Equipos">{d.L.map((p) => <button type="button" key={p.id} aria-current={p.id === q.id ? 'step' : undefined} aria-label={dice(p, d.cuentas[p.id]!)} onClick={() => hacer.paso(p.id)}><Medalla id={p.id} c={d.cuentas[p.id]!} on={p.id === q.id} t={50} /><small>{p.nombre.replace('Electsun ', '').replace('Protecciones', 'Tablero')}</small></button>)}</nav>
  const grande = (id: PuestoId, n: string) => { const p = d.L.find((z) => z.id === id); return p && <button type="button" className={`vi-g ${id}`} aria-pressed={q.id === id} onClick={() => hacer.paso(id)}><Medalla id={id} c={d.cuentas[id]!} on={q.id === id} t={48} /><span><b>{n}</b><small>{id === 'corte' ? d.aplazado ? 'Sin revisar' : (d.estadoCorte === 'encendido' ? 'Otra vez encendido' : cinta ? cinta.t : `${dentroDe(d)} por tocar`) : faltan(d.faltan.length) ?? 'Listo para enviar'}</small></span></button> }
  const muestra = q.id === 'cierre' ? <div className="vi-previa"><Informe d={informe} /></div> : <Mapa d={d} hacer={hacer} alta={forma !== 'parada'} />
  return <div className="vi-modo" data-forma={forma} data-zurdo={!!zurdo} data-corte={vivo ? 'vivo' : cinta && (cortado || q.id !== 'corte') ? 'si' : undefined} data-tecla={!!clave}>
    <header className="vi-cab"><BotonIcono n="pausa" nombre="Dejar en pausa" onClick={pausa} /><span className="vi-tit"><b>{d.item.nombre}</b>{forma === 'telefono' ? <button type="button" onClick={() => abre({ q: 'faltan' })}>{faltan(d.faltan.length) ?? 'Listo para enviar'}</button> : <small>{d.tipo === 'Preventiva' ? 'Mantenimiento' : d.tipo}</small>}</span>{forma !== 'telefono' && <Avance d={d} abre={abre} />}<Guardado siempre ir={(p) => hacer.paso(p as PuestoId)} /><BotonIcono n="puntos" nombre="Más" onClick={() => abre({ q: 'mas' })} /></header>
    {cinta && (cortado || vivo || q.id !== 'corte') && <div className={`vi-cinta ${vivo ? 'vivo' : ''}`} role="status"><Icono n={vivo ? 'peligro' : 'corte'} t={24} style={vivo ? { ['--rayo' as string]: 'var(--fallaViva)' } : undefined} /><b className="crece">{cinta.t}{cinta.s && <small>{cinta.s}</small>}</b>{q.id !== 'corte' && <button type="button" onClick={() => hacer.paso('corte')}>{cinta.b}</button>}</div>}
    {forma === 'telefono' && tira}
    {forma !== 'telefono' && <div className="vi-izq">{muestra}<div className="vi-gs">{grande('corte', 'Corte')}{grande('cierre', 'Cierre')}</div></div>}
    <main className="vi-der" aria-label={q.nombre}><div ref={cuerpo} className="vi-cuerpo" key={q.id}><Cabeza d={d} /><Trabajo o={o} midiendo={clave} /></div>
      {clave && medidas.some((h) => h.clave === clave) ? <Teclado {...o} H={medidas} clave={clave} ir={(k) => abre({ q: 'teclado', clave: k })} cerrar={cerrar} /> : <footer className="vi-pie">{forma === 'telefono' && <BotonIcono n="plano" nombre="Ver el diagrama" className="vi-lado-i" onClick={() => abre({ q: 'plano' })} />}<button type="button" className="bt tono vi-lado" aria-label="Avería" onClick={() => abre({ q: 'averia', h: averiaNueva(), nueva: true })}><Icono n="alerta" t={26} /><span>Avería</span></button>{boton}</footer>}</main>
    <Capa abierta={!!dentro} cerrar={cerrar} entera lado={forma === 'telefono' ? 'abajo' : zurdo ? 'izq' : 'der'} nombre={dentro ? { averia: 'Avería', cambio: 'Cambiar equipo', propuesta: encendida('cotizaciones') ? 'Para cotizar' : 'Recomendar', faltan: 'Lo que falta', problema: 'Tengo un problema', mas: 'Más', plano: 'Diagrama' }[dentro.q as 'averia'] : ''} clase={`vi-capa ${dentro?.q === 'plano' ? 'plano' : ''}`}>
      {dentro?.q === 'averia' && <Averia {...o} h={dentro.h} nueva={dentro.nueva} puesto={q.id} cerrar={cerrar} />}{dentro?.q === 'cambio' && <Cambio {...o} eq={dentro.eq} cerrar={cerrar} />}{dentro?.q === 'propuesta' && <Propuesta {...o} cerrar={cerrar} />}{dentro?.q === 'faltan' && <Faltan d={d} ve={ve} />}{dentro?.q === 'problema' && <Problema {...o} caso={dentro.caso} cerrar={cerrar} llamar={llamar} sale={pausa} />}
      {dentro?.q === 'plano' && <div className="vi-plano-m"><Mapa d={d} hacer={{ ...hacer, paso: (p) => { hacer.paso(p); cerrar() } }} alta /></div>}
      {dentro?.q === 'mas' && <div className="vi-hoja"><div className="mas-m"><button type="button" onClick={() => abre({ q: 'problema' })}><Icono n="alerta" /><span className="crece">Tengo un problema</span></button><button type="button" onClick={() => abre({ q: 'propuesta' })}><Icono n="factura" /><span className="crece">{encendida('cotizaciones') ? 'Proponer algo para cotizar' : 'Recomendar algo'}</span></button><button type="button" onClick={() => { cerrar(); abreProblema() }}><Icono n="chat" /><span className="crece">Reportar problema</span></button><button type="button" onClick={() => { cerrar(); llamar() }}><Icono n="telefono" /><span className="crece">Llamar a {d.item.cliente}</span></button><button type="button" onClick={ficha}><Icono n="casa" /><span className="crece">Ficha del sistema</span></button><button type="button" role="switch" aria-checked={pleno} onClick={() => ponerPleno(!pleno)}><Icono n="sol" /><span className="crece">Pleno sol</span><i /></button>{forma === 'acostada' && <button type="button" role="switch" aria-checked={!!zurdo} onClick={() => ponerZurdo(!zurdo)}><Icono n="recoger" /><span className="crece">Trabajo a la izquierda</span><i /></button>}<button type="button" onClick={() => { pausa(); avisa(AL_PAUSAR) }}><Icono n="pausa" /><span className="crece">Dejar en pausa</span></button></div></div>}</Capa>
    {hoja?.q === 'camara' && <Camara {...o} campo={campo} cola={cola} nombres={nombres} ir={(k) => abre({ q: 'camara', campo: k })} cerrar={cerrar} marcar={(id) => abre({ q: 'marcar', foto: id })} />}
    {hoja?.q === 'marcar' && <Marcar {...o} id={hoja.foto} cerrar={cerrar} />}
    {hoja?.q === 'mano' && <Mano {...o} puesto={hoja.puesto} nombre={hoja.nombre} cerrar={cerrar} />}
    {hoja?.q === 'firma' && <Firma {...o} informe={informe} cerrar={cerrar} />}
  </div>
}
const dentroDe = (d: Vis['d']) => { const n = d.L.reduce((a, q) => a + new Set(q.K.filter((h) => h.campo.obligatorio && faltaHueco(h, d.t).length).map((h) => h.campo.id)).size, 0); return n === 1 ? '1 cosa' : `${n} cosas` }
export { corteEn, ICONO as ICONO_PUESTO }
