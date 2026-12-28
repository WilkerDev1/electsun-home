import { useRef, useState, type PointerEvent } from 'react'
import { usarQuieto } from '../../contexto'
import { ocultarAlerta, puedeOcultar } from '../../datos/alerta.ts'
import { sinLecturas } from '../../datos/app.ts'
import { sabeSucesos, sucesosDe, type Suceso } from '../../datos/ficha.ts'
import type { Item } from '../../datos/flota.ts'
import { PONE, reloj, SALE } from '../../datos/modelo.ts'
import { NOMBRE_TONO, PESO_TONO } from '../../graficas/tono.ts'
import { useTramo, type Tramo } from '../../graficas/useZoom'
import { corre, esDia, type Ventana } from '../../graficas/ventana.ts'
import { Icono } from '../../iconos'
import { useAncho, useMedia } from '../../movimiento'
import { abreAlerta } from './abre.ts'

/** Más renglones que esto ya no son un vistazo: el resto se ve en el historial. */
const RENGLONES = 3
/** Quita una alerta de las vistas previas de quien mira, con su «Deshacer». */
export function useOcultar() {
  const { avisar } = usarQuieto()
  return (sistema: string, id: string, si = true) => {
    const di = (mal: string | null) => { if (mal) avisar(mal) }
    void ocultarAlerta(sistema, id, si).then(di)
    if (si) avisar('Oculta para ti', () => void ocultarAlerta(sistema, id, false).then(di))
  }
}
/**
 * Qué pasó y cuándo, en el día entero, con el color de su gravedad. Al acercar las gráficas, el marco dice qué trozo se ve y se puede correr.
 * Tocarla abre su ficha; la X la quita de aquí, y solo a quien la toca.
 */
export function Sucesos({ x, tramo, masEnHistorial }: { x: Item; tramo: Tramo; masEnHistorial?: () => void }) {
  const [vista, pon] = useTramo(tramo), { ahora, sistema: s, mirar } = usarQuieto(), [ve, enseñar] = useState(false), T = sucesosDe(x, ahora), sabe = sabeSucesos(x), tapadas = T.filter((q) => q.oculta), S = ve ? T : T.filter((q) => !q.oculta), ocultar = useOcultar(), puede = puedeOcultar()
  const [ref, { w }] = useAncho<HTMLDivElement>(600), dedo = useMedia('(pointer: coarse)'), paso = dedo ? 47 : 31, equis = dedo ? 44 : 27, W = w - 46, X = (h: number) => 38 + (h / 24) * W, mano = useRef<{ x: number; v: Ventana } | null>(null), cerca = !esDia(vista), nada = s.tipo === 'aislado' ? 'Sin avisos hoy' : 'Sin avisos ni cortes de red hoy', suelta = () => { mano.current = null }
  const dice = (q: Suceso) => [q.cuando ?? reloj(q.h), q.dura].filter(Boolean).join(', '), ocupa = (q: Suceso, t: string, cierra: boolean) => 40 + (q.t.length + t.length) * 7.2 + (cierra ? equis : 12)
  // Lo más grave y lo más reciente eligen sitio primero; dos seguidos no se tapan: el otro baja un renglón. Lo que no cabe se cuenta.
  const filas: [number, number][][] = [], F = [...S].sort((a, b) => PESO_TONO[a.g] - PESO_TONO[b.g] || b.h - a.h).flatMap((q) => {
    const cierra = !!q.id && puede, a = X(q.h), /** En lo estrecho sobra lo que duró, no el nombre. */ pie = ocupa(q, dice(q), cierra) > w ? q.cuando ?? reloj(q.h) : dice(q), largo = Math.min(w, ocupa(q, pie, cierra)), izq = a + largo > w && a >= largo, x0 = izq ? a - largo : Math.min(a, Math.max(0, w - largo)), cabe = (R: [number, number][]) => R.every(([i, z]) => x0 >= z + 2 || x0 + largo <= i - 2)
    let fila = filas.findIndex(cabe); if (fila < 0) { if (filas.length >= RENGLONES) return []; fila = filas.push([]) - 1 }
    filas[fila]!.push([x0, x0 + largo]); return [{ q, x0, izq, largo, fila, cierra, pie }]
  }).sort((a, b) => a.q.h - b.q.h), faltan = S.length - F.length
  const toca = (q: Suceso) => { if (q.id) return abreAlerta(x.id, q.id); mirar(q.h); if (cerca && (q.h < vista[0] || q.h > vista[1])) pon(corre(vista, q.h - (vista[0] + vista[1]) / 2)) }
  return <div className="sucs"><div ref={ref} className="carril-s" data-cerca={cerca} style={{ height: paso * Math.max(1, filas.length) + 4 }}><span className="carril-l" style={{ left: X(SALE), width: X(PONE) - X(SALE) }} />
    {F.map(({ q, x0, izq, largo, fila, cierra, pie }) => <span key={`${q.id ?? ''}${q.t}${q.h}`} className={`suc ${q.g} ${izq ? 'izq' : ''} ${q.oculta ? 'tapada' : ''}`} style={{ left: x0, width: largo, top: 1 + fila * paso, height: paso - 2 }} onPointerEnter={() => mirar(q.h)} onPointerLeave={() => mirar(null)}>
      <button type="button" className="suc-a" onClick={() => toca(q)} aria-label={`${q.g === 'bien' ? '' : `${NOMBRE_TONO[q.g]}: `}${q.t}, ${dice(q)}`}><Icono n={q.n} t={15} /><b>{q.t}</b><small>{pie}</small></button>
      {cierra && <button type="button" className="suc-x" style={{ width: equis }} aria-label={q.oculta ? `Volver a mostrar ${q.t}` : `Ocultar ${q.t}`} title={q.oculta ? 'Volver a mostrar' : 'Ocultar'} onClick={() => ocultar(x.id, q.id!, !q.oculta)}><Icono n={q.oculta ? 'ojo' : 'cerrar'} t={14} /></button>}</span>)}
    {!S.length && sabe !== null && <span className="suc-0">{!sabe ? '—' : sinLecturas(x) ? 'Sin lecturas hoy' : tapadas.length ? 'Nada más hoy' : nada}</span>}
    {cerca && <span className="carril-v" style={{ left: X(vista[0]), width: Math.max(14, X(vista[1]) - X(vista[0])) }} onPointerDown={(e: PointerEvent) => { mano.current = { x: e.clientX, v: vista }; e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={(e: PointerEvent) => { const m = mano.current; if (m) pon(corre(m.v, ((e.clientX - m.x) / W) * 24)) }} onPointerUp={suelta} onPointerCancel={suelta} />}</div>
    {(tapadas.length > 0 || faltan > 0) && <div className="suc-p">{faltan > 0 && (masEnHistorial ? <button type="button" onClick={masEnHistorial}>y {faltan} más</button> : <span>y {faltan} más</span>)}{tapadas.length > 0 && <button type="button" aria-pressed={ve} onClick={() => enseñar(!ve)}><Icono n={ve ? 'ojono' : 'ojo'} t={15} />{ve ? 'Dejar de verlas' : tapadas.length === 1 ? '1 oculta' : `${tapadas.length} ocultas`}</button>}</div>}</div>
}
