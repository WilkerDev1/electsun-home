import { sigueBordes } from './bordes.ts'
import { sigueCorridos } from './asoma.ts'
import { atiendeAtras } from './gesto.ts'
import { esApp } from './puente.ts'
import { vigilaVersion } from './novedad.ts'
import { alTocar } from './tocar.ts'
import { sigueTacto } from './tacto.ts'
import { sigueLetra } from './letra.ts'
import { sigueTeclado } from './teclado.ts'
import { atiendeEnlaces } from '../ui/enlaces.tsx'

/** Lo que se conecta al arrancar dentro de la app de Android. En el navegador, nada. */
export function arrancaApp() {
  if (!esApp) return
  document.documentElement.dataset.app = 'android'; sigueLetra(); sigueBordes(); atiendeAtras(); sigueTeclado(); sigueTacto(); sigueCorridos(); alTocar(); atiendeEnlaces(); vigilaVersion()
}
