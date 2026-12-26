import type { Api } from '@electsun/contratos'
import type { FotoNueva } from './fuente'

/** Lo que el técnico hizo y todavía no llegó al servidor. Cada cosa se puede mandar dos veces sin duplicarla. */
export type Pendiente =
  | { tipo: 'respuestas'; visitaId: string; respuestas: Record<string, Api.Respuesta> }
  | { tipo: 'foto'; visitaId: string; foto: FotoNueva }
  | { tipo: 'quitarFoto'; visitaId: string; id: string }
  | { tipo: 'hallazgo'; visitaId: string; hallazgo: Pick<Api.Hallazgo, 'tipo' | 'severidad' | 'titulo' | 'descripcion'> & { clienteId: string } }
  | { tipo: 'cambios'; visitaId: string; cambios: Api.CambioEquipo[] }
export interface EstadoCola { pendientes: readonly Pendiente[]; enviando: boolean; /** El último intento no llegó. */ sinInternet: boolean; /** Lo que el servidor no aceptó, para decirlo. */ rechazos: readonly { que: Pendiente; motivo: string }[] }
export interface Correo { enviar: (p: Pendiente) => Promise<void>; guardar: (p: readonly Pendiente[]) => Promise<void>; leer: () => Promise<Pendiente[]>; /** ¿El fallo es de conexión? Entonces se reintenta. */ esRed: (e: unknown) => boolean }

/**
 * Cola de subida. Guarda antes de mandar, manda en orden y se para al primer fallo de red.
 * Las respuestas de una visita se juntan en un solo envío, pero nunca adelantan a lo que ya está saliendo.
 */
export function crearCola(c: Correo) {
  let e: EstadoCola = { pendientes: [], enviando: false, sinInternet: false, rechazos: [] }, saliendo: Pendiente | null = null, reloj: ReturnType<typeof setTimeout> | undefined, espera = 2000
  const oyentes = new Set<() => void>()
  const poner = (n: Partial<EstadoCola>) => { e = { ...e, ...n }; oyentes.forEach((f) => f()) }
  const cambiar = async (pendientes: readonly Pendiente[]) => { poner({ pendientes }); await c.guardar(pendientes) }

  async function vaciar(): Promise<void> {
    if (e.enviando) return
    clearTimeout(reloj); poner({ enviando: true })
    while ((saliendo = e.pendientes[0] ?? null)) {
      const esta = saliendo
      try { await c.enviar(esta); espera = 2000; if (e.sinInternet) poner({ sinInternet: false }) } catch (x) {
        if (c.esRed(x)) { saliendo = null; poner({ enviando: false, sinInternet: true }); reloj = setTimeout(() => void vaciar(), espera); espera = Math.min(60_000, espera * 2); return }
        poner({ rechazos: [...e.rechazos, { que: esta, motivo: x instanceof Error ? x.message : 'No se pudo guardar.' }] })
      }
      await cambiar(e.pendientes.filter((p) => p !== esta))
    }
    poner({ enviando: false })
  }
  return {
    estado: () => e,
    escuchar: (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } },
    /** Recupera lo que quedó de la última vez y lo intenta. */
    async abrir() { const p = await c.leer().catch(() => []); if (p.length) poner({ pendientes: [...p, ...e.pendientes] }); void vaciar() },
    async agregar(p: Pendiente) {
      const u = e.pendientes.at(-1)
      if (p.tipo === 'respuestas' && u?.tipo === 'respuestas' && u.visitaId === p.visitaId && u !== saliendo) await cambiar([...e.pendientes.slice(0, -1), { ...u, respuestas: { ...u.respuestas, ...p.respuestas } }])
      // La lista de cambios se manda entera: la última pisa a la que aún no salió.
      else if (p.tipo === 'cambios' && e.pendientes.some((x) => x !== saliendo && x.tipo === 'cambios' && x.visitaId === p.visitaId)) await cambiar([...e.pendientes.filter((x) => x === saliendo || !(x.tipo === 'cambios' && x.visitaId === p.visitaId)), p])
      // Una foto que se quita antes de subir no llega a salir.
      else if (p.tipo === 'quitarFoto' && e.pendientes.some((x) => x !== saliendo && x.tipo === 'foto' && x.foto.clienteId === p.id)) await cambiar(e.pendientes.filter((x) => !(x.tipo === 'foto' && x.foto.clienteId === p.id)))
      else await cambiar([...e.pendientes, p])
      void vaciar()
    },
    vaciar, olvidarRechazos: () => poner({ rechazos: [] }), cerrar: () => clearTimeout(reloj),
  }
}

/** La visita como la ve el técnico: lo del servidor con lo suyo encima, aunque no haya salido. */
export function conPendientes(v: Api.Visita, pendientes: readonly Pendiente[], ahora: string): Api.Visita {
  const r = { ...v, respuestas: { ...v.respuestas }, fotos: [...v.fotos], hallazgos: [...v.hallazgos] }
  for (const p of pendientes) {
    if (p.visitaId !== v.id) continue
    if (p.tipo === 'respuestas') Object.assign(r.respuestas, p.respuestas)
    else if (p.tipo === 'foto') r.fotos.push({ id: p.foto.clienteId, url: p.foto.uri, tipo: p.foto.tipo, rotulo: p.foto.rotulo, tomada: ahora, sha256: '', campo: p.foto.campo })
    else if (p.tipo === 'quitarFoto') r.fotos = r.fotos.filter((f) => f.id !== p.id)
    else if (p.tipo === 'cambios') r.cambios = p.cambios
    else { const { clienteId, ...h } = p.hallazgo; r.hallazgos.push({ id: clienteId, ...h, estado: 'abierto', fotos: [] }) }
  }
  return r
}
