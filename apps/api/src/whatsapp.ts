/** Enlace a soporte con el contexto ya escrito. Sin número configurado, nulo. */
export function enlaceWhatsapp(numero: string | undefined, o: { servicio: string; sistema: string; equipo: string | null; ahora?: string; alerta: string | null; detalle: string }): string | null {
  if (!numero) return null
  const texto = [
    `Hola, Electsun. ${o.servicio}.`,
    `Sistema: ${o.sistema}.`,
    o.equipo && `Equipo: ${o.equipo}.`,
    o.ahora && `Ahora: ${o.ahora}.`,
    o.alerta && `Alerta activa: ${o.alerta}.`,
    o.detalle,
  ].filter(Boolean).join('\n')
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`
}

/** Abre WhatsApp con el texto escrito. Sin teléfono, pregunta a quién mandarlo. Un número de diez cifras es de aquí. */
export const enlaceA = (telefono: string | null, texto: string): string => {
  const cifras = (telefono ?? '').replace(/\D/g, '')
  return `https://wa.me/${cifras.length === 10 ? `1${cifras}` : cifras}?text=${encodeURIComponent(texto)}`
}
