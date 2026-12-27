/**
 * Valores del sistema visual de Electsun Home. Fuente única: el prototipo los convierte en variables CSS y la app los leerá tal cual.
 * Color: paletas tonales HCT sacadas de la marca (`npm run color` en prototipo/). Movimiento, esquinas y medidas: Material 3 Expressive,
 * androidx.compose.material3 (ExpressiveMotionTokens, ShapeTokens, ButtonMediumTokens…), Apache-2.0.
 */

export const marca = { marino: '#0F2C64', celeste: '#31B6EF', sol: '#F7A230' } as const

/** Tonos por paleta. El rol dice cuál usar; ninguna pantalla coge un tono suelto. */
export const paletas = {
  marino: { 10: '#001B3F', 20: '#0F2C64', 30: '#164686', 40: '#345E9F', 60: '#6A91D6', 80: '#ABC7FF', 90: '#D7E3FF' },
  celeste: { 10: '#001E2C', 20: '#003549', 30: '#004C69', 40: '#00668A', 50: '#0080AC', 60: '#009BD0', 70: '#31B6EF', 80: '#7AD0FF', 90: '#C3E8FF', 95: '#E3F3FF' },
  sol: { 10: '#2B1700', 20: '#482900', 30: '#673D00', 40: '#875200', 50: '#A96800', 60: '#CD7F00', 73: '#F7A230', 80: '#FFB865', 90: '#FFDDBA', 95: '#FFEEDF' },
  bien: { 20: '#003920', 40: '#116C43', 80: '#85D8A6', 90: '#C4F0D6' },
  falla: { 20: '#690001', 30: '#920503', 40: '#B5251A', 55: '#EA4C3A', 80: '#FFB4A8', 90: '#FFDAD5' },
} as const

type Tema = Record<
  | 'fondo' | 'celda' | 'celda2' | 'celda3' | 'celda4' | 'tinta' | 'tinta2' | 'linea' | 'rejilla'
  | 'primario' | 'sobrePrimario' | 'marino' | 'sobreMarino' | 'sobreMarino2'
  | 'sol' | 'solTrazo' | 'solCaja' | 'sobreSol' | 'sobreSol2'
  | 'bateria' | 'bateriaTrazo' | 'bateriaCaja' | 'sobreBateria' | 'sobreBateria2'
  | 'casa' | 'calle' | 'calleCaja' | 'sobreCalle'
  | 'bien' | 'bienCaja' | 'sobreBien' | 'aviso' | 'falla' | 'fallaViva' | 'fallaCaja' | 'sobreFalla'
  | 'flotante' | 'sobreFlotante' | 'velo' | 'foco' | 'sombra' | 'noche'
  | 'string1' | 'string2' | 'string3' | 'string4' | 'string5' | 'string6' | 'string7' | 'string8', string>

export const color: { dia: Tema; noche: Tema } = {
  dia: {
    fondo: '#E8EEF5', celda: '#FFFFFF', celda2: '#F5F8FC', celda3: '#DBE4EE', celda4: '#CBD7E5',
    tinta: '#0A1B3D', tinta2: '#475672', linea: 'rgba(15,44,100,.12)', rejilla: 'rgba(15,44,100,.09)',
    primario: '#0F2C64', sobrePrimario: '#FFFFFF', marino: '#0F2C64', sobreMarino: '#FFFFFF', sobreMarino2: '#B4CBF0',
    sol: '#F7A230', solTrazo: '#CD7F00', solCaja: '#FFDDBA', sobreSol: '#2B1700', sobreSol2: '#6B4312',
    bateria: '#31B6EF', bateriaTrazo: '#0080AC', bateriaCaja: '#C3E8FF', sobreBateria: '#001E2C', sobreBateria2: '#0A5270',
    casa: '#0F2C64', calle: '#77849A', calleCaja: '#D5DEEA', sobreCalle: '#1E2936',
    bien: '#116C43', bienCaja: '#C4F0D6', sobreBien: '#003920', aviso: '#8A4B00', falla: '#B5251A', fallaViva: '#EA4C3A', fallaCaja: '#FFDAD5', sobreFalla: '#690001',
    flotante: '#0A1B3D', sobreFlotante: '#FFFFFF', velo: 'rgba(10,27,61,.38)', foco: '#0F2C64', sombra: 'rgba(15,44,100,.16)', noche: 'rgba(10,27,61,.06)',
    string1: '#3E5090', string2: '#8F963B', string3: '#AE546E', string4: '#8488DE', string5: '#863959', string6: '#CC7983', string7: '#677B15', string8: '#8854A1',
  },
  noche: {
    fondo: '#0A111E', celda: '#141D2C', celda2: '#101827', celda3: '#212C3E', celda4: '#2F3B50',
    tinta: '#ECF2FC', tinta2: '#AAB8CF', linea: 'rgba(190,212,255,.14)', rejilla: 'rgba(190,212,255,.10)',
    primario: '#7AD0FF', sobrePrimario: '#00263A', marino: '#1A3F86', sobreMarino: '#FFFFFF', sobreMarino2: '#C2D7F8',
    sol: '#FFAE45', solTrazo: '#FFB865', solCaja: '#553300', sobreSol: '#FFE4C9', sobreSol2: '#F0C593',
    bateria: '#35B7EF', bateriaTrazo: '#5CC6F7', bateriaCaja: '#0B4660', sobreBateria: '#DDF1FF', sobreBateria2: '#A9D9F2',
    casa: '#E4ECFA', calle: '#8593AA', calleCaja: '#2B3648', sobreCalle: '#DCE5F3',
    bien: '#85D8A6', bienCaja: '#0F4A2D', sobreBien: '#C4F0D6', aviso: '#FFC78A', falla: '#FFB4A8', fallaViva: '#FF725F', fallaCaja: '#6E1710', sobreFalla: '#FFDAD5',
    flotante: '#ECF2FC', sobreFlotante: '#0A1B3D', velo: 'rgba(2,6,14,.62)', foco: '#BFE4FF', sombra: 'rgba(0,0,0,.45)', noche: 'rgba(190,212,255,.06)',
    string1: '#546CBA', string2: '#A89A34', string3: '#C1606C', string4: '#A28EE2', string5: '#A25185', string6: '#D48290', string7: '#748B25', string8: '#B072B2',
  },
}

/** Un color por string, por su orden y siempre el mismo. Se distinguen los vecinos, también con daltonismo, y ninguno se confunde con el sol, la batería, la casa, el bien, el aviso o la falla. */
export const STRINGS = 8
export const colorString = (i: number) => `var(--string${(i % STRINGS) + 1})`

/** Cielo del héroe según la altura del sol en grados: de arriba a abajo. El último color se funde con `fondo`. */
export const cielos = [
  { altura: -90, colores: ['#060B18', '#0C1730', '#15264A'] },
  { altura: -9, colores: ['#0A1430', '#162A54', '#2C3F6B'] },
  { altura: -4, colores: ['#1B3566', '#4F5F8C', '#C77F63'] },
  { altura: 0, colores: ['#5E8CBE', '#C3B4B6', '#FFB47A'] },
  { altura: 7, colores: ['#7DB6E2', '#CDD9DF', '#FFD9A8'] },
  { altura: 18, colores: ['#7CC4F0', '#BFE1F5', '#E6F1F6'] },
  { altura: 90, colores: ['#69BDF0', '#B2DDF6', '#E3F0F8'] },
] as const

/** Escala de esquinas de M3 (dp). */
export const esquina = { nada: 0, xs: 4, s: 8, m: 12, l: 16, lMas: 20, xl: 28, xlMas: 32, xxl: 48, llena: 999 } as const
/** Bloque de celdas conectadas: junta y esquinas de fuera y de dentro. */
export const bloque = { junta: 3, fuera: 32, dentro: 8, relleno: 20 } as const

/** Muelles «expressive» de M3. `z` es la razón de amortiguación; `damping` = 2·z·√stiffness con masa 1, lo que piden Reanimated y motion. */
const muelle = (z: number, stiffness: number) => ({ z, stiffness, damping: +(2 * z * Math.sqrt(stiffness)).toFixed(2), mass: 1 })
export const muelles = {
  /** Posición, tamaño, giro y esquinas: se pasa un poco y vuelve. */
  espacio: { rapido: muelle(0.6, 800), normal: muelle(0.8, 380), lento: muelle(0.8, 200) },
  /** Color y opacidad: nunca se pasa. */
  efecto: { rapido: muelle(1, 3800), normal: muelle(1, 1600), lento: muelle(1, 800) },
  /** El giro y la transformación del indicador de carga. */
  carga: muelle(0.6, 200),
} as const
/** Los mismos muelles como curva para CSS (m3.material.io, «Web: Convert springs to curves»). */
export const curvas = {
  espacioRapido: '350ms cubic-bezier(.42,1.67,.21,.9)', espacio: '500ms cubic-bezier(.38,1.21,.22,1)', espacioLento: '650ms cubic-bezier(.39,1.29,.35,.98)',
  efectoRapido: '150ms cubic-bezier(.31,.94,.34,1)', efecto: '200ms cubic-bezier(.34,.8,.34,1)', efectoLento: '300ms cubic-bezier(.34,.88,.34,1)',
} as const

/** Electsun Sans y Electsun Cifra: cortes fijos de Google Sans Flex (OFL), porque en nativo no hay ejes variables. */
export const tipografia = {
  cifraXl: { familia: 'Cifra', tamano: 64, linea: 62, peso: 650, tracking: -1.9 },
  cifraL: { familia: 'Cifra', tamano: 44, linea: 46, peso: 650, tracking: -1.1 },
  cifraM: { familia: 'Cifra', tamano: 30, linea: 34, peso: 650, tracking: -0.6 },
  cifraS: { familia: 'Cifra', tamano: 21, linea: 26, peso: 650, tracking: -0.3 },
  titular: { familia: 'Cifra', tamano: 28, linea: 32, peso: 650, tracking: -0.5 },
  titulo: { familia: 'Texto', tamano: 18, linea: 24, peso: 600, tracking: -0.1 },
  subtitulo: { familia: 'Texto', tamano: 15, linea: 20, peso: 600, tracking: 0 },
  texto: { familia: 'Texto', tamano: 15, linea: 22, peso: 400, tracking: 0 },
  etiqueta: { familia: 'Texto', tamano: 13, linea: 18, peso: 500, tracking: 0 },
  mini: { familia: 'Texto', tamano: 12, linea: 16, peso: 500, tracking: 0.1 },
} as const

export const medida = { toque: 48, boton: 56, botonGrande: 96, barraFlotante: 64, carril: 76, carrilAbierto: 252, margenMovil: 12, margenAncho: 24 } as const
export const elevacion = { nada: 'none', flotante: '0 6px 20px -4px var(--sombra), 0 2px 6px -2px var(--sombra)' } as const
export const cortes = { movil: 0, tableta: 720, escritorio: 1120 } as const
