/** Una visita según dónde va: antes de salir, llenando el reporte, esperando validación o ya publicada. */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useRouter, type Href } from 'expo-router'
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { useSesion } from '@/datos/consultas'
import { ErrorDatos } from '@/datos/fuente'
import { useEmpezar, useEnLinea, useCobertura } from '@/datos/tecnico'
import { useVisitaActiva } from '@/datos/visita'
import { fechaLarga, mayuscula } from '@/formato'
import { InformeVisita } from '@/pantallas/comun/InformeVisita'
import { useReloj } from '@/reloj/Reloj'
import { e } from '@/tema/Tema'
import { AccionesFijas, Boton, ErrorCarga, EsqueletoTarjeta, Fila, Icono, Lista, Superficie, Texto, useAviso, useDia, Vacio } from '@/ui'
import { Panel, Seccion, useAlLado } from '@/ui/maestro'
import { Asistente } from './Asistente'
import { HiloVisita } from './HiloVisita'
import { Previa } from './Previa'
import { Validar } from './Validar'

/** `previa`: en `/visitas` se asoma la que toca, sin meterse en el reporte. */
export function Visita({ id, previa }: { id: string; previa?: boolean }) {
  const activa = useVisitaActiva(id), v = activa.visita
  const { usuario } = useSesion(), admin = usuario?.rol === 'administrador', avisar = useAviso(), enLinea = useEnLinea(), router = useRouter()
  const empezar = useEmpezar(id), [aqui, abrirAqui] = useEmpezadaSinSenal(id), [abierta, abrir] = useState(false)
  // Empezada sin señal: al volver se avisa al servidor para que tome la lectura del inversor.
  useEffect(() => { if (aqui && enLinea && v?.estado === 'programada') empezar.mutate(undefined, { onSuccess: () => abrirAqui(false) }) }, [aqui, enLinea, v?.estado]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!v) {
    return (
      <Panel titulo="Visita" volver="/visitas">
        {activa.error ? (
          <Superficie>
            {activa.error instanceof ErrorDatos && activa.error.estado === 0 ? <Vacio icono="sinConexion" titulo="Sin señal" detalle="Esta visita no estaba guardada en el teléfono. Se abre cuando vuelva." accion="Reintentar" alPulsar={() => void activa.refetch()} />
              : <ErrorCarga error={activa.error} reintentar={() => void activa.refetch()} />}
          </Superficie>
        ) : <Superficie><EsqueletoTarjeta lineas={5} /></Superficie>}
      </Panel>
    )
  }
  if (v.estado === 'cancelada') return <Panel titulo={v.sistema} volver="/visitas"><Superficie><Vacio icono="calendario" titulo="Visita cancelada" /></Superficie></Panel>
  if (v.estado === 'pendiente_validacion') return admin ? <Validar v={v} /> : <Publicada v={v} />
  if (v.estado === 'cerrada') return <Publicada v={v} />

  const empezada = v.estado === 'en_curso' || aqui || activa.guardado.pendientes.length > 0
  const alEmpezar = () => {
    if (previa) return router.push(`/visitas/${id}` as Href)
    if (empezada) return abrir(true)
    empezar.mutate(undefined, {
      onSuccess: () => abrir(true),
      onError: (x) => {
        if (x instanceof ErrorDatos && x.estado === 0) { abrirAqui(true); abrir(true); avisar('Sin señal: empezamos en el teléfono') }
        else avisar({ texto: x instanceof Error ? x.message : 'No se pudo empezar.', tono: 'critico' })
      },
    })
  }
  // El técnico vuelve directo a donde se quedó; el administrador primero ve de qué va.
  if (!previa && (abierta || (empezada && !admin))) return <Asistente activa={{ ...activa, visita: v }} />
  return <Previa v={{ ...v, estado: empezada ? 'en_curso' : v.estado }} alEmpezar={alEmpezar} ocupado={empezar.isPending} aviso={enLinea ? null : 'Sin señal: se guarda en el teléfono'} />
}

function useEmpezadaSinSenal(id: string): [boolean, (x: boolean) => void] {
  const [si, poner] = useState(false), clave = `electsun.local.${id}`
  useEffect(() => { void AsyncStorage.getItem(clave).then((x) => poner(!!x)).catch(() => {}) }, [clave])
  return [si, (x) => { poner(x); void (x ? AsyncStorage.setItem(clave, '1') : AsyncStorage.removeItem(clave)).catch(() => {}) }]
}

/** Enviada (para quien la llenó) o publicada: el informe, y para administración lo que sigue. */
function Publicada({ v }: { v: Api.Visita }) {
  const router = useRouter(), { usuario } = useSesion(), dia = useDia(), { jornada } = useReloj(), al = useAlLado()
  const admin = usuario?.rol === 'administrador', enviada = v.estado === 'pendiente_validacion'
  const porCotizar = admin && !enviada ? v.hallazgos.filter((h) => h.estado === 'abierto') : []
  return (
    <Panel titulo={v.sistema} detalle={mayuscula(fechaLarga(dia(v.cerrada ?? v.programada), jornada.dia))} volver="/visitas" tope={920} sinBarra={enviada}
      accion={<Boton tono="texto" icono="panel" onPress={() => router.push(`/clientes/${v.sistemaId}` as Href)}>Sistema</Boton>}
      pie={enviada ? <AccionesFijas><Boton tono="suave" style={{ flex: 1 }} onPress={() => router.replace('/visitas' as Href)}>{al ? 'Cerrar' : 'Volver a las visitas'}</Boton></AccionesFijas> : undefined}>
      <HiloVisita v={v} />
      {enviada ? <Fila role="status" style={{ gap: e[3] }}><Icono n="reloj" /><Texto style={{ flex: 1 }}>Enviada. La verá el cliente cuando administración la publique.</Texto></Fila> : null}
      {porCotizar.length ? (
        <Seccion titulo={porCotizar.length === 1 ? 'Un hallazgo sin cotizar' : `${porCotizar.length} hallazgos sin cotizar`}>
          <Lista>{porCotizar.map((h) => <PorCotizar key={h.id} h={h} alCotizar={() => router.push(`/visitas/${v.id}/cotizar?h=${h.id}` as Href)} />)}</Lista>
        </Seccion>
      ) : null}
      <InformeVisita id={v.id} />
    </Panel>
  )
}

/** Antes de cotizar se ve si ya está cubierto. */
export function PorCotizar({ h, alCotizar }: { h: Api.Hallazgo; alCotizar?: () => void }) {
  const c = useCobertura(h.id)
  return (
    <Fila style={{ gap: e[3], minHeight: 64, paddingVertical: e[2] }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Texto tipo="textoFuerte">{h.titulo}</Texto>
        {c.data ? <Fila style={{ gap: 6 }}><Icono n={c.data.cubierto ? 'escudo' : 'dinero'} tamano={16} color={c.data.cubierto ? 'bien' : 'tinta2'} /><Texto tipo="nota" color="tinta2" style={{ flex: 1 }}>{c.data.cubierto ? `Lo cubre ${c.data.cubierto === 'contrato' ? 'el contrato' : 'la garantía'}` : 'Lo paga el cliente'}</Texto></Fila> : <Texto tipo="nota" color="tinta2">{c.isError ? 'No se pudo consultar la cobertura' : 'Consultando cobertura…'}</Texto>}
      </View>
      {alCotizar ? <Boton tono="suave" onPress={alCotizar} style={{ minHeight: 44 }}>Cotizar</Boton> : null}
    </Fila>
  )
}
