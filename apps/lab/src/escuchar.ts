import type { Perfil } from '@electsun/contratos'
import { abridor, abridorVolcado, type AjustesPuerto, AJUSTES, esDeRed, type Grabador, Maestro, reconocer, Separador, textoAjustes, type TramaOida, type Volcado } from '@electsun/modbus'
import { cargarPerfiles } from '@electsun/perfiles'
import type { Consola } from './consola.ts'
import { Dialogo, type Repetida } from './dialogo.ts'

export interface Oido { ajustes: AjustesPuerto | null; tramas: number; bytes: number; sinReconocer: number; resumen: string[]; volcado: Volcado | null; perfil: Perfil | null; escrituras: number; lecturas: Repetida[]; sueltas: number }

/** Bus callado durante este tiempo = trama terminada. Holgado, porque los adaptadores FTDI entregan cada 16 ms. */
const CORTE = 60

/** Solo recibe: abre el puerto en modo escucha, que rechaza cualquier envío, también de lectura. */
export async function escuchar(destino: string, o: { ajustes?: AjustesPuerto; perfil?: Perfil; segundos: number; grabador: Grabador; senal: AbortSignal; c: Consola; alOir?: (t: TramaOida) => void }): Promise<Oido> {
  const abrir = abridor(destino, { grabador: o.grabador, soloEscucha: true })
  // Con el perfil dicho no se va saltando de velocidad: un módulo que pregunta cada minuto pasaría desapercibido.
  const velocidades = o.perfil?.comunicacion.baudios ?? [19200, 9600, 115200]
  const probar = o.ajustes || esDeRed(destino) ? [o.ajustes ?? AJUSTES] : velocidades.map((baudios) => ({ ...AJUSTES, baudios, ...(o.perfil && { paridad: o.perfil.comunicacion.paridad, bitsParada: o.perfil.comunicacion.bitsParada }) }))
  const total: Oido = { ajustes: null, tramas: 0, bytes: 0, sinReconocer: 0, resumen: [], volcado: null, perfil: null, escrituras: 0, lecturas: [], sueltas: 0 }
  const cuenta = new Map<string, number>()
  const dialogo = new Dialogo()
  const fin = Date.now() + o.segundos * 1000

  while (Date.now() < fin && !o.senal.aborted && !total.ajustes) {
    for (const ajustes of probar) {
      if (Date.now() >= fin || o.senal.aborted || total.ajustes) break
      const t = await abrir(ajustes)
      const sep = new Separador()
      const oir = (x: TramaOida) => {
        if (x.tipo === 'desconocida') { total.sinReconocer += x.hex.length / 2; return }
        total.ajustes = ajustes
        total.tramas++
        cuenta.set(x.texto, (cuenta.get(x.texto) ?? 0) + 1)
        dialogo.oir(x)
        o.alOir?.(x)
      }
      let ultimo = 0
      const quitar = t.alRecibir((b) => { ultimo = Date.now(); total.bytes += b.length; sep.meter(b).forEach(oir) })
      const reloj = setInterval(() => { if (ultimo && Date.now() - ultimo > CORTE) { ultimo = 0; sep.meter(new Uint8Array(), true).forEach(oir) } }, 20)
      // Si a esta velocidad se entiende algo, se queda; si no, pasa a la siguiente a los pocos segundos.
      const turno = probar.length > 1 ? Math.min(fin, Date.now() + Math.max(1500, Math.min(5000, (o.segundos * 1000) / probar.length))) : fin
      while (t.abierto && !o.senal.aborted && Date.now() < (total.ajustes ? fin : turno)) {
        o.c.progreso(`Escuchando a ${textoAjustes(ajustes)}, sin transmitir · ${total.bytes} bytes · ${total.tramas} tramas · ${Math.ceil((fin - Date.now()) / 1000)} s`)
        await new Promise((ok) => setTimeout(ok, 100))
      }
      clearInterval(reloj)
      quitar()
      sep.meter(new Uint8Array(), true).forEach(oir)
      const caido = !t.abierto
      await t.cerrar()
      if (caido) throw new Error('El puerto se cerró: ¿se desenchufó el adaptador?')
    }
  }
  total.resumen = [...cuenta].sort((a, b) => b[1] - a[1]).map(([x, n]) => `${n} × ${x}`)
  Object.assign(total, { escrituras: dialogo.escrituras, lecturas: dialogo.lecturas, sueltas: dialogo.sueltas })
  const oido = dialogo.registros(o.perfil?.comunicacion.ids)
  if (oido) {
    const { id, registros } = oido, ajustes = total.ajustes!
    total.volcado = { esquema: 1, ts: new Date().toISOString(), puerto: destino, baudios: ajustes.baudios, paridad: ajustes.paridad, id, dialecto: 'rtu', perfil: null, registros, huecos: [], completo: false }
    // Lo oído se pregunta como si fuera el equipo, sin tocar el bus.
    const m = new Maestro(await abridorVolcado(total.volcado)(ajustes), { dialecto: 'rtu' })
    total.perfil = (await reconocer(m, { ajustes, id, dialecto: 'rtu' }, cargarPerfiles())).perfil
    total.volcado.perfil = total.perfil?.id ?? null
  }
  return total
}
