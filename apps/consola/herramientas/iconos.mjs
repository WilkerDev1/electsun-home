// Los signos de la consola, de Phosphor Icons (MIT): node herramientas/iconos.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const N = {
  siempre: 'wifi-high', nevera: 'thermometer-cold', aires: 'snowflake', bomba: 'drop', cocina: 'cooking-pot', calentador: 'shower', plancha: 't-shirt', lavadora: 'washing-machine', television: 'television-simple', luces: 'lightbulb', abanicos: 'fan',
  seguir: 'play', pausa: 'pause', sol: 'sun', luna: 'moon', nubes: 'cloud', reloj: 'clock', ahora: 'clock-clockwise', normal: 'arrow-counter-clockwise', travesura: 'hand-tap', cable: 'waveform', luz: 'lightning', sinLuz: 'lightning-slash', casa: 'house-simple',
  calor: 'thermometer-hot', fuga: 'warning-diamond', suelta: 'link-break', polvo: 'broom', muda: 'battery-warning-vertical', sueltoCable: 'plugs', sinInternet: 'wifi-slash', internet: 'cloud-check', panel: 'solar-panel', bateria: 'battery-vertical-high', aviso: 'warning-circle',
  cerrar: 'x', abajo: 'caret-down', arriba: 'caret-up', atras: 'caret-left', delante: 'caret-right', fijar: 'push-pin', copiar: 'copy', listo: 'check', mirar: 'eye', mapa: 'squares-four', trama: 'binary', lista: 'list-bullets', mas: 'plus', menos: 'minus', lado: 'square-split-horizontal', bajo: 'square-split-vertical', buscar: 'magnifying-glass', usb: 'usb', oir: 'ear', dormido: 'moon-stars', nodo: 'broadcast', chip: 'cpu', energia: 'chart-bar',
  bluetooth: 'bluetooth', alerta: 'warning', falla: 'x-circle', caliente: 'flame', floja: 'battery-vertical-low', vacia: 'battery-vertical-empty', codigos: 'list-checks', guardada: 'battery-vertical-full', dura: 'hourglass-medium', salud: 'heartbeat', ciclos: 'arrows-clockwise', temperatura: 'thermometer', memoria: 'memory', disco: 'hard-drives', enchufe: 'plug-charging',
}
const saca = (n) => [...readFileSync(fileURLToPath(import.meta.resolve(`@phosphor-icons/core/assets/bold/${n}-bold.svg`)), 'utf8').matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join('')
// La torre de la calle no está en Phosphor: es nuestra, con el mismo grueso.
const PROPIOS = { calle: 'M128,20a12,12,0,0,1,11.2,7.7L155,68H196a12,12,0,0,1,0,24H164.3L172,112h36a12,12,0,0,1,0,24H181.3l33.9,87.7a12,12,0,0,1-22.4,8.6L183.6,208.5,128,171.6,72.4,208.5l-9.2,23.8a12,12,0,0,1-22.4-8.6L74.7,136H48a12,12,0,0,1,0-24H84L91.7,92H60a12,12,0,0,1,0-24h41l15.8-40.3A12,12,0,0,1,128,20Zm0,45.3L117.4,92h21.2ZM109.7,112l-9.3,24h55.2l-9.3-24Zm-18.6,48L84,177.6l22.2-14.8L102,160Zm73.8,0H154l-4.2,2.8L172,177.6Z' }
writeFileSync(new URL('../src/ui/signos.ts', import.meta.url), `// Generado por herramientas/iconos.mjs desde Phosphor Icons (MIT). No editar.
export const SIGNOS = {
${[...Object.entries(N).map(([k, n]) => [k, saca(n)]), ...Object.entries(PROPIOS)].map(([k, d]) => `  ${k}: '${d}',`).join('\n')}
} as const
export type NombreSigno = keyof typeof SIGNOS
`)
