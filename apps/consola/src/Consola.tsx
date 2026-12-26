import { useCallback, useEffect, useState } from 'react'
import { EDIFICIOS } from '@/escena/catalogo'
import { REAL, useDia, usePlanta, verLugares, type Lugares } from './datos'
import { useManifiesto } from './equipos/Equipo'
import { Planta } from './planta/Planta'
import { Real } from './real/Real'
import { RelojEmulado } from './reloj'

const ELEGIDA = 'consola.planta'

export function Consola() {
  const [lugares, poner] = useState<Lugares | null>(null), [elegida, elegir] = useState<string | null>(null), [error, ponerError] = useState(false), m = useManifiesto()
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>, vivo = true
    const traer = async () => {
      try {
        const l = await verLugares()
        if (!vivo) return
        poner(l); ponerError(false)
        const pedida = new URLSearchParams(location.search).get('planta') ?? localStorage.getItem(ELEGIDA)
        elegir((a) => a ?? (pedida === REAL && l.real ? REAL : (l.lugares.find((p) => p.nombre === pedida) ?? l.lugares[0])?.nombre ?? null))
      } catch { ponerError(true); t = setTimeout(() => void traer(), 2000) }
    }
    void traer()
    return () => { vivo = false; clearTimeout(t) }
  }, [])
  const planta = usePlanta(elegida === REAL ? null : elegida), { detalle: d, mandar } = planta
  const dia = useDia(d ? elegida : null, d?.hora, d?.combinacion), mover = useCallback((hora: string) => mandar({ hora }), [mandar])
  const ir = useCallback((n: string, combinacion?: string) => {
    localStorage.setItem(ELEGIDA, n)
    elegir(n)
    if (combinacion) void fetch(`/plantas/${n}`, { method: 'POST', body: JSON.stringify({ combinacion }) }).then(() => verLugares()).then(poner).catch(() => {})
  }, [])
  useEffect(() => { document.title = elegida === REAL ? 'Inversor real' : d ? `Emulador: ${EDIFICIOS[d.escena].nombre}` : 'Emulador' }, [d?.escena, d === null, elegida])
  if (lugares && elegida === REAL) return <Real lugares={lugares} m={m} alIr={ir} />
  if (!lugares || !d) return <main className="espera"><span className="cargando" data-mal={error || undefined} role="status">{error ? 'El emulador no responde' : <span className="solo-voz">Abriendo la planta</span>}</span></main>
  return <RelojEmulado key={d.nombre} detalle={d} alMover={mover}><Planta {...planta} d={d} dia={dia} lugares={lugares} m={m} alIr={ir} /></RelojEmulado>
}
