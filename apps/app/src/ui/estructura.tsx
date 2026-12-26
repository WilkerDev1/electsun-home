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
import { AvisoDemo } from './estados'
import { Encabezado } from './avisos'
import { Hoja } from './hoja'
import { Logo } from './marca'
import { useBarraOculta } from './sinBarra'
import { SelectorEdificio } from './piezas'
import { useCambiarEscena } from '@/datos/consultas'
import { useCola } from '@/datos/visita'
import { EDIFICIOS } from '@/escena/catalogo'

export interface Destino { href: string; nombre: string; icono: NombreIcono }
/** A dónde puede ir cada rol. La barra y el menú salen de aquí. */
export const DESTINOS: Record<Api.Rol, readonly Destino[]> = {
  cliente: [{ href: '/inicio', nombre: 'Inicio', icono: 'inicio' }, { href: '/energia', nombre: 'Energía', icono: 'energia' }, { href: '/sistema', nombre: 'Mi sistema', icono: 'equipo' }, { href: '/ayuda', nombre: 'Ayuda', icono: 'ayuda' }],
  tecnico: [{ href: '/visitas', nombre: 'Visitas', icono: 'visitas' }, { href: '/clientes', nombre: 'Sistemas', icono: 'sistemas' }],
  administrador: [{ href: '/clientes', nombre: 'Sistemas', icono: 'sistemas' }, { href: '/visitas', nombre: 'Visitas', icono: 'visitas' }],
}
export const MENU = 232, RIEL = 84
/** Con la letra grande la barra crece con ella, hasta donde caben los cuatro nombres. */
const TOPE_BARRA = 1.25
const altoBarra = (alto: number, escala: number) => Math.round((alto < 700 ? 56 : 64) * Math.max(1, Math.min(escala, TOPE_BARRA)))

/** Ancho del menú y alto de la barra que hay que respetar en cada pantalla. */
export function useMargenes() {
  const { corte, lado, alto, escala } = useCorte(), borde = useSafeAreaInsets(), justo = alto < 700
  const menu = !lado ? 0 : corte === 'escritorio' && alto >= 500 ? MENU * Math.min(1.4, escala) : RIEL + borde.left
  return { menu, barra: altoBarra(alto, escala), pie: Math.max(borde.bottom, justo ? 6 : e[3]), abajo: lado ? e[6] : altoBarra(alto, escala) + Math.max(borde.bottom, justo ? 6 : e[3]) + (justo ? 8 : e[4]), arriba: borde.top }
}

export function Estructura({ children }: PropsWithChildren) {
  const { lado } = useCorte(), { menu } = useMargenes()
  // Primero en el orden del tabulador, encima al dibujar.
  return <View style={{ flex: 1 }}>{!lado ? <Barra /> : menu > 150 ? <Menu ancho={menu} /> : <Riel ancho={menu} />}<View style={{ flex: 1 }}>{children}</View></View>
}

const enlace = (d: Destino, activo: boolean, dentro: ReactNode, estilo: ViewStyle) => (
  <Link key={d.href} href={d.href as Href} asChild><Pressable role="link" aria-label={d.nombre} aria-current={activo ? 'page' : undefined} style={estilo}>{dentro}</Pressable></Link>
)
/** El rótulo de la barra crece con la letra solo hasta donde cabe. */
const Rotulo = ({ si, children }: { si: boolean; children: string }) => { const { escala } = useCorte(); return <Texto tipo="minima" color={si ? 'tinta' : 'tinta2'} numberOfLines={1} tamano={(13 * Math.min(escala, TOPE_BARRA)) / escala}>{children}</Texto> }
/** La ruta de una pantalla de detalle (`/visitas/…`) deja encendido su destino. */
const aqui = (ruta: string, d: Destino) => ruta === d.href || ruta.startsWith(`${d.href}/`)

function Barra() {
  const { escala } = useCorte(), t = useTema(), ruta = usePathname(), { usuario } = useSesion(), { barra, pie } = useMargenes(), oculta = useBarraOculta()
  if (!usuario || oculta) return null
  return (
    <View role="navigation" aria-label="Principal" style={{ position: 'absolute', left: 0, right: 0, bottom: pie, alignItems: 'center', pointerEvents: 'box-none', zIndex: 2 }}>
      <Fila style={{ height: barra, borderRadius: barra / 2, padding: 5, gap: 2, width: '93%', maxWidth: 440, backgroundColor: t.superficie, ...sombra(t, 'flotante'), ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(22px) saturate(1.5)' } as object) : { backgroundColor: t.superficieAlta }) }}>
        {DESTINOS[usuario.rol].map((d) => {
          const si = aqui(ruta, d)
          return enlace(d, si, <><Icono n={d.icono} lleno={si} color={si ? 'tinta' : 'tinta2'} tamano={((barra < 60 ? 21 : 23) * Math.min(escala, TOPE_BARRA)) / escala} /><Rotulo si={si}>{d.nombre}</Rotulo></>,
            { flex: 1, minWidth: 0, height: barra - 10, borderRadius: (barra - 10) / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: si ? t.hundido : 'transparent', ...transicion('background-color') })
        })}
      </Fila>
    </View>
  )
}

/** Teléfono o tableta acostados: los mismos destinos, de pie. */
function Riel({ ancho }: { ancho: number }) {
  const { escala, bajo } = useCorte(), t = useTema(), ruta = usePathname(), { usuario } = useSesion()
  if (!usuario) return null
  return (
    <View role="navigation" aria-label="Principal" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: ancho, paddingLeft: ancho - RIEL + 6, paddingRight: 2, paddingVertical: bajo ? e[2] : e[6], justifyContent: 'center', gap: bajo ? 2 : e[2], zIndex: 2 }}>
      {DESTINOS[usuario.rol].map((d) => { const si = aqui(ruta, d); return enlace(d, si, <><Icono n={d.icono} lleno={si} color={si ? 'tinta' : 'tinta2'} tamano={((bajo ? 21 : 24) * Math.min(escala, TOPE_BARRA)) / escala} /><Rotulo si={si}>{d.nombre}</Rotulo></>, { height: (bajo ? 56 : 68) * Math.max(1, Math.min(escala, TOPE_BARRA)), borderRadius: radio.control, alignItems: 'center', justifyContent: 'center', backgroundColor: si ? t.superficie : 'transparent', ...transicion('background-color') }) })}
      <View style={{ alignItems: 'center' }}><Cuenta /></View>
    </View>
  )
}

function Menu({ ancho }: { ancho: number }) {
  const t = useTema(), ruta = usePathname(), { usuario } = useSesion(), { sistema } = useSistemaElegido()
  if (!usuario) return null
  return (
    <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: ancho, paddingHorizontal: e[4], paddingTop: e[6], paddingBottom: e[5], gap: e[6], zIndex: 2 }}>
      <View style={{ paddingLeft: e[2] }}><Logo alto={46} /></View>
      <View role="navigation" aria-label="Principal" style={{ gap: 4, flex: 1 }}>
        {DESTINOS[usuario.rol].map((d) => {
          const si = aqui(ruta, d)
          return enlace(d, si, <><Icono n={d.icono} lleno={si} /><Texto tipo={si ? 'textoFuerte' : 'texto'}>{d.nombre}</Texto></>,
            { flexDirection: 'row', alignItems: 'center', gap: e[3], minHeight: 48, paddingHorizontal: e[3], borderRadius: radio.control, backgroundColor: si ? t.superficie : 'transparent', ...transicion('background-color') })
        })}
      </View>
      <View style={{ gap: e[2] }}>
        {usuario.rol === 'cliente' ? <><View style={{ paddingLeft: e[2] }}><AvisoDemo origen={sistema?.monitoreo?.origen} /></View><CambiarSistema ancho /></> : null}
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
  const porSubir = useCola().pendientes.length, { sistema, data: sistemas } = useSistemaElegido(), cambiar = useCambiarEscena(sistema?.id), edificios = Object.values(EDIFICIOS).filter((x) => x.listo).length
  if (!usuario) return null
  const inicial = usuario.nombre.charAt(0)
  return (
    <>
      <Tocable aria-label={`Tu cuenta: ${usuario.nombre}`} onPress={() => abrir(true)} style={ancho ? { flexDirection: 'row', alignItems: 'center', gap: e[3], minHeight: 52, paddingHorizontal: e[2], borderRadius: radio.control } : { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.superficie, alignItems: 'center', justifyContent: 'center', ...sombra(t) }}><Texto tipo="nota">{inicial}</Texto></View>
        {ancho ? <Texto tipo="nota" numberOfLines={1} style={{ flex: 1 }}>{usuario.nombre}</Texto> : null}
      </Tocable>
      <Hoja abierta={abierta} alCerrar={() => abrir(false)} titulo={usuario.nombre}>
        <Texto tipo="nota" color="tinta2">{usuario.correo}</Texto>
        {usuario.rol === 'cliente' && (sistemas?.length ?? 0) > 1 ? <View style={{ gap: e[2] }}><Texto tipo="nota" color="tinta2">Tus sistemas</Texto><ListaSistemas alElegir={() => abrir(false)} /></View> : null}
        <View style={{ gap: e[2] }}><Texto tipo="nota" color="tinta2">Apariencia</Texto><SelectorTema /></View>
        {usuario.rol === 'cliente' && sistema && edificios > 1 ? <View style={{ gap: e[2] }}><Texto tipo="nota" color="tinta2">{`Dibujo de ${sistema.nombre}`}</Texto><SelectorEdificio valor={cambiar.isPending ? cambiar.variables : sistema.escena} alCambiar={(x) => cambiar.mutate(x)} /></View> : null}
        {porSubir ? <Fila style={{ gap: e[2] }}><Icono n="sinConexion" color="atencion" /><Texto tipo="nota" style={{ flex: 1 }}>{porSubir === 1 ? 'Falta subir una cosa. Si sales, se queda en este teléfono y sube cuando vuelvas a entrar.' : `Faltan ${porSubir} cosas por subir. Si sales, se quedan en este teléfono y suben cuando vuelvas a entrar.`}</Texto></Fila> : null}
        <Boton tono="suave" icono="salir" onPress={() => { abrir(false); void salir().then(() => router.replace('/entrar')) }}>Salir</Boton>
      </Hoja>
    </>
  )
}

/** Con más de un sistema, el nombre abre la lista. */
export function CambiarSistema({ ancho }: { ancho?: boolean }) {
  const t = useTema(), { data, sistema } = useSistemaElegido(), [abierta, abrir] = useState(false)
  if (!sistema) return null
  const varios = (data?.length ?? 0) > 1
  return (
    <>
      <Tocable inerte={!varios} aria-label={varios ? `${sistema.nombre}. Cambiar de sistema` : sistema.nombre} onPress={() => abrir(true)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: ancho ? 52 : 44, flexShrink: 1, maxWidth: '100%', opacity: 1, ...(ancho ? { paddingHorizontal: e[3], borderRadius: radio.control, backgroundColor: t.superficie } : {}) }}>
        <Texto tipo="textoFuerte" numberOfLines={1} style={{ flexShrink: 1, flexGrow: ancho ? 1 : 0 }}>{sistema.nombre}</Texto>
        {varios ? <Icono n="arribaAbajo" tamano={17} color="tinta2" /> : null}
      </Tocable>
      <Hoja abierta={abierta} alCerrar={() => abrir(false)} titulo="Tus sistemas">
        <ListaSistemas alElegir={() => abrir(false)} />
      </Hoja>
    </>
  )
}

/** Los sistemas del cliente, con su casa y lo que está pasando en cada uno. */
function ListaSistemas({ alElegir }: { alElegir: () => void }) {
  const t = useTema(), noche = useOscuro(), { data, sistema, elegir } = useSistemaElegido()
  return (
    <View role="radiogroup" aria-label="Tus sistemas" style={{ gap: e[2] }}>
      {data?.map((s) => (
        <Tocable key={s.id} role="radio" aria-checked={s.id === sistema?.id} onPress={() => { elegir(s.id); alElegir() }} style={{ flexDirection: 'row', alignItems: 'center', gap: e[3], padding: e[3], borderRadius: radio.control + 4, backgroundColor: s.id === sistema?.id ? t.hundido : 'transparent' }}>
          <EscenaMini escena={s.escena} ancho={84} noche={noche} />
          <View style={{ flex: 1 }}><Titulo nivel={3}>{s.nombre}</Titulo><Texto tipo="nota" color="tinta2">{s.situacion.frase}</Texto></View>
          {s.id === sistema?.id ? <Icono n="listo" /> : null}
        </Tocable>
      ))}
    </View>
  )
}

/** Pantalla normal: título sobre un cielo corto y contenido en una o dos columnas. */
export function Pagina({ titulo, detalle, volver, accion, children, lado }: PropsWithChildren<{ titulo: string; detalle?: string; /** Se entra desde otra pantalla: lleva encabezado con volver. */ volver?: boolean | (() => void); accion?: ReactNode; /** Segunda columna en escritorio; debajo en móvil. */ lado?: ReactNode }>) {
  const { corte, ancho, alto, lado: alLado } = useCorte(), m = useMargenes(), movil = corte === 'movil', borde = movil ? e[5] : e[10]
  return (
    <ScrollView contentContainerStyle={{ minHeight: alto }}>
      <Cielo ancho={ancho} alto={360} horizonte={250} />
      <View role="main" style={{ paddingLeft: m.menu + borde, paddingRight: borde, paddingTop: m.arriba + (movil ? e[5] : e[10]), paddingBottom: m.abajo, gap: e[6], maxWidth: 1320 + m.menu }}>
        {volver ? <Encabezado {...{ titulo, detalle, accion }} alVolver={typeof volver === 'function' ? volver : undefined} />
          : <Fila style={{ justifyContent: 'space-between', gap: e[4], minHeight: 44 }}><View style={{ flex: 1 }}><Titulo nivel={1}>{titulo}</Titulo>{detalle ? <Texto color="tinta2">{detalle}</Texto> : null}</View>{accion}{alLado ? null : <Cuenta />}</Fila>}
        <View style={{ flexDirection: corte === 'escritorio' && lado ? 'row' : 'column', gap: e[5], alignItems: 'stretch' }}>
          <View style={{ flex: corte === 'escritorio' && lado ? 1.7 : undefined, gap: e[5], minWidth: 0 }}>{children}</View>
          {lado ? <View style={{ flex: corte === 'escritorio' ? 1 : undefined, gap: e[5], minWidth: 0 }}>{lado}</View> : null}
        </View>
      </View>
    </ScrollView>
  )
}
