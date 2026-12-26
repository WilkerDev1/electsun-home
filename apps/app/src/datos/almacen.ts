/** Guarda las fotos que aún no han subido. En el teléfono el archivo ya está en disco: basta con su dirección. */
export const almacen = {
  guardar: async (_id: string, uri: string): Promise<string> => uri,
  leer: async (_id: string, uri: string): Promise<string> => uri,
  pasar: async (_de: string, _a: string): Promise<void> => {},
  borrar: async (_id: string): Promise<void> => {},
}
