/**
 * Lo pendiente, con la app cerrada. La misma cola y la misma sesión que la app, sin pantallas: la abre el binario de Android
 * cuando hay red (`Subida.kt`) y se cierra en cuanto contesta. Nada de aquí puede traer React.
 */
import { fuenteApi } from './api.ts'
import { crearAvisos } from './problemas.ts'
import { crearSubidas } from './subidas.ts'
import { subeTodo } from './fondo.ts'

interface Canal { postMessage(t: string): void; onmessage: ((e: { data: string }) => void) | null }
const canal = (globalThis as { electsunSubida?: Canal }).electsunSubida
if (canal) {
  const sesion = new Promise<string>((si) => { canal.onmessage = (e) => si(e.data) }); canal.postMessage('sesion')
  const fuente = fuenteApi(import.meta.env.VITE_API ?? '/api')
  void sesion.then((token) => subeTodo({ fuente, subidas: crearSubidas(fuente), avisos: crearAvisos(fuente) }, token)).catch(() => 'queda' as const).then((r) => canal.postMessage(r))
}
