import { join } from 'node:path'
import type { Perfil } from '@electsun/contratos'
import { abridor, type AjustesPuerto, bluetoothDe, ErrorModbus, esDeRed, type Funcion, Grabador, oirCable, textoAjustes, textoAscii, type TramaVista, type Transporte, type Volcado } from '@electsun/modbus'
import { conBluetooth } from '@electsun/modbus/bluetooth'
import { elegirDestino, explicarApertura, guardarJson, guardarUltimo, marcaTiempo, nuevoVolcado, type Opciones } from './conexion.ts'
import { Aviso } from './consola.ts'
import { valoresDe } from './dialogo.ts'
import { faltaEscuchar } from './escucha.ts'
import { mostrarValores, resumenLectura } from './lectura.ts'
import { type Paso, PRIMER_CONTACTO } from './pasos.ts'
import { MaestroLab } from './vedados.ts'

/** Con calma: el equipo tiene otras cosas que hacer y aquí nadie tiene prisa. */
const PAUSA = 1000

/** Deja ver que es un número de serie y si coincide con la placa, sin enseñarlo entero. */
export const taparSerie = (t: string) => (t.length < 7 ? '·'.repeat(t.length) : `${t.slice(0, 2)}${'·'.repeat(t.length - 4)}${t.slice(-2)}`)

export async function contacto(o: Opciones, decidir: (texto: string) => Promise<boolean>): Promise<number> {
  const { c } = o
  const perfil = o.perfilElegido
  const plan = perfil && PRIMER_CONTACTO[perfil.id]
  if (!perfil || !plan) throw new Aviso(`El primer contacto pide --perfil. Preparado: ${Object.keys(PRIMER_CONTACTO).join(', ')}.`)
  const ble = bluetoothDe(o.puerto)
  const destino = ble ? 'bluetooth' : elegirDestino(o), red = esDeRed(destino)
  const com = perfil.comunicacion
  const ajustes: AjustesPuerto = { baudios: o.baudios ?? com.baudios[0]!, paridad: o.paridad ?? com.paridad, bitsParada: com.bitsParada }
  const id = o.id ?? com.ids[0]!
  // Por red y por Bluetooth cada conexión es de uno solo: no hay conversación ajena que oír.
  const falta = red || ble ? null : faltaEscuchar(o, destino, perfil)
  if (falta) throw new Aviso(falta, 2)

  const sonda = ble && plan.sonda, completa = Boolean(ble && o.todo)
  const pasos = completa ? [plan.sonda, ...plan.completa] : sonda ? [sonda, ...[...plan.identidad, ...plan.datos].filter((p) => p.direccion !== sonda.direccion)] : [...plan.identidad, ...plan.datos]
  c.titulo(`${completa ? 'Lectura completa' : 'Primer contacto'} · ${pasos.length} lecturas, una vez cada una${ble ? ` · Bluetooth, ID ${id}` : red ? '' : ` · ${textoAjustes(ajustes)}, ID ${id}`}`)
  c.tabla(pasos.map((p, i) => [i + 1, `03`, `0x${p.direccion.toString(16).toUpperCase()}`, `× ${p.cantidad}`, p.que]))
  if (sonda) c.di('  La primera va sola: si no la contesta bien, no hay más.')
  if (!(await decidir(`Son solo lecturas. ¿Le pregunto al inversor?`))) { c.di('No se ha preguntado nada.'); return 2 }

  const carpeta = join(o.carpeta, `${marcaTiempo()}-${completa ? 'completa' : 'contacto'}`)
  const g = new Grabador(join(carpeta, 'bus.jsonl'))
  const v: Volcado = nuevoVolcado({ ajustes, id, dialecto: red ? 'tcp' : 'rtu', destino, perfil })
  const hechos: { paso: Paso; resultado: string }[] = []
  if (ble) v.baudios = null
  let parada: string | null = null, contesta = false, crudo: TramaVista[] = []
  const enseñarCrudo = () => {
    for (const s of ['rx', 'tx'] as const) c.di(`  ${s === 'rx' ? '→' : '←'} ${crudo.find((x) => x.sentido === s)?.hex.replace(/..(?=.)/g, '$& ') || 'nada'}`)
  }
  const leerPasos = async (t: Transporte) => {
    const m = new MaestroLab(t, perfil, { pausaMs: Math.max(PAUSA, com.pausaMs), esperaMs: ble ? 3000 : com.esperaMs, reintentos: 0 })
    for (const paso of pasos) {
      o.senal.throwIfAborted()
      crudo = []
      if (!ble && paso === plan.datos[0] && !esDeLaFamilia(v)) { parada = 'Contesta, pero el modelo y la serie no están donde los pone esta familia. No leo más.'; break }
      try {
        const w = await m.leer({ id, funcion: 3 as Funcion, direccion: paso.direccion, cantidad: paso.cantidad })
        contesta = true
        w.forEach((x, i) => { (v.registros[3] ??= {})[paso.direccion + i] = x })
        hechos.push({ paso, resultado: 'leído' })
        if (paso === sonda) enseñarCrudo()
      } catch (e) {
        if (paso === sonda) enseñarCrudo()
        if (!(e instanceof ErrorModbus)) throw e
        hechos.push({ paso, resultado: e.message })
        v.huecos.push({ funcion: 3, desde: paso.direccion, hasta: paso.direccion + paso.cantidad - 1, motivo: e.message })
        if (paso === sonda) { parada = `${e.message}. Era la primera pregunta: no hago más.`; break }
        // Una negativa es una respuesta y se sigue; ante el silencio o el ruido no se insiste.
        if (e.fallo !== 'excepcion') { parada = `${e.message} al pedir ${paso.que}. No insisto.`; break }
        contesta = true
      }
      if (m.ajenas) { parada = 'Ha llegado una trama que no es nuestra: lo leído puede estar mezclado. No pregunto más.'; break }
    }
  }
  try {
    if (ble) await conBluetooth({ ...(ble.nombre && { nombre: ble.nombre }), senal: o.senal, grabador: g, alPaso: (x) => c.di(`  ${x}…`), mirar: (x) => crudo.push(x) }, leerPasos)
    else {
      // Puede haber empezado a hablar alguien desde que se escuchó.
      if (!red && await oirCable(abridor(destino, { grabador: g, soloEscucha: true }), [ajustes], 3000, o.senal) === 'otro_equipo') {
        throw new Aviso('Acaba de hablar otro equipo por este cable. No pregunto.', 2)
      }
      o.senal.throwIfAborted()
      const t = await abridor(destino, { grabador: g })(ajustes)
      try { await leerPasos(t) } finally { await t.cerrar() }
    }
  } catch (e) { throw explicarApertura(e, destino) } finally {
    g.cerrar()
    v.completo = !parada && !o.senal.aborted
    guardarJson(join(carpeta, 'volcado.json'), v)
    if (hechos.length || !ble) c.di(`\nTodo está en ${carpeta}. Lleva el número de serie: no lo compartas sin «pnpm lab anonimizar».`)
  }

  c.tabla(hechos.map((h) => [h.resultado === 'leído' ? '✔' : '·', h.paso.que, h.resultado]))
  if (parada) c.ojo(parada)
  const ident = identidadDe(v)
  if (ident.modelo) c.bien(`Modelo: ${ident.modelo}`)
  if (ident.serie) c.bien(`Serie: ${ident.serie}`)
  if (ident.protocolo) c.bien(`Protocolo: ${ident.protocolo}`)
  const { vuelta } = await valoresDe(v, perfil)
  const lectura = resumenLectura(perfil, vuelta)
  guardarJson(join(carpeta, 'lectura.json'), { ts: v.ts, ...lectura })
  if (Object.keys(v.registros[3] ?? {}).length && (ble || esDeLaFamilia(v))) {
    c.titulo('Compáralo ahora con Noor y hazle una captura')
    c.ojo(perfil.notas[0]!)
    if (!esDeLaFamilia(v)) c.ojo('El modelo y la serie no están donde los pone esta familia: no te fíes sin comparar.')
    mostrarValores(c, perfil, vuelta, completa)
    if (!parada && !ble) c.di(`\nSi cuadra con Noor, una lectura completa: pnpm lab leer`)
    if (!parada && !ble) guardarUltimo(o.carpeta, { destino, ajustes, id, dialecto: red ? 'tcp' : 'rtu', perfil: perfil.id, carpeta, ts: new Date().toISOString() })
  }
  c.resultado({ carpeta, perfil: perfil.id, contesta, parada, identidad: ident, pasos: hechos.map((h) => ({ ...h.paso, resultado: h.resultado })), valores: { ...lectura.valores, 'identidad.serie': ident.serie } })
  return parada || !contesta ? 2 : 0
}

const texto = (v: Volcado, d: number, n: number) => {
  const w = Array.from({ length: n }, (_, i) => v.registros[3]?.[d + i])
  const t = w.includes(undefined) ? '' : textoAscii(w as number[])
  return /^[\x20-\x7e]{4,}$/.test(t) ? t : null
}
const esDeLaFamilia = (v: Volcado) => Boolean(texto(v, 0x1a00, 8) || texto(v, 0x1a10, 8))
function identidadDe(v: Volcado) {
  const serie = texto(v, 0x1a10, 8), p = v.registros[3]?.[0x1a18]
  return { modelo: texto(v, 0x1a00, 8), serie: serie && taparSerie(serie), protocolo: p === undefined ? null : `V${p >> 8}.${(p & 255).toString(16).padStart(2, '0')}` }
}
