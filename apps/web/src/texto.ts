/** Sin acentos ni mayúsculas: para buscar y comparar lo que escribe una persona. */
export const llano = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
