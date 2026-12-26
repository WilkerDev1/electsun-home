export interface Paso { direccion: number; cantidad: number; que: string }
/** El primer contacto con un equipo que nunca se ha leído: una pregunta de cada cosa, en este orden y una sola vez. */
export const PRIMER_CONTACTO: Record<string, { sonda: Paso; identidad: Paso[]; datos: Paso[]; completa: Paso[] }> = {
  'weco-xts': {
    // Por Bluetooth nadie ha hablado antes con él: va sola y por delante, un registro que se reconoce a simple vista.
    sonda: { direccion: 0x131a, cantidad: 1, que: 'tensión de red' },
    identidad: [
      { direccion: 0x1a00, cantidad: 8, que: 'modelo' },
      { direccion: 0x1a10, cantidad: 8, que: 'número de serie' },
      { direccion: 0x1a18, cantidad: 1, que: 'versión del protocolo' },
    ],
    datos: [
      { direccion: 0x1010, cantidad: 14, que: 'paneles, temperatura y estado' },
      { direccion: 0x2000, cantidad: 11, que: 'batería' },
      { direccion: 0x1300, cantidad: 12, que: 'red y casa' },
      { direccion: 0x131a, cantidad: 1, que: 'tensión de red' },
      { direccion: 0x1338, cantidad: 1, que: 'frecuencia de red' },
      { direccion: 0x1353, cantidad: 8, que: 'salida de respaldo' },
      { direccion: 0x1027, cantidad: 2, que: 'producido hoy' },
    ],
    // Una vez que se sabe que contesta: todo lo que interesa y lo que aún no se entiende. Sin la serie ni la red del módulo.
    completa: [
      { direccion: 0x1001, cantidad: 34, que: 'inversor, paneles, fallas y total producido' },
      { direccion: 0x1027, cantidad: 2, que: 'producido hoy' },
      { direccion: 0x1037, cantidad: 7, que: 'potencia del inversor' },
      { direccion: 0x1048, cantidad: 2, que: 'potencia de paneles según el equipo' },
      { direccion: 0x1300, cantidad: 18, que: 'calle, casa y totales' },
      { direccion: 0x131a, cantidad: 32, que: 'tensión, corriente y energía de hoy' },
      { direccion: 0x1350, cantidad: 11, que: 'salida de respaldo' },
      { direccion: 0x139a, cantidad: 4, que: 'calle, medida por otro lado (sin confirmar)' },
      { direccion: 0x2000, cantidad: 23, que: 'batería' },
      { direccion: 0x1a00, cantidad: 8, que: 'modelo' },
      { direccion: 0x1a1c, cantidad: 24, que: 'versiones' },
      { direccion: 0x1a34, cantidad: 21, que: 'datos nominales' },
      { direccion: 0x2100, cantidad: 40, que: 'ajustes: modo, horarios, batería y respaldo' },
      { direccion: 0x2128, cantidad: 40, que: 'ajustes: generador, carga forzada y límites' },
      { direccion: 0x2150, cantidad: 40, que: 'autoconsumo y potencias de los horarios' },
      { direccion: 0x2178, cantidad: 40, que: 'horario 3 y carga de plomo' },
      { direccion: 0x2046, cantidad: 6, que: 'avisos de la batería, en bruto' },
      { direccion: 0x2080, cantidad: 33, que: 'batería: nombre y medida fina' },
      { direccion: 0x2017, cantidad: 32, que: 'celdas, temperaturas, límites y capacidad de la batería' },
      { direccion: 0x1360, cantidad: 4, que: 'energía de la salida de respaldo, hoy y en total' },
      { direccion: 0x1023, cantidad: 2, que: 'horas de trabajo' },
      { direccion: 0x104c, cantidad: 1, que: 'decimales de lo producido en total' },
      { direccion: 0x1a5a, cantidad: 1, que: 'tipo de equipo' },
    ],
  },
}
// Los demás de su familia contestan en las mismas direcciones: se les pregunta lo mismo.
PRIMER_CONTACTO.senergy = PRIMER_CONTACTO['weco-xts']!
