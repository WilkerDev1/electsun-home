/** El interruptor: con EXPO_PUBLIC_API_URL habla con la API (p. ej. `/api`); sin ella, demostración en memoria. */
import type { Fuente } from './fuente'

export let fuente: Fuente
// Con `require` dentro del `if`, al exportar solo viaja la que se usa.
if (process.env.EXPO_PUBLIC_API_URL) fuente = (require('./api') as typeof import('./api')).fuenteApi(process.env.EXPO_PUBLIC_API_URL)
else fuente = (require('./demo/fuenteDemo') as typeof import('./demo/fuenteDemo')).fuenteDemo()
