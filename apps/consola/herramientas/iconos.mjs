// Los signos que la app no tiene, de la misma familia (Phosphor, MIT): node herramientas/iconos.mjs
import { readFileSync, writeFileSync } from 'node:fs'
const N = {
  siempre: 'wifi-high', nevera: 'thermometer-cold', aires: 'snowflake', bomba: 'drop', cocina: 'cooking-pot', calentador: 'shower', plancha: 't-shirt', lavadora: 'washing-machine', television: 'television-simple', luces: 'lightbulb', abanicos: 'fan',
  seguir: 'play', pausa: 'pause', nubes: 'cloud', calor: 'flame', travesura: 'hand-tap', cable: 'plugs', ondas: 'waveform', dormido: 'moon', fuga: 'drop-half-bottom', suelta: 'link-break', polvo: 'broom',
}
const saca = (n) => [...readFileSync(new URL(`../../app/node_modules/@phosphor-icons/core/assets/regular/${n}.svg`, import.meta.url), 'utf8').matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join('')
writeFileSync(new URL('../src/ui/signos.ts', import.meta.url), `// Generado por herramientas/iconos.mjs desde Phosphor Icons (MIT). No editar.
export const SIGNOS = {
${Object.entries(N).map(([k, n]) => `  ${k}: '${saca(n)}',`).join('\n')}
} as const
export type NombreSigno = keyof typeof SIGNOS
`)
