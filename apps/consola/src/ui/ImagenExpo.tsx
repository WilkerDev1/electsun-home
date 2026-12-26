import type { CSSProperties } from 'react'

/** `expo-image` en lo que la consola necesita: el respaldo de la escena cuando no hay WebGL. */
export const Image = ({ source, style, contentFit, alt = '' }: { source: unknown; style?: unknown; contentFit?: CSSProperties['objectFit']; alt?: string }) => (
  <img src={typeof source === 'string' ? source : (source as { uri: string }).uri} alt={alt} style={{ objectFit: contentFit, position: 'absolute', inset: 0, width: '100%', height: '100%', ...Object.assign({}, ...[style].flat(3)) as CSSProperties }} />
)
