import { leer } from './lectura.ts'
import type { Agenda, Fila } from './tipos.ts'

/** Lo que no tiene visita puesta: una fila por casa. Primero lo grave; después, quien más lleva esperando y lo que toca antes. */
export function porAgendar(a: Agenda): Fila[] {
  const L = leer(a)
  return a.casas.flatMap((casa): Fila[] => {
    const v = L.abierta(casa.id), motivos = L.porQue(casa.id)
    if (!motivos.length || (v && L.de(v).estado !== 'por_agendar')) return []
    return [{
      casa: casa.id, visita: v?.id ?? null, motivos, grave: motivos.some((m) => m.grave), desde: Math.min(...motivos.map((m) => m.desde)),
      minutos: L.minutosDe(motivos, v), vuelve: L.vuelve(casa.id, motivos),
    }]
  }).sort((x, y) => +y.grave - +x.grave || x.desde - y.desde || (x.casa < y.casa ? -1 : 1))
}
