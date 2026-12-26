/** Validar y cerrar: el informe tal como lo verá el cliente, con el resumen y la salud que se publican. */
import { useRef, useState, type ComponentRef } from 'react'
import { View, type TextInput } from 'react-native'
import type { Api } from '@electsun/contratos'
import { ErrorDatos } from '@/datos/fuente'
import { useCerrar, useEnLinea } from '@/datos/tecnico'
import { fechaCorta } from '@/formato'
import { InformeVisita } from '@/pantallas/comun/InformeVisita'
import { e } from '@/tema/Tema'
import { AccionesFijas, Boton, CambiosEquipo, Confirmar, Entrada, Fila, Icono, Lista, Texto, Titulo, useAviso, useDia } from '@/ui'
import { Panel, Seccion } from '@/ui/maestro'
import { SinSenal } from './comunes'
import { HiloVisita } from './HiloVisita'
import { pideMotivo } from './logica'
import { PorCotizar } from './Visita'

export function Validar({ v }: { v: Api.Visita }) {
  const cerrar = useCerrar(v.id), avisar = useAviso(), enLinea = useEnLinea(), dia = useDia()
  // Lo que el servidor publicaría tal cual: lo escrito por el técnico y la salud calculada.
  const escrito = v.propuesta?.resumen ?? '', calculada = v.propuesta?.salud == null ? null : Math.round(v.propuesta.salud)
  // Nulo = lo que diga la propuesta: si se corrige la visita, la salud se recalcula y aquí cambia sola.
  const [suResumen, setResumen] = useState<string | null>(null), [suSalud, setSalud] = useState<string | null>(null), [motivo, setMotivo] = useState('')
  const resumen = suResumen ?? escrito, salud = suSalud ?? (calculada === null ? '' : String(calculada))
  const [duda, setDuda] = useState(false), [intento, setIntento] = useState(false), [ancho, setAncho] = useState(0), ancha = ancho >= 720
  const cResumen = useRef<ComponentRef<typeof TextInput>>(null), cMotivo = useRef<ComponentRef<typeof TextInput>>(null)
  const elegida = salud.trim() === '' ? null : Math.min(100, Math.max(0, Math.round(Number(salud.replace(',', '.')))))
  const cambiada = pideMotivo(calculada, elegida === null || Number.isNaN(elegida) ? null : elegida)
  const faltaResumen = !resumen.trim(), faltaMotivo = cambiada && !motivo.trim(), mala = elegida !== null && Number.isNaN(elegida)
  const publicar = () => {
    setIntento(true)
    if (faltaResumen) return cResumen.current?.focus()
    if (faltaMotivo || mala) return cMotivo.current?.focus()
    if (!enLinea) return avisar({ texto: 'Sin señal. Se publica cuando vuelva.', tono: 'critico' })
    setDuda(true)
  }
  const confirmar = () => cerrar.mutate({ resumen: resumen.trim(), salud: elegida, motivo: cambiada ? motivo.trim() : null }, {
    onSuccess: () => { setDuda(false); avisar('Publicado. El cliente ya lo ve.') },
    onError: (x) => { setDuda(false); avisar({ texto: x instanceof ErrorDatos ? x.message : 'No se pudo publicar.', tono: 'critico' }) },
  })
  const vista = { resumen: resumen.trim() || null, salud: elegida !== null && !Number.isNaN(elegida) ? elegida : null }

  const falta = cambiada && !motivo.trim() ? 'Cambiaste la salud: falta el motivo' : null
  const publicarBoton = <Boton icono="listo" ocupado={cerrar.isPending} onPress={publicar} style={ancha ? { alignSelf: 'stretch' } : { flex: 1 }}>Publicar al cliente</Boton>

  const decidir = (
    <View style={{ gap: e[4] }}>
      <Seccion titulo="Lo que se publica">
        <View style={{ gap: e[4], paddingVertical: e[1] }}>
          <Entrada ref={cResumen} etiqueta="Resumen para el cliente" multiline value={resumen} onChangeText={setResumen} maxLength={2000} error={intento && faltaResumen ? 'Escribe qué se hizo, en palabras sencillas.' : undefined} ayuda={escrito && resumen === escrito ? 'Como lo dejó el técnico' : undefined} />
          <View style={{ gap: 6 }}>
            <Entrada etiqueta="Salud del sistema" value={salud} onChangeText={(x) => setSalud(x.replace(/[^\d]/g, '').slice(0, 3))} inputMode="numeric" unidad="de 100" placeholder="Sin calcular" />
            <Fila style={{ gap: e[2], minHeight: 28, flexWrap: 'wrap' }}>
              <Icono n="regla" tamano={17} color="tinta2" />
              <Texto tipo="nota" color="tinta2">{calculada === null ? 'No se pudo calcular con lo medido' : `Calculada con lo medido: ${calculada}`}</Texto>
              {cambiada && calculada !== null ? <Boton tono="texto" onPress={() => setSalud(null)} style={{ minHeight: 40 }}>Usar esa</Boton> : null}
            </Fila>
          </View>
          {cambiada ? <Entrada ref={cMotivo} etiqueta="Por qué la cambias" value={motivo} onChangeText={setMotivo} maxLength={500} error={intento && faltaMotivo ? 'Explica el cambio: queda anotado.' : mala ? 'Un número de 0 a 100.' : undefined} /> : null}
          {ancha ? <View style={{ gap: e[2] }}>{falta ? <Texto tipo="nota" color="tinta2">{falta}</Texto> : null}{publicarBoton}</View> : null}
        </View>
      </Seccion>
      {v.hallazgos.length ? (
        <Seccion titulo={v.hallazgos.length === 1 ? 'Un hallazgo' : `${v.hallazgos.length} hallazgos`} accion={<Texto tipo="minima" color="tinta2">Se cotizan al publicar</Texto>}>
          <Lista>{v.hallazgos.map((h) => <PorCotizar key={h.id} h={h} />)}</Lista>
        </Seccion>
      ) : null}
      {v.cambios.length ? <Seccion titulo="Cambian en el perfil"><CambiosEquipo cambios={v.cambios} /></Seccion> : null}
    </View>
  )
  const informe = (
    <View style={{ gap: e[3] }}>
      <Fila style={{ gap: e[2] }}><Icono n="ojo" tamano={18} color="tinta2" /><Titulo nivel={2} tipo="nota" color="tinta2">Así lo verá el cliente</Titulo></Fila>
      <InformeVisita id={v.id} borrador={vista} />
    </View>
  )
  return (
    <>
      <Panel titulo={v.sistema} detalle={`Por validar. ${v.tecnico ? `De ${v.tecnico}, ` : ''}${fechaCorta(dia(v.programada))}`} volver="/visitas" sinBarra tope={1080}
        pie={ancha ? undefined : <AccionesFijas aviso={falta}>{publicarBoton}</AccionesFijas>}>
        <SinSenal />
        <HiloVisita v={v} />
        <View onLayout={(ev) => setAncho(ev.nativeEvent.layout.width)} style={{ flexDirection: ancha ? 'row-reverse' : 'column', gap: e[5], alignItems: 'flex-start', paddingBottom: ancha ? e[8] : 0 }}>
          <View style={{ width: ancha ? 340 : '100%' }}>{decidir}</View>
          <View style={{ flex: ancha ? 1 : undefined, alignSelf: 'stretch', minWidth: 0 }}>{informe}</View>
        </View>
      </Panel>
      <Confirmar abierta={duda} alCerrar={() => setDuda(false)} alConfirmar={confirmar} ocupado={cerrar.isPending} titulo="Publicar el informe" accion="Publicar"
        detalle="El cliente lo verá con este resumen y esta salud, y la visita queda cerrada. No se puede deshacer." />
    </>
  )
}
