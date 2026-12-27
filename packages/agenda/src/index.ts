/** La agenda del equipo: cuatro preguntas (`jornada`, `porAgendar`, `proponer`, `remedios`) y una forma de cambiarla (`aplicar`). Ver `docs/agenda.md`. */
export type * from './tipos.ts'
export { jornada, kmEntre } from './jornada.ts'
export { porAgendar } from './por-agendar.ts'
export { descartar, huecosDe, ordenA, poner, proponer, remedios, type Libre, type Sitio } from './opciones.ts'
export { aplicar, decidir, type Resultado } from './decision.ts'
export { mensajeCliente, mensajeTecnico, type Detalle } from './mensajes.ts'
export { feriado, feriados } from './feriados.ts'
export { alrededor, aprox, cuando, diaDe, duracion, enPalabras, enPunto, hora, instante, MANANA, minutoDe, TARDE } from './tiempo.ts'
