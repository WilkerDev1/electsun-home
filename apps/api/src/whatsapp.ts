/** Enlace a soporte con el contexto ya escrito. Sin número configurado, nulo. */
export function enlaceWhatsapp(numero: string | undefined, o: { servicio: string; sistema: string; equipo: string | null; alerta: string | null; detalle: string }): string | null {
  if (!numero) return null
  const texto = [
    `Hola, Electsun. ${o.servicio}.`,
    `Sistema: ${o.sistema}.`,
    o.equipo && `Equipo: ${o.equipo}.`,
    o.alerta && `Alerta activa: ${o.alerta}.`,
    o.detalle,
  ].filter(Boolean).join('\n')
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`
}
