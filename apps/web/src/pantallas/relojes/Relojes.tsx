/** Los relojes de quien está dentro: la celda de Ajustes y la hoja donde se escribe el código que enseña el reloj. */
import { useEffect, useState } from 'react'
import { usar } from '../../contexto'
import { emparejaReloj, miraReloj, misRelojes, ponReloj, quitaReloj, usePedidoReloj, type MiReloj, type PedidoReloj } from '../../datos/relojes.ts'
import { Icono } from '../../iconos'
import { nombreReloj, useRelojesPuestos } from '../../nativo/relojes.ts'
import { Carga, Insignia } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'
import './relojes.css'

export function MisRelojes() {
  usar(); const L = misRelojes(), hay = Array.isArray(L) ? L : [], P = useRelojesPuestos()
  // Con uno conectado al teléfono, que el servidor no conteste no quita nada: no se enseña como fallo.
  const invita = !hay.length && !(P.length && !Array.isArray(L))
  return <section className="celda ca-app rj" aria-label="Relojes">
    <div className="cabeza"><h2>Reloj</h2>{hay.length > 0 && <button type="button" className="bt chico tono" onClick={() => ponReloj({})}><Icono n="mas" t={18} />Otro</button>}</div>
    {P.map((r) => <div key={r.id} className="ca-app-q"><Insignia n="reloj" de="circulo" a="galleta9" t={44} fondo={r.conectado ? 'var(--bienCaja)' : 'var(--celda3)'} /><span className="crece"><b className="corta">{nombreReloj(r.nombre)}</b><small className="tinta2">{r.conectado ? 'Conectado a este teléfono' : 'Sin conexión con este teléfono'}</small></span></div>)}
    {hay.map((r) => <Fila key={r.id} r={r} doble={P.length > 0} />)}
    {invita && <div className="ca-app-q">{L === null ? <Carga t={44} gira /> : <Insignia n="reloj" de="galleta9" a="circulo" t={44} fondo="var(--celda3)" />}<span className="crece"><b>{typeof L === 'string' ? 'No se pudo cargar' : 'Que funcione sin el teléfono cerca'}</b><small className="tinta2">{typeof L === 'string' ? L : 'Con el código que sale en el reloj'}</small></span>{L !== null && <button type="button" className="bt chico tono" onClick={() => ponReloj({})}>Vincular</button>}</div>}
  </section>
}
/** `doble`: también hay relojes conectados al teléfono; se dice que este entra por su cuenta. */
function Fila({ r, doble }: { r: MiReloj; doble: boolean }) {
  const { avisar } = usar(), [seguro, preguntar] = useState(false), [va, ir] = useState(false)
  const quita = async () => { ir(true); const m = await quitaReloj(r.id); ir(false); preguntar(false); avisar(m ?? 'Reloj quitado') }
  return <div className="ca-app-q"><Insignia n="reloj" de="circulo" a="galleta9" t={44} fondo="var(--bienCaja)" /><span className="crece"><b className="corta">{seguro ? '¿Quitarlo?' : r.nombre}</b><small className="tinta2">{seguro ? 'Saldrá de tu cuenta' : doble ? `Por su cuenta · ${r.visto}` : r.visto}</small></span>
    {seguro ? <><button type="button" className="bt chico tono" onClick={() => preguntar(false)}>No</button><button type="button" className="bt chico mal" disabled={va} onClick={() => void quita()}>Quitar</button></> : <button type="button" className="bt chico tono" aria-label={`Quitar ${r.nombre}`} onClick={() => preguntar(true)}>Quitar</button>}</div>
}

/** La hoja, desde cualquier sitio: se abre con `ponReloj`, o sola al llegar por el enlace del reloj. */
export function EmparejaReloj() {
  const { ancha } = usar(), p = usePedidoReloj(), cerrar = () => ponReloj(null)
  return <Capa abierta={!!p} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} nombre="Vincular un reloj" clase="cl-capa">{p && <Hoja key={p.vez ?? 0} p={p} cerrar={cerrar} />}</Capa>
}
const N = 6
function Hoja({ p, cerrar }: { p: PedidoReloj; cerrar: () => void }) {
  const [codigo, poner] = useState(p.codigo ?? ''), [de, ponDe] = useState<string | null>(null), [mal, fallar] = useState<string | null>(null), [va, ir] = useState(false), [hecho, listo] = useState(false)
  const escribe = (t: string) => { const c = t.replace(/\D/g, '').slice(0, N); poner(c); ponDe(null); fallar(null) }
  // Con las seis cifras se pregunta de qué reloj son; lo que llegue de un código que ya no está escrito no cuenta.
  useEffect(() => {
    if (codigo.length < N) return
    let sigue = true
    void miraReloj(codigo).then((r) => { if (!sigue) return; if ('mal' in r) fallar(r.mal); else ponDe(r.nombre) })
    return () => { sigue = false }
  }, [codigo])
  const manda = async () => { if (va || !de) return; ir(true); const m = await emparejaReloj(codigo); ir(false); if (m) { ponDe(null); fallar(m) } else listo(true) }
  return <form className="cl-h vi-hoja rj-h" noValidate onSubmit={(e) => { e.preventDefault(); void (hecho ? cerrar() : manda()) }}>
    <h2 className="titular">{hecho ? 'Listo' : 'Vincular un reloj'}</h2>
    <div className="rj-esfera" data-paso={hecho ? 'listo' : de ? 'visto' : mal ? 'mal' : 'escribe'}>
      <svg viewBox="0 0 200 200" aria-hidden="true">{Array.from({ length: N }, (_, i) => <path key={i} pathLength={1} className={i < codigo.length ? 'on' : ''} d={arco(i)} />)}</svg>
      {hecho ? <span className="rj-in"><Icono n="hecho" t={52} /></span> : <label className="rj-in"><span className="oculto">Código de 6 números</span><input name="codigo" inputMode="numeric" autoComplete="off" autoFocus={!p.codigo} maxLength={N} placeholder="000000" value={codigo} aria-invalid={!!mal} onChange={(e) => escribe(e.target.value)} /></label>}
    </div>
    <p className={`rj-q ${mal ? 'mal' : ''}`} role="status" aria-live="polite">{mal ?? (hecho ? <>{de} entra solo en unos segundos</> : de ? <b>{de}</b> : codigo.length === N ? 'Buscando el reloj' : 'El número que sale en tu reloj')}</p>
    <div className="vi-hb">{hecho ? <button type="submit" className="bt en-sol crece">Cerrar</button> : <><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={!de || va}>{va ? 'Vinculando' : 'Vincular'}</button></>}</div>
  </form>
}
/** Un sexto del borde de la esfera, con su hueco: se enciende uno por cifra. */
function arco(i: number) {
  const a = (g: number) => { const r = ((g - 90) * Math.PI) / 180; return `${(100 + 90 * Math.cos(r)).toFixed(2)} ${(100 + 90 * Math.sin(r)).toFixed(2)}` }, desde = i * 60 + 5
  return `M${a(desde)}A90 90 0 0 1 ${a(desde + 50)}`
}
