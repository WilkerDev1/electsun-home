import { useCallback, useEffect, useState } from 'react'
import { EDIFICIOS } from '@/escena/catalogo'
import { REAL, useDia, usePlanta, verLugares, type Lugares } from './datos'
import { useManifiesto } from './equipos/Equipo'
import { Planta } from './planta/Planta'
import { Real } from './real/Real'
import { RelojEmulado } from './reloj'

/** Lo que se eligió cuando real y simuladas no se distinguían (`consola.planta`) ya no cuenta. */
const ELEGIDA = 'consola.sitio'

export function Consola() {
  const [sinReal, avisar] = useState(false), [lugares, poner] = useState<Lugares | null>(null), [elegida, elegir] = useState<string | null>(null), [error, ponerError] = useState(false), m = useManifiesto()
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>, vivo = true
    const traer = async () => {
      try {
        const l = await verLugares()
        if (!vivo) return
        poner(l); ponerError(false)
        const pedida = new URLSearchParams(location.search).get('planta') ?? localStorage.getItem(ELEGIDA)
        const suya = pedida === REAL ? (l.real ? REAL : undefined) : l.lugares.find((p) => p.nombre === pedida)?.nombre
        // Se pidió la de verdad y no hay Link que la lea: se abre una simulada, con la lista delante para que se vea.
        avisar(pedida === REAL && !l.real)
        // Si no se ha elegido otra, manda el inversor de verdad.
        elegir((a) => a ?? suya ?? (l.real?.leyendo ? REAL : l.lugares[0]?.nombre ?? null))
      } catch { ponerError(true); t = setTimeout(() => void traer(), 2000) }
    }
    void traer()
    return () => { vivo = false; clearTimeout(t) }
  }, [])
  const planta = usePlanta(elegida === REAL ? null : elegida), { detalle: d, mandar } = planta
  const dia = useDia(d ? elegida : null, d?.hora, d?.combinacion), mover = useCallback((hora: string) => mandar({ hora }), [mandar])
  const ir = useCallback((n: string, combinacion?: string) => {
    localStorage.setItem(ELEGIDA, n)
    elegir(n); avisar(false)
    if (combinacion) void fetch(`/plantas/${n}`, { method: 'POST', body: JSON.stringify({ combinacion }) }).then(() => verLugares()).then(poner).catch(() => {})
  }, [])
  useEffect(() => { document.title = elegida === REAL ? lugares?.real?.nombre ?? 'Inversor real' : d ? `${EDIFICIOS[d.escena].nombre} simulada` : 'Consola' }, [d?.escena, d === null, elegida, lugares?.real?.nombre]) // eslint-disable-line react/exhaustive-deps
  if (lugares && elegida === REAL) return <Real lugares={lugares} m={m} alIr={ir} />
  if (!lugares || !d) return <main className="espera"><span className="cargando" data-mal={error || undefined} role="status">{error ? 'El emulador no responde' : <span className="solo-voz">Abriendo la planta</span>}</span></main>
  return <RelojEmulado key={d.nombre} detalle={d} alMover={mover}><Planta {...planta} d={d} dia={dia} lugares={lugares} m={m} alIr={ir} sinReal={sinReal} /></RelojEmulado>
}
