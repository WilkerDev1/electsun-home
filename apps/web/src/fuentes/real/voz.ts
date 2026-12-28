/** La voz de la oficina mientras mira como cliente: solo para lo que toca su disposición (`DE_OFICINA` en `api.ts`). La pone `entrada.ts`. */
import type { fuenteApi } from './api.ts'

type Voz = ReturnType<typeof fuenteApi>['propia']
let voz: Voz | null = null
export const ponVozPropia = (v: Voz) => { voz = v }
export const conVozPropia: Voz = (n, p) => { if (!voz) throw new Error('sin sesión'); return voz(n, p) }
