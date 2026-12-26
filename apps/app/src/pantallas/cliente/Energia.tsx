import { useLocalSearchParams, useRouter, type Href } from 'expo-router'
import { useCallback, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useSharedValue } from 'react-native-reanimated'
import { Cielo } from '@/cielo/Cielo'
import { SIN_ASTROS, type Astros } from '@/cielo/tipos'
import { e } from '@/tema/Tema'
import { Cuenta, ErrorCarga, EsqueletoTarjeta, Fila, Superficie, Titulo, useCorte, useMargenes } from '@/ui'
import { Energia } from '@/pantallas/comun/Energia'
import type { Api } from '@electsun/contratos'
import { DelSistema, useSistemaActual } from './comun'

const PERIODOS: readonly Api.Periodo[] = ['dia', 'semana', 'mes', 'anio']

/** «Energía»: el periodo y la fecha van en la dirección, así se puede recargar y volver atrás. */
export function EnergiaCliente() {
  const router = useRouter(), p = useLocalSearchParams<{ periodo?: string; fecha?: string }>()
  const periodo = PERIODOS.includes(p.periodo as Api.Periodo) ? (p.periodo as Api.Periodo) : 'dia', fecha = /^\d{4}-\d{2}-\d{2}$/.test(p.fecha ?? '') ? p.fecha : undefined
  const { id, resumen, error, reintentar } = useSistemaActual()
  const { ancho, alto, corte, lado } = useCorte(), m = useMargenes(), movil = corte === 'movil', borde = movil ? e[5] : e[10]
  const astros = useSharedValue<Astros>(SIN_ASTROS)
  const [y, setY] = useState(0), [h, setH] = useState(0)
  const alHorizonte = useCallback((n: number) => setH(n), [])
  const horizonte = y && h ? y + h : Math.round(alto * 0.55)

  const alCambiar = (per: Api.Periodo, f: string | undefined, entrar?: boolean) => {
    const q = `/energia?periodo=${per}${f ? `&fecha=${f}` : ''}`
    if (entrar) router.push(q as Href)
    else router.setParams({ periodo: per, fecha: f })
  }

  return (
    <ScrollView contentContainerStyle={{ minHeight: alto }}>
      <Cielo ancho={ancho} alto={horizonte + 260} horizonte={horizonte} astros={astros} nubes={resumen?.situacion.nubosidad ?? 0} />
      <View role="main" style={{ paddingLeft: m.menu + borde, paddingRight: borde, paddingTop: m.arriba + (movil ? e[5] : e[8]), paddingBottom: m.abajo, gap: e[5], maxWidth: 1320 + m.menu }}>
        <Fila style={{ justifyContent: 'space-between', gap: e[4], minHeight: 44 }}>
          <Titulo nivel={1}>Energía</Titulo>
          {lado ? null : <Cuenta />}
        </Fila>
        <DelSistema origen={resumen?.monitoreo?.origen} />
        <View onLayout={(ev) => setY(Math.round(ev.nativeEvent.layout.y))}>
          {error && !id ? <Superficie><ErrorCarga error={error} reintentar={reintentar} /></Superficie>
            : id ? <Energia key={id} sistemaId={id} periodo={periodo} fecha={fecha} alCambiar={alCambiar} cielo={{ astros, x: m.menu + borde, y, alHorizonte }} />
            : <Superficie><EsqueletoTarjeta lineas={5} /></Superficie>}
        </View>
      </View>
    </ScrollView>
  )
}
