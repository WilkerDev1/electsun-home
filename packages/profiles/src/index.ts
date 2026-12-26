import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Perfil } from '@electsun/contratos'

const carpeta = fileURLToPath(new URL('../perfiles/', import.meta.url))

/** Lee y valida todos los perfiles. Un perfil mal escrito detiene el arranque con el nombre del archivo. */
export function cargarPerfiles(): Perfil[] {
  return readdirSync(carpeta).filter((f) => f.endsWith('.json')).sort().map((archivo) => {
    const r = Perfil.safeParse(JSON.parse(readFileSync(carpeta + archivo, 'utf8')))
    if (!r.success) throw new Error(`${archivo}: ${r.error.message}`)
    if (r.data.id !== archivo.replace(/\.json$/, '')) throw new Error(`${archivo}: el id del perfil debe ser el nombre del archivo`)
    return r.data
  })
}

/**
 * Ids del catálogo que puede ser un inversor, según lo que ha dicho de sí mismo. Vacío: no se sabe.
 * Con uno solo se puede proponer al técnico; con varios, solo comprobar que el instalado está entre ellos.
 */
export function equiposPosibles(p: Perfil, valores: Readonly<Record<string, number | string | null | undefined>>): string[] {
  const tipo = valores['identidad.tipoEquipo'], potencia = valores['identidad.potenciaNominal']
  return p.catalogo
    .filter((e) => (!e.tipo || typeof tipo !== 'string' || e.tipo === tipo) && (!e.potenciaW || typeof potencia !== 'number' || Math.abs(potencia - e.potenciaW) < 50))
    .map((e) => e.id)
}
