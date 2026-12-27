/** Va el primero de todos: pone el binario de mentira antes de que nadie pregunte si está. Solo al desarrollar y con `?movil=1`, que se recuerda en la pestaña. */
import { mentira } from './mentira.ts'
if (import.meta.env?.DEV && typeof location !== 'undefined') {
  const v = new URLSearchParams(location.search).get('movil'); if (v) sessionStorage.setItem('movil', v)
  if (sessionStorage.getItem('movil') === '1') mentira()
}
export {}
