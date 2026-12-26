/** Escaneo profundo del inversor, solo lectura: qué detectó, qué contradice a lo cargado a mano y qué pasa al perfil. */
import { useRouter, type Href } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { useSistema } from '@/datos/consultas'
import { ErrorDatos } from '@/datos/fuente'
import { useAplicarEscaneo, useEnLinea, useEscanear, useEscaneo, useSistemaGuardado } from '@/datos/tecnico'
import { horaEn } from '@/formato'
import { e, rem, useTema } from '@/tema/Tema'
import { AccionesFijas, AvisoDemo, Boton, Confirmar, Detectado, ErrorCarga, Fila, Icono, Segmentos, Superficie, TablaLecturas, Texto, Titulo, useAviso, Vacio } from '@/ui'
import { Panel, Seccion } from '@/ui/maestro'
import { SinSenal } from './comunes'

export function Escaneo({ sistemaId }: { sistemaId: string }) {
  const router = useRouter(), t = useTema(), q = useSistema(sistemaId), guardado = useSistemaGuardado(sistemaId), s = q.data ?? guardado.data
  const escanear = useEscanear(sistemaId), [id, setId] = useState<string | null>(null), r = useEscaneo(id), x = r.data, aplicar = useAplicarEscaneo(sistemaId)
  const [elegidos, setElegidos] = useState<string[] | null>(null), [ver, setVer] = useState<'todo' | 'avisos'>('todo'), [duda, setDuda] = useState(false), [aplicado, setAplicado] = useState(false)
  const enLinea = useEnLinea(), avisar = useAviso(), volver = `/clientes/${sistemaId}`
  const nuevos = x?.deducido.filter((f) => f.aplicable && f.coincide === null).map((f) => f.campo) ?? [], marcados = elegidos ?? nuevos
  const contradicen = x?.deducido.filter((f) => f.coincide === false) ?? []
  const fuera = x?.secciones.reduce((a, sec) => a + sec.filas.filter((f) => f.nivel !== 'normal').length, 0) ?? 0
  const leyendo = escanear.isPending || x?.estado === 'pendiente' || (!!id && !x && !r.error)
  const empezar = () => {
    setElegidos(null); setAplicado(false)
    escanear.mutate(undefined, { onSuccess: (n) => setId(n.id), onError: (err) => avisar({ texto: err instanceof ErrorDatos && err.estado !== 0 ? err.message : 'No se pudo pedir el escaneo.', tono: 'critico' }) })
  }
  const confirmar = () => aplicar.mutate({ escaneoId: x!.id, campos: marcados }, {
    onSuccess: () => { setDuda(false); setAplicado(true); avisar('Pasó al perfil') },
    onError: (err) => { setDuda(false); avisar({ texto: err instanceof ErrorDatos ? err.message : 'No se pudo guardar.', tono: 'critico' }) },
  })
  const listo = x?.estado === 'listo'
  const pie = !s?.monitoreo ? undefined : (
    <AccionesFijas aviso={!enLinea ? 'Sin señal: el escaneo tiene que esperar' : null}>
      {listo && marcados.length && !aplicado ? (
        <>
          <Boton tono="suave" icono="repetir" aria-label="Volver a leer" onPress={empezar}>Repetir</Boton>
          <Boton icono="listo" disabled={!enLinea} onPress={() => setDuda(true)} style={{ flex: 1 }}>{`Pasar ${marcados.length} al perfil`}</Boton>
        </>
      ) : <Boton icono="buscar" ocupado={leyendo} disabled={!enLinea || !s.monitoreo.enLinea} tono={listo ? 'suave' : 'principal'} onPress={empezar} style={{ flex: 1 }}>{listo ? 'Leer otra vez' : 'Leer el inversor'}</Boton>}
    </AccionesFijas>
  )
  return (
    <>
      <Panel titulo="Escaneo del inversor" detalle={s ? `${s.cliente ?? s.nombre}, ${s.sector}` : null} volver={volver} sinBarra tope={960} pie={pie}>
        <SinSenal />
        <Fila style={{ gap: e[3] }}>
          <Icono n="ojo" color="tinta2" />
          <Texto tipo="nota" color="tinta2" style={{ flex: 1 }}>Solo lectura: no cambia nada en el inversor.</Texto>
          <AvisoDemo origen={s?.monitoreo?.origen} corto />
        </Fila>
        {s && !s.monitoreo ? <Superficie><Vacio icono="monitoreo" titulo="Sin monitoreo conectado" detalle="Para escanear, primero vincula el equipo al inversor." accion="Vincular" alPulsar={() => router.push(`/vincular?sistema=${sistemaId}` as Href)} /></Superficie>
          : leyendo ? (
            <Superficie style={{ alignItems: 'center', gap: e[4], paddingVertical: e[10] }} aria-live="polite">
              <ActivityIndicator size="large" color={t.tinta} />
              <Titulo nivel={2} tipo="subtitulo">Leyendo el inversor…</Titulo>
              <Texto tipo="nota" color="tinta2" centro>Puede tardar un minuto. No hace falta quedarse en esta pantalla mirando.</Texto>
            </Superficie>
          ) : r.error ? <Superficie><ErrorCarga error={r.error} reintentar={() => void r.refetch()} /></Superficie>
            : x?.estado === 'error' ? <Superficie><Vacio icono="aviso" titulo="El inversor no contestó" detalle={x.error ?? 'Revisa la conexión del equipo de monitoreo.'} accion="Reintentar" alPulsar={empezar} /></Superficie>
              : !x ? <Superficie><Vacio icono="buscar" titulo="Todo lo que dice el inversor" detalle="Lee sus registros uno por uno y compara con lo que está cargado en el perfil." /></Superficie>
                : (
                  <>
                    <Fila role="status" style={{ gap: e[3], flexWrap: 'wrap' }}>
                      <Icono n={contradicen.length || fuera ? 'aviso' : 'listo'} color={contradicen.length || fuera ? 'atencion' : 'bien'} />
                      <Titulo nivel={2} tipo="subtitulo" style={{ flexGrow: 1, flexShrink: 1, flexBasis: rem(200) }}>{[contradicen.length ? `${contradicen.length} ${contradicen.length === 1 ? 'dato no coincide' : 'datos no coinciden'}` : null, fuera ? `${fuera} fuera de lo normal` : null].filter(Boolean).join(', ') || 'Todo coincide'}</Titulo>
                      {s ? <Texto tipo="minima" color="tinta2">{`Leído ${horaEn(x.pedido, s.zonaHoraria)}${x.duracionMs ? ` en ${(x.duracionMs / 1000).toFixed(1)} s` : ''}`}</Texto> : null}
                    </Fila>
                    <Seccion titulo="Lo que detectó" accion={aplicado ? <Texto tipo="minima" color="tinta2">Guardado en el perfil</Texto> : null}>
                      <Detectado filas={ordenadas(x.deducido)} elegidos={marcados} alCambiar={setElegidos} />
                    </Seccion>
                    <Seccion titulo="Lecturas" accion={fuera ? <Segmentos compacto etiqueta="Qué lecturas" valor={ver} alCambiar={setVer} opciones={[{ valor: 'todo', etiqueta: 'Todas' }, { valor: 'avisos', etiqueta: 'Solo avisos' }]} /> : null}>
                      <View style={{ paddingVertical: e[1] }}><TablaLecturas secciones={x.secciones} soloAvisos={ver === 'avisos'} /></View>
                    </Seccion>
                  </>
                )}
      </Panel>
      <Confirmar abierta={duda} alCerrar={() => setDuda(false)} alConfirmar={confirmar} ocupado={aplicar.isPending} titulo="Pasar al perfil" accion="Guardar"
        detalle={`${marcados.join(', ')}. Se guarda en el perfil del sistema; el inversor no cambia.`} />
    </>
  )
}
/** Lo que no coincide, arriba. */
const ordenadas = (f: Api.Escaneo['deducido']) => [...f].sort((a, b) => peso(a) - peso(b))
const peso = (f: Api.Escaneo['deducido'][number]) => (f.coincide === false ? 0 : f.coincide === null ? 1 : 2)
