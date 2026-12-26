/** Una hoja de visita contestada y sus fotos, para la demostración. Todo inventado. */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import type { Api } from '@electsun/contratos'
import { campos, PLANTILLA } from '@electsun/contratos/visita'
import { perfilDe } from '../consultas/equipos.ts'
import { contextoDe } from '../consultas/visitas.ts'
import type { Ctx } from '../contexto.ts'
import { guardarFoto } from '../fotos.ts'

/** Las fotos ficticias de la demostración de la app, por campo. Si no están, un cartel que lo dice. */
const FOTOS_DEMO = fileURLToPath(new URL('../../../app/assets/demo/', import.meta.url))
const FOTO_DE: Record<string, string> = {
  antes_paneles: 'paneles-antes', antes_inversor: 'inversor-antes', antes_tablero: 'tablero-antes', despues_paneles: 'paneles-despues',
  despues_equipos: 'equipos-despues', foto_pantalla: 'pantalla', foto_bateria: 'bateria',
}

export async function fotoEjemplo(datos: string, campo: string, rotulo: string, fondo: string) {
  const archivo = join(FOTOS_DEMO, `${FOTO_DE[campo.split('#')[0]!] ?? 'equipos-despues'}.webp`)
  if (existsSync(archivo)) return guardarFoto(datos, readFileSync(archivo))
  const seguro = rotulo.replace(/[<>&]/g, '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="720">
    <rect width="960" height="720" fill="${fondo}"/>
    <text x="480" y="340" font-family="sans-serif" font-size="56" fill="#fff" text-anchor="middle">Foto de ejemplo</text>
    <text x="480" y="410" font-family="sans-serif" font-size="34" fill="#cfe6f7" text-anchor="middle">${seguro}</text>
  </svg>`
  return guardarFoto(datos, await sharp(Buffer.from(svg)).png().toBuffer())
}

const MEDIDAS: Record<string, number> = {
  'energia.hoy.pv': 24.6, 'energia.total.pv': 8450, 'inversor.temperatura': 46, 'red.frecuencia': 60.01,
  'bateria.soc': 82, 'bateria.soh': 99, 'bateria.ciclos': 184, 'bateria.temperatura': 31,
}

/** Respuestas de una visita en la que todo está bien, salvo lo que se indique. */
export async function contestar(ctx: Ctx, sistemaId: string, tipo: Api.TipoSistema, cambios: Record<string, Api.Respuesta>) {
  const p = await perfilDe(ctx, sistemaId)
  const r: Record<string, Api.Respuesta> = {}
  const fotos: { clave: string; rotulo: string }[] = []
  for (const h of campos(PLANTILLA, contextoDe(tipo, p))) {
    const { campo, clave } = h
    const cadena = p.strings.find((s) => clave.endsWith(`#${s.id}`))
    if (campo.tipo === 'foto') fotos.push({ clave, rotulo: `${h.paso.titulo}: ${h.etiqueta}` })
    else if (campo.tipo === 'si_no') r[clave] = true
    else if (campo.tipo === 'opcion') r[clave] = campo.opciones![0]!.valor
    else if (campo.id === 'string_corriente') r[clave] = Math.round((cadena?.imp ?? 13) * 0.82 * 10) / 10
    else if (campo.id === 'string_voltaje' && cadena?.vmp) r[clave] = Math.round(cadena.vmp * cadena.enSerie * 0.93 * 10) / 10
    else if (campo.id === 'pico_potencia') r[clave] = Math.round(Math.min((p.potenciaKwp ?? 0) * 0.77, p.inversorKw ?? 99) * 100) / 100
    else if (campo.id === 'potencia_fv') r[clave] = Math.round((p.potenciaKwp ?? 0) * 0.71 * 100) / 100
    else if (campo.id === 'irradiancia') r[clave] = 850
    else if (campo.metrica && campo.metrica in MEDIDAS) r[clave] = MEDIDAS[campo.metrica]!
    else if (campo.id === 'v_l1_l2') r[clave] = 238
    else if (campo.id === 'v_l1_n' || campo.id === 'v_l2_n') r[clave] = 119
  }
  return { respuestas: { ...r, ...cambios }, fotos, perfil: p }
}
