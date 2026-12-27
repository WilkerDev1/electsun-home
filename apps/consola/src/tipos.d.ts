declare module '*.svg' { const ruta: string; export default ruta }
declare module '*.css'
declare module 'react-dom/client' { export function createRoot(e: Element): { render(x: unknown): void } }
declare module 'react-dom/server' { export function renderToStaticMarkup(x: unknown): string }
declare module '*.webp' { const ruta: string; export default ruta }
