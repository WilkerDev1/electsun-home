/** Prueba las pruebas: quita una regla cada vez y comprueba que el simulador lo nota. `pnpm romper` */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const ROTURAS: [regla: string, archivo: string, de: string, a: string][] = [
  ['lo que no se hizo vuelve', 'lectura', 'v.dia < this.hoy || v.dia === dia(nadie)', 'v.dia === dia(nadie)'],
  ['si no había nadie, vuelve', 'lectura', 'v.dia < this.hoy || v.dia === dia(nadie)', 'v.dia < this.hoy'],
  ['«nadie» cierra ese intento', 'lectura', 'nadie = h; salio = llego = null', 'nadie = h; salio = null'],
  ['los hechos se ordenan por su hora', 'lectura', '[...a.hechos].sort(enOrden)', '[...a.hechos]'],
  ['cuenta el primer «terminé»', 'lectura', 'termino = h; break }', 'termino = h }'],
  ['lo que ya está hecho no vuelve a salir', 'lectura', '!m.resuelto && !this.resueltos.has(m.id)', '!m.resuelto'],
  ['un motivo nuevo se suma a la visita puesta', 'lectura', 'm.desde < this.pronto || v?.motivos.includes(m.id)', '!v || v.motivos.includes(m.id)'],
  ['los motivos van en una sola visita', 'lectura', 'this.abierta(v.casa)?.id === v.id ? this.vaPor(v) : []', 'this.vaPor(v)'],
  ['lo que se dejó para después no se suma solo', 'lectura', 'this.porQue(v.casa).filter((m) => !v.deja?.includes(m.id))', 'this.porQue(v.casa)'],
  ['lo que se dejó para después no se pierde', 'lectura', 'this.porQue(v.casa).filter((m) => v.deja?.includes(m.id))', '[]'],
  ['lo que se dejó para después se vuelve a mirar por agendar', 'opciones', "deja && L.de(v).estado === 'por_agendar' ? resto : v", 'v'],
  ['lo descartado no vuelve a salir', 'lectura', ' && !this.descartados.has(m.id) }', ' }'],
  ['quien marcó en otra casa estaba en otra casa', 'lectura', '!this.pasos.get(t)?.some((x) => x.visita !== v.id && dia(x) === cual)', 'true'],
  ['al salir hacia otra casa se deja la anterior', 'jornada', 'if (antes && antes.termina > dejo)', 'if (false as boolean && antes)'],
  ['el camino lleva tiempo', 'jornada', 'Math.ceil((Math.min(km, CIUDAD_KM)', '0 * Math.ceil((Math.min(km, CIUDAD_KM)'],
  ['no se llega antes de ahora', 'jornada', 'const entra = Math.max(ahora, ', 'const entra = Math.max(0, '],
  ['sigue allí hasta que diga que terminó', 'jornada', 'Math.max(llega + minutos, ahora) : llega + minutos)', 'llega + minutos : llega + minutos)'],
  ['lo empezado va delante', 'jornada', '+falta(a) - +falta(b) || ', ''],
  ['se comprueba la versión del día y de la casa', 'decision', 'versionDe(a, clave) !== version', 'false as boolean && clave !== version'],
  ['lo empezado no se mueve', 'decision', "['en_curso', 'terminada'].includes(antes.de(c.antes).estado)", 'false'],
  ['no se pone en un día que ya no puede ser', 'decision', '!d.deshace && mudadas', 'false as boolean && mudadas'],
  ['se dice quién había confirmado', 'decision', 'confirmada: !!antes.confirmada, cambia', 'confirmada: false, cambia'],
  ['se dice a quién se mueve', 'decision', "if (despues.dia !== antes.dia) cambia.push('dia')\n      else if", 'if'],
  ['se dice a quién se corre', 'decision', '>= CORRE &&', '>= 4 * CORRE &&'],
  ['se dicen los avisos que aparecen', 'decision', '!habia.has(clave(x)) ||', "(!habia.has(clave(x)) && x.que !== 'tarde') ||"],
  ['se dice lo que le queda a lo que se mueve', 'decision', ' || mueve.some((m) => m.visita === x.visita))', ')'],
  ['lo que cambia en uno corre a quien va con él', 'decision', 'dias.flatMap((dia) => a.tecnicos.map(', 'dias.flatMap((dia) => a.tecnicos.filter((t) => `dia|${t.id}|${dia}` in d.visto).map('],
  ['deshacer también quita la ausencia', 'decision', 'ausencias: vuelta(d.ausencias)', 'ausencias: []'],
  ['deshacer también quita el descarte', 'decision', 'descartes: vuelta(d.descartes)', 'descartes: []'],
  ['cae donde se soltó', 'opciones', 'cabe = medio !== antes && medio !== luego', 'cabe = true as boolean'],
  ['al cambiar de día hay que volver a confirmar', 'opciones', 'confirmada: mismoDia ? v.confirmada : null', 'confirmada: v.confirmada'],
  ['una propuesta no trae problemas', 'opciones', '|| avisos(d).some((x) => !habia.has(x))', ''],
]
const paquete = join(import.meta.dirname, '..'), [parte = 0, partes = 1] = process.argv.slice(2).map(Number)
let vivas = 0
const solo = process.env["REGLA"]
for (const [i, [regla, archivo, de, a]] of ROTURAS.entries()) {
  if (solo ? !regla.includes(solo) : i % partes !== parte) continue
  const copia = mkdtempSync(join(tmpdir(), 'agenda-rota-'))
  try {
    for (const x of ['package.json', 'src', 'test']) cpSync(join(paquete, x), join(copia, x), { recursive: true })
    const ruta = join(copia, 'src', `${archivo}.ts`), texto = readFileSync(ruta, 'utf8')
    if (texto.split(de).length !== 2) throw new Error(`«${regla}»: ya no se encuentra en ${archivo}.ts lo que hay que romper`)
    writeFileSync(ruta, texto.replace(de, () => a))
    const { probar } = (await import(pathToFileURL(join(copia, 'test', 'simulador.ts')).href)) as typeof import('./simulador.ts')
    let visto: string | null
    try { visto = probar(1, 8, 1500, false) } catch (e) { visto = `Error: ${(e as Error).message}` }
    if (!visto) vivas++
    console.log(`${visto ? '✓' : '✗ NO LO NOTA'}  sin «${regla}»${visto ? `  →  ${visto.split('\n')[0]}` : ''}`)
  } finally { rmSync(copia, { recursive: true }) }
}
process.exitCode = vivas ? 1 : 0
