/** Los relojes de quien está dentro: la celda de Ajustes y la hoja donde se escribe el código, para un reloj sin nuestra app en su teléfono. */
import { useEffect, useState } from 'react'
import { usar } from '../../contexto'
import { emparejaReloj, miraReloj, misRelojes, ponReloj, quitaReloj, refrescaRelojes, usePedidoReloj, type PedidoReloj } from '../../datos/relojes.ts'
import { Icono } from '../../iconos'
import { ponRelojPuesto, quitaRelojes } from '../../nativo/puente.ts'
import { juntaRelojes, useRelojesPuestos, type UnReloj } from '../../nativo/relojes.ts'
import { Insignia } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'
import './relojes.css'

/** Sin ninguno no sale nada: el reloj entra solo al abrir su app cerca del teléfono, y no hay nada que hacer aquí. */
export function MisRelojes() {
  usar(); const C = misRelojes(), [P, mira] = useRelojesPuestos(), L = juntaRelojes(P, Array.isArray(C) ? C : [])
  // Lo del teléfono cambió (entró con su sesión, lo quitaron): lo de la cuenta también.
  const suyos = P.map((p) => p.vinculo ?? '').join(); useEffect(() => { if (suyos) refrescaRelojes() }, [suyos])
  return L.length > 0 && <section className="celda ca-app rj" aria-label="Relojes">
    <div className="cabeza"><h2>Reloj</h2></div>
    {L.map((r) => <Fila key={r.id} r={r} mira={mira} />)}
  </section>
}
function Fila({ r, mira }: { r: UnReloj; mira: () => void }) {
  const { avisar } = usar(), [seguro, preguntar] = useState(false), [va, ir] = useState(false)
  // Primero su sesión: si eso no se pudo, sigue entero y se puede repetir.
  const pon = async (si: boolean) => {
    ir(true); let m = !si && r.cuenta ? await quitaReloj(r.cuenta) : null
    if (!m && r.puesto && quitaRelojes && !(await ponRelojPuesto(r.puesto, si))) m = 'No se pudo. Prueba otra vez'
    ir(false); preguntar(false); mira(); avisar(m ?? (si ? 'Reloj conectado' : 'Reloj quitado'))
  }
  const puede = r.puesto ? quitaRelojes : true
  return <div className="ca-app-q"><Insignia n="reloj" de="circulo" a="galleta9" t={44} fondo={r.bien ? 'var(--bienCaja)' : 'var(--celda3)'} /><span className="crece"><b className="corta">{seguro ? '¿Quitarlo?' : r.nombre}</b><small className="tinta2">{seguro ? 'Saldrá de tu cuenta' : r.estado}</small></span>
    {!puede ? null : r.quitado ? <button type="button" className="bt chico tono" disabled={va} onClick={() => void pon(true)}>Conectar</button>
      : seguro ? <><button type="button" className="bt chico tono" onClick={() => preguntar(false)}>No</button><button type="button" className="bt chico mal" disabled={va} onClick={() => void pon(false)}>Quitar</button></>
        : <button type="button" className="bt chico tono" aria-label={`Quitar ${r.nombre}`} onClick={() => preguntar(true)}>Quitar</button>}</div>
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
