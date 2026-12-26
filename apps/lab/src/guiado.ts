import { appendFileSync, existsSync, renameSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { setTimeout as dormir } from 'node:timers/promises'
import { type Busqueda, esDeRed, Grabador, type Hallazgo, LectorPerfil, planificar, textoAjustes, volcar, type Volcado } from '@electsun/modbus'
import { nombres, RANGOS_DESCONOCIDO, rangosDe, tramosVivos, vigilar } from './analisis.ts'
import { buscarInversor, elegirDestino, explicarApertura, guardarJson, lugar, marcaTiempo, nuevoVolcado, type Opciones, recordar, usar } from './conexion.ts'
import { Aviso } from './consola.ts'
import { escuchar } from './escuchar.ts'
import { mapaDudoso, mostrarValores, resumenLectura } from './lectura.ts'
import { listarPuertos, modemManagerActivo, PARAR_MODEM_MANAGER, porQueNoAparece } from './puertos.ts'
import { sinVedados } from './vedados.ts'

const conocidos = (v: Volcado) => Object.values(v.registros).reduce((a, r) => a + Object.keys(r).length, 0)

export function causas(b: Busqueda | null): string[] {
  const ruido = b?.pistas.filter((p) => p.tipo === 'ruido').map((p) => textoAjustes(p.ajustes)) ?? []
  const lista = [
    'A y B al revés: intercámbialos. No daña nada.',
    'Puerto equivocado: el RS485 de monitoreo, no BMS ni medidor.',
    'Dongle Wi-Fi puesto en ese bus: quítalo.',
    'Luxpower SNA: RJ45 «CT», 7 = B y 8 = A (ver la guía).',
    'ID o velocidad cambiados. En Deye, «Modbus SN» no puede ser 0.',
    'Inversor apagado. Los de inyección no contestan de noche.',
  ]
  return ruido.length ? [`Llegan bytes rotos (${ruido.join(', ')}): hay señal. Casi siempre, A y B al revés.`, ...lista] : lista
}

async function preguntar(o: Opciones, texto: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stderr })
  // Con una pregunta abierta, Ctrl-C se lo queda readline: se devuelve al programa para que cierre bien.
  rl.on('SIGINT', () => process.kill(process.pid, 'SIGINT'))
  try { return (await rl.question(texto, { signal: o.senal })).trim().toLowerCase() } finally { rl.close() }
}

/** Pasar de escuchar a preguntar lo decide la persona. Sin nadie delante hace falta haberlo dicho con --preguntar. */
export async function decide(o: Opciones, texto: string): Promise<boolean> {
  if (o.preguntar) return true
  if (!process.stdin.isTTY || o.c.json) throw new Aviso('No pregunto sin permiso. Si lo has decidido, repite con --preguntar.', 2)
  return /^(si|sí)$/.test(await preguntar(o, `${texto} Escribe «sí»: `))
}

async function esperarAdaptador(o: Opciones): Promise<string> {
  if (o.puerto) return o.puerto
  let dicho = ''
  for (;;) {
    o.senal.throwIfAborted()
    if (listarPuertos().length) return elegirDestino(o)
    const t = porQueNoAparece() ?? 'Enchufa el adaptador USB-RS485. Te espero.'
    if (t !== dicho) o.c.ojo((dicho = t))
    if (!process.stdin.isTTY) throw new Aviso(t)
    await dormir(1000, undefined, { signal: o.senal })
  }
}

/** Todo seguido, para quien está de pie frente al inversor. Cada paso deja su archivo antes de empezar el siguiente. */
export async function guiado(o: Opciones, segundosVigilando: number): Promise<number> {
  const { c } = o
  const interactivo = Boolean(process.stdin.isTTY) && !c.json
  c.titulo('Laboratorio RS485 · solo lectura')
  c.di('Este programa no puede escribir en el inversor. Ctrl-C para en cualquier momento sin perder lo grabado.')

  if (modemManagerActivo()) {
    c.ojo(`ModemManager está activo y puede escribir en el puerto. En otra terminal: ${PARAR_MODEM_MANAGER}`)
    if (interactivo) {
      while (modemManagerActivo()) if (await preguntar(o, '  Enter cuando esté parado (o «s» para seguir igual): ') === 's') break
    }
  }
  const destino = await esperarAdaptador(o)
  c.bien(`Adaptador: ${destino}`)

  let carpeta = join(o.carpeta, `${marcaTiempo()}-sin-identificar`)
  const g = new Grabador(join(carpeta, 'bus.jsonl'))
  const nota = (t: string) => appendFileSync(join(carpeta, 'resumen.txt'), t + '\n', { mode: 0o600 })
  nota(`Laboratorio RS485 · ${new Date().toLocaleString('es-DO')} · ${destino}`)
  let hallazgo: Hallazgo | null = null
  try {
    // 1. Oír antes de hablar: si otro equipo ya pregunta en este bus, es el dongle o es el puerto equivocado. Por red no hay nada que oír.
    for (let segundos = 6; !esDeRed(destino); segundos = 60) {
      const oido = await escuchar(destino, { segundos, grabador: g, senal: o.senal, c, ...(o.perfilElegido && { perfil: o.perfilElegido }) }).catch((e: unknown) => { throw explicarApertura(e, destino) })
      o.senal.throwIfAborted()
      if (oido.tramas) {
        c.ojo('En este bus ya habla otro equipo:')
        oido.resumen.slice(0, 4).forEach((x) => c.di(`    ${x}`))
        c.di('  Si es el dongle Wi-Fi, quítalo. Si no hay dongle, este es el puerto del medidor o de la batería: cambia de puerto.')
        nota('Bus ocupado: ' + oido.resumen.slice(0, 10).join(' | '))
        if (oido.volcado) guardarJson(join(carpeta, 'oido.json'), oido.volcado)
        if (!interactivo) throw new Aviso('No transmito en un bus ocupado. Usa «pnpm lab escuchar».', 2)
      } else c.bien(oido.bytes ? `Se oyen ${oido.bytes} bytes sueltos, sin tramas claras.` : `Bus en silencio durante ${segundos} s.`)
      if (!interactivo) { await decide(o, ''); break }
      let r = ''
      while (!/^(si|sí|e|s)$/.test(r)) r = await preguntar(o, '  ¿Pregunto al inversor? «sí» · e: escuchar 1 min más · s: salir › ')
      if (r === 's') return 2
      if (r !== 'e') break
    }

    // 2. Buscar.
    let exhaustiva = o.exhaustiva ?? false
    let explicado = false
    while (!hallazgo) {
      const b = await buscarInversor({ ...o, exhaustiva }, destino, g)
      hallazgo = b.hallazgo
      if (hallazgo) break
      c.mal(`No contesta nadie (${b.probadas} combinaciones).`)
      // La lista se da una vez; repetida solo empuja fuera de la pantalla lo que importa.
      if (!explicado) {
        c.di('  Causas, de más a menos probable:')
        causas(b).forEach((x, i) => c.di(`    ${i + 1}. ${x}`))
        explicado = true
      } else c.di('  Las causas están más arriba.')
      nota(`Sin respuesta tras ${b.probadas} combinaciones. Pistas: ${b.pistas.map((p) => `${p.tipo} a ${textoAjustes(p.ajustes)}`).join(', ') || 'silencio total'}`)
      if (!interactivo) {
        if (exhaustiva) return 2
        exhaustiva = true
        c.di('  Pruebo el barrido largo (unos 2 minutos)…')
        continue
      }
      const r = await preguntar(o, '\n  Cambia algo y pulsa Enter · l: barrido largo (2 min) · e: escuchar · s: salir › ')
      if (r === 's') return 2
      exhaustiva = r === 'l'
      if (r === 'e') (await escuchar(destino, { segundos: 30, grabador: g, senal: o.senal, c })).resumen.slice(0, 8).forEach((x) => c.di(`    ${x}`))
    }

    // 3. Decir quién es.
    const h = hallazgo
    const via = lugar(destino, h)
    c.bien(`Contesta ${via}.`)
    // De pie basta con la marca; las razones quedan en identificacion.json.
    if (h.perfil) {
      c.bien(`Es un ${h.perfil.marca} ${h.perfil.familia}.`)
      const duda = h.explicacion.split(' Marca segura, ')[1]
      if (duda) c.ojo(`Marca segura, ${duda}`)
    } else c.ojo(h.explicacion + ' Lo grabo todo igualmente.')
    if (h.perfil && mapaDudoso(h.perfil)) c.ojo(h.perfil.notas[0] ?? 'Mapa sin confirmar: compara cada valor con la pantalla.')
    const nueva = join(o.carpeta, basename(carpeta).replace('sin-identificar', h.perfil?.id ?? 'desconocido'))
    if (!existsSync(nueva)) { renameSync(carpeta, nueva); carpeta = nueva }
    recordar(o, destino, h, carpeta)
    nota(`Contesta ${via}. ${h.explicacion}`)
    guardarJson(join(carpeta, 'identificacion.json'), {
      ajustes: h.ajustes, id: h.id, dialecto: h.dialecto, perfil: h.perfil?.id ?? null, serie: h.serie, explicacion: h.explicacion,
      puntajes: h.puntajes.map((p) => ({ perfil: p.perfil.id, puntos: p.puntos, umbral: p.perfil.identificacion.umbral, razones: p.razones })),
    })

    // 4. Valores principales, para comparar con la pantalla mientras sigue lo demás.
    const x = usar(h)
    if (x.perfil) {
      c.titulo(`Compara ahora con la pantalla y hazle una foto (${new Date().toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })})`)
      const v = await new LectorPerfil(x.maestro, x.perfil, x.id).leer('rapida', 'lenta', 'unica')
      mostrarValores(c, x.perfil, v, false)
      guardarJson(join(carpeta, 'lectura.json'), { ts: new Date().toISOString(), ...resumenLectura(x.perfil, v) })
    }

    // 5. Volcado completo.
    c.titulo('Grabando todos los registros')
    // Sin perfil hay mucho donde mirar: se pregunta con menos paciencia y se avisa de lo que viene.
    if (!x.perfil) {
      x.maestro.esperaMs = 1000
      c.di('  Puede tardar unos minutos. Ctrl-C cuando quieras: lo leído queda guardado.')
    }
    const t0 = Date.now()
    const volcado = nuevoVolcado({ ...x, destino })
    const archivo = join(carpeta, 'volcado.json')
    const guardar = () => guardarJson(archivo, volcado)
    try {
      await volcar(x.maestro, volcado, sinVedados(x.perfil ? rangosDe(x.perfil) : RANGOS_DESCONOCIDO, x.perfil), {
        maxRegistros: x.perfil?.comunicacion.maxRegistros ?? 40, senal: o.senal, prisa: !x.perfil,
        conocidas: new Set(nombres(x.perfil).keys()), ...(x.perfil && { primero: planificar(x.perfil, x.perfil.registros) }),
        alAvanzar: (_, hechos, total) => {
          guardar()
          const quedan = Math.ceil(((Date.now() - t0) / hechos) * (total - hechos) / 60_000)
          c.progreso(`Grabando ${Math.round((hechos / total) * 100)} % · ${conocidos(volcado)} registros${quedan > 1 ? ` · ~${quedan} min` : ''}`)
        },
      })
    } finally { guardar() }
    c.bien(`${conocidos(volcado)} registros guardados.`)
    nota(`Volcado: ${conocidos(volcado)} registros, ${volcado.huecos.length} huecos.`)

    // 6. Vigilar qué se mueve.
    c.titulo(`Vigilando cambios ${segundosVigilando} s`)
    if (interactivo) c.di('Buen momento para encender una carga grande y ver qué registros la siguen.')
    const n = nombres(x.perfil)
    const s = await vigilar(x.maestro, x.id, tramosVivos(volcado, x.perfil, 40), segundosVigilando * 1000, o.senal,
      (k) => appendFileSync(join(carpeta, 'cambios.jsonl'), JSON.stringify(k) + '\n', { mode: 0o600 }),
      (vuelta, falta) => c.progreso(`Vuelta ${vuelta} · quedan ${Math.ceil(falta / 1000)} s`))
    guardarJson(join(carpeta, 'vigilancia.json'), s)
    const mov = s.filter((y) => y.cambios).sort((a, b) => b.cambios - a.cambios)
    c.bien(`${mov.length} de ${s.length} registros cambiaron.`)
    c.tabla(mov.slice(0, 12).map((y) => [`${y.funcion}:${y.direccion}`, `${y.min}–${y.max}`, `${y.cambios} ${y.cambios === 1 ? 'cambio' : 'cambios'}`, n.get(`${y.funcion}:${y.direccion}`) ?? 'sin documentar']))
    nota(`Vigilancia: ${mov.length} de ${s.length} registros cambiaron.`)
    return 0
  } finally {
    await hallazgo?.transporte.cerrar().catch(() => {})
    if (o.senal.aborted) { nota('Cortado a mano.'); c.ojo('Cortado. Lo grabado hasta aquí está guardado.') }
    g.cerrar()
    c.di(`\nTodo está en ${carpeta}`)
    if (hallazgo) c.di('Siguiente: mira un número en la pantalla y escribe, por ejemplo:  pnpm lab adivinar "53.2 V"')
    c.di('Lleva números de serie: no lo compartas sin «pnpm lab anonimizar».')
    if (!existsSync(join(carpeta, 'resumen.txt'))) writeFileSync(join(carpeta, 'resumen.txt'), '')
  }
}
