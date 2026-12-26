import { Redirect, Slot, usePathname, type Href } from 'expo-router'
import { useEffect } from 'react'
import { View } from 'react-native'
import { useSesion } from '@/datos/consultas'
import { abrirCola } from '@/datos/visita'
import { useRecordarSistema } from '@/pantallas/cliente/comun'
import { useSoporte } from '@/pantallas/cliente/Soporte'
import { DESTINOS, Estructura } from '@/ui'
import { AvisoGuardado } from '@/ui/AvisoGuardado'
import { PedirClave } from '@/ui/PedirClave'

/** Todo lo de dentro exige sesión. Las rutas de otro rol llevan a su inicio. */
export default function Dentro() {
  const { usuario, bloqueada } = useSesion(), ruta = usePathname()
  // Lo que quedó por subir sale en cuanto se abre la app, sin tener que entrar a la visita.
  useEffect(() => { if (usuario && usuario.rol !== 'cliente') abrirCola() }, [usuario])
  if (usuario === undefined) return null
  if (!usuario) return <Redirect href={'/entrar' as Href} />
  // La ruta no cambia: con la clave se sigue donde se quería ir.
  if (bloqueada) return <PedirClave />
  const mias = DESTINOS[usuario.rol].map((d) => d.href), ajena = Object.values(DESTINOS).flat().some((d) => d.href === ruta) && !mias.includes(ruta)
  if (ajena) return <Redirect href={mias[0] as Href} />
  return <Estructura>{usuario.rol === 'cliente' ? <Recordar /> : null}<AvisoGuardado /><View style={{ flex: 1 }}><Slot /></View><PedirClave /></Estructura>
}

/** El cliente vuelve al sistema que estaba mirando. */
function Recordar() {
  useRecordarSistema()
  // Con el número ya en el teléfono, se puede escribir aunque luego falle todo.
  useSoporte()
  return null
}
