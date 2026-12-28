/**
 * Apunta en `historia.json` qué cambió en cada versión de cada perfil: `node packages/profiles/historia.ts`, después de subirla.
 * Lo ya apuntado no se toca; `--desde-git` lo rehace entero con lo que dice git.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type Crudo, heredar } from './src/index.ts'
import type { Version } from './src/fuentes.ts'

const aqui = fileURLToPath(new URL('./', import.meta.url)), SITIO = 'packages/profiles/perfiles/', ARCHIVO = `${aqui}historia.json`
type Hecho = Omit<Crudo, 'registros'> & { version: string; registros: { clave: string; confianza?: string }[]; variantes?: { vistos?: { claves: string[] } }[] }

/** El perfil entero, como lo ve quien lo carga. */
const entero = (crudo: Crudo, base: Crudo | undefined) => (crudo.hereda && base ? heredar(base, crudo) : crudo) as unknown as Hecho
const vistosDe = (p: Hecho) => new Set([...(p.variantes ?? []).flatMap((v) => v.vistos?.claves ?? []), ...p.registros.filter((r) => r.confianza === 'equipo_real').map((r) => r.clave)])

export function comparar(antes: Hecho | null, ahora: Hecho, fecha: string): Version {
  const de = (p: Hecho | null) => new Map(p?.registros.map((r) => [r.clave, JSON.stringify(r)])), a = de(antes), b = de(ahora), ya = antes ? vistosDe(antes) : new Set()
  return {
    version: ahora.version, fecha, registros: b.size,
    nuevos: antes ? [...b.keys()].filter((k) => !a.has(k)) : [], quitados: [...a.keys()].filter((k) => !b.has(k)),
    cambiados: [...b].filter(([k, x]) => a.has(k) && a.get(k) !== x).map(([k]) => k), vistos: [...vistosDe(ahora)].filter((k) => !ya.has(k)),
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const git = (...x: string[]) => execFileSync('git', x, { cwd: `${aqui}../..`, encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] })
  const enGit = (que: string, id: string): Crudo | undefined => { try { return JSON.parse(git('show', `${que}:${SITIO}${id}.json`)) as Crudo } catch { return undefined } }
  const deGit = (que: string, id: string) => { const c = enGit(que, id); return c && entero(c, c.hereda ? enGit(que, c.hereda) : undefined) }
  const deDisco = (id: string): Hecho => { const lee = (x: string) => JSON.parse(readFileSync(`${aqui}perfiles/${x}.json`, 'utf8')) as Crudo, c = lee(id); return entero(c, c.hereda ? lee(c.hereda) : undefined) }
  const historia: Record<string, Version[]> = process.argv.includes('--desde-git') || !existsSync(ARCHIVO) ? {} : JSON.parse(readFileSync(ARCHIVO, 'utf8'))
  for (const id of readdirSync(`${aqui}perfiles`).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort()) {
    const suya = historia[id] ??= []
    if (!suya.length) {
      let antes: Hecho | null = null, ultimo: { h: Hecho; fecha: string } | null = null
      const apunta = () => { if (ultimo) { suya.unshift(comparar(antes, ultimo.h, ultimo.fecha)); antes = ultimo.h } }
      // De cada versión cuenta cómo quedó, no cómo empezó.
      for (const linea of git('log', '--reverse', '--format=%H %cs', '--', `${SITIO}${id}.json`).trim().split('\n').filter(Boolean)) {
        const [que, fecha] = linea.split(' ') as [string, string], h = deGit(que, id)
        if (!h) continue
        if (ultimo && ultimo.h.version !== h.version) apunta()
        ultimo = { h, fecha }
      }
      apunta()
    }
    const h = deDisco(id)
    if (suya[0]?.version === h.version) continue
    // La versión nueva se compara con lo último que se subió a git.
    suya.unshift(comparar(deGit('HEAD', id) ?? null, h, new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo' }).format(new Date())))
  }
  writeFileSync(ARCHIVO, `${JSON.stringify(historia, null, 1)}\n`)
  console.log(Object.entries(historia).map(([id, v]) => `${id}: ${v.map((x) => x.version).join(', ')}`).join('\n'))
}
