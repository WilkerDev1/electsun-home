/** Lo que trae el código QR del Link: `https://…/vincular?l=EL-XXXX-XXXX&c=123456`. También vale escribir solo el identificador. */
export function leerEnlace(texto: string): { linkId: string; codigo: string | null } | null {
  const s = texto.trim(), l = /EL-[A-Z0-9]{4}-[A-Z0-9]{4}/i.exec(s)?.[0]?.toUpperCase()
  if (!l) return null
  return { linkId: l, codigo: /[?&]c=(\d{6})(?:&|$)/.exec(s)?.[1] ?? null }
}
