import { usePathname } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAvisoGuardado } from '@/datos/aviso'
import { e, useTema } from '@/tema/Tema'
import { Boton, Fila, Icono, Texto } from './base'

/** Arriba de todo: sesión vencida, teléfono lleno o algo que el servidor no aceptó. */
export function AvisoGuardado() {
  const a = useAvisoGuardado(), t = useTema(), borde = useSafeAreaInsets(), ruta = usePathname()
  // En su propia visita, el rechazo ya se ve junto al estado de guardado.
  if (!a || (a.tipo === 'rechazo' && ruta === `/visitas/${a.visitaId}`)) return null
  return (
    <Fila role="alert" style={{ gap: e[3], flexWrap: 'wrap', paddingHorizontal: e[4], paddingTop: borde.top + e[2], paddingBottom: e[2], backgroundColor: t.superficieAlta }}>
      <Icono n={a.tipo === 'vencida' ? 'info' : 'critica'} color={a.tipo === 'vencida' ? 'atencion' : 'critico'} />
      <Texto tipo="nota" style={{ flex: 1, minWidth: 180 }}>{a.texto}</Texto>
      {a.accion ? <Boton tono="suave" onPress={a.accion.hacer} style={{ minHeight: 44 }}>{a.accion.nombre}</Boton> : null}
    </Fila>
  )
}
