import { createContext, useContext, useEffect, type PropsWithChildren } from 'react'
import { Platform, View, type TextStyle, type ViewStyle } from 'react-native'
import { esOscura, FASES, temaDe, tokens, type ColorTema, type EstiloTexto, type Fase, type Tema } from '@electsun/tokens'

const web = Platform.OS === 'web'
const claves = Object.keys(tokens.fases.dia.color) as ColorTema[]
/** En web los colores son variables CSS: al cambiar de fase, toda la interfaz se funde sin volver a pintar componentes. */
const TEMA_WEB = Object.fromEntries(claves.map((k) => [k, `var(--${k})`])) as Tema

const Ctx = createContext<Fase>('dia')
export const useFase = () => useContext(Ctx)
export const useOscuro = () => esOscura(useContext(Ctx))
export function useTema(): Tema {
  const f = useContext(Ctx)
  return web ? TEMA_WEB : temaDe(f)
}

export const e = tokens.espacio
export const radio = tokens.radio
export const mov = tokens.movimiento
const FAMILIA = { 400: 'Figtree-Normal', 500: 'Figtree-Media', 600: 'Figtree-Fuerte' } as const
/** Medida de letra. En web va en rem: si alguien agranda la letra del navegador, la app la sigue. En nativo ya escala sola. */
export const rem = (n: number) => (web ? (`${n / 16}rem` as unknown as number) : n)
/** `tamano` cambia el cuerpo sin perder la proporción de la línea. */
export function letra(n: EstiloTexto, tamano?: number): TextStyle {
  const t = tokens.tipografia.escala[n], k = tamano ? tamano / t.tamano : 1
  return { fontFamily: FAMILIA[t.peso as 400], fontSize: rem(t.tamano * k), lineHeight: rem(Math.round(t.linea * k)), letterSpacing: rem(t.tracking * k) }
}
export const sombra = (t: Tema, n: keyof typeof tokens.sombra = 'reposo'): ViewStyle => {
  const s = tokens.sombra[n]
  return { boxShadow: `0px ${s.y}px ${s.difusion}px ${t.sombra}, inset 0px 1px 0px ${t.canto}` }
}

function css() {
  const [a, b, c, d] = tokens.movimiento.curva
  const vars = (f: Fase) => claves.map((k) => `--${k}:${tokens.fases[f].color[k]}`).join(';')
  return `
${claves.map((k) => `@property --${k}{syntax:'<color>';inherits:true;initial-value:${tokens.fases.dia.color[k]}}`).join('\n')}
${FASES.map((f) => `[data-fase=${f}]{${vars(f)};color-scheme:${esOscura(f) ? 'dark' : 'light'}}`).join('\n')}
:root{transition:${claves.map((k) => `--${k} ${mov.fase}ms cubic-bezier(${a},${b},${c},${d})`).join(',')}}
[data-arrastre]{transition-duration:150ms!important}
html,body,#root{height:100%}
@media (min-width:1920px){html{font-size:112.5%}}
@media (min-width:2400px){html{font-size:137.5%}}
body{margin:0;overscroll-behavior:none;-webkit-tap-highlight-color:transparent;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility}
*:focus{outline:none}
*:focus-visible{outline:2.5px solid var(--foco)!important;outline-offset:3px}
[data-caja]:has(input:focus-visible,textarea:focus-visible){outline:2.5px solid var(--foco);outline-offset:2px}
[data-caja] :is(input,textarea):focus-visible{outline:none!important}
input,textarea{caret-color:var(--tinta)}
input::placeholder,textarea::placeholder{color:var(--tinta2);opacity:1}
::selection{background:rgba(247,162,48,.35)}
@media (prefers-reduced-motion:reduce){:root{transition:none}}
@media (forced-colors:active){*:focus-visible,[data-caja]:has(input:focus-visible,textarea:focus-visible){outline-color:CanvasText!important}}`
}
if (web && typeof document !== 'undefined' && !document.getElementById('tema')) {
  const s = document.createElement('style')
  s.id = 'tema'; s.textContent = css()
  document.head.append(s)
}

/** Tema de toda la app. */
export function TemaRaiz({ fase, children }: PropsWithChildren<{ fase: Fase }>) {
  if (web && typeof document !== 'undefined' && !document.documentElement.dataset.fase) document.documentElement.dataset.fase = fase
  useEffect(() => { if (web) document.documentElement.dataset.fase = fase }, [fase])
  return <Ctx value={fase}>{children}</Ctx>
}
/** Un trozo con la fase fija: muestrario, vistas previas. */
export function TemaFijo({ fase, children, style }: PropsWithChildren<{ fase: Fase; style?: ViewStyle }>) {
  return <Ctx value={fase}><View {...({ dataSet: { fase } } as object)} style={style}>{children}</View></Ctx>
}
