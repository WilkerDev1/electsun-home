import { Link, usePathname, useRouter, type Href } from 'expo-router'
import { useState, type PropsWithChildren, type ReactNode } from 'react'
import { Platform, Pressable, ScrollView, View, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Api } from '@electsun/contratos'
import { Cielo } from '@/cielo/Cielo'
import { useSesion, useSistemaElegido } from '@/datos/consultas'
import { EscenaMini } from '@/escena/EscenaFija'
import { useReloj, type Modo } from '@/reloj/Reloj'
import { e, radio, sombra, useOscuro, useTema } from '@/tema/Tema'
import { Boton, Fila, Icono, Texto, Titulo, Tocable, transicion, useCorte, type NombreIcono } from './base'
import { Segmentos } from './campos'
import { Hoja } from './hoja'
import { Logo } from './marca'

export interface Destino { href: string; nombre: string; icono: NombreIcono }
/** A dónde puede ir cada rol. La barra y el menú salen de aquí. */
export const DESTINOS: Record<Api.Rol, readonly Destino[]> = {
  cliente: [{ href: '/inicio', nombre: 'Inicio', icono: 'inicio' }, { href: '/energia', nombre: 'Energía', icono: 'energia' }, { href: '/sistema', nombre: 'Mi sistema', icono: 'equipo' }, { href: '/ayuda', nombre: 'Ayuda', icono: 'ayuda' }],
  tecnico: [{ href: '/visitas', nombre: 'Visitas', icono: 'visitas' }, { href: '/clientes', nombre: 'Sistemas', icono: 'sistemas' }],
  administrador: [{ href: '/clientes', nombre: 'Sistemas', icono: 'sistemas' }, { href: '/visitas', nombre: 'Visitas', icono: 'visitas' }],
}
export const MENU = 232, BARRA = 64

/** Ancho del menú y alto de la barra que hay que respetar en cada pantalla. */
export function useMargenes() {
  const { corte } = useCorte(), borde = useSafeAreaInsets()
  const lado = corte === 'escritorio'
  return { menu: lado ? MENU : 0, abajo: lado ? e[8] : BARRA + e[3] + Math.max(borde.bottom, e[3]) + e[4], arriba: borde.top }
}

export function Estructura({ children }: PropsWithChildren) {
  const { corte } = useCorte()
  return <View style={{ flex: 1 }}>{children}{corte === 'escritorio' ? <Menu /> : <Barra />}</View>
}

const enlace = (d: Destino, activo: boolean, dentro: ReactNode, estilo: ViewStyle) => (
  <Link key={d.href} href={d.href as Href} asChild><Pressable role="link" aria-label={d.nombre} aria-current={activo ? 'page' : undefined} style={estilo}>{dentro}</Pressable></Link>
)

function Barra() {
  const t = useTema(), ruta = usePathname(), borde = useSafeAreaInsets(), { usuario } = useSesion()
  if (!usuario) return null
  return (
    <View role="navigation" aria-label="Principal" style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(borde.bottom, e[3]), alignItems: 'center', pointerEvents: 'box-none' }}>
      <Fila style={{ height: BARRA, borderRadius: BARRA / 2, padding: 6, gap: 2, width: '92%', maxWidth: 440, backgroundColor: t.superficie, ...sombra(t, 'flotante'), ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(22px) saturate(1.5)' } as object) : { backgroundColor: t.superficieAlta }) }}>
        {DESTINOS[usuario.rol].map((d) => {
          const si = ruta === d.href
          return enlace(d, si, <><Icono n={d.icono} lleno={si} color={si ? 'tinta' : 'tinta2'} tamano={23} /><Texto tipo="minima" color={si ? 'tinta' : 'tinta2'} style={{ fontSize: 12, lineHeight: 15 }}>{d.nombre}</Texto></>,
            { flex: 1, height: BARRA - 12, borderRadius: (BARRA - 12) / 2, alignItems: 'center', justifyContent: 'center', gap: 1, backgroundColor: si ? t.hundido : 'transparent', ...transicion('background-color') })
        })}
      </Fila>
    </View>
  )
}

function Menu() {
  const t = useTema(), ruta = usePathname(), { usuario } = useSesion()
  if (!usuario) return null
  return (
    <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: MENU, paddingHorizontal: e[4], paddingTop: e[6], paddingBottom: e[5], gap: e[6] }}>
      <View style={{ paddingLeft: e[2] }}><Logo alto={46} /></View>
      <View role="navigation" aria-label="Principal" style={{ gap: 4, flex: 1 }}>
        {DESTINOS[usuario.rol].map((d) => {
          const si = ruta === d.href
          return enlace(d, si, <><Icono n={d.icono} lleno={si} /><Texto tipo={si ? 'textoFuerte' : 'texto'}>{d.nombre}</Texto></>,
            { flexDirection: 'row', alignItems: 'center', gap: e[3], minHeight: 48, paddingHorizontal: e[3], borderRadius: radio.control, backgroundColor: si ? t.superficie : 'transparent', ...transicion('background-color') })
        })}
      </View>
      <View style={{ gap: e[2] }}>
        {usuario.rol === 'cliente' ? <CambiarSistema ancho /> : null}
        <Cuenta ancho />
      </View>
    </View>
  )
}

const MODOS: { valor: Modo; etiqueta: string; icono: NombreIcono }[] = [{ valor: 'auto', etiqueta: 'Con el sol', icono: 'auto' }, { valor: 'dia', etiqueta: 'Día', icono: 'sol' }, { valor: 'noche', etiqueta: 'Noche', icono: 'luna' }]
export function SelectorTema() {
  const { modo, ponerModo } = useReloj()
  return <Segmentos etiqueta="Apariencia" opciones={MODOS} valor={modo} alCambiar={ponerModo} />
}

/** Nombre, apariencia y salida. */
export function Cuenta({ ancho }: { ancho?: boolean }) {
  const t = useTema(), [abierta, abrir] = useState(false), { usuario, salir } = useSesion(), router = useRouter()
  if (!usuario) return null
  const inicial = usuario.nombre.charAt(0)
  return (
    <>
      <Tocable aria-label={`Tu cuenta: ${usuario.nombre}`} onPress={() => abrir(true)} style={ancho ? { flexDirection: 'row', alignItems: 'center', gap: e[3], minHeight: 52, paddingHorizontal: e[2], borderRadius: radio.control } : { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.superficie, alignItems: 'center', justifyContent: 'center', ...sombra(t) }}><Texto tipo="nota">{inicial}</Texto></View>
        {ancho ? <Texto tipo="nota" numberOfLines={1} style={{ flex: 1 }}>{usuario.nombre}</Texto> : null}
      </Tocable>
      <Hoja abierta={abierta} alCerrar={() => abrir(false)} titulo={usuario.nombre}>
        <View style={{ gap: e[2] }}><Texto tipo="nota" color="tinta2">Apariencia</Texto><SelectorTema /></View>
        <Boton tono="suave" icono="salir" onPress={() => { abrir(false); void salir().then(() => router.replace('/entrar')) }}>Salir</Boton>
      </Hoja>
    </>
  )
}

/** Con más de un sistema, el nombre abre la lista. */
export function CambiarSistema({ ancho }: { ancho?: boolean }) {
  const t = useTema(), noche = useOscuro(), { data, sistema, elegir } = useSistemaElegido(), [abierta, abrir] = useState(false)
  if (!sistema) return null
  const varios = (data?.length ?? 0) > 1
  return (
    <>
      <Tocable inerte={!varios} aria-label={varios ? `${sistema.nombre}. Cambiar de sistema` : sistema.nombre} onPress={() => abrir(true)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: ancho ? 52 : 44, flexShrink: 1, opacity: 1, ...(ancho ? { paddingHorizontal: e[3], borderRadius: radio.control, backgroundColor: t.superficie } : {}) }}>
        <Texto tipo="textoFuerte" numberOfLines={1} style={{ flexShrink: 1, flexGrow: ancho ? 1 : 0 }}>{sistema.nombre}</Texto>
        {varios ? <Icono n="arribaAbajo" tamano={17} color="tinta2" /> : null}
      </Tocable>
      <Hoja abierta={abierta} alCerrar={() => abrir(false)} titulo="Tus sistemas">
        <View role="radiogroup" aria-label="Tus sistemas" style={{ gap: e[2] }}>
          {data?.map((s) => (
            <Tocable key={s.id} role="radio" aria-checked={s.id === sistema.id} onPress={() => { elegir(s.id); abrir(false) }} style={{ flexDirection: 'row', alignItems: 'center', gap: e[3], padding: e[3], borderRadius: radio.control + 4, backgroundColor: s.id === sistema.id ? t.hundido : 'transparent' }}>
              <EscenaMini escena={s.escena} ancho={84} noche={noche} />
              <View style={{ flex: 1 }}><Titulo nivel={3}>{s.nombre}</Titulo><Texto tipo="nota" color="tinta2">{s.frase}</Texto></View>
              {s.id === sistema.id ? <Icono n="listo" /> : null}
            </Tocable>
          ))}
        </View>
      </Hoja>
    </>
  )
}

/** Pantalla normal: título sobre un cielo corto y contenido en una o dos columnas. */
export function Pagina({ titulo, accion, children, lado }: PropsWithChildren<{ titulo: string; accion?: ReactNode; /** Segunda columna en escritorio; debajo en móvil. */ lado?: ReactNode }>) {
  const { corte, ancho, alto } = useCorte(), m = useMargenes(), movil = corte === 'movil', borde = movil ? e[5] : e[10]
  return (
    <ScrollView contentContainerStyle={{ minHeight: alto }}>
      <Cielo ancho={ancho} alto={360} horizonte={250} />
      <View role="main" style={{ paddingLeft: m.menu + borde, paddingRight: borde, paddingTop: m.arriba + (movil ? e[5] : e[10]), paddingBottom: m.abajo, gap: e[6], maxWidth: 1320 + m.menu }}>
        <Fila style={{ justifyContent: 'space-between', gap: e[4], minHeight: 44 }}><Titulo nivel={1} style={{ flex: 1 }}>{titulo}</Titulo>{accion}{corte === 'escritorio' ? null : <Cuenta />}</Fila>
        <View style={{ flexDirection: corte === 'escritorio' && lado ? 'row' : 'column', gap: e[5], alignItems: 'stretch' }}>
          <View style={{ flex: corte === 'escritorio' && lado ? 1.7 : undefined, gap: e[5], minWidth: 0 }}>{children}</View>
          {lado ? <View style={{ flex: corte === 'escritorio' ? 1 : undefined, gap: e[5], minWidth: 0 }}>{lado}</View> : null}
        </View>
      </View>
    </ScrollView>
  )
}
