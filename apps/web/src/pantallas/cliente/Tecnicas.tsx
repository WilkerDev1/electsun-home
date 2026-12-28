/** Las tarjetas más técnicas, las mismas de la ficha de Electsun, en la pantalla de un cliente al que la oficina se las ofreció. */
import { useMemo, useState } from 'react'
import { usarQuieto } from '../../contexto'
import { itemDelCliente } from '../../datos/papeles.ts'
import { nuevoTramo } from '../../graficas/useZoom'
import { inicial } from '../../graficas/ventana.ts'
import { Analisis, INICIAL } from '../sistema/Analisis'
import { Llegada } from '../sistema/Secciones'
import { Strings, Vatios } from '../sistema/Sistema'

export function Tecnica({ que }: { que: 'analisis' | 'strings' | 'vatios' | 'llegada' }) {
  const { sistema: s, dia, fin, ancha } = usarQuieto(), x = useMemo(() => itemDelCliente(s), [s]), [sel, elegir] = useState<string | null>(null), [ve, poner] = useState<string[]>(INICIAL), tramo = useMemo(() => nuevoTramo(inicial(dia.pv, fin)), [s.id]), tocar = (id: string) => elegir((q) => (q === id ? null : id)) // eslint-disable-line -- el tramo es de quien lo mueve
  if (que === 'analisis') return <div className="tec-an"><Analisis x={x} ve={ve} poner={poner} tramo={tramo} movil={!ancha} /></div>
  if (que === 'strings') return <Strings x={x} f={{ sel, tramo }} tocar={tocar} />
  if (que === 'vatios') return <Vatios f={{ sel }} tocar={tocar} />
  return <div className="bloque llena"><Llegada x={x} /></div>
}
