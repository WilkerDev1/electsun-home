// Paletas tonales HCT de la marca (material-color-utilities, Apache-2.0). `npm run color` las imprime.
import { Hct, TonalPalette, argbFromHex, hexFromArgb } from '@material/material-color-utilities'
const h = (x) => { const c = Hct.fromInt(argbFromHex(x)); return [c.hue, c.chroma, c.tone].map((v) => +v.toFixed(1)) }
console.log('marino', h('#0F2C64'), 'celeste', h('#31B6EF'), 'sol', h('#F7A230'))
const P = {
  marino: [h('#0F2C64')[0] - 6, 44], celeste: [h('#31B6EF')[0], 52], sol: [h('#F7A230')[0], 66],
  neutro: [248, 5], neutroNoche: [262, 13], variante: [250, 12], falla: [27, 78], bien: [160, 42],
}
const T = [4, 6, 8, 10, 12, 15, 17, 20, 22, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 92, 94, 95, 96, 97, 98, 99, 100]
for (const [n, [hue, c]] of Object.entries(P)) {
  const p = TonalPalette.fromHueAndChroma(hue, c)
  console.log(n.padEnd(12), T.map((t) => `${t}:${hexFromArgb(p.tone(t))}`).join(' '))
}
