import { useEffect, useRef, useState } from 'react'
import { num } from '../../datos/modelo.ts'
import { esMala, MOTIVOS, noMedido, vacia, type Hueco } from '../../datos/visita.ts'
import { useAtras } from '../../ui/atras.ts'
import { Icono } from '../../iconos'
import { conRango, decDe, ReglaV, valorDe, type Vis } from './Campos'

/**
 * El teclado de la visita: teclas de 64 para guantes, el valor en grande y la regla moviéndose mientras se escribe.
 * Se queda abierto y «Siguiente» va a la próxima medida: catorce strings se escriben sin cerrarlo. Con teclado de verdad, también se escribe.
 */
export function Teclado({ H, clave, ir, cerrar, d, hacer }: Vis & { H: Hueco[]; clave: string; ir: (clave: string) => void; cerrar: () => void }) {
  const i = Math.max(0, H.findIndex((q) => q.clave === clave)), h = H[i]!, c = h.campo, v = d.t.r[h.clave], [txt, poner] = useState(''), [no, decirNo] = useState(false), ref = useRef<HTMLDivElement>(null); useAtras(true, cerrar)
  /** Lo que siempre es negativo (dBm) no pide el signo. */
  const signo = c.max !== undefined && c.max < 0 ? -1 : 1, escrito = txt && txt !== '.' ? +txt * signo : null, ve = escrito ?? (typeof v === 'number' ? v : null), a = d.antes[h.clave], mala = ve !== null && esMala(c, ve), sig = H.slice(i + 1).find((q) => vacia(d.t.r[q.clave])) ?? H.find((q, k) => k !== i && vacia(d.t.r[q.clave]) && q.campo.obligatorio)
  const guarda = () => { if (escrito !== null && Number.isFinite(escrito)) hacer.responde(h.clave, escrito); poner('') }, pasa = () => { guarda(); sig ? ir(sig.clave) : cerrar() }, tecla = (k: string) => poner((t) => (k === '⌫' ? t.slice(0, -1) : k === '.' ? (t.includes('.') ? t : (t || '0') + '.') : t.replace('.', '').length >= 6 ? t : t === '0' ? k : t + k))
  const vivo = useRef({ tecla, pasa, guarda, cerrar }); vivo.current = { tecla, pasa, guarda, cerrar }
  useEffect(() => { poner(''); decirNo(false) }, [clave])
  useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [])
  // Al irse a otra medida tocándola, lo escrito también cuenta.
  const antes = useRef({ clave: h.clave, escrito }); useEffect(() => { const p = antes.current; if (p.clave !== h.clave && p.escrito !== null) hacer.responde(p.clave, p.escrito); antes.current = { clave: h.clave, escrito } }, [h.clave, escrito]) // eslint-disable-line
  useEffect(() => { const f = (e: KeyboardEvent) => { const t = e.target as HTMLElement; if (t.matches('textarea, input') || e.ctrlKey || e.metaKey) return; const q = vivo.current; if (/^\d$/.test(e.key)) q.tecla(e.key); else if (e.key === '.' || e.key === ',') q.tecla('.'); else if (e.key === 'Backspace') q.tecla('⌫'); else if (e.key === 'Enter' && !t.closest('.vi-teclado button')) q.pasa(); else if (e.key === 'Escape') { q.guarda(); q.cerrar() } else return; e.preventDefault(); e.stopPropagation() }; addEventListener('keydown', f, true); return () => removeEventListener('keydown', f, true) }, [])
  return <div ref={ref} className="vi-teclado" role="group" aria-label={`Teclado: ${h.etiqueta}`} tabIndex={-1}>
    <div className="vi-t-v"><div className="fila entre"><b className="vi-p">{c.peligro && <Icono n="peligro" t={20} style={{ color: 'var(--sol)', verticalAlign: '-4px', marginRight: 6 }} />}{h.etiqueta}</b><button type="button" className="ic claro" aria-label="Cerrar el teclado" onClick={() => { guarda(); cerrar() }}><Icono n="abajo" /></button></div>
      <output className={`vi-t-n ${mala ? 'mal' : ''} ${escrito === null ? 'viejo' : ''}`} aria-live="polite">{noMedido(v) && escrito === null ? <em>{v.noMedido}</em> : <><span>{txt ? (signo < 0 ? '−' : '') + txt : valorDe(v, c)}</span><i /><span className="u">{c.unidad}</span></>}</output>
      {conRango(c) ? <ReglaV c={c} v={ve} antes={a?.v} alta /> : a ? <span className="etiqueta tinta2">{a.t}: {num(a.v, decDe(c))} {c.unidad}</span> : c.espera ? <span className="etiqueta tinta2">{c.espera}</span> : null}
      <div className="vi-t-b"><button type="button" aria-pressed={no} onClick={() => decirNo(!no)}><Icono n="ojono" t={22} />No se pudo</button>{c.metrica && d.lee === 'si' && <button type="button" onClick={() => { poner(''); hacer.leer() }}><Icono n="link" t={22} />{d.leyendo ? 'Leyendo' : 'Leer'}</button>}</div></div>
    {no ? <div className="vi-t-m" role="group" aria-label="Por qué no se pudo medir">{MOTIVOS.map((m) => <button type="button" key={m} onClick={() => { poner(''); hacer.responde(h.clave, { noMedido: m }); decirNo(false); sig ? ir(sig.clave) : cerrar() }}>{m}</button>)}</div>
      : <div className="vi-t-k">{['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'].map((k) => <button type="button" key={k} aria-label={k === '⌫' ? 'Borrar' : k === '.' ? 'Punto' : k} onClick={() => tecla(k)}>{k === '⌫' ? <Icono n="izquierda" t={28} /> : k}</button>)}</div>}
    <button type="button" className="bt en-sol vi-t-s" onClick={pasa}>{sig ? <>Siguiente<small>{sig.de ? sig.de.nombre : sig.etiqueta}</small></> : 'Listo'}</button>
  </div>
}
