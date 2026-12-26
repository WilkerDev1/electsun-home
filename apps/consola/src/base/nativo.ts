/** Lo único que la escena de la app le pide a React Native en web: la dirección de una imagen. */
export const Image = { resolveAssetSource: (r: unknown) => ({ uri: String(r) }) }
