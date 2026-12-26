import type { Api } from '@electsun/contratos'

export type Aviso =
  | { event: 'lectura'; data: Api.Lectura }
  | { event: 'situacion'; data: Api.Situacion }
  /** `para`: con las palabras de quien escucha. */
  | { event: 'alerta'; data: Api.Alerta; para: (rol: Api.Rol) => Api.Alerta }
  | { event: 'monitoreo'; data: Api.Monitoreo | null }

/** Reparto en memoria hacia las conexiones SSE abiertas. */
export function crearVivo() {
  const oyentes = new Map<string, Set<(a: Aviso) => void>>()
  /** Cada conexión sabe comprobar si todavía le corresponde estar abierta. */
  const revisiones = new Set<() => Promise<void>>()
  return {
    escuchar(sistemaId: string, f: (a: Aviso) => void, revisar: () => Promise<void>) {
      const s = oyentes.get(sistemaId) ?? new Set()
      oyentes.set(sistemaId, s.add(f))
      revisiones.add(revisar)
      return () => {
        revisiones.delete(revisar)
        s.delete(f)
        if (!s.size) oyentes.delete(sistemaId)
      }
    },
    escuchado: (sistemaId: string) => oyentes.has(sistemaId),
    emitir(sistemaId: string, a: Aviso) {
      for (const f of oyentes.get(sistemaId) ?? []) f(a)
    },
    /** Algo cambió en sesiones o permisos. */
    async revisar() {
      await Promise.all([...revisiones].map((f) => f()))
    },
  }
}
export type Vivo = ReturnType<typeof crearVivo>
