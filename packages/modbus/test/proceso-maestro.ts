// Mide idas y vueltas en un proceso limpio: dentro de Vitest hay temporizadores que despertarían a Node y esconderían el fallo.
import { AJUSTES, abrirSerie, Maestro } from '../src/index.ts'

const t = await abrirSerie(process.argv[2]!, AJUSTES)
const m = new Maestro(t, { pausaMs: 0, esperaMs: 400, reintentos: 0 })
const ms: number[] = []
let malas = 0
for (let i = 0; i < 100; i++) {
  const t0 = performance.now()
  const w = await m.leer({ id: 1, funcion: 4, direccion: i, cantidad: 10 }).catch(() => [])
  ms.push(performance.now() - t0)
  if (w[0] !== i) malas++
}
await t.cerrar()
console.log(JSON.stringify({ malas, peor: Math.max(...ms), lentas: ms.filter((x) => x > 50).length }))
