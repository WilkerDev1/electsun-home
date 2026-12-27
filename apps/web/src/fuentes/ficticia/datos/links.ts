/** El gemelo ficticio de `src/datos/links.ts`. */
import type { LinkFila } from '../../../datos/links.ts'
import { FLOTA, linkDeItem } from './flota.ts'
export const linksFlota = (): LinkFila[] | null => FLOTA.map((x) => { const k = linkDeItem(x), hay = !x.sinLink; return { id: x.id, x: x as LinkFila['x'], sistema: x.id, nombre: x.nombre, enLinea: hay ? k.enLinea : null, lleva: hay && !k.enLinea ? '1 h' : '', desde: hay && !k.enLinea ? 'Hoy, 10:52 am' : null, callado: k.enLinea ? -1 : 1, inversor: hay ? x.inversor : null, version: hay ? '1.4.0' : null, via: k.via, dbm: k.dbm, cola: k.enLinea ? 0 : null, llegan: null, ultima: null, tecnico: null } })
