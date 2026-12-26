import { useEffect, useState, type PropsWithChildren, type ReactNode } from 'react'
import { Linking, Modal, Platform, Pressable, ScrollView, TextInput, View } from 'react-native'
import { Image } from 'expo-image'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Api } from '@electsun/contratos'
import { AUSENTE, hace, horaEn, mayuscula } from '@/formato'
import { codigoDe, opcionesSiNo, paraCampo, precaucionDe } from '@/pantallas/tecnico/logica'
import { fuente } from '@/datos/consultas'
import { useReloj } from '@/reloj/Reloj'
import { e, letra, radio, rem, sombra, TemaFijo, useTema } from '@/tema/Tema'
import { Etiqueta, type TonoEtiqueta } from './avisos'
import { Boton, BotonIcono, Fila, Icono, Separador, Superficie, Texto, Titulo, Tocable, useCorte, useFlechas, LETRA_GRANDE, type NombreIcono } from './base'
import { nombreVisita } from './piezas'

/** Busca mientras se escribe. Se limpia con un toque. */
export function Buscador({ valor, alCambiar, etiqueta }: { valor: string; alCambiar: (v: string) => void; etiqueta: string }) {
  const t = useTema()
  return (
    <Fila {...({ role: 'search', dataSet: { caja: '' } } as object)} style={{ gap: e[2], minHeight: 52, borderRadius: radio.control, backgroundColor: t.hundido, paddingLeft: e[4], paddingRight: 4 }}>
      <Icono n="buscar" color="tinta2" />
      <TextInput value={valor} onChangeText={alCambiar} aria-label={etiqueta} placeholder={etiqueta} placeholderTextColor={t.tinta2} inputMode="search" autoCorrect={false} autoCapitalize="none" style={[letra('texto'), { flex: 1, minWidth: 0, minHeight: 52, color: t.tinta, borderRadius: 8 }]} />
      {valor ? <BotonIcono plano n="cerrar" etiqueta="Limpiar" onPress={() => alCambiar('')} /> : null}
    </Fila>
  )
}
/** Un filtro a la vez, con cuántos hay en cada uno. */
export function Filtros<T extends string>({ opciones, valor, alCambiar, etiqueta }: { opciones: readonly { valor: T; etiqueta: string; cuantos?: number; icono?: NombreIcono }[]; valor: T; alCambiar: (v: T) => void; etiqueta: string }) {
  const t = useTema(), flechas = useFlechas(opciones.map((o) => o.valor), valor, alCambiar)
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} role="radiogroup" aria-label={etiqueta} contentContainerStyle={{ gap: 6, padding: 3 }} style={{ margin: -3 }}>
      {opciones.map((o, i) => {
        const si = o.valor === valor, c = si ? 'sobreAccion' : 'tinta'
        return <Tocable key={o.valor} {...flechas(i)} role="radio" aria-checked={si} aria-label={`${o.etiqueta}${o.cuantos === undefined ? '' : `, ${o.cuantos}`}`} onPress={() => alCambiar(o.valor)} style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: radio.pildora, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: si ? t.accion : t.hundido }}>{o.icono ? <Icono n={o.icono} tamano={16} color={c} /> : null}<Texto tipo="nota" color={c}>{o.etiqueta}</Texto>{o.cuantos === undefined ? null : <Texto tipo="nota" color={si ? 'sobreAccion' : 'tinta2'} tabular>{o.cuantos}</Texto>}</Tocable>
      })}
    </ScrollView>
  )
}

const TIPO: Record<Api.TipoSistema, string> = { hibrido: 'Híbrido', inyeccion: 'Inyección', aislado: 'Aislado' }
/** Cómo está un sistema en una palabra, para listas. Todo viene de la situación del servidor. */
export function estadoSistema(s: Api.SistemaResumen): { texto: string; tono: TonoEtiqueta; icono?: NombreIcono; orden: number } {
  if (s.averiado) return { texto: 'Averiado', tono: 'critico', orden: 0 }
  if (s.situacion.tono === 'urgente') return { texto: 'Urgente', tono: 'critico', orden: 1 }
  if (!s.monitoreo) return { texto: 'Sin conectar', tono: 'normal', orden: 4 }
  if (s.situacion.tono === 'sin_datos') return { texto: 'Sin datos', tono: 'atencion', icono: 'sinConexion', orden: 2 }
  if (s.situacion.tono === 'aviso' || s.alertasActivas) return { texto: s.situacion.calle === 'sin_luz' ? 'Sin luz' : s.alertasActivas > 1 ? `${s.alertasActivas} avisos` : 'Aviso', tono: 'atencion', orden: 3 }
  // Dormido de noche es lo normal: ni color ni cuenta entre los que necesitan atención.
  if (s.situacion.tono === 'descanso') return { texto: 'Descansa', tono: 'normal', icono: 'luna', orden: 5 }
  return { texto: 'Bien', tono: 'normal', icono: 'listo', orden: 5 }
}
/** Lo más grave primero; a igualdad, la salud más baja. */
export const porGravedad = (a: Api.SistemaResumen, b: Api.SistemaResumen) => estadoSistema(a).orden - estadoSistema(b).orden || (a.salud ?? 101) - (b.salud ?? 101)
export function FilaCliente({ sistema: s, alAbrir, href, estrecha }: { sistema: Api.SistemaResumen; alAbrir: () => void; /** A dónde lleva: en la web, un enlace de verdad. */ href?: string; /** En una columna angosta, aunque la ventana sea ancha. */ estrecha?: boolean }) {
  const x = estadoSistema(s), { corte, escala } = useCorte(), grande = escala >= LETRA_GRANDE, ancho = !estrecha && corte !== 'movil' && !grande, dice = s.averiado?.motivo ?? s.situacion.fraseCampo, rotulo = <Etiqueta tono={x.tono} icono={x.icono}>{x.texto}</Etiqueta>
  // El nombre del sitio y su sector: un mismo cliente puede tener varios.
  const titulo = s.nombre.includes(s.sector) ? s.nombre : `${s.nombre}, ${s.sector}`
  return (
    <Tocable role="link" href={href} onPress={alAbrir} aria-label={`${titulo}${s.cliente ? `, de ${s.cliente}` : ''}. ${x.texto}: ${dice}. Salud ${s.salud ?? 'sin calcular'}`} style={{ flexDirection: 'row', alignItems: 'center', gap: e[3], minHeight: 68, paddingVertical: e[2] }}>
      <View style={{ width: rem(40), alignItems: 'center' }}><Texto tipo="cifraChica" tabular color={s.salud === null ? 'tinta2' : 'tinta'}>{s.salud === null ? AUSENTE : Math.round(s.salud)}</Texto><Texto tipo="minima" color="tinta2">salud</Texto></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Fila style={{ gap: e[2], justifyContent: 'space-between', flexWrap: grande ? 'wrap' : 'nowrap' }}><Texto tipo="textoFuerte" numberOfLines={ancho ? 1 : 2} style={{ flexShrink: 1 }}>{titulo}</Texto>{ancho ? null : rotulo}</Fila>
        <Texto tipo="nota" color="tinta2" numberOfLines={grande ? 3 : ancho ? 1 : 2}>{[s.cliente, `${TIPO[s.tipo].toLowerCase()}${s.potenciaKwp ? ` de ${s.potenciaKwp}\u00a0kWp` : ''}`].filter(Boolean).join(', ')}</Texto>
        {ancho ? null : x.orden < 4 ? <Texto tipo="nota" numberOfLines={grande ? 4 : 2}>{dice}</Texto> : null}
      </View>
      {ancho ? <Texto tipo="nota" color="tinta2" numberOfLines={1} style={{ flex: 1 }}>{dice}</Texto> : null}
      {ancho ? <View style={{ minWidth: 116, alignItems: 'flex-end' }}>{rotulo}</View> : null}
    </Tocable>
  )
}

/** Bien o mal (o sí o no), grande: lo elegido va relleno y con su icono, para que se vea al sol. */
export function SiONo({ campo, valor, alCambiar, etiqueta }: { campo: Api.Campo; valor: 'si' | 'no' | null; alCambiar: (v: 'si' | 'no') => void; etiqueta: string }) {
  const t = useTema(), opciones = opcionesSiNo(campo), flechas = useFlechas(opciones.map((o) => o.valor), valor, alCambiar)
  return (
    <Fila role="radiogroup" aria-label={etiqueta} style={{ gap: e[2] }}>
      {opciones.map((o, i) => {
        const si = o.valor === valor, color = si ? 'sobreAccion' : 'tinta2'
        return (
          <Tocable key={o.valor} {...flechas(i)} role="radio" aria-checked={si} aria-label={o.etiqueta} onPress={() => alCambiar(o.valor)}
            style={{ flex: 1, minHeight: 52, borderRadius: radio.control, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: e[3], backgroundColor: si ? t.accion : t.hundido }}>
            <Icono n={o.bueno ? 'listo' : 'cerrar'} tamano={20} color={color} />
            <Texto tipo="textoFuerte" color={si ? 'sobreAccion' : 'tinta'}>{o.etiqueta}</Texto>
          </Tocable>
        )
      })}
    </Fila>
  )
}

/** Una falla del inversor como la necesita quien va a abrirlo: cuál es, con su código, y la precaución al lado. */
export function AlertaCampo({ alerta: a, ahora }: { alerta: Api.Alerta; ahora: number }) {
  const c = codigoDe(a.tecnico), cuidado = c ? precaucionDe(c.falla) : null, color = a.gravedad === 'critica' ? 'critico' : 'atencion'
  const titulo = paraCampo(a).titulo
  return (
    <View role="article" aria-label={`${titulo}${cuidado ? `. ${cuidado}` : ''}`} style={{ flexDirection: 'row', gap: e[3], paddingVertical: e[2] }}>
      <View style={{ paddingTop: 1 }}><Icono n={a.gravedad === 'critica' ? 'critica' : 'aviso'} color={color} /></View>
      <View style={{ flex: 1, gap: 4 }}>
        <Texto tipo="textoFuerte">{titulo}</Texto>
        {cuidado ? <Texto tipo="nota" color={color}>{cuidado}</Texto> : null}
        <Texto tipo="nota" color="tinta2">{[a.detalle, `Empezó ${hace(ahora - Date.parse(a.desde))}.`].filter(Boolean).join(' ')}</Texto>
      </View>
    </View>
  )
}

/** Llamar y llegar. Sin teléfono o sin mapa, el botón no está: no se ofrece lo que no se puede. */
export function Contacto({ contacto: c }: { contacto: NonNullable<Api.VisitaResumen['contacto']> }) {
  const donde = c.latitud !== null && c.longitud !== null ? `${c.latitud},${c.longitud}` : c.direccion
  return (
    <Fila style={{ gap: e[2], flexWrap: 'wrap' }}>
      {c.telefono ? <Boton tono="suave" icono="telefono" aria-label={`Llamar a ${c.nombre}`} onPress={() => void Linking.openURL(`tel:${c.telefono!.replace(/[^\d+]/g, '')}`)} style={{ flexGrow: 1 }}>Llamar</Boton> : null}
      {donde ? <Boton tono="suave" icono="mapa" aria-label={`Cómo llegar a ${c.direccion ?? c.nombre}`} onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(donde)}`)} style={{ flexGrow: 1 }}>Llegar</Boton> : null}
    </Fila>
  )
}
/** La visita que toca: a quién, por qué, cómo llegar y empezar. */
export function VisitaDelDia({ visita: v, alEmpezar, href, destacada }: { visita: Api.VisitaResumen; alEmpezar: () => void; href?: string; /** La siguiente: con todo a la vista. */ destacada?: boolean }) {
  const { lugar, ahora } = useReloj(), atrasada = v.estado === 'programada' && Date.parse(v.programada) < ahora(), hora = horaEn(v.programada, lugar.zonaHoraria), curso = v.estado === 'en_curso', validar = v.estado === 'pendiente_validacion', grande = useCorte().escala >= LETRA_GRANDE
  const reparacion = v.tipo === 'correctiva' && !curso && !validar ? <Etiqueta tono="critico">Reparación</Etiqueta> : null
  const rotulo = curso ? <Etiqueta tono="viva">{`${Math.round(v.avance * 100)}%`}</Etiqueta> : validar ? <Etiqueta icono="reloj">Por validar</Etiqueta>
    : atrasada ? null : reparacion
  // Atrasada va en su línea: al lado del nombre, dos etiquetas lo dejan en «Casa Los…».
  const retraso = atrasada ? <Fila style={{ gap: e[2], flexWrap: 'wrap', marginTop: e[2] }}><Etiqueta tono="atencion" icono="reloj">Atrasada</Etiqueta>{reparacion}</Fila> : null
  const cabeza = (
    <Fila style={{ gap: grande ? e[1] : e[3], flexDirection: grande ? 'column' : 'row', alignItems: grande ? 'stretch' : 'flex-start' }}>
      <View style={{ width: grande ? undefined : rem(80), paddingTop: 1 }}><Texto tipo="textoFuerte" tabular numberOfLines={1}>{hora}</Texto></View>
      <View style={{ flex: grande ? undefined : 1, minWidth: 0 }}><Fila style={{ gap: e[2], justifyContent: 'space-between', flexWrap: grande ? 'wrap' : 'nowrap' }}><Texto tipo="textoFuerte" numberOfLines={2} style={{ flexShrink: 1 }}>{v.sistema}</Texto>{rotulo}</Fila><Texto tipo="nota" color="tinta2">{[v.contacto?.nombre, v.contacto?.direccion ?? v.sector].filter(Boolean).join(', ')}</Texto><Texto tipo="nota" style={{ marginTop: 2 }}>{v.motivo ?? nombreVisita(v.tipo)}</Texto>{retraso}</View>
    </Fila>
  )
  if (!destacada) return <Tocable role="link" href={href} onPress={alEmpezar} style={{ minHeight: 64, paddingVertical: e[3] }}>{cabeza}</Tocable>
  return <Superficie style={{ gap: e[4] }}>{cabeza}{v.contacto ? <Contacto contacto={v.contacto} /> : null}<Boton ancho href={href} onPress={alEmpezar}>{curso ? 'Continuar' : validar ? 'Revisar' : 'Empezar'}</Boton></Superficie>
}

/** Lo que se toca con el pulgar, siempre abajo y a la vista. Va dentro de una pantalla sin barra de navegación. */
export function AccionesFijas({ children, aviso, arriba }: PropsWithChildren<{ aviso?: string | null; /** Una línea de estado encima de los botones. */ arriba?: ReactNode }>) {
  const t = useTema(), borde = useSafeAreaInsets(), alto = useCorte().bajo ? e[2] : e[3]
  return (
    <View style={{ paddingHorizontal: e[4], paddingTop: alto, paddingBottom: Math.max(borde.bottom, alto), gap: e[2], backgroundColor: t.superficieAlta, borderTopLeftRadius: radio.superficie, borderTopRightRadius: radio.superficie, ...sombra(t, 'flotante') }}>
      {arriba ? <View style={{ maxWidth: 720, width: '100%', alignSelf: 'center' }}>{arriba}</View> : null}
      {aviso ? <Texto tipo="nota" color="tinta2" centro>{aviso}</Texto> : null}
      <Fila style={{ gap: e[2], maxWidth: 720, width: '100%', alignSelf: 'center' }}>{children}</Fila>
    </View>
  )
}

/** Todo lo que dice el inversor, apretado y por secciones. Lo que se sale de rango sube y lleva icono; lo que no se leyó es «—». */
export function TablaLecturas({ secciones, soloAvisos }: { secciones: Api.Escaneo['secciones']; soloAvisos?: boolean }) {
  const t = useTema(), { corte } = useCorte(), ver = secciones.map((s) => ({ ...s, filas: soloAvisos ? s.filas.filter((f) => f.nivel !== 'normal') : s.filas })).filter((s) => s.filas.length)
  if (!ver.length) return <Fila style={{ gap: 8, minHeight: 44 }}><Icono n="listo" /><Texto>Nada fuera de lo normal</Texto></Fila>
  return (
    <View style={{ flexDirection: corte === 'movil' ? 'column' : 'row', flexWrap: corte === 'movil' ? 'nowrap' : 'wrap', columnGap: e[8], rowGap: e[5] }}>
      {ver.map((s) => (
        <View key={s.titulo} role="table" aria-label={s.titulo} style={{ flexBasis: corte === 'movil' ? undefined : 280, flexGrow: 1 }}>
          <Titulo nivel={3} tipo="nota" color="tinta2" style={{ paddingBottom: 4 }}>{s.titulo}</Titulo>
          {s.filas.map((f, i) => (
            <View key={f.clave}>
              {i ? <Separador /> : null}
              <Fila role="row" style={{ minHeight: 36, gap: e[2], paddingVertical: 3, marginHorizontal: -8, paddingHorizontal: 8, borderRadius: 8, backgroundColor: f.nivel === 'normal' ? undefined : t.hundido }}>
                {f.nivel === 'normal' ? null : <Icono n={f.nivel === 'critica' ? 'critica' : 'aviso'} tamano={16} color={f.nivel === 'critica' ? 'critico' : 'atencion'} />}
                <Texto role="rowheader" tipo="nota" color="tinta2" style={{ flex: 1 }}>{f.etiqueta}</Texto>
                <Texto role="cell" tipo="textoFuerte" tabular color={f.valor === null ? 'tinta2' : f.nivel === 'critica' ? 'critico' : f.nivel === 'aviso' ? 'atencion' : 'tinta'} aria-label={f.valor ?? 'sin lectura'}>{f.valor ?? AUSENTE}</Texto>
              </Fila>
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}

export interface FotoVista { id: string; url: string; rotulo: string; tipo?: Api.Foto['tipo'] }
const TIPO_FOTO: Record<Api.Foto['tipo'], string> = { antes: 'Antes', despues: 'Después', danio: 'Daño', otro: '' }
/** Miniaturas que se abren en grande. */
export function Fotos({ fotos, lado = 92 }: { fotos: readonly FotoVista[]; lado?: number }) {
  const [i, setI] = useState<number | null>(null)
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: e[2], padding: 3 }} style={{ margin: -3 }}>
        {fotos.map((f, k) => <Tocable key={f.id} aria-label={`Ver la foto: ${f.rotulo}`} onPress={() => setI(k)}><Image source={fuente.foto(f.url)} contentFit="cover" transition={200} style={{ width: lado, height: lado, borderRadius: radio.control }} /></Tocable>)}
      </ScrollView>
      <VisorFotos fotos={fotos} indice={i} alCambiar={setI} />
    </>
  )
}
/** A pantalla completa sobre oscuro. Flechas y Esc en teclado; el rótulo siempre dice qué se ve. */
export function VisorFotos({ fotos, indice: i, alCambiar }: { fotos: readonly FotoVista[]; indice: number | null; alCambiar: (i: number | null) => void }) {
  const borde = useSafeAreaInsets(), { ancho } = useCorte(), f = i === null ? undefined : fotos[i], n = fotos.length
  const ir = (d: number) => alCambiar(((i ?? 0) + d + n) % n)
  useEffect(() => {
    if (Platform.OS !== 'web' || i === null) return
    const k = (ev: KeyboardEvent) => { if (ev.key === 'ArrowRight') alCambiar((i + 1) % n); if (ev.key === 'ArrowLeft') alCambiar((i - 1 + n) % n) }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [i, n, alCambiar])
  return (
    <Modal visible={!!f} transparent animationType="fade" onRequestClose={() => alCambiar(null)} aria-label="Foto">
      <TemaFijo fase="noche" style={{ flex: 1, backgroundColor: 'rgba(3,7,18,0.96)', paddingTop: borde.top, paddingBottom: borde.bottom }}>
        <Fila style={{ padding: e[3], gap: e[3] }}><View style={{ flex: 1 }}><Texto tipo="textoFuerte">{f?.rotulo}</Texto><Texto tipo="nota" color="tinta2">{[f?.tipo ? TIPO_FOTO[f.tipo] : '', n > 1 ? `${(i ?? 0) + 1} de ${n}` : ''].filter(Boolean).join(', ')}</Texto></View><BotonIcono plano n="cerrar" etiqueta="Cerrar" onPress={() => alCambiar(null)} /></Fila>
        <Pressable {...({ tabIndex: -1 } as object)} aria-label="Siguiente" onPress={(ev) => { if (n > 1) ir(ev.nativeEvent.locationX < ancho * 0.35 ? -1 : 1) }} style={{ flex: 1 }}>{f ? <Image source={fuente.foto(f.url)} contentFit="contain" alt={f.rotulo} style={{ flex: 1 }} /> : null}</Pressable>
        {n > 1 ? <Fila style={{ justifyContent: 'center', gap: e[8], padding: e[3] }}><BotonIcono n="izquierda" etiqueta="Foto anterior" onPress={() => ir(-1)} /><BotonIcono n="derecha" etiqueta="Foto siguiente" onPress={() => ir(1)} /></Fila> : null}
      </TemaFijo>
    </Modal>
  )
}
/** Antes y después, lado a lado: lo que de verdad enseña el informe. */
export function AntesDespues({ antes, despues }: { antes: FotoVista; despues: FotoVista }) {
  const [i, setI] = useState<number | null>(null), par = [antes, despues]
  return (
    <>
      <Fila style={{ gap: 4 }}>{par.map((f, k) => <Tocable key={f.id} aria-label={`${k ? 'Después' : 'Antes'}: ${f.rotulo}. Ver en grande`} onPress={() => setI(k)} style={{ flex: 1, gap: 6 }}><Image source={fuente.foto(f.url)} contentFit="cover" transition={200} style={{ width: '100%', aspectRatio: 1, borderTopLeftRadius: k ? 6 : radio.control, borderBottomLeftRadius: k ? 6 : radio.control, borderTopRightRadius: k ? radio.control : 6, borderBottomRightRadius: k ? radio.control : 6 }} /><Texto tipo="nota" color="tinta2">{k ? 'Después' : 'Antes'}</Texto></Tocable>)}</Fila>
      <VisorFotos fotos={par} indice={i} alCambiar={setI} />
    </>
  )
}
export const tituloFoto = (f: Api.Foto): FotoVista => ({ id: f.id, url: f.url, rotulo: mayuscula(f.rotulo), tipo: f.tipo })
