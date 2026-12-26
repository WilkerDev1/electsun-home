import { useState } from 'react'
import { useSesion } from '@/datos/consultas'
import { ErrorDatos } from '@/datos/fuente'
import { useEnLinea } from '@/datos/tecnico'
import { Boton, Texto } from './base'
import { Entrada } from './campos'
import { Hoja } from './hoja'

/** Con la sesión vencida: la clave sobre la pantalla en la que se estaba, sin salir de ella. */
export function PedirClave() {
  const { usuario, vencida, bloqueada, pideClave, ahoraNo, reentrar, volverAEntrar } = useSesion(), enLinea = useEnLinea()
  const [clave, setClave] = useState(''), [mal, setMal] = useState<string>(), [ocupado, setOcupado] = useState(false)
  const enviar = async () => {
    if (!clave) return setMal('Escribe tu clave.')
    setOcupado(true)
    try { await reentrar(clave); setClave('') } catch (x) { setMal(x instanceof ErrorDatos ? x.message : 'No pudimos entrar. Inténtalo otra vez.') } finally { setOcupado(false) }
  }
  // Sin señal no se puede comprobar: se sigue trabajando y se pide al volver.
  return (
    <Hoja abierta={bloqueada || (vencida && pideClave && enLinea)} alCerrar={bloqueada ? () => void volverAEntrar() : ahoraNo} titulo="Entra de nuevo">
      <Texto tipo="nota" color="tinta2">{usuario?.correo}</Texto>
      <Entrada etiqueta="Clave" clave value={clave} onChangeText={(x) => { setClave(x); setMal(undefined) }} error={mal} autoComplete="current-password" autoCapitalize="none" onSubmitEditing={enviar} />
      <Boton ocupado={ocupado} onPress={enviar}>Entrar</Boton>
      <Boton tono="texto" onPress={() => void volverAEntrar()}>Entrar con otra cuenta</Boton>
    </Hoja>
  )
}
