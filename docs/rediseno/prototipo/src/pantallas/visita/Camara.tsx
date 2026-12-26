import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { num, reloj } from '../../datos/modelo.ts'
import type { FotoV } from '../../datos/visita.ts'
import { Icono } from '../../iconos'
import { BotonIcono } from '../../ui/base'
import type { Vis } from './Campos'
import type { DatosVisita } from './datos.ts'
import { ImagenFoto } from './dibujos'

/** Una foto con lo que se le marcó encima. */
export const Foto = ({ f, d, alto }: { f: FotoV; d: Pick<DatosVisita, 'item' | 'equipos' | 'ahora'>; alto: number }) => <span className="vi-fm" style={{ height: alto }}><ImagenFoto campo={f.campo} x={d.item} equipos={d.equipos} n={f.n} alto={alto} hora={f.h} />{f.marcas && <svg viewBox="0 0 100 75" preserveAspectRatio="none" aria-hidden>{f.marcas.map((m, i) => <path key={i} d={m} />)}</svg>}</span>
/** Trazo suave a partir de los puntos del dedo: curvas por los puntos medios. */
export const suave = (P: [number, number][]) => { if (!P.length) return ''; const n = (v: number) => v.toFixed(1); let s = `M${n(P[0]![0])} ${n(P[0]![1])}`; if (P.length < 3) return s + P.slice(1).map((p) => `L${n(p[0])} ${n(p[1])}`).join('') + (P.length === 1 ? 'h.1' : ''); for (let i = 1; i < P.length - 1; i++) { const a = P[i]!, b = P[i + 1]!; s += `Q${n(a[0])} ${n(a[1])} ${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}` } return s + `L${n(P.at(-1)![0])} ${n(P.at(-1)![1])}` }
/** Superficie donde se dibuja con el dedo. La usan las marcas de las fotos y la firma. */
export function Pizarra({ w, h, L, poner, clase, nombre }: { w: number; h: number; L: string[]; poner: (L: string[]) => void; clase?: string; nombre: string }) {
  const [P, puntos] = useState<[number, number][]>([]), ref = useRef<SVGSVGElement>(null), en = (e: PointerEvent): [number, number] => { const r = ref.current!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h] }
  return <svg ref={ref} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={clase} role="img" aria-label={nombre} style={{ touchAction: 'none' }} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); puntos([en(e)]) }} onPointerMove={(e) => { if (P.length) puntos([...P, en(e)]) }} onPointerUp={() => { if (P.length) poner([...L, suave(P)]); puntos([]) }} onPointerCancel={() => puntos([])}>{L.map((m, i) => <path key={i} d={m} />)}{P.length > 0 && <path d={suave(P)} />}</svg>
}

/**
 * La cámara de la visita. Va de una foto pedida a la siguiente sin salir, y encima deja ver la de la vez pasada para repetir el encuadre.
 * En la app es la cámara del equipo (`expo-camera`; en la web, `getUserMedia` o el selector de archivos). Aquí, una imagen de ejemplo.
 */
export function Camara({ campo, cola, nombres, cerrar, ir, marcar, d, hacer }: Vis & { campo: string; /** Las fotos que pide este puesto, en orden. */ cola: string[]; nombres: Record<string, string>; ir: (campo: string) => void; cerrar: () => void; marcar: (id: string) => void }) {
  const F = d.t.fotos.filter((f) => f.campo === campo), [fogonazo, poner] = useState(0), [linterna, luz] = useState(false), sig = cola.slice(cola.indexOf(campo) + 1).concat(cola).find((q) => q !== campo && !d.t.fotos.some((f) => f.campo === q)), hechas = cola.filter((q) => d.t.fotos.some((f) => f.campo === q)).length, u = F.at(-1), ref = useRef<HTMLDivElement>(null), toma = () => { hacer.foto(campo); poner((n) => n + 1) }
  useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [])
  const vivo = useRef({ toma, cerrar }); vivo.current = { toma, cerrar }; useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); vivo.current.cerrar() } else if (e.key === ' ' && !(e.target as Element).closest('button')) { e.preventDefault(); vivo.current.toma() } }; addEventListener('keydown', f, true); return () => removeEventListener('keydown', f, true) }, [])
  return <div ref={ref} className="vi-cam" data-luz={linterna} role="dialog" aria-modal="true" aria-label={`Cámara: ${nombres[campo] ?? 'foto'}`} tabIndex={-1}>
    <div className="vi-cam-v"><div className="vi-cam-i"><ImagenFoto campo={campo} x={d.item} equipos={d.equipos} n={F.length} alto={900} hora={d.ahora} /></div><i className="vi-cam-g" aria-hidden />{fogonazo > 0 && <i key={fogonazo} className="vi-cam-f" aria-hidden />}
      <div className="vi-cam-t"><BotonIcono n="cerrar" nombre="Cerrar la cámara" onClick={cerrar} /><b>{nombres[campo] ?? 'Foto'}</b>{cola.length > 1 && <span>{hechas} de {cola.length}</span>}</div></div>
    <div className="vi-cam-c">
      <div className="vi-cam-l">{F.slice(-3).map((f) => <button type="button" key={f.id} onClick={() => marcar(f.id)} aria-label={`Foto de las ${reloj(f.h)}: marcar o borrar`}><Foto f={f} d={d} alto={72} /></button>)}</div>
      <button type="button" className="vi-cam-d" aria-label="Tomar la foto" onClick={toma}><i /></button>
      <div className="vi-cam-b"><button type="button" aria-pressed={linterna} onClick={() => luz(!linterna)} aria-label="Linterna"><Icono n="rayo" t={28} /></button>{u && <button type="button" onClick={() => marcar(u.id)}><Icono n="personalizar" t={26} />Marcar</button>}</div>
      {F.length > 0 && <button type="button" className="bt en-sol vi-cam-s" onClick={() => (sig ? ir(sig) : cerrar())}>{sig ? <>Siguiente<small>{nombres[sig]}</small></> : 'Listo'}</button>}
    </div>
  </div>
}
/** Marcar encima con el dedo: un círculo o una flecha dicen más que una nota. */
export function Marcar({ id, d, hacer, cerrar }: Vis & { id: string; cerrar: () => void }) {
  const f = d.t.fotos.find((q) => q.id === id), [L, poner] = useState<string[]>(f?.marcas ?? []); if (!f) return null
  return <div className="vi-cam marca" role="dialog" aria-modal="true" aria-label="Marcar la foto" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); cerrar() } }}><div className="vi-cam-v"><div className="vi-cam-i quieta"><div className="vi-cam-m"><ImagenFoto campo={f.campo} x={d.item} equipos={d.equipos} n={f.n} alto={600} hora={f.h} /><Pizarra w={100} h={75} L={L} poner={poner} nombre="Dibuja con el dedo sobre la foto" /></div></div><div className="vi-cam-t"><BotonIcono n="cerrar" nombre="Cerrar sin guardar" onClick={cerrar} /><b>Marca con el dedo</b></div></div>
    <div className="vi-cam-c"><div className="vi-cam-b"><button type="button" disabled={!L.length} onClick={() => poner(L.slice(0, -1))}><Icono n="deshacer" t={28} />Deshacer</button><button type="button" onClick={() => { hacer.quitaFoto(f.id); cerrar() }}><Icono n="cerrar" t={28} />Borrar foto</button></div><button type="button" autoFocus className="bt en-sol vi-cam-s" onClick={() => { hacer.marca(f.id, L); cerrar() }}>Listo</button></div></div>
}
/** Leer la serie de un equipo con la cámara. Si no se deja leer, se escribe. */
export function Escaner({ hecho, cerrar }: { hecho: (serie: string) => void; cerrar: () => void }) {
  const [v, poner] = useState(false); useEffect(() => { const a = setTimeout(() => poner(true), 1500), b = setTimeout(() => hecho(`DEMO-${num(1000 + ((Date.now() / 1000) % 8999), 0).replace(/\D/g, '')}-27`), 2300); return () => { clearTimeout(a); clearTimeout(b) } }, []) // eslint-disable-line
  return <div className="vi-esc" data-leido={v}><svg viewBox="0 0 240 110" aria-hidden><rect x="22" y="14" width="196" height="82" rx="8" fill="#F4F6FA" />{Array.from({ length: 46 }, (_, i) => <rect key={i} x={34 + i * 3.700} y="24" width={1 + ((i * 7) % 4) * 0.620} height="46" fill="#0A1B3D" />)}<text x="120" y="87" textAnchor="middle" fontSize="12" fontWeight="600" fill="#0A1B3D">S/N de ejemplo</text></svg><i /><span role="status">{v ? 'Leída' : 'Acerca la etiqueta'}</span><button type="button" className="bt tono" onClick={cerrar}>Escribirla</button></div>
}
