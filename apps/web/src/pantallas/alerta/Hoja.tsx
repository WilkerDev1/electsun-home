/** La ficha de una alerta encima de lo que se esté viendo: de abajo en el teléfono, a un lado en la oficina. */
import { useEffect, useRef } from 'react'
import { usarQuieto } from '../../contexto'
import { BotonIcono, Carga } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'
import { abreAlerta, cierraAlerta, useAbierta } from './abre.ts'
import { Ficha } from './Ficha'

export function HojaAlerta() {
  const q = useAbierta(), { ancha, ver } = usarQuieto(), caja = useRef<HTMLDivElement>(null)
  // Al cambiar de pantalla no se queda abierta encima de la nueva.
  useEffect(() => cierraAlerta, [ver.id, ver.de, ver.eq])
  // Al pasar a otra de las veces se empieza por arriba.
  useEffect(() => { for (let n = caja.current?.parentElement; n && n !== document.body; n = n.parentElement) n.scrollTop = 0 }, [q?.id])
  return <Capa abierta={!!q} cerrar={cierraAlerta} lado={ancha ? 'der' : 'abajo'} entera nombre="Alerta" clase="alt-capa">{q && <div ref={caja} className="alt-hoja">{ancha && <header><BotonIcono n="cerrar" nombre="Cerrar" onClick={cierraAlerta} /></header>}<Ficha key={q.id} sistema={q.sistema} id={q.id} elegir={(id) => abreAlerta(q.sistema, id)} /></div>}</Capa>
}
/** La dirección `/alerta/<sistema>/<alerta>`, la de un aviso del teléfono: abre la ficha sobre su sistema. */
export function AlertaSuelta() {
  const { ver, papel, ir, ponerSistema } = usarQuieto()
  useEffect(() => { const { de, eq } = ver; if (!de) return ir({ id: 'inicio' }, true); if (papel === 'cliente') { ponerSistema(de); ir({ id: 'inicio' }, true) } else ir({ id: 'sistema', de }, true); if (eq) setTimeout(() => abreAlerta(de, eq), 60) }, []) // eslint-disable-line
  return <Carga />
}
