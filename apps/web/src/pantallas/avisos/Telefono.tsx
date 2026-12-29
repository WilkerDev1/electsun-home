/** Si los avisos llegan a este teléfono y, si no, qué falta. En el navegador, a qué teléfonos llegan. */
import { useEffect, useState } from 'react'
import { usar } from '../../contexto'
import { pruebaAviso, type MisAvisos } from '../../datos/avisos.ts'
import type { NombreIcono } from '../../iconos'
import { mira as buscaVersion } from '../../nativo/novedad.ts'
import { avisos, esApp, type CanalAvisos, type EstadoAvisos } from '../../nativo/puente.ts'
import { Carga, Insignia } from '../../ui/base'

const CANAL: [CanalAvisos, string][] = [['mio', 'Los míos'], ['grave', 'Fallas graves'], ['aviso', 'Avisos'], ['trabajo', 'Trabajo'], ['silencio', 'Sin sonido']]
/** Lo que tarda el servidor en soltar el de prueba. */
const PRUEBA = 17_000

export function Telefono({ A }: { A: MisAvisos | null }) {
  const { avisar } = usar(), [e, poner] = useState<EstadoAvisos | null | undefined>(undefined), [va, ir] = useState(false)
  const lee = () => { if (avisos.hay) void avisos.estado().then(poner) }
  // Al volver de los ajustes de Android puede haber cambiado.
  useEffect(() => { lee(); const f = () => { if (document.visibilityState === 'visible') lee() }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f) }, [])
  const activa = async () => { ir(true); await avisos.pide(); const x = await avisos.estado(); poner(x); ir(false); if (x?.permiso === 'dado') void avisos.mira() }
  const prueba = async () => {
    ir(true); const n = await pruebaAviso(); ir(false)
    if (typeof n === 'string') return avisar(n)
    if (!n) return avisar('Aún no hay ningún teléfono apuntado')
    avisar('Va en camino: menos de un minuto')
    // A este no se le puede despertar: que pregunte él.
    if (avisos.hay && e && !e.despierta) setTimeout(() => void avisos.mira(), PRUEBA)
  }
  const n = A?.aparatos.n ?? 0, probar = { t: 'Probar', al: prueba }
  const q: { t: string; d?: string; n: NombreIcono; bien?: boolean; boton?: { t: string; al: () => unknown; sol?: boolean } } = !esApp ? { t: 'Los avisos llegan a la app del teléfono', d: !A ? '—' : n ? `Puesta en ${n} ${n === 1 ? 'teléfono' : 'teléfonos'}` : 'En ningún teléfono todavía', n: 'telefono', bien: n > 0, boton: n ? probar : undefined }
    : !avisos.hay ? { t: 'Actualiza la app para recibir avisos', n: 'descargar', boton: { t: 'Buscar', al: buscaVersion, sol: true } }
    : !e ? { t: 'No se sabe si llegan a este teléfono', n: 'campana', boton: { t: 'Reintentar', al: lee } }
    : e.permiso === 'no' ? { t: 'Que te avise con la app cerrada', n: 'campana', boton: { t: 'Activar', al: activa, sol: true } }
    : e.permiso === 'nunca' ? { t: 'Android tiene apagados los avisos', n: 'campanano', boton: { t: 'Abrir ajustes', al: () => avisos.ajustes(), sol: true } }
    : { t: 'Llegan a este teléfono', d: e.despierta ? undefined : 'Pueden tardar unos 15 minutos', n: 'hecho', bien: true, boton: probar }
  const mudos = e?.permiso === 'dado' ? CANAL.filter(([k]) => e.canales[k] === false) : []
  return <section className="bloque" aria-label="Este teléfono"><div className="celda ca-app">{avisos.hay && e === undefined ? <Carga t={44} gira /> : <div className="ca-app-q"><Insignia n={q.n} de={q.boton?.sol ? 'galleta9' : 'circulo'} a="circulo" t={44} fondo={q.boton?.sol ? 'var(--sol)' : q.bien ? 'var(--bienCaja)' : 'var(--celda3)'} tinta={q.boton?.sol ? '#2B1700' : undefined} /><span className="crece"><b>{q.t}</b>{q.d && <small className="tinta2">{q.d}</small>}</span>{q.boton && <button type="button" className={`bt chico ${q.boton.sol ? 'en-sol' : 'tono'}`} disabled={va} onClick={() => void q.boton!.al()}>{q.boton.t}</button>}</div>}</div>
    {mudos.map(([k, t]) => <div key={k} className="celda ca-app"><div className="ca-app-q"><Insignia n="campanano" de="circulo" a="circulo" t={44} fondo="var(--solCaja)" tinta="var(--sobreSol)" /><span className="crece"><b>«{t}», apagado en Android</b></span><button type="button" className="bt chico tono" onClick={() => void avisos.ajustes(k)}>Ajustes</button></div></div>)}</section>
}
