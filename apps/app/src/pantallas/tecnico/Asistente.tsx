/**
 * El reporte asistido. Los pasos salen de la plantilla; cada respuesta y cada foto se guarda en el teléfono al momento, así
 * que se puede llenar entero sin señal. Lo que el inversor ya sabe llega escrito y marcado.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useRouter, type Href } from 'expo-router'
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { Platform, View, type ScrollView } from 'react-native'
import type { Api } from '@electsun/contratos'
import { campos, faltantes, sugeridos, visible, type Hueco } from '@electsun/contratos/visita'
import { deLaLectura } from '@/datos/lectura'
import { useSistemaGuardado, useCatalogo, useEnLinea, useEnviar, useLecturaVisita } from '@/datos/tecnico'
import { ErrorDatos } from '@/datos/fuente'
import type { useVisitaActiva } from '@/datos/visita'
import { e, radio, useTema } from '@/tema/Tema'
import {
  AccionesFijas, AntesDespues, Boton, BotonIcono, CambiosEquipo, CamposPaso, EditorCambio, EditorHallazgo, EstadoGuardado, Faltantes, Fila, FilaHallazgo, Hoja, Icono,
  LecturaTomada, LETRA_GRANDE, Lista, Pasos, Texto, Titulo, Tocable, tituloFoto, useAviso, useCorte,
} from '@/ui'
import { Panel, Seccion } from '@/ui/maestro'
import { Carga, SinSenal } from './comunes'
import { mpptCompartidos } from './logica'

type Activa = ReturnType<typeof useVisitaActiva> & { visita: Api.Visita }
const REVISAR = 'revisar'

export function Asistente({ activa }: { activa: Activa }) {
  const q = useSistemaGuardado(activa.visita.sistemaId)
  return (
    <Carga q={q}>
      {(s) => <Formulario activa={activa} sistema={s} />}
    </Carga>
  )
}

function Formulario({ activa, sistema: s }: { activa: Activa; sistema: Api.Sistema }) {
  const { visita: v, guardado, responder, fotografiar, quitarFoto, anotar, cambiarEquipos, reintentar, olvidarRechazos } = activa
  const router = useRouter(), avisar = useAviso(), enLinea = useEnLinea(), enviar = useEnviar(v.id), t = useTema()
  const rollo = useRef<ComponentRef<typeof ScrollView>>(null), [ancho, setAncho] = useState(0), ancha = ancho >= 740, { ancho: anchoVentana, escala, bajo } = useCorte()

  const contexto = useMemo(() => ({
    tipo: s.tipo, string: s.strings.map((x) => ({ id: x.id, nombre: x.nombre })),
    bateria: s.equipos.filter((x) => x.tipo === 'bateria').map((x) => ({ id: x.id, nombre: `${x.marca} ${x.modelo}` })),
  }), [s])
  const huecos = useMemo(() => campos(v.plantilla, contexto), [v.plantilla, contexto])
  const fotos = v.fotos.map((f) => f.campo)
  const faltan = faltantes(v.plantilla, contexto, v.respuestas, fotos)
  const pasos = useMemo(() => [...new Map(huecos.map((h) => [h.paso.id, h.paso])).values()], [huecos])
  const total = pasos.length + 1

  const tieneAlgo = (id: string) => huecos.some((h) => h.paso.id === id && (v.respuestas[h.clave] !== undefined || fotos.includes(h.clave)))
  // Sin un paso guardado en este teléfono, se retoma donde quedan huecos después de lo ya contestado.
  const primero = () => {
    if (!pasos.some((p) => tieneAlgo(p.id))) return 0
    const i = pasos.findIndex((p) => faltantes(v.plantilla, contexto, v.respuestas, fotos).some((f) => huecos.some((h) => h.paso.id === p.id && (h.clave === f.campo || `${h.clave}:nota` === f.campo))))
    return i < 0 ? pasos.length : i
  }
  const [paso, ponerPaso] = usePasoGuardado(v.id, total, primero)
  const [visto, setVisto] = useState(0)
  useEffect(() => { setVisto((x) => Math.max(x, paso)) }, [paso])
  const actual = pasos[paso], suyos = actual ? huecos.filter((h) => h.paso.id === actual.id) : []
  const faltaEn = (id: string) => { const claves = new Set(huecos.filter((h) => h.paso.id === id).flatMap((h) => [h.clave, `${h.clave}:nota`])); return faltan.filter((f) => claves.has(f.campo)) }
  const [intento, setIntento] = useState(false)
  const marcadas = useMemo(() => new Set(intento || paso < visto ? faltan.map((f) => f.campo.replace(/:nota$/, '')) : []), [intento, paso, visto, faltan])

  // ── Lo que el inversor ya sabe: lo escribe el servidor al empezar; aquí solo se señala ──
  const { lectura, releer, releyendo } = useLecturaVisita(v, s, huecos, responder)
  const delLectura = (h: Hueco) => deLaLectura(h, { strings: s.strings, baterias: contexto.bateria.length }, lectura)
  const otraLectura = () => void releer().catch((x) => avisar({ texto: x instanceof ErrorDatos ? x.message : 'No se pudo leer el inversor.', tono: 'critico' }))
  const leido = (h: Hueco) => typeof v.respuestas[h.clave] === 'number' && v.respuestas[h.clave] === delLectura(h)

  // ── Ir a un campo ──
  const destino = useRef<string | null>(null)
  const irA = (campo: string) => {
    const clave = campo.replace(/:nota$/, ''), h = huecos.find((x) => x.clave === clave)
    if (!h) return
    destino.current = clave
    const i = pasos.findIndex((p) => p.id === h.paso.id)
    if (i === paso) enfocar(); else ponerPaso(i)
  }
  const enfocar = () => {
    const c = destino.current
    if (!c || Platform.OS !== 'web') return
    destino.current = null
    setTimeout(() => {
      const el = document.getElementById(`campo-${c}`)
      el?.scrollIntoView({ block: 'center' })
      el?.querySelector<HTMLElement>('input,textarea,[role=radio],[role=button]')?.focus({ preventScroll: true })
    }, 80)
  }
  useEffect(() => { rollo.current?.scrollTo({ y: 0, animated: false }); enfocar() }, [paso]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Hallazgos ──
  const [editando, setEditando] = useState(false), [indice, setIndice] = useState(false), [cambio, setCambio] = useState(false)
  const piden = sugeridos(v.plantilla, contexto, v.respuestas).filter((x) => !v.hallazgos.some((h) => h.titulo === x.titulo && h.tipo === x.tipo))
  const cuantos = v.hallazgos.length + piden.length

  // ── Cambios de equipo ──
  const catalogo = useCatalogo()
  const nombreDe = (id: string | null) => catalogo.data?.find((c) => c.id === id)?.displayName ?? 'equipo nuevo'
  const anotarCambio = (c: Api.EntradaCambioEquipo) => {
    const sale = s.equipos.find((x) => x.id === c.equipoId), nombre = sale ? `${sale.marca} ${sale.modelo}` : ''
    const descripcion = c.accion === 'agregado' ? `Entra ${nombreDe(c.catalogoId)}` : c.accion === 'retirado' ? `Sale ${nombre}` : `Sale ${nombre}, entra ${nombreDe(c.catalogoId)}`
    void cambiarEquipos([...v.cambios, { ...c, cantidad: c.cantidad ?? 1, serie: c.serie ?? null, nota: c.nota ?? null, descripcion }])
  }

  // ── Enviar ──
  const rechazo = enviar.error instanceof ErrorDatos && enviar.error.faltan.length ? enviar.error.faltan : null
  const alEnviar = () => {
    setIntento(true)
    if (faltan.length) return avisar({ texto: faltan.length === 1 ? 'Falta una cosa' : `Faltan ${faltan.length} cosas`, tono: 'critico' })
    if (!enLinea || guardado.sinInternet) { void reintentar(); return avisar({ texto: 'Sin señal. Está todo guardado: envíala cuando vuelva.', tono: 'critico' }) }
    if (guardado.pendientes.length) { void reintentar(); return avisar('Todavía está subiendo. Un momento.') }
    enviar.mutate(undefined, {
      onSuccess: () => avisar('Enviada. Falta que la validen.'),
      onError: (x) => avisar({ texto: x instanceof Error ? x.message : 'No se pudo enviar.', tono: 'critico' }),
    })
  }

  const final = paso === pasos.length, titulo = actual?.titulo ?? 'Revisar y enviar'
  const barra = [...pasos.map((p, i) => ({ titulo: p.titulo, listo: (i < visto || tieneAlgo(p.id)) && !faltaEn(p.id).length, falta: (intento || i < visto) && !!faltaEn(p.id).length })), { titulo: 'Revisar y enviar', listo: false }]
  const estado = (
    <View style={{ marginVertical: -6 }}>
      <Fila style={{ gap: e[2], justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>{!enLinea && !guardado.pendientes.length ? <Fila style={{ gap: 6, minHeight: 44 }}><Icono n="sinConexion" tamano={19} color="tinta2" /><Texto tipo="nota" color="tinta2">Sin señal: se guarda en el teléfono</Texto></Fila> : <EstadoGuardado estado={guardado} alReintentar={reintentar} />}</View>
        {guardado.rechazos.length ? <Boton tono="texto" onPress={olvidarRechazos} style={{ minHeight: 44 }}>Entendido</Boton> : null}
      </Fila>
    </View>
  )
  const indicePasos = <IndicePasos pasos={barra} actual={paso} cuentas={pasos.map((p) => faltaEn(p.id).length)} alIr={(i) => { ponerPaso(i); setIndice(false) }} />

  return (
    <View style={{ flex: 1, flexDirection: 'row', minHeight: 0 }} onLayout={(ev) => setAncho(ev.nativeEvent.layout.width)}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Panel rollo={rollo} titulo={v.sistema} detalle={v.contacto?.nombre ?? v.sector} volver="/visitas" sinBarra tope={660}
          accion={<BotonIcono plano n="panel" etiqueta="Ver el sistema" href={`/clientes/${v.sistemaId}`} />}
          fijo={ancha ? <View style={{ paddingTop: e[3] }}><Titulo nivel={2} tipo="subtitulo">{titulo}</Titulo></View> : <Pasos pasos={barra} actual={paso} alIr={() => setIndice(true)} />}
          pie={
            <AccionesFijas arriba={bajo ? undefined : estado}>
              {/* Con el teléfono acostado, el guardado va en la fila de los botones: el alto es para las preguntas. */}
              {bajo ? <View style={{ flex: 1, minWidth: 0, justifyContent: 'center' }}>{estado}</View> : null}
              {paso > 0 ? <BotonIcono n="izquierda" etiqueta="Paso anterior" onPress={() => ponerPaso(paso - 1)} style={{ width: 52, height: 50, borderRadius: radio.control, backgroundColor: t.hundido, boxShadow: 'none' }} /> : null}
              {escala >= LETRA_GRANDE ? <BotonIcono n="nota" punto={!!cuantos} etiqueta={`Anotar un hallazgo${cuantos ? `, van ${cuantos}` : ''}`} onPress={() => setEditando(true)} style={{ width: 52, height: 50, borderRadius: radio.control, backgroundColor: t.hundido, boxShadow: 'none' }} />
                : <Boton tono="suave" icono={anchoVentana < 400 ? undefined : 'nota'} aria-label={`Anotar un hallazgo${cuantos ? `, van ${cuantos}` : ''}`} onPress={() => setEditando(true)} style={{ flex: 1, paddingHorizontal: e[3] }}>{cuantos ? `Hallazgo\u00a0·\u00a0${cuantos}` : 'Hallazgo'}</Boton>}
              {final ? <Boton ocupado={enviar.isPending} onPress={alEnviar} style={{ flex: 1.6, paddingHorizontal: e[3] }}>Enviar a validar</Boton>
                : <Boton onPress={() => ponerPaso(paso + 1)} style={{ flex: 1.6 }}>Siguiente</Boton>}
            </AccionesFijas>
          }>
          {paso === 0 && v.motivo ? (
            <Fila role="note" style={{ gap: e[3], alignItems: 'flex-start', backgroundColor: t.superficie, borderRadius: radio.control + 4, padding: e[3] }}>
              <Icono n="info" />
              <View style={{ flex: 1 }}><Texto tipo="minima" color="tinta2">Vienes por</Texto><Texto tipo="textoFuerte">{v.motivo}</Texto></View>
            </Fila>
          ) : null}

          {actual ? (
            <Seccion suelta>
              {actual.ayuda ? <Texto color="tinta2">{actual.ayuda}</Texto> : null}
              {/* Con monitoreo, en todo paso que el inversor contesta: se puede volver a leer. */}
              {suyos.some((h) => (h.campo.tipo === 'medicion_inversor' && !h.campo.repetirPor) || (s.monitoreo && (h.campo.tipo === 'medicion_inversor' || h.campo.metrica))) ? <Seccion><LecturaTomada lectura={lectura} alTomar={enLinea && s.monitoreo ? otraLectura : undefined} ocupado={releyendo} /></Seccion> : null}
              {s.monitoreo && suyos.some((h) => h.campo.metrica?.endsWith('.corriente')) ? mpptCompartidos(s.strings).map((c) => (
                <Fila key={c.mppt} role="note" style={{ gap: e[2], alignItems: 'flex-start' }}>
                  <Icono n="info" tamano={18} color="tinta2" />
                  <Texto tipo="nota" style={{ flex: 1 }}>{`${c.nombres.join(' y ')} comparten el MPPT ${c.mppt}: el inversor los mide juntos. Mide cada corriente con la pinza.`}</Texto>
                </Fila>
              )) : null}
              <View style={{ backgroundColor: t.superficie, borderRadius: radio.superficie, padding: e[4] }}>
                <CamposPaso key={actual.id} huecos={suyos} respuestas={v.respuestas} fotos={v.fotos} lectura={lectura} faltan={marcadas} leido={leido}
                  responder={(k, x) => void responder(k, x)} fotografiar={fotografiar} quitarFoto={(id) => void quitarFoto(id)} />
                {!suyos.some((h) => visible(h, v.respuestas)) ? <Texto color="tinta2">Nada que anotar en este paso.</Texto> : null}
              </View>
              {actual.id === 'trabajo' ? <Seccion titulo="Cambios de equipo"><CambiosEquipo cambios={v.cambios} alQuitar={(i) => void cambiarEquipos(v.cambios.filter((_, k) => k !== i))} alAgregar={() => setCambio(true)} /></Seccion> : null}
            </Seccion>
          ) : (
            <Revision v={v} faltan={rechazo ?? faltan} irA={irA} piden={piden} alHallazgo={() => setEditando(true)} alCambio={() => setCambio(true)} alQuitarCambio={(i) => void cambiarEquipos(v.cambios.filter((_, k) => k !== i))} alResumen={() => irA('resumen_cliente')} />
          )}
          <SinSenal texto="Sin señal. Puedes seguir: nada se pierde." />
        </Panel>
      </View>
      {ancha ? (
        <View style={{ width: 268, paddingTop: e[8], paddingRight: e[5], gap: e[4] }}>
          <Seccion titulo="Pasos">{indicePasos}</Seccion>
        </View>
      ) : null}
      <Hoja abierta={indice && !ancha} alCerrar={() => setIndice(false)} titulo="Pasos">{indicePasos}</Hoja>
      <EditorHallazgo key={editando ? 'abierto' : 'cerrado'} abierta={editando} alCerrar={() => setEditando(false)} alGuardar={(h) => { void anotar(h); avisar('Hallazgo anotado') }} />
      <EditorCambio key={cambio ? 'c-abierto' : 'c-cerrado'} abierta={cambio} alCerrar={() => setCambio(false)} instalados={s.equipos} catalogo={(catalogo.data ?? []) as never} cargando={catalogo.isLoading} alGuardar={anotarCambio} />
    </View>
  )
}

/** Todos los pasos con lo que falta en cada uno: filas grandes para tocar con guantes. */
function IndicePasos({ pasos, actual, cuentas, alIr }: { pasos: { titulo: string; listo?: boolean; falta?: boolean }[]; actual: number; cuentas: number[]; alIr: (i: number) => void }) {
  const t = useTema()
  return (
    <View role="list">
      {pasos.map((p, i) => (
        <Tocable key={p.titulo} aria-current={i === actual ? 'step' : undefined} onPress={() => alIr(i)} aria-label={`${p.titulo}${p.falta ? `, falta ${cuentas[i]}` : p.listo ? ', listo' : ''}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: e[3], minHeight: 48, paddingHorizontal: e[2], borderRadius: radio.control, backgroundColor: i === actual ? t.hundido : 'transparent' }}>
          <View style={{ width: 22, alignItems: 'center' }}>{p.falta ? <Icono n="aviso" tamano={18} color="atencion" /> : p.listo ? <Icono n="listo" tamano={18} color="tinta2" /> : <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.linea }} />}</View>
          <Texto tipo={i === actual ? 'textoFuerte' : 'texto'} style={{ flex: 1 }}>{p.titulo}</Texto>
          {p.falta ? <Texto tipo="nota" color="atencion" tabular>{cuentas[i]}</Texto> : null}
        </Tocable>
      ))}
    </View>
  )
}

/** Lo que se va a mandar, antes de mandarlo. */
function Revision({ v, faltan, irA, piden, alHallazgo, alCambio, alQuitarCambio, alResumen }: {
  v: Api.Visita; faltan: readonly { campo: string; texto: string }[]; irA: (c: string) => void; piden: ReturnType<typeof sugeridos>
  alHallazgo: () => void; alCambio: () => void; alQuitarCambio: (i: number) => void; alResumen: () => void
}) {
  const { corte } = useCorte(), resumen = typeof v.respuestas.resumen_cliente === 'string' ? v.respuestas.resumen_cliente : ''
  const antes = v.fotos.find((f) => f.tipo === 'antes'), despues = v.fotos.find((f) => f.tipo === 'despues' && (!antes?.campo || f.campo === antes.campo.replace('antes', 'despues'))) ?? v.fotos.find((f) => f.tipo === 'despues')
  return (
    <View style={{ gap: e[5] }}>
      <Seccion><Faltantes faltan={faltan} alIr={irA} /></Seccion>
      <Seccion titulo="Lo que leerá el cliente" accion={<Boton tono="texto" icono="editar" onPress={alResumen} style={{ minHeight: 40 }}>Cambiar</Boton>}>
        <Texto color={resumen ? 'tinta' : 'tinta2'} style={{ paddingVertical: e[1] }}>{resumen || 'Falta el resumen'}</Texto>
      </Seccion>
      <Seccion titulo="Hallazgos">
        {v.hallazgos.length || piden.length ? (
          <Lista>
            {v.hallazgos.map((h) => <FilaHallazgo key={h.id} hallazgo={h} />)}
            {piden.map((h) => <FilaHallazgo key={h.campo} hallazgo={{ ...h, id: h.campo, estado: 'abierto', fotos: [] }} />)}
          </Lista>
        ) : <Texto color="tinta2" style={{ paddingVertical: e[1] }}>Sin hallazgos</Texto>}
        <Boton tono="suave" icono="mas" onPress={alHallazgo} style={{ marginTop: e[2] }}>Anotar un hallazgo</Boton>
      </Seccion>
      <Seccion titulo="Cambios de equipo"><CambiosEquipo cambios={v.cambios} alQuitar={alQuitarCambio} alAgregar={alCambio} /></Seccion>
      {antes && despues ? <Seccion titulo="Antes y después" suelta><View style={{ maxWidth: corte === 'movil' ? undefined : 460 }}><AntesDespues antes={tituloFoto(antes)} despues={tituloFoto(despues)} /></View></Seccion> : null}
    </View>
  )
}

/** Dónde se quedó: al volver (o al recargar) sigue en el mismo paso. */
function usePasoGuardado(visitaId: string, total: number, inicial: () => number): [number, (n: number) => void] {
  const [paso, setPaso] = useState(inicial), clave = `electsun.paso.${visitaId}`
  useEffect(() => { void AsyncStorage.getItem(clave).then((x) => { if (x !== null) setPaso(Number(x)) }).catch(() => {}) }, [clave])
  const poner = (n: number) => { const m = Math.max(0, Math.min(total - 1, n)); setPaso(m); void AsyncStorage.setItem(clave, String(m)).catch(() => {}) }
  return [Math.min(paso, Math.max(0, total - 1)), poner]
}
