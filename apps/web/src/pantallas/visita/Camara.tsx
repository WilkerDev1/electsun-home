import { CASO } from '../../datos/casos.ts'
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { CAMARA, useCamara, useEscaner } from '../../datos/camara.ts'
import { num, reloj } from '../../datos/modelo.ts'
import type { FotoV } from '../../datos/visita.ts'
import { Icono } from '../../iconos'
import { claseDe, conBoton, dDe, FOTO, suave, tinta, tocado, type Toque, type Trazo } from '../../lapiz'
import { BotonIcono } from '../../ui/base'
import { FilaCamara } from '../../ui/FilaCamara.tsx'
import { useBarra } from '../../nativo/barras.ts'
import { useAtras } from '../../ui/atras.ts'
import type { Vis } from './Campos'
import type { DatosVisita } from './datos.ts'
import { Marco } from './dibujos'

/** Una foto con lo que se le marcó encima. */
export const Foto = ({ f, d, alto, crece }: { f: FotoV; d: Pick<DatosVisita, 'item' | 'equipos' | 'ahora'>; alto?: number; crece?: boolean }) => <Marco crece={crece} campo={f.campo} x={d.item} equipos={d.equipos} n={f.n} alto={alto} hora={f.h} url={f.url} marcas={f.marcas} />
/**
 * Superficie donde se dibuja: las marcas de las fotos, la firma y las notas a mano. `w` y `h` llevan la proporción de lo que se ve, así nada se estira.
 * Con el dedo, un trazo parejo. Con el lápiz, `tinta` sigue su presión y `fino` sale delgado; su botón borra el trazo que toca.
 */
export function Pizarra({ w, h, L, poner, lapiz = 'fino', clase, nombre }: { w: number; h: number; L: Trazo[]; poner: (L: Trazo[]) => void; lapiz?: 'fino' | 'tinta'; clase?: string; nombre: string }) {
  const [P, puntos] = useState<Toque[]>([]), pluma = useRef(false), borra = useRef(false), ref = useRef<SVGSVGElement>(null), vivo = useRef(L); vivo.current = L
  const en = (e: { clientX: number; clientY: number; pressure: number }): Toque => { const r = ref.current!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h, e.pressure] }, g = w * 0.0075, hecho = (Q: Toque[]): Trazo => (!pluma.current ? suave(Q) : lapiz === 'tinta' ? tinta(Q, g) : { d: suave(Q), fino: true }), quita = (e: PointerEvent) => { const q = en(e), i = tocado(vivo.current, q[0], q[1], w * 0.035); if (i >= 0) poner(vivo.current.filter((_, j) => j !== i)) }
  return <svg ref={ref} viewBox={`0 0 ${w} ${h}`} className={`trazos ${clase ?? ''}`} role="img" aria-label={nombre} style={{ touchAction: 'none' }} onContextMenu={(e) => e.preventDefault()}
    onPointerDown={(e) => { if (P.length && !(e.pointerType === 'pen' && !pluma.current)) return; e.currentTarget.setPointerCapture(e.pointerId); pluma.current = e.pointerType === 'pen'; borra.current = conBoton(e); if (borra.current) quita(e); else puntos([en(e)]) }}
    onPointerMove={(e) => { if (borra.current) return quita(e); if (!P.length || (pluma.current && e.pointerType !== 'pen')) return; const T = e.nativeEvent.getCoalescedEvents?.() ?? [], N = (T.length ? T : [e]).map(en); puntos((Q) => [...Q, ...N]) }}
    onPointerUp={(e) => { if (borra.current) { borra.current = false; return } if (pluma.current && e.pointerType !== 'pen') return; if (P.length) poner([...L, hecho(P)]); puntos([]) }} onPointerCancel={(e) => { if (pluma.current && e.pointerType !== 'pen') return; borra.current = false; puntos([]) }}>{L.map((t, i) => <path key={i} d={dDe(t)} className={claseDe(t)} />)}{P.length > 0 && (() => { const t = hecho(P); return <path d={dDe(t)} className={claseDe(t)} /> })()}</svg>
}

/**
 * La cámara de la visita. Va de una foto pedida a la siguiente sin salir, y encima deja ver la de la vez pasada para repetir el encuadre.
 * La cámara está en `datos/camara.ts`; sin ella, el disparador abre la del teléfono.
 */
export function Camara({ campo, cola, nombres, cerrar, ir, marcar, d, hacer }: Vis & { campo: string; /** Las fotos que pide este puesto, en orden. */ cola: string[]; nombres: Record<string, string>; ir: (campo: string) => void; cerrar: () => void; marcar: (id: string) => void }) {
  const F = d.t.fotos.filter((f) => f.campo === campo), [fogonazo, poner] = useState(0), [linterna, luz] = useState(false), sig = cola.slice(cola.indexOf(campo) + 1).concat(cola).find((q) => q !== campo && !d.t.fotos.some((f) => f.campo === q)), hechas = cola.filter((q) => d.t.fotos.some((f) => f.campo === q)).length, u = F.at(-1), ref = useRef<HTMLDivElement>(null), K = useCamara(), hace = useRef<HTMLInputElement>(null), elige = useRef<HTMLInputElement>(null), suya = CAMARA && K.estado === 'archivo', pon = (url?: string) => { hacer.foto(campo, url); poner((n) => n + 1) }, toma = () => { if (!CAMARA) pon(); else if (suya) hace.current?.click(); else void K.toma().then((u) => u && pon(u)) }
  useAtras(true, cerrar, { nodo: ref, que: 'todo' }); useBarra('oscuro', 2); useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [])
  const vivo = useRef({ toma, cerrar }); vivo.current = { toma, cerrar }; useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); vivo.current.cerrar() } else if (e.key === ' ' && !(e.target as Element).closest('button')) { e.preventDefault(); vivo.current.toma() } }; addEventListener('keydown', f, true); return () => removeEventListener('keydown', f, true) }, [])
  return <div ref={ref} className="vi-cam" data-luz={linterna} role="dialog" aria-modal="true" aria-label={`Cámara: ${nombres[campo] ?? 'foto'}`} tabIndex={-1}>
    <div className="vi-cam-v">{suya ? <SinCamara ya={u && <Foto f={u} d={d} />} elegir={() => elige.current?.click()} /> : CAMARA ? <video ref={K.video} className="vi-cam-i quieta" style={{ width: '100%', height: '100%', padding: 0, objectFit: 'cover' }} autoPlay muted playsInline /> : <div className="vi-cam-i"><Marco campo={campo} x={d.item} equipos={d.equipos} n={F.length} hora={d.ahora} /></div>}{suya && ([[hace, 'environment'], [elige, undefined]] as const).map(([r, c]) => <input key={c ?? 'elige'} ref={r} type="file" accept="image/*" capture={c} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void K.deArchivo(f).then((u) => u && pon(u)) }} />)}{!suya && <i className="vi-cam-g" aria-hidden />}{fogonazo > 0 && <i key={fogonazo} className="vi-cam-f" aria-hidden />}
      <div className="vi-cam-t"><BotonIcono n="cerrar" nombre="Cerrar la cámara" onClick={cerrar} /><b>{nombres[campo] ?? 'Foto'}</b>{cola.length > 1 && <span>{hechas} de {cola.length}</span>}</div></div>
    <div className="vi-cam-c">
      <div className="vi-cam-l">{F.slice(-3).map((f) => <button type="button" key={f.id} onClick={() => marcar(f.id)} aria-label={`Foto de las ${reloj(f.h)}: marcar o borrar`}><Foto f={f} d={d} alto={72} /></button>)}</div>
      <button type="button" className="vi-cam-d" aria-label="Tomar la foto" onClick={toma}><i /></button>
      <div className="vi-cam-b">{(!CAMARA || K.linterna) && <button type="button" aria-pressed={linterna} onClick={() => { luz(!linterna); K.luz(!linterna) }} aria-label="Linterna"><Icono n="rayo" t={28} /></button>}{u && <button type="button" onClick={() => marcar(u.id)}><Icono n="personalizar" t={26} />Marcar</button>}</div>
      {F.length > 0 && <button type="button" className="bt en-sol vi-cam-s" onClick={() => (sig ? ir(sig) : cerrar())}>{sig ? <>Siguiente<small>{nombres[sig]}</small></> : 'Listo'}</button>}
    </div>
  </div>
}
/** Sin cámara dentro de la app (sin https, sin permiso o sin cámara): la hace la del teléfono, o se elige una. Se ve la última que se puso, nunca una de ejemplo. */
const SinCamara = ({ ya, elegir }: { ya?: ReactNode; elegir: () => void }) => <div className="vi-cam-i quieta sin-cam">{ya ? <div className="vi-cam-m">{ya}</div> : <p><Icono n="foto" t={52} />La foto se toma con la cámara del aparato</p>}<FilaCamara /><button type="button" className="bt" onClick={elegir}>Elegir una foto</button></div>
/** Lo que comparten marcar una foto y escribir a mano: el dibujo a pantalla completa, deshacer y listo. */
function Mesa({ titulo, L, poner, listo, cerrar, otro, children }: { titulo: string; L: Trazo[]; poner: (L: Trazo[]) => void; listo: () => void; cerrar: () => void; otro: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null); useAtras(true, cerrar, { nodo: ref, que: 'todo' }); useBarra('oscuro', 2)
  return <div ref={ref} className="vi-cam marca" role="dialog" aria-modal="true" aria-label={titulo} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); cerrar() } }}><div className="vi-cam-v"><div className="vi-cam-i quieta">{children}</div><div className="vi-cam-t"><BotonIcono n="cerrar" nombre="Cerrar sin guardar" onClick={cerrar} /><b>{titulo}</b></div></div>
    <div className="vi-cam-c"><div className="vi-cam-b"><button type="button" disabled={!L.length} onClick={() => poner(L.slice(0, -1))}><Icono n="deshacer" t={28} />Deshacer</button>{otro}</div><button type="button" autoFocus className="bt en-sol vi-cam-s" onClick={listo}>Listo</button></div></div>
}
/** Marcar encima de la foto: un círculo o una flecha dicen más que una nota. Con el lápiz sale fino y también se escribe. */
export function Marcar({ id, d, hacer, cerrar }: Vis & { id: string; cerrar: () => void }) {
  const f = d.t.fotos.find((q) => q.id === id), [L, poner] = useState<Trazo[]>(f?.marcas ?? []); if (!f) return null
  return <Mesa titulo="Marca encima" L={L} poner={poner} cerrar={cerrar} listo={() => { hacer.marca(f.id, L); cerrar() }} otro={<button type="button" onClick={() => { hacer.quitaFoto(f.id); cerrar() }}><Icono n="cerrar" t={28} />Borrar foto</button>}>
    <div className="vi-cam-m"><Marco campo={f.campo} x={d.item} equipos={d.equipos} n={f.n} hora={f.h} url={f.url} encima={<Pizarra {...FOTO} L={L} poner={poner} nombre="Dibuja sobre la foto" />} /></div></Mesa>
}
export const HOJA = { w: 160, h: 100 }
/** Una nota escrita a mano: se guarda como se escribió. */
export function Mano({ puesto, nombre, d, hacer, cerrar }: Vis & { puesto: string; nombre: string; cerrar: () => void }) {
  const [L, poner] = useState<Trazo[]>(d.t.manos?.[puesto] ?? [])
  return <Mesa titulo={`Nota: ${nombre.toLowerCase()}`} L={L} poner={poner} cerrar={cerrar} listo={() => { hacer.aMano(puesto, L); cerrar() }} otro={<button type="button" disabled={!L.length} onClick={() => poner([])}><Icono n="cerrar" t={28} />Borrar todo</button>}><div className="vi-hoja-m"><Pizarra {...HOJA} L={L} poner={poner} lapiz="tinta" nombre="Escribe aquí" /></div></Mesa>
}
/** Leer la serie de un equipo con la cámara. Si no se deja leer, se escribe. */
export const Escaner = (o: { hecho: (serie: string) => void; cerrar: () => void }) => (CAMARA ? <EscanerReal {...o} /> : <EscanerDemo {...o} />)
function EscanerReal({ hecho, cerrar }: { hecho: (serie: string) => void; cerrar: () => void }) {
  const { video, estado } = useEscaner(hecho)
  if (estado === 'no') return <SinLector cerrar={cerrar} />
  return <div className="vi-esc" data-leido={estado === 'leida'}><video ref={video} autoPlay muted playsInline style={{ width: '100%', height: 190, objectFit: 'cover', borderRadius: 16 }} /><i /><span role="status">{estado === 'leida' ? 'Leída' : 'Acerca la etiqueta'}</span><button type="button" className="bt tono" onClick={cerrar}>Escribirla</button></div>
}
function EscanerDemo({ hecho, cerrar }: { hecho: (serie: string) => void; cerrar: () => void }) {
  // Sin lector no se abre una cámara que no va a leer nada: se dice dónde está la serie y se escribe.
  return CASO === 'sinlector' ? <SinLector cerrar={cerrar} /> : <Lector hecho={hecho} cerrar={cerrar} />
}
const SinLector = ({ cerrar }: { cerrar: () => void }) => <div className="vi-esc sin"><Etiqueta /><span>Este aparato no lee códigos</span><small>La serie está debajo de las barras, después de S/N</small><FilaCamara /><button type="button" className="bt en-sol" onClick={cerrar}>Escribirla</button></div>
const Etiqueta = () => <svg viewBox="0 0 240 110" aria-hidden><rect x="22" y="14" width="196" height="82" rx="8" fill="#F4F6FA" />{Array.from({ length: 46 }, (_, i) => <rect key={i} x={34 + i * 3.7} y="24" width={1 + ((i * 7) % 4) * 0.62} height="46" fill="#0A1B3D" />)}<text x="120" y="87" textAnchor="middle" fontSize="12" fontWeight="600" fill="#0A1B3D">S/N de ejemplo</text></svg>
function Lector({ hecho, cerrar }: { hecho: (serie: string) => void; cerrar: () => void }) {
  const [v, poner] = useState(false); useEffect(() => { const a = setTimeout(() => poner(true), 1500), b = setTimeout(() => hecho(`DEMO-${num(1000 + ((Date.now() / 1000) % 8999), 0).replace(/\D/g, '')}-27`), 2300); return () => { clearTimeout(a); clearTimeout(b) } }, []) // eslint-disable-line
  return <div className="vi-esc" data-leido={v}><Etiqueta /><i /><span role="status">{v ? 'Leída' : 'Acerca la etiqueta'}</span><button type="button" className="bt tono" onClick={cerrar}>Escribirla</button></div>
}
