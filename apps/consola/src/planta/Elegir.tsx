import { EDIFICIOS } from '@/escena/catalogo'
import { useState } from 'react'
import { REAL, type Lugares } from '../datos'
import { Equipo, estadoDe, huecosDe, modulosDe, piezaDe, vistaDe, type Manifiesto } from '../equipos/Equipo'
import { Hoja } from '../ui/Hoja'
import { DeVerdad, Simulada } from '../ui/piezas'
import { Signo } from '../ui/Signo'

type Combinacion = Lugares['lugares'][number]['combinaciones'][number]
const n = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 1 })

/** Los equipos de una combinación juntos: tantas baterías como lleva. */
export function Conjunto({ m, c }: { m: Manifiesto | null; c: Combinacion }) {
  const pieza = c.bateria && piezaDe(m, c.bateria), tiene = c.bateria?.cantidad ?? 0, pila = estadoDe(m, pieza, tiene), cuantas = pila || huecosDe(vistaDe(m, pieza)).length ? Math.min(1, tiene) : Math.min(3, tiene)
  return (
    <span className="conjunto" aria-hidden data-baterias={cuantas}>
      <Equipo m={m} pieza={piezaDe(m, c.panel)} clase="p" /><Equipo m={m} pieza={piezaDe(m, c.inversor)} capas={['pantalla', 'luz-bien']} clase="i" />
      {Array.from({ length: cuantas }, (_, k) => <Equipo key={k} m={m} pieza={pieza} {...(pila && { estado: pila })} capas={['interior', 'luz-bien']} nivel={(c.soc ?? 70) / 100} {...modulosDe(m, c.bateria)} clase="b" />)}
    </span>
  )
}

/** Elegir se hace mirando: el edificio, y los equipos que puede llevar. */
export function Elegir({ lugares, planta, combinacion, cambiandoA, noche, m, alElegir, alCerrar }: { lugares: Lugares; planta: string; combinacion: string | null; cambiandoA: string | null; noche: boolean; m: Manifiesto | null; alElegir: (planta: string, combinacion?: string) => void; alCerrar: () => void }) {
  const [vista, ver] = useState(planta), l = lugares.lugares.find((x) => x.nombre === vista), r = lugares.real
  return (
    <Hoja titulo="Planta" clase="elegir" entera alCerrar={alCerrar}>
      <div className="cuerpo">
        {r ? (
          <button type="button" className="de-verdad-elegir" aria-pressed={planta === REAL} onClick={() => { if (planta === REAL) alCerrar(); else alElegir(REAL) }}>
            <img src={String(noche ? EDIFICIOS[r.escena].noche : EDIFICIOS[r.escena].dia)} alt="" /><span><b>{r.nombre ?? 'Inversor real'}</b><small><i className="punto" data-vivo={r.leyendo || undefined} />{r.leyendo ? 'En vivo' : 'Sin lecturas'}</small></span><DeVerdad />
          </button>
        ) : <p className="dice">Sin Link real</p>}
        <h3 className="grupo-titulo"><Simulada dicho="Simuladas" /></h3>
        <div className="edificios" role="radiogroup" aria-label="Plantas simuladas">
          {lugares.lugares.map((x) => { const e = EDIFICIOS[x.escena]; return (
            <button key={x.nombre} type="button" role="radio" aria-checked={vista === x.nombre} onClick={() => ver(x.nombre)}><img src={String(noche ? e.noche : e.dia)} alt="" /><b>{e.nombre}</b></button>
          ) })}
        </div>
        {l ? (
          <div className="combinaciones" role="radiogroup" aria-label="Equipos">
            {l.combinaciones.map((c) => { const esta = vista === planta && c.id === combinacion; return (
              <button key={c.id} type="button" role="radio" aria-checked={esta} data-poniendo={(vista === planta && cambiandoA === c.id) || undefined} onClick={() => alElegir(vista, c.id)} aria-label={`${c.marca} ${c.inversor.nombre}${c.bateria ? ` con ${c.bateria.cantidad} ${c.bateria.marca} ${c.bateria.nombre}` : ' sin batería'}`}>
                <Conjunto m={m} c={c} />
                <span className="marca"><b>{c.marca}</b>{esta ? <Signo n="listo" t={18} /> : null}<small>{c.inversor.nombre}</small></span>
                <span className="cifras"><span><Signo n="panel" t={15} />{n(c.kwp)}<i>kWp</i></span><span><Signo n="chip" t={15} />{n(Number(c.inversor.datos.powerKW ?? 0))}<i>kW</i></span>{c.bateria ? <span><Signo n="bateria" t={15} />{n(c.bateria.kwh)}<i>kWh</i></span> : null}</span>
                {c.bateria && c.bateria.marca !== c.marca ? <small className="con">{c.bateria.marca}</small> : null}
              </button>
            ) })}
          </div>
        ) : null}
      </div>
    </Hoja>
  )
}
