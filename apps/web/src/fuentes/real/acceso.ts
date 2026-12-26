/** El enlace de un solo uso con el que el cliente pone su clave: `/acceso?c=…`. El código vive en memoria y en ningún otro sitio. */
export interface Llegada { /** Se abrió la página del enlace. */ es: boolean; codigo: string | null }
/** Saca el código de la dirección y la deja limpia en el acto: ni el historial ni un pantallazo lo enseñan. Al recargar ya no está, y hay que volver a abrir el enlace. */
export function tomaCodigo(d: Pick<Location, 'pathname' | 'search'>, h: Pick<History, 'replaceState'>): Llegada {
  if (d.pathname.replace(/\/+$/, '') !== '/acceso') return { es: false, codigo: null }
  const codigo = new URLSearchParams(d.search).get('c')?.trim() || null; if (d.search) h.replaceState(null, '', '/acceso')
  return { es: true, codigo: codigo && codigo.length <= 200 ? codigo : null }
}
