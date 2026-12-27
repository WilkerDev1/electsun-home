import { sigueBordes } from './bordes.ts'
import { sigueCorridos } from './asoma.ts'
import { atiendeAtras } from './gesto.ts'
import { esApp, listo } from './puente.ts'
import { alTocar } from './tocar.ts'
import { sigueTacto } from './tacto.ts'
import { sigueLetra } from './letra.ts'
import { sigueTeclado } from './teclado.ts'

/** Lo que se conecta al arrancar dentro de la app de Android. En el navegador, nada. */
export function arrancaApp() {
  if (!esApp) return
  document.documentElement.dataset.app = 'android'; sigueLetra(); sigueBordes(); atiendeAtras(); sigueTeclado(); sigueTacto(); sigueCorridos(); alTocar()
}
let dicho = false
/** Las pantallas ya se ven: el paquete vale. Si una se rompió al abrir (`Red`, en `entrada/Puerta.tsx`), no se dice, y el binario vuelve al de antes. */
export function yaSeVe() { if (dicho) return; requestAnimationFrame(() => requestAnimationFrame(() => { if (dicho || document.querySelector('[data-roto]')) return; dicho = true; void listo() })) }
