/**
 * Los textos para WhatsApp. Solo redactan lo que ya está en la agenda: los manda una persona.
 * La hora de un mensaje al cliente es la que se le dijo, nunca una estimación que luego se mueva sola.
 */
import { jornada } from './jornada.ts'
import { leer } from './lectura.ts'
import { aprox, cuando, enPalabras, fecha } from './tiempo.ts'
import type { Agenda, Dia } from './tipos.ts'

/** Lo que la agenda no sabe de una visita y el técnico necesita. */
export interface Detalle { direccion?: string | null; llevar?: string[] }

const mayuscula = (t: string) => t.replace(/^./, (x) => x.toUpperCase())

/** El día de un técnico: paradas en orden, hora aproximada, por qué va y qué lleva. */
export function mensajeTecnico(a: Agenda, tecnico: string, dia: Dia, detalles: Record<string, Detalle> = {}): string {
  const L = leer(a), j = jornada(a, tecnico, dia), faltan = j.paradas.filter((p) => p.estado === 'puesta' || p.estado === 'en_camino'), titulo = `*${mayuscula(fecha(dia))}* · ${L.tecnicos.get(tecnico)!.nombre}`
  if (!faltan.length) return `${titulo}\nSin visitas.`
  return [titulo, ...faltan.map((p, i) => {
    const casa = L.casas.get(p.casa)!, { direccion, llevar } = detalles[p.visita] ?? {}, { latitud, longitud } = casa.lugar
    return [
      `*${i + 1}. ${aprox(p.llega)} · ${casa.nombre}*`,
      p.dicho && `Se le dijo ${enPalabras(p.dicho)}`,
      p.motivos.map((m) => m.texto).join('. '),
      llevar?.length && `Llevar: ${llevar.join(', ')}`,
      direccion,
      `https://maps.google.com/?q=${latitud},${longitud}`,
    ].filter(Boolean).join('\n')
  }), `≈ ${Math.round(j.km)} km en total`].join('\n\n')
}

/** Lo que se le dice al cliente de su visita. Nulo si no tiene día. */
export function mensajeCliente(a: Agenda, visita: string, cliente: string | null = null): string | null {
  const L = leer(a), v = L.visitas.get(visita), s = v && L.de(v)
  if (!v?.tecnico || !s?.dia || (s.estado !== 'puesta' && s.estado !== 'en_camino')) return null
  const saludo = cliente ? `Hola, ${cliente}.` : 'Hola.', va = s.equipo[0]!, quien = `${L.tecnicos.get(va)?.nombre ?? 'el técnico'}, de Electsun,`, casa = L.casas.get(v.casa)!.nombre
  if (s.estado === 'en_camino') return `${saludo} ${mayuscula(quien)} va en camino a ${casa}. Llega ${aprox(jornada(a, va, s.dia).paradas.find((p) => p.visita === v.id)!.llega)}.`
  const dia = cuando(s.dia, L.hoy), cual = dia.startsWith('el ') ? `el ${fecha(s.dia)}` : `${dia}, ${fecha(s.dia)},`
  return `${saludo} ${mayuscula(cual)}${v.dicho ? `${cual.endsWith(',') ? '' : ','} ${enPalabras(v.dicho)},` : ''} pasa ${quien} por ${casa}: ${L.motivosDe(v).map((m) => m.texto).join('. ')}.${v.confirmada ? '' : ' ¿Le viene bien?'}`
}
