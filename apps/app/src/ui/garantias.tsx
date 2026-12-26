/** Escribir las garantías de un equipo mientras se instala o se cambia: qué cubre, hasta cuándo y qué exige. */
import { View } from 'react-native'
import { nuevaGarantia, type GarantiaEscrita } from '@/garantias'
import { useReloj } from '@/reloj/Reloj'
import { e, useTema } from '@/tema/Tema'
import { Boton, BotonIcono, Fila, Texto } from './base'
import { Entrada } from './campos'
import { EntradaFecha } from './catalogo'

export function EditorGarantias({ de, valor, alCambiar, error }: { /** De qué equipo son, para quien lee la pantalla. */ de: string; valor: readonly GarantiaEscrita[]; alCambiar: (v: GarantiaEscrita[]) => void; /** Se intentó seguir con una a medias. */ error?: boolean }) {
  const t = useTema(), { jornada } = useReloj()
  const cambiar = (id: string, x: Partial<GarantiaEscrita>) => alCambiar(valor.map((g) => (g.id === id ? { ...g, ...x } : g)))
  return (
    <View style={{ gap: e[3] }}>
      {valor.map((g, i) => {
        const cual = valor.length > 1 ? `Garantía ${i + 1}` : 'Garantía'
        return (
          <View key={g.id} role="group" aria-label={`${cual}: ${de}`} style={{ gap: e[3], borderLeftWidth: 2, borderLeftColor: t.linea, paddingLeft: e[3] }}>
            <Fila style={{ justifyContent: 'space-between' }}><Texto tipo="textoFuerte">{cual}</Texto><BotonIcono plano n="basura" etiqueta={`Quitar ${cual.toLowerCase()}: ${de}`} onPress={() => alCambiar(valor.filter((x) => x.id !== g.id))} /></Fila>
            <Entrada etiqueta="Qué cubre" value={g.concepto} onChangeText={(concepto) => cambiar(g.id, { concepto })} autoCapitalize="sentences" placeholder="Producto, rendimiento…" maxLength={80} error={error && g.concepto.trim().length < 2 ? 'Di qué cubre' : undefined} />
            <EntradaFecha etiqueta="Vence el" hoy={jornada.dia} valor={g.vence} alCambiar={(vence) => cambiar(g.id, { vence })} ayuda={error && !g.vence ? 'Falta la fecha' : undefined} />
            <Entrada etiqueta="Condiciones" opcional value={g.condiciones} onChangeText={(condiciones) => cambiar(g.id, { condiciones })} maxLength={300} placeholder="Mantenerlo conectado a internet" />
          </View>
        )
      })}
      {valor.length < 6 ? <Boton tono="texto" icono="escudo" aria-label={`${valor.length ? 'Otra' : 'Añadir'} garantía: ${de}`} onPress={() => alCambiar([...valor, nuevaGarantia()])} style={{ alignSelf: 'flex-start', paddingHorizontal: 0, minHeight: 44 }}>{valor.length ? 'Otra garantía' : 'Añadir garantía'}</Boton> : null}
    </View>
  )
}
