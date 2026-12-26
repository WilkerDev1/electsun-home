import { useEffect, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import type { Api } from '@electsun/contratos'
import { Cielo } from '@/cielo/Cielo'
import { useAhora, useAlertas, useSesion } from '@/datos/consultas'
import { EDIFICIOS } from '@/escena/catalogo'
import { medidasDe, type Tramo } from '@/escena/flujos'
import { sitio } from '@/formato'
import { Cifras } from '@/pantallas/Inicio'
import { useMinutoVisto, useReloj } from '@/reloj/Reloj'
import { e } from '@/tema/Tema'
import { Boton, Texto, Titulo, transicion, useCorte, useMargenes } from '@/ui'
import { Casa } from './piezas'

/**
 * El mejor momento de la app: la casa, grande como en el inicio, pasa de apagada a viva y con ella salen sus primeras cifras.
 * Se parece al inicio a propósito, para que «Ver mi casa» no sea un salto.
 */
export function Conectada({ sistema: s, alTerminar }: { sistema: Api.Sistema; alTerminar: () => void }) {
  const { usuario } = useSesion(), lectura = useAhora(s.id).data, alertas = useAlertas(s.id).data, quieto = useReducedMotion()
  const { ancho, alto, corte, escala } = useCorte(), m = useMargenes(), { jornada } = useReloj(), visto = useMinutoVisto(5)
  const [vida, setVida] = useState(0), [foco, setFoco] = useState<Tramo | null>(null), [centro, setCentro] = useState(0)
  // Primero a oscuras, luego corre la energía y al final se encienden las luces. Sin movimiento, todo de una vez.
  useEffect(() => {
    if (quieto) { setVida(2); return }
    const a = setTimeout(() => setVida(1), 700), b = setTimeout(() => setVida(2), 1900)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [quieto])

  const movil = corte === 'movil', borde = movil ? e[5] : e[10], columnas = ancho >= 900 && ancho > alto, prop = EDIFICIOS[s.escena].proporcion
  const justo = alto < 700, arriba = m.arriba + (justo ? e[4] : movil ? e[8] : e[10])
  const columna = Math.min(420, Math.max(300, ancho * 0.32)), util = ancho - m.menu - borde * 2
  // En dos columnas la imagen se sale un poco por los lados: su borde es cielo transparente.
  const wCasa = columnas ? Math.min((util - columna - e[6]) * 1.18, (alto - m.abajo) * prop, 1180) : Math.min(ancho * (movil ? 1.18 : 0.88), 700, Math.max(260, (alto - (justo ? 390 : 420)) * prop))
  const horizonte = columnas ? Math.round(alto * 0.6) : centro ? Math.round(arriba + centro + (wCasa / prop) * 0.12) : Math.round(alto * 0.5)
  const L = sitio(s.escena), cliente = usuario?.rol === 'cliente', soc = typeof lectura?.valores['bateria.soc'] === 'number' ? (lectura.valores['bateria.soc'] as number) : null
  const titular = ((columnas ? 44 : justo ? 27 : movil ? 34 : 46) * Math.min(escala, 1.5)) / escala

  const palabras = (
    <View role="status" style={{ gap: e[2] }}>
      <Titulo nivel={1} tamano={titular}>{cliente ? `${L.Suyo} ya está ${L.conectado}` : `${s.nombre} ya está en línea`}</Titulo>
      <Texto color="tinta2">{cliente ? s.situacion.frase : s.situacion.fraseCampo}</Texto>
    </View>
  )
  const casa = <Casa sistema={s} ancho={wCasa} foco={foco} quieta={vida === 0} apagada={vida === 0} luces={vida === 2 && s.situacion.casa !== 'apagada'} />
  const cifras = (
    <View style={[{ opacity: vida ? 1 : 0 }, transicion('opacity', 800)]}>
      <Cifras tipo={s.tipo} escena={s.escena} medidas={medidasDe(lectura)} soc={soc} sit={s.situacion} vieja={!!lectura?.antigua} deNoche={visto < jornada.sale || visto > jornada.pone}
        baja={!!alertas?.some((a) => !a.hasta && a.asunto === 'bateria_baja')} foco={foco} alTocar={(k) => setFoco(foco === k ? null : k)} cuadro={columnas || escala >= 1.3} movil={movil || columnas} chico={ancho < 350} />
    </View>
  )
  const boton = <Boton ancho onPress={alTerminar}>{cliente ? `Ver ${L.mio}` : 'Listo'}</Boton>

  return (
    <ScrollView contentContainerStyle={{ minHeight: alto }}>
      <Cielo ancho={ancho} alto={horizonte + 420} horizonte={horizonte} nubes={s.situacion.nubosidad ?? 0} />
      <View role="main" style={{ flexGrow: 1, minHeight: alto, paddingLeft: m.menu + borde, paddingRight: borde, paddingTop: columnas ? m.arriba : arriba, paddingBottom: m.abajo, justifyContent: columnas ? 'center' : 'flex-start' }}>
        {columnas ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: e[6] }}>
            {/* Por encima: la imagen se mete un poco bajo esta columna. */}
            <View style={{ width: columna, gap: e[6], zIndex: 1 }}>{palabras}{cifras}{boton}</View>
            <View style={{ flex: 1, alignItems: 'center' }}>{casa}</View>
          </View>
        ) : (
          <View style={{ flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', gap: justo ? e[1] : e[3], paddingBottom: e[2] }}>
            {palabras}
            {/* La casa queda en medio de lo que sobre; las cifras y el botón, al alcance del pulgar. */}
            <View onLayout={(ev) => { const { y, height } = ev.nativeEvent.layout; setCentro(Math.round(y + height / 2)) }} style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}>{casa}</View>
            {cifras}
            {boton}
          </View>
        )}
      </View>
    </ScrollView>
  )
}
