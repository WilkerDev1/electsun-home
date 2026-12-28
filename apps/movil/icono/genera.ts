// Saca de los SVG de esta carpeta los iconos de la app: `node apps/movil/icono/genera.ts`. Hacen falta rsvg-convert y magick.
// Las capas del icono y el aviso van como vector, con los mismos trazos; los PNG, solo para lo que no entiende vectores.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const AQUI = import.meta.dirname, TAURI = join(AQUI, '../src-tauri'), RES = join(TAURI, 'gen/android/app/src/main/res')

/** `cabe`: de cuántas unidades es el cuadro donde va, centrado; `mide`, los dp que ocupa. `colores`: los que cambian con el tema. */
function vector(svg: string, destino: string, o: { cabe?: number; mide?: number; colores?: Record<string, string> } = {}): void {
  const s = readFileSync(join(AQUI, svg), 'utf8')
  const lado = /viewBox="0 0 (\d+) \1"/.exec(s)?.[1]
  const trazos = [...s.matchAll(/<path fill="(#[0-9A-F]{6})" d="([^"]+)"\/>/g)]
  if (!lado || !trazos.length || trazos.length !== s.split('<').length - 3) throw new Error(`${svg}: solo trazos con color, en un cuadrado.`)
  const cabe = o.cabe ?? Number(lado), corre = (cabe - Number(lado)) / 2
  writeFileSync(join(RES, 'drawable', destino), `<?xml version="1.0" encoding="utf-8"?>
<!-- Sale de apps/movil/icono/${svg}: no lo cambies aquí. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${o.mide ?? lado}dp" android:height="${o.mide ?? lado}dp"
    android:viewportWidth="${cabe}" android:viewportHeight="${cabe}">
${corre ? `    <group android:translateX="${corre}" android:translateY="${corre}">\n` : ''}${trazos.map(([, color, d]) => `    <path android:fillColor="${o.colores?.[color!] ?? color}" android:pathData="${d}" />`).join('\n')}
${corre ? '    </group>\n' : ''}</vector>
`)
}

const png = (lado: number, destino: string) => {
  execFileSync('rsvg-convert', ['-w', String(lado), '-h', String(lado), '-o', destino, join(AQUI, 'icono-512.svg')])
}

mkdirSync(join(RES, 'drawable'), { recursive: true })
vector('android-fondo.svg', 'ic_launcher_background.xml')
vector('android-frente.svg', 'ic_launcher_foreground.xml')
vector('android-monocromo.svg', 'ic_launcher_monochrome.xml')
vector('aviso.svg', 'ic_aviso.xml')
// El de arranque, en los 288 dp que da Android 12, del tamaño del de `apps/web/index.html`: 62 unidades en 72 px.
vector('android-frente.svg', 'arranque_marca.xml', { mide: 288, cabe: 288 * 62 / 72, colores: { '#0F2C64': '@color/marca_casa' } })
for (const [d, lado] of Object.entries({ mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 })) png(lado, join(RES, `mipmap-${d}/ic_launcher.png`))
for (const [n, lado] of Object.entries({ '32x32': 32, '128x128': 128, icon: 512 })) {
  const f = join(TAURI, `icons/${n}.png`)
  png(lado, f)
  execFileSync('magick', [f, `PNG32:${f}`]) // Tauri no compila sin canal alfa, y rsvg-convert lo quita si no hace falta.
}
