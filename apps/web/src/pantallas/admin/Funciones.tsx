/** «Funciones en prueba»: apagar lo que aún está verde para ver la app sin ello. Solo quien da accesos. */
import { useState } from 'react'
import { usar } from '../../contexto'
import { daAccesos } from '../../datos/cuentas.ts'
import { cambiaFunciones, interruptores, type Funcion, type Interruptor } from '../../datos/funciones.ts'
import { Icono } from '../../iconos'
import { Carga } from '../../ui/base'

const cuando = (iso: string) => new Intl.DateTimeFormat('es-DO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Santo_Domingo' }).format(new Date(iso))
const Llave = ({ t, on, va, al, grupo }: { t: string; on: boolean; va: boolean; al: () => void; grupo?: boolean }) =>
  <div className={`mas-m fnp-s ${grupo ? 'fnp-gr' : ''}`}><button type="button" role="switch" aria-checked={on} disabled={va} onClick={al}><span className="crece">{t}</span><i /></button></div>

export function FuncionesEnPrueba() {
  if (!daAccesos()) return null
  return <Lista />
}
function Lista() {
  const { avisar } = usar(), L = interruptores(), [va, ir] = useState(false)
  // Lo que se va a apagar y espera un sí.
  const [pide, pedir] = useState<{ de: string; ids: Funcion[] } | null>(null)
  const cambia = async (ids: Funcion[], on: boolean, deshacer = true) => {
    ir(true)
    try {
      await cambiaFunciones(ids, on)
      avisar(on ? 'Encendido' : 'Apagado', deshacer ? () => void cambia(ids, !on, false) : undefined)
    } catch (e) { avisar(e instanceof Error && e.message ? e.message : 'No se pudo. Prueba otra vez.') }
    ir(false); pedir(null)
  }
  const toca = (de: string, F: Interruptor[]) => {
    const encendidas = F.filter((f) => f.encendida)
    // Con todo encendido se apaga, diciendo antes qué deja de verse; si falta alguna, se enciende.
    if (encendidas.length === F.length) pedir({ de, ids: encendidas.map((f) => f.id) })
    else void cambia(F.filter((f) => !f.encendida).map((f) => f.id), true)
  }
  const confirma = (de: string) => {
    if (pide?.de !== de || !L) return null
    const cuenta = L.filter((f) => pide.ids.includes(f.id)).flatMap((f) => f.cuenta)
    return <div className="ad-can" role="alert"><b className="subtitulo">¿Apagar {de.toLowerCase()}?</b><p className="etiqueta">{cuenta.length ? `${cuenta.join(', ')}. ` : ''}Deja de verse; no se borra nada.</p><div className="fila"><button type="button" className="bt chico tono crece" onClick={() => pedir(null)}>Volver</button><button type="button" className="bt chico en-sol crece" disabled={va} onClick={() => void cambia(pide.ids, false)}>Apagar</button></div></div>
  }
  return <div className="bloque fnp"><div className="celda"><div className="cabeza"><h2>Funciones en prueba</h2></div>{!L && <Carga />}</div>
    {L && [...new Set(L.map((f) => f.grupo))].map((g) => {
      const F = L.filter((f) => f.grupo === g)
      return <div key={g} className="celda fnp-g">
        <Llave grupo t={g} on={F.every((f) => f.encendida)} va={va} al={() => toca(g, F)} />
        {confirma(g)}
        {F.map((f) => <div key={f.id} className="fnp-f">
          <Llave t={f.nombre} on={f.encendida} va={va} al={() => toca(f.nombre, [f])} />
          {confirma(f.nombre)}
          {f.cambio && <small className="tinta2">{f.encendida ? 'Encendida' : 'Apagada'} por {f.cambio.quien}, {cuando(f.cambio.cuando)}</small>}
          {f.preguntas.length > 0 && <details><summary><Icono n="ayuda" t={15} />Falta por saber ({f.preguntas.length})<Icono n="abajo" t={15} /></summary><ul>{f.preguntas.map((q) => <li key={q}>{q}</li>)}</ul></details>}
        </div>)}
      </div>
    })}
  </div>
}
