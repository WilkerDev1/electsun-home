import { memo, useMemo, useState, type PointerEvent } from 'react'
import { copiar } from '../datos'
import { Boton } from '../ui/piezas'
import { Signo } from '../ui/Signo'
import type { Intercambio } from './cinta'
import { grupoDe } from './grupos'
import { falloDe } from './palabras'
import { bytes, hex, luxDe, PARTES, partesDe, type Lectura, type Parte } from './trama'

export type Formato = 'hex' | 'dec' | 'bin'
export const escribir = (b: number, f: Formato) => (f === 'hex' ? hex(b) : f === 'dec' ? String(b) : b.toString(2).padStart(8, '0'))
export type Senal = { clave: string } | { parte: Parte } | null
/** El mismo registro del estado con el texto del fabricante: comparte bytes con él. */
export const APODO = 'crudo.inversor.estadoDetalle'

/** Una trama, byte a byte: cada parte con su tono, y los datos con el de lo que cuentan. Se recorre con el dedo. */
const Bytes = memo(function Bytes({ trama, ida, lux, lecturas, formato, senal, alSenalar }: { trama: Intercambio['pide']; ida: boolean; lux: boolean; lecturas: readonly Lectura[]; formato: Formato; senal: Senal; alSenalar: (s: Senal) => void }) {
  const [copiado, poner] = useState(false), b = useMemo(() => bytes(trama.hex), [trama.hex]), trozos = useMemo(() => partesDe(trama, lux), [trama, lux])
  const de = useMemo(() => b.map((_, i) => ({ parte: trozos.find((t) => i >= t.desde && i < t.hasta)?.parte ?? ('datos' as Parte), l: lecturas.find((x) => x.clave !== APODO && i >= x.desde && i < x.hasta) })), [b, trozos, lecturas])
  const tocar = (e: PointerEvent<HTMLElement>) => { const x = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-i]'); if (!x || !e.currentTarget.contains(x)) return; const q = de[Number(x.dataset.i)]; if (q) alSenalar(q.l ? { clave: q.l.clave } : { parte: q.parte }) }
  return (
    <div className="bytes" data-formato={formato}>
      <header><Signo n={ida ? 'delante' : 'atras'} t={13} /><span className="solo-voz">{ida ? 'Pregunta' : 'Respuesta'}</span><small>{b.length} B</small><Boton n={copiado ? 'listo' : 'copiar'} etiqueta={ida ? 'Copiar la pregunta' : 'Copiar la respuesta'} clase="claro chico" alTocar={() => void copiar(b.map((x) => escribir(x, formato)).join(' ')).then((si) => { if (!si) return; poner(true); setTimeout(() => poner(false), 1400) })} /></header>
      <code onPointerDown={tocar} onPointerMove={(e) => { if (e.pointerType === 'mouse' || e.buttons) tocar(e) }}>
        {b.map((x, i) => { const { parte, l } = de[i]!, vivo = senal && ('clave' in senal ? l?.clave === senal.clave : parte === senal.parte && !l); return <span key={i} data-i={i} data-parte={parte} data-grupo={l ? grupoDe(l.clave) : undefined} data-vivo={vivo || undefined} data-ini={l && i === l.desde ? true : undefined} data-fin={l && i === l.hasta - 1 ? true : undefined}>{escribir(x, formato)}</span> })}
      </code>
    </div>
  )
})
export function Trama({ i, formato, senal, alSenalar }: { i: Intercambio; formato: Formato; senal: Senal; alSenalar: (s: Senal) => void }) {
  const lux = luxDe(i.pide)
  return (
    <div className="trama">
      {i.pide.hex ? <Bytes trama={i.pide} ida lux={lux} lecturas={VACIAS} formato={formato} senal={senal} alSenalar={alSenalar} /> : null}
      {i.responde?.hex ? <Bytes trama={i.responde} ida={false} lux={lux} lecturas={i.lecturas} formato={formato} senal={senal} alSenalar={alSenalar} /> : <p className="muda" data-mal={(i.fallo && !/apagado/.test(i.fallo)) || undefined}>{i.cerrado ? falloDe(i) : null}</p>}
    </div>
  )
}
const VACIAS: readonly Lectura[] = []

/** Del cable al valor, en una línea: registro, lo que viaja y lo que significa. */
export function Lupa({ i, l, parte, formato }: { i: Intercambio | null; l: Lectura | null; parte: Parte | null; formato: Formato }) {
  if (l) {
    const n = l.hasta - l.desde, c = l.crudo
    return (
      <div className="lupa" data-grupo={grupoDe(l.clave)}>
        <span><small>Registro</small><b>{n > 2 ? `${l.direccion}–${l.direccion + n / 2 - 1}` : l.direccion}</b></span>
        {c !== null ? <><i>=</i><span><small>{formato}</small><b className="mono">{(() => { const x = c < 0 ? c + (n > 2 ? 2 ** 32 : 65536) : c; return formato === 'hex' ? hex(x, n * 2) : formato === 'dec' ? x : x.toString(2).padStart(Math.min(n * 8, 16), '0') })()}</b></span></> : null}
        {c !== null && l.escala !== 1 ? <><i>×</i><span><small>Escala</small><b>{l.escala}</b></span></> : null}
      </div>
    )
  }
  if (parte) return <div className="lupa"><span><small>Parte</small><b>{PARTES[parte]}</b></span></div>
  return <div className="lupa">{i ? <><span><small>Registros</small><b>{i.pide.direccion === null ? '—' : (i.pide.cantidad ?? 1) > 1 ? `${i.pide.direccion}–${i.pide.direccion + i.pide.cantidad! - 1}` : i.pide.direccion}</b></span><span><small>Tardó</small><b>{i.ms === null ? '—' : `${i.ms} ms`}</b></span>{i.pide.baudios ? <span><small>Baudios</small><b>{i.pide.baudios}</b></span> : null}</> : null}</div>
}
