import { useRouter, type Href } from 'expo-router'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { useAstros, type Marco } from '@/cielo/Arco'
import { Cielo } from '@/cielo/Cielo'
import type { Curvas } from '@/cielo/serie'
import { useSesion } from '@/datos/consultas'
import { ErrorDatos } from '@/datos/fuente'
import { Escena } from '@/escena/Escena'
import { EDIFICIOS } from '@/escena/catalogo'
import { e } from '@/tema/Tema'
import { Boton, DESTINOS, Entrada, Fila, Logo, Separador, Superficie, Texto, Titulo, useCorte } from '@/ui'

const { proporcion: PROPORCION, alero } = EDIFICIOS.casa
const NADA: (number | null)[] = Array(289).fill(null)
const SIN_CURVAS: Curvas = { pv: NADA, soc: NADA, tope: 1, ultimo: -1 }
const ROLES: { rol: Api.Rol; nombre: string }[] = [{ rol: 'cliente', nombre: 'Cliente' }, { rol: 'tecnico', nombre: 'Técnico' }, { rol: 'administrador', nombre: 'Administración' }]

export function Entrar() {
  const { ancho, alto, corte } = useCorte(), movil = corte === 'movil', router = useRouter(), { entrar, entrarDemo } = useSesion()
  const [correo, setCorreo] = useState(''), [clave, setClave] = useState(''), [error, setError] = useState<{ correo?: string; clave?: string; general?: string }>({}), [ocupado, setOcupado] = useState<string | null>(null)

  const w = movil ? ancho : ancho * 0.6
  const wCasa = Math.min(w * (movil ? 1.12 : 1.02), (movil ? alto * 0.36 : alto * 0.78) * PROPORCION), hCasa = wCasa / PROPORCION
  const yCasa = movil ? 92 : alto - hCasa * 1.04, base = yCasa + hCasa * (alero + 0.12)
  const marco: Marco = { x: 0, ancho: w, base, alto: Math.min(base - (movil ? 64 : 120), w * 0.4) }
  const astros = useAstros(marco, SIN_CURVAS)

  const seguir = async (quien: string, f: () => Promise<Api.Usuario>) => {
    setOcupado(quien); setError({})
    try { router.replace(DESTINOS[(await f()).rol][0]!.href as Href) } catch (x) { setError({ general: x instanceof ErrorDatos ? x.message : 'No pudimos entrar. Inténtalo otra vez.' }) } finally { setOcupado(null) }
  }
  const enviar = () => {
    const faltan = { correo: /^\S+@\S+\.\S+$/.test(correo.trim()) ? undefined : 'Escribe tu correo completo.', clave: clave ? undefined : 'Escribe tu clave.' }
    if (faltan.correo || faltan.clave) return setError(faltan)
    void seguir('correo', () => entrar(correo.trim(), clave))
  }
  return (
    <ScrollView role="main" keyboardShouldPersistTaps="handled" contentContainerStyle={{ minHeight: alto }}>
      <Cielo ancho={ancho} alto={movil ? base + 260 : alto} horizonte={base} astros={astros} />
      <View style={{ position: 'absolute', left: (w - wCasa) / 2 + wCasa * 0.04, top: yCasa, pointerEvents: 'none' }}><Escena escena="casa" tipo="hibrido" ancho={wCasa} flujos={null} etiqueta="Casa con paneles solares" /></View>
      <View style={{ position: movil ? 'relative' : 'absolute', left: movil ? 0 : e[10], top: movil ? e[6] : e[10], alignItems: movil ? 'center' : 'flex-start' }}><Logo alto={movil ? 52 : 68} /></View>
      <View style={movil ? { paddingHorizontal: e[4], paddingTop: yCasa + hCasa * 0.84 - 76, paddingBottom: e[8] } : { marginLeft: 'auto', width: Math.min(ancho * 0.4, 520), minHeight: alto, justifyContent: 'center', paddingRight: Math.min(80, ancho * 0.045), paddingVertical: e[8] }}>
        <Superficie relleno={movil ? e[5] : e[8]} style={{ gap: e[5] }}>
          <Titulo nivel={1} tipo="titulo">Entra a tu casa</Titulo>
          <View style={{ gap: e[4] }}>
            <Entrada etiqueta="Correo" value={correo} onChangeText={setCorreo} error={error.correo} autoComplete="email" inputMode="email" autoCapitalize="none" onSubmitEditing={enviar} />
            <Entrada etiqueta="Clave" clave value={clave} onChangeText={setClave} error={error.clave ?? error.general} autoComplete="current-password" autoCapitalize="none" onSubmitEditing={enviar} />
            <Boton onPress={enviar} ocupado={ocupado === 'correo'} disabled={!!ocupado}>Entrar</Boton>
          </View>
          <Separador />
          <View style={{ gap: e[3] }}>
            <Texto tipo="nota" color="tinta2">Ver la demostración como</Texto>
            <Fila style={{ gap: e[2], flexWrap: 'wrap' }}>
              {ROLES.map((r) => <Boton key={r.rol} tono="suave" ocupado={ocupado === r.rol} disabled={!!ocupado} onPress={() => void seguir(r.rol, () => entrarDemo(r.rol))} style={{ flexGrow: 1, paddingHorizontal: e[3] }}>{r.nombre}</Boton>)}
            </Fila>
          </View>
        </Superficie>
      </View>
    </ScrollView>
  )
}
