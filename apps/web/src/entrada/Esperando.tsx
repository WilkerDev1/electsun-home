/** El hueco de una ficha que aún no ha llegado, o por qué no llega. */
import { fichaLista } from '../datos/app.ts'
import type { Item } from '../datos/flota.ts'
import { refrescar } from '../fuentes/motor.ts'
import { Carga } from '../ui/base'

export function Esperando({ x }: { x: Item }) {
  const m = fichaLista(x)
  return <div className="pu-ficha">{typeof m === 'string' ? <><p>{m}</p><button type="button" className="bt tono" onClick={refrescar}>Probar otra vez</button></> : <Carga t={64} />}</div>
}
