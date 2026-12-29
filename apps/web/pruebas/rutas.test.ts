/** Qué rutas de la API usa la app y cuáles no, con su motivo. Una ruta nueva entra en una pantalla o se apunta aquí. */
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import { RUTAS, type NombreApi } from '@electsun/contratos'

const SIN_USAR: Partial<Record<NombreApi, string>> = {
  // Lo mismo llega por otra ruta.
  ahora: 'la última lectura llega con `fichaSistema` y en vivo',
  salud: 'llega con `fichaSistema`',
  monitoreo: 'llega con `fichaSistema`',
  equipo: 'llega con `fichaSistema`',
  inversorSistema: 'lo de cada inversor llega con `fichaSistema`; a otra hora, `historiaInversores`',
  pendientes: 'las visitas del técnico salen de `miAgenda` y `flota`',
  listaSistemas: 'las tablas se filtran en el aparato, sobre `flota`',
  listaCotizaciones: 'la oficina pide `listaCotizacionesTodas`; el cliente, `cotizaciones`',
  buscar: 'el buscador busca en lo que el aparato ya tiene',
  guardarInstalacion: 'el dibujo se guarda pieza a pieza, con `cambiarInstalacion`',
  editarCircuito: 'los tramos se anotan con `cambiarInstalacion`',
  revisarSistema: 'el sistema nace sin equipos y lo que no aguanta se ve en el taller',
  preferencias: 'las vistas se guardan con `miVista`; la usan la app 0.5.0 y las anteriores',
  // Falta la pantalla.
  ritmoMonitoreo: 'el ritmo del Link no se cambia desde la app',
  identificarMonitoreo: 'no hay botón para que el Link vuelva a reconocer',
  // Los avisos con la app cerrada: el servidor está y falta la pantalla.
  registrarAparato: 'lo llamará la app de Android al entrar, con la ficha de Firebase',
  avisosNuevos: 'lo pedirá la app de Android al despertar',
  avisosVistos: 'falta que la app de Android marque sus avisos',
  ajustesAvisos: 'falta la pantalla de qué avisos quiero',
  guardarAvisosGeneral: 'falta la pantalla de qué avisos quiero',
  crearGrupoAvisos: 'falta la pantalla de qué avisos quiero',
  guardarGrupoAvisos: 'falta la pantalla de qué avisos quiero',
  borrarGrupoAvisos: 'falta la pantalla de qué avisos quiero',
  probarAviso: 'falta la pantalla de qué avisos quiero',
  avisosDeSistema: 'falta la pantalla de qué avisos quiero',
  guardarAvisosDeSistema: 'falta la pantalla de qué avisos quiero',
  // La planta emulada se maneja desde la consola.
  emulador: 'es de la consola del emulador',
  ajustarEmulador: 'es de la consola del emulador',
}

/** Las llamadas de la app: `pedir('x'…)`, `conLaSuya('x'…)`, `leer(cond ? 'x' : 'y'…)` o `RUTAS.x`. `caduca` no cuenta: solo olvida. */
const LLAMADA = /\b(?:pedir|conLaSuya|mandar|leer|visto|trae|poner|cambiar|recibir|retocar|falloDe)(?:<[^>()]*>)?\(\s*((?:[^'(),]*\?\s*)?'\w+'(?:\s*:\s*'\w+')?)/g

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
