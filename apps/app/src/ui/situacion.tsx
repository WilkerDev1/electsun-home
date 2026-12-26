import { Platform, View } from 'react-native'
import { e, radio, rem, sombra, useTema } from '@/tema/Tema'
import { Boton, Fila, Icono, Texto, Tocable } from './base'
import type { Renglon } from './renglon'
export * from './renglon'

export function RenglonEstado({ renglon: r, alAbrir, alPedir, href, pedirEn, estrecho }: { renglon: Renglon; alAbrir?: () => void; alPedir?: () => void; /** A dónde lleva el renglón, y a dónde el botón. */ href?: string; pedirEn?: string; estrecho?: boolean }) {
  const t = useTema(), plano = r.clase === 'calmado', urgente = r.clase === 'urgente', abre = !!(alAbrir || href)
  const dentro = (
    <>
      <View style={{ paddingTop: 1 }}><Icono n={r.icono} tamano={plano ? 20 : 22} color={r.color} /></View>
      <View style={{ flex: plano ? undefined : 1, flexShrink: 1, gap: 1 }}>
        <Texto tipo={plano ? 'texto' : 'textoFuerte'} color="tinta" style={{ textWrap: 'pretty' } as object}>{r.texto}</Texto>
        {r.segundo ? <Texto tipo={plano ? 'texto' : 'nota'} color="tinta2">{r.segundo}</Texto> : null}
      </View>
      {abre ? <View style={{ height: rem(24) as number, justifyContent: 'center' }}><Icono n="derecha" tamano={15} color="tinta2" /></View> : null}
    </>
  )
  const fila = { flexDirection: 'row', alignItems: 'flex-start', gap: plano ? 8 : 10 } as const
  const caja = plano ? {} : { backgroundColor: urgente ? t.superficieAlta : t.superficie, borderRadius: radio.superficie - 4, ...sombra(t, urgente ? 'flotante' : 'reposo'), ...(!urgente && Platform.OS === 'web' ? ({ backdropFilter: 'blur(18px) saturate(1.4)' } as object) : {}) }
  return (
    <View role={urgente ? 'alert' : undefined} style={[{ alignSelf: plano ? 'flex-start' : 'stretch', maxWidth: 520, marginTop: plano ? 0 : 6 }, caja]}>
      <Tocable inerte={!abre} href={href} aria-label={`${r.texto} ${r.segundo ?? ''}`.trim()} onPress={alAbrir} style={[fila, { minHeight: 44 }, plano ? { paddingVertical: 9, paddingRight: 6 } : { paddingHorizontal: e[4], paddingTop: 11, paddingBottom: urgente ? 6 : 11 }]}>{dentro}</Tocable>
      {urgente && (alPedir || pedirEn) ? <View style={{ paddingHorizontal: estrecho ? 8 : e[3], paddingBottom: estrecho ? 8 : e[3] }}><Boton icono="whatsapp" ancho href={pedirEn} onPress={alPedir}>Escribir a Electsun</Boton></View> : null}
    </View>
  )
}
