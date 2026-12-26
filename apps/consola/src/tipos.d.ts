declare module '*.svg' { const ruta: string; export default ruta }
declare module '*.css'
declare module 'react-dom/client' { export function createRoot(e: Element): { render(x: unknown): void } }
declare module '@babel/core' { export function transformAsync(codigo: string, opciones: object): Promise<{ code?: string | null; map?: unknown } | null> }
