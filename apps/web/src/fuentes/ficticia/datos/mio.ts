/** El gemelo ficticio de `src/datos/mio.ts`. */
import type { DiaMio, MiSolicitud } from '../../../datos/mio.ts'
export const misSolicitudes = (): MiSolicitud[] | string | null => [
  { id: 'q1', de: '', sistema: null, que: 'Mantenimiento', detalle: 'Los paneles tienen polvo', cuando: '10 ene, 9:15 am', estado: 'condia', dice: 'Vamos el 15 ene', visita: null },
  { id: 'q2', de: '', sistema: null, que: 'Problema', detalle: 'La batería no cargaba', cuando: '2 dic, 4:40 pm', estado: 'atendida', dice: 'Atendida', visita: null },
]
export const miHorario = (): { dias: DiaMio[]; propio: boolean } | null => ({ propio: false, dias: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map((t, i) => ({ t, de: i < 5 ? '8 am a 5 pm' : i === 5 ? '8 am a 12 pm' : null })) })
