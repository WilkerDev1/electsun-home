import type { Api } from '@electsun/contratos'

export type Aviso =
  | { event: 'lectura'; data: Api.Lectura }
  | { event: 'alerta'; data: Api.Alerta }
  | { event: 'monitoreo'; data: Api.Monitoreo | null }

/** Reparto en memoria hacia las conexiones SSE abiertas. */
export function crearVivo() {
  const oyentes = new Map<string, Set<(a: Aviso) => void>>()
  return {
    escuchar(sistemaId: string, f: (a: Aviso) => void) {
      const s = oyentes.get(sistemaId) ?? new Set()
      oyentes.set(sistemaId, s.add(f))
      return () => {
        s.delete(f)
        if (!s.size) oyentes.delete(sistemaId)
      }
    },
    emitir(sistemaId: string, a: Aviso) {
      for (const f of oyentes.get(sistemaId) ?? []) f(a)
    },
  }
}
export type Vivo = ReturnType<typeof crearVivo>
