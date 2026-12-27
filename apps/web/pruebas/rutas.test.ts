/** Qué rutas de la API usa la app y cuáles no, con su motivo. Una ruta nueva entra en una pantalla o se apunta aquí. */
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import { RUTAS, type NombreApi } from '@electsun/contratos'

const SIN_USAR: Partial<Record<NombreApi, string>> = {
  // Lo mismo llega por otra ruta.
  sistemas: 'la lista sale de `flota`',
  ahora: 'la última lectura llega con `fichaSistema` y en vivo',
  salud: 'llega con `fichaSistema`',
  monitoreo: 'llega con `fichaSistema`',
  equipo: 'llega con `fichaSistema`',
  inversorSistema: 'lo de cada inversor llega con `fichaSistema`; a otra hora, `historiaInversores`',
  pendientes: 'las visitas del técnico salen de `miAgenda` y `flota`',
  cobros: 'Cobros se arma con `listaFacturas` y `flota`',
  listaSistemas: 'las tablas se filtran en el aparato, sobre `flota`',
  listaAlertas: 'las alertas salen de `flota` y de cada ficha',
  listaEquipos: 'los equipos salen de cada ficha',
  listaCotizaciones: 'la oficina pide `listaCotizacionesTodas`; el cliente, `cotizaciones`',
  buscar: 'el buscador busca en lo que el aparato ya tiene',
  guardarInstalacion: 'el dibujo se guarda pieza a pieza, con `cambiarInstalacion`',
  editarCircuito: 'los tramos se anotan con `cambiarInstalacion`',
  editarEquipo: 'los equipos se corrigen con `cambiarInstalacion`',
  revisarSistema: 'el sistema nace sin equipos y lo que no aguanta se ve en el taller',
  // Falta la pantalla.
  preferencias: 'el orden del inicio se guarda solo en el aparato',
  guardarPreferencia: 'el orden del inicio se guarda solo en el aparato',
  cambiarEscena: 'el edificio se elige al crear el sistema y no se cambia',
  subirDocumento: 'los documentos solo se ven',
  editarDocumento: 'los documentos solo se ven',
  quitarDocumento: 'los documentos solo se ven',
  cambiosInstalacion: 'no se enseña quién cambió qué',
  asignarTecnico: 'el técnico de un sistema se elige al crearlo',
  editarTecnico: 'no hay ficha del técnico que corregir',
  ajustarTecnico: 'no hay pantalla de su horario',
  deshacerPago: 'apuntar un cobro se pregunta antes y no se deshace',
  deshacerAtender: 'atender una solicitud se pregunta antes y no se deshace',
  ritmoMonitoreo: 'el ritmo del Link no se cambia desde la app',
  identificarMonitoreo: 'no hay botón para que el Link vuelva a reconocer',
  // La planta emulada se maneja desde la consola.
  emulador: 'es de la consola del emulador',
  ajustarEmulador: 'es de la consola del emulador',
}

/** Las llamadas de la app: `pedir('x'…)`, `leer(cond ? 'x' : 'y'…)` o `RUTAS.x`. `caduca` no cuenta: solo olvida. */
const LLAMADA = /\b(?:pedir|mandar|leer|visto|trae|poner|cambiar|recibir|retocar|falloDe)(?:<[^>()]*>)?\(\s*((?:[^'(),]*\?\s*)?'\w+'(?:\s*:\s*'\w+')?)/g

function usadas(): Set<string> {
  const src = path.join(import.meta.dirname, '../src'), r = new Set<string>()
  for (const f of fs.readdirSync(src, { recursive: true }) as string[]) {
    // Los datos de muestra del diseño no hablan con la API.
    if (!/\.tsx?$/.test(f) || f.split(path.sep).join('/').startsWith('fuentes/ficticia/')) continue
    const t = fs.readFileSync(path.join(src, f), 'utf8')
    for (const m of t.matchAll(LLAMADA)) for (const n of m[1]!.match(/'\w+'/g)!) r.add(n.slice(1, -1))
    for (const m of t.matchAll(/\bRUTAS\.(\w+)/g)) r.add(m[1]!)
  }
  return r
}

it('cada ruta de la API la usa la app o dice por qué no', () => {
  const u = usadas()
  expect(Object.keys(RUTAS).filter((r) => !u.has(r)).sort()).toEqual(Object.keys(SIN_USAR).sort())
})
