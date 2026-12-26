// Saca de Phosphor (MIT) solo los trazos que usamos: node herramientas/iconos.mjs
import { readFileSync, writeFileSync } from 'node:fs'
const N = {
  inicio: 'house', energia: 'chart-bar', equipo: 'solar-panel', ayuda: 'chats-circle', visitas: 'clipboard-text', sistemas: 'buildings', mas: 'plus', menos: 'minus',
  sol: 'sun', luna: 'moon', auto: 'sun-horizon', casa: 'house-line', bateria: 'battery-vertical-high', calle: 'plug', torre: 'lightning', generador: 'engine',
  campana: 'bell', persona: 'user', salir: 'sign-out', abajo: 'caret-down', derecha: 'caret-right', izquierda: 'caret-left', cerrar: 'x', listo: 'check', arribaAbajo: 'caret-up-down',
  aviso: 'warning', info: 'info', critica: 'warning-octagon', sinConexion: 'cloud-slash', reintentar: 'arrow-clockwise', reloj: 'clock', calendario: 'calendar-blank', camara: 'camera', documento: 'file-text',
  escudo: 'shield-check', llave: 'wrench', inversor: 'cpu', monitoreo: 'broadcast', panel: 'solar-panel', caja: 'package', qr: 'qr-code', usb: 'usb', wifi: 'wifi-high', bluetooth: 'bluetooth', mano: 'keyboard',
  buscar: 'magnifying-glass', ojo: 'eye', ojoNo: 'eye-slash', editar: 'pencil-simple', recibo: 'receipt', crecer: 'trend-up', edificio: 'buildings', whatsapp: 'whatsapp-logo', dedo: 'hand-swipe-right', tabla: 'table', salud: 'heartbeat',
  telefono: 'phone', mapa: 'map-pin', filtro: 'funnel-simple', basura: 'trash', nube: 'cloud-arrow-up', nubeLista: 'cloud-check', repetir: 'arrows-counter-clockwise', imagen: 'image', lupaMas: 'magnifying-glass-plus', linterna: 'flashlight', cambio: 'swap', dinero: 'coins', escaner: 'scan', regla: 'gauge', nota: 'note-pencil', igual: 'equals', baja: 'trend-down',
}
const RELLENOS = ['inicio', 'energia', 'equipo', 'ayuda', 'visitas', 'sistemas']
const saca = (n, peso) => { const s = readFileSync(new URL(`../node_modules/@phosphor-icons/core/assets/${peso}/${n}${peso === 'regular' ? '' : '-' + peso}.svg`, import.meta.url), 'utf8'); return [...s.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join('') }
const linea = (k, d) => `  ${k}: '${d}',`
writeFileSync(new URL('../src/ui/trazos.ts', import.meta.url), `// Generado por herramientas/iconos.mjs desde Phosphor Icons (MIT). No editar.
export const TRAZOS = {
${Object.entries(N).map(([k, n]) => linea(k, saca(n, 'regular'))).join('\n')}
} as const
export const RELLENOS = {
${RELLENOS.map((k) => linea(k, saca(N[k], 'fill'))).join('\n')}
} as const
export type NombreIcono = keyof typeof TRAZOS
`)
