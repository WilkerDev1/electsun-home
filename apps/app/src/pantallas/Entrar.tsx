import { useRouter, type Href } from 'expo-router'
import { useRef, useState, type ComponentRef } from 'react'
import { Linking, ScrollView, View, type TextInput } from 'react-native'
import type { Api } from '@electsun/contratos'
import { useAstros, usePuntosAstro } from '@/cielo/Arco'
import { Cielo } from '@/cielo/Cielo'
import type { Curvas } from '@/cielo/serie'
import { useSesion } from '@/datos/consultas'
import { ErrorDatos } from '@/datos/fuente'
import { Escena } from '@/escena/Escena'
import { EDIFICIOS } from '@/escena/catalogo'
import { sitio } from '@/formato'
import { e } from '@/tema/Tema'
import { useSoporte } from './cliente/Soporte'
import { useUltimaCasa } from './Inicio'
import type { Marco } from './plano'
import { Boton, DESTINOS, Entrada, Fila, Hoja, Logo, Separador, Superficie, Texto, Titulo, useCorte } from '@/ui'

const { proporcion: PROPORCION, alero, caja } = EDIFICIOS.casa
const NADA: (number | null)[] = Array(289).fill(null)
const SIN_CURVAS: Curvas = { pv: NADA, soc: NADA, tope: 1, ultimo: -1 }
const ROLES: { rol: Api.Rol; nombre: string }[] = [{ rol: 'cliente', nombre: 'Cliente' }, { rol: 'tecnico', nombre: 'Técnico' }, { rol: 'administrador', nombre: 'Administración' }]

export function Entrar() {
  const { ancho, alto, corte, lado, bajo } = useCorte(), movil = corte === 'movil' && !lado, router = useRouter(), { entrar, entrarDemo } = useSesion()
  // Quien ya entró aquí antes lee el nombre de lo suyo: «tu negocio», «tu finca».
  const ultima = useUltimaCasa(undefined)
  const [correo, setCorreo] = useState(''), [clave, setClave] = useState(''), [error, setError] = useState<{ correo?: string; clave?: string; general?: string }>({}), [ocupado, setOcupado] = useState<string | null>(null)

  const [olvido, setOlvido] = useState(false), whatsapp = useSoporte()?.whatsapp, cCorreo = useRef<ComponentRef<typeof TextInput>>(null), cClave = useRef<ComponentRef<typeof TextInput>>(null)
  // La casa entera en su mitad; el logotipo arriba, donde el sol no llega ni a mediodía.
  const justo = movil && alto < 700, w = movil ? ancho : ancho * 0.6, logo = movil ? (justo ? 64 : 88) : bajo ? 74 : 148
  // En el teléfono la casa se queda con lo que deje la tarjeta, para que la demostración se vea sin desplazar.
  const [tarjeta, setTarjeta] = useState(justo ? 424 : 500), fondo = movil ? Math.max(logo + (justo ? 100 : 170), alto - tarjeta - (justo ? 12 : 28)) : alto * 0.93
  const wCasa = Math.min((w - (movil ? 24 : 96)) / (caja[2] - caja[0]), ((movil ? (fondo - logo) * 0.72 : alto * (bajo ? 0.44 : 0.5)) / (caja[3] - alero)) * PROPORCION), hCasa = wCasa / PROPORCION
  const  yCasa = fondo - hCasa * caja[3], base = yCasa + hCasa * alero + 4
  const marco: Marco = { x: 0, ancho: w, base, baseLuna: base - 14, alto: Math.max(movil ? 16 : 48, base - logo - (movil ? 6 : 26)) }
  const astros = useAstros(marco, usePuntosAstro(marco, SIN_CURVAS))

  const seguir = async (quien: string, f: () => Promise<Api.Usuario>) => {
    setOcupado(quien); setError({})
    try { router.replace(DESTINOS[(await f()).rol][0]!.href as Href) } catch (x) { setError({ general: x instanceof ErrorDatos ? x.message : 'No pudimos entrar. Inténtalo otra vez.' }); if (quien === 'correo') cClave.current?.focus() } finally { setOcupado(null) }
  }
  const enviar = () => {
    const faltan = { correo: /^\S+@\S+\.\S+$/.test(correo.trim()) ? undefined : 'Escribe tu correo completo.', clave: clave ? undefined : 'Escribe tu clave.' }
    if (faltan.correo || faltan.clave) { setError(faltan); return (faltan.correo ? cCorreo : cClave).current?.focus() }
    void seguir('correo', () => entrar(correo.trim(), clave))
  }
  return (
    <ScrollView role="main" keyboardShouldPersistTaps="handled" contentContainerStyle={{ minHeight: alto }}>
      <Cielo ancho={ancho} alto={movil ? base + 320 : alto} horizonte={base} astros={astros} />
      <View style={{ position: 'absolute', left: w / 2 - ((caja[0] + caja[2]) / 2) * wCasa, top: yCasa, pointerEvents: 'none' }}><Escena escena="casa" tipo="hibrido" ancho={wCasa} flujos={null} etiqueta="Casa con paneles solares" /></View>
      <View style={{ position: movil ? 'relative' : 'absolute', left: movil ? 0 : e[10], top: movil ? (justo ? e[2] : e[5]) : bajo ? e[4] : e[10], alignItems: movil ? 'center' : 'flex-start' }}><Logo alto={justo ? 44 : movil || bajo ? 52 : 68} /></View>
      <View style={movil ? { paddingHorizontal: justo ? e[3] : e[4], paddingTop: fondo - (justo ? 44 : 52) + (justo ? 0 : e[2]), paddingBottom: justo ? e[2] : e[4] } : { marginLeft: 'auto', width: Math.min(ancho * 0.4, 520), minHeight: alto, justifyContent: 'center', paddingRight: Math.min(80, ancho * 0.045), paddingVertical: e[8] }}>
        <Superficie onLayout={(ev) => { if (movil) setTarjeta(Math.round(ev.nativeEvent.layout.height)) }} relleno={justo ? e[4] : movil ? e[5] : e[8]} style={{ gap: justo ? e[2] : movil ? e[4] : e[5] }}>
          <Titulo nivel={1} tipo="titulo">{`Entra a ${sitio(ultima?.escena).suyo}`}</Titulo>
          <View role="form" aria-label="Entrar" style={{ gap: justo ? e[2] : e[4] }}>
            <Entrada ref={cCorreo} nativeID="correo" etiqueta="Correo" value={correo} onChangeText={setCorreo} error={error.correo} autoComplete="email" inputMode="email" autoCapitalize="none" onSubmitEditing={enviar} />
            <Entrada ref={cClave} nativeID="clave" etiqueta="Clave" clave value={clave} onChangeText={setClave} error={error.clave ?? error.general} autoComplete="current-password" autoCapitalize="none" onSubmitEditing={enviar} />
            <Boton onPress={enviar} ocupado={ocupado === 'correo'} disabled={!!ocupado}>Entrar</Boton>
            <Boton tono="texto" onPress={() => setOlvido(true)} style={{ alignSelf: 'center', minHeight: 44, marginVertical: justo ? -4 : -e[2] }}>Olvidé mi clave</Boton>
          </View>
          <Separador />
          <View style={{ gap: justo ? e[1] : e[3] }}>
            <Texto tipo="nota" color="tinta2">Ver la demostración como</Texto>
            <Fila style={{ gap: e[2], flexWrap: 'wrap' }}>
              {ROLES.map((r) => <Boton key={r.rol} tono="suave" ocupado={ocupado === r.rol} disabled={!!ocupado} onPress={() => void seguir(r.rol, () => entrarDemo(r.rol))} style={{ flexGrow: 1, minHeight: justo ? 44 : 50, paddingHorizontal: movil ? e[2] : e[3] }}>{r.nombre}</Boton>)}
            </Fila>
          </View>
        </Superficie>
      </View>
      <Hoja abierta={olvido} alCerrar={() => setOlvido(false)} titulo="Electsun te la cambia">
        <Texto color="tinta2">Escríbenos con tu nombre y tu correo, y te damos una clave nueva.</Texto>
        {whatsapp ? <Boton icono="whatsapp" onPress={() => void Linking.openURL(`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hola, olvidé mi clave de Electsun Home. Mi correo es ${correo.trim() || '…'}`)}`)}>Escribir a Electsun</Boton> : null}
      </Hoja>
    </ScrollView>
  )
}
