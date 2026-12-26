// Esclavo en un proceso propio y sin `serialport`: así ni sus temporizadores ni su biblioteca tapan un fallo del lado que se prueba.
import { openSync, writeSync } from 'node:fs'
import { ReadStream } from 'node:tty'
import { construirRespuesta, leerPeticion } from '../src/trama.ts'

const fd = openSync(process.argv[2]!, 'r+')
let b = Buffer.alloc(0)
new ReadStream(fd).setRawMode(true).on('data', (t: Buffer) => {
  b = Buffer.concat([b, t])
  if (b.length < 8) return
  const p = leerPeticion(b, 'rtu')
  b = Buffer.alloc(0)
  if (p) setTimeout(() => writeSync(fd, construirRespuesta(p, { palabras: Array.from({ length: p.cantidad }, (_, i) => p.direccion + i) })), Number(process.argv[3] ?? 3))
})
process.stdout.write('listo\n')
