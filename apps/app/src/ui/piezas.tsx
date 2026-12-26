import { useEffect, type ReactNode } from 'react'
import { ScrollView, View } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import type { Api } from '@electsun/contratos'
import type { ColorTema } from '@electsun/tokens'
import { AUSENTE, BATERIA, fechaCorta, fechaLarga, hace, mayuscula, porciento } from '@/formato'
import { EscenaMini } from '@/escena/EscenaFija'
import { EDIFICIOS } from '@/escena/catalogo'
import { useReloj } from '@/reloj/Reloj'
import { diaLocal } from '@/reloj/sol'
import { e, mov, radio, useOscuro, useTema } from '@/tema/Tema'
import { Boton, Cifra, Fila, Icono, Separador, Superficie, Texto, Titulo, Tocable, useFlechas, type NombreIcono } from './base'

/** Fecha local del sistema a partir de un instante de la API. */
export const useDia = () => { const { lugar } = useReloj(); return (iso: string) => diaLocal(Date.parse(iso), lugar.zonaHoraria) }

/** Renglón que lleva a otra parte. Con `href` basta; `alPulsar` es para lo que se abre aquí mismo. */
export function FilaEnlace({ icono, titulo, detalle, color = 'tinta2', valor, nota, alPulsar, href }: { icono: NombreIcono; titulo: string; detalle?: string; color?: ColorTema; valor?: ReactNode; /** Debajo del detalle: lo que a un lado dejaría al nombre sin sitio. */ nota?: ReactNode; alPulsar?: () => void; href?: string }) {
  const abre = !!(alPulsar || href)
  const dentro = (
    <>
      <Icono n={icono} color={color === 'tinta2' ? 'tinta' : color} />
      <View style={{ flex: 1, minWidth: 0 }}><Texto tipo="textoFuerte">{titulo}</Texto>{detalle ? <Texto tipo="nota" color="tinta2" numberOfLines={3}>{detalle}</Texto> : null}{nota}</View>
      {valor}
      {abre ? <Icono n="derecha" tamano={16} color="tinta2" /> : null}
    </>
  )
  const estilo = { flexDirection: 'row', alignItems: 'center', gap: e[3], minHeight: 56, paddingVertical: e[2] } as const
  return abre ? <Tocable href={href} onPress={alPulsar} style={estilo}>{dentro}</Tocable> : <View style={estilo}>{dentro}</View>
}
/** Renglones separados por una línea fina. */
export function Lista({ children }: { children: ReactNode }) {
  const hijos = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean)
  return <View>{hijos.map((h, i) => <View key={i}>{i ? <Separador /> : null}{h}</View>)}</View>
}

/** Nivel de una sola magnitud de 0 a 100. */
export function Barra({ valor, color, alto = 8, etiqueta }: { valor: number | null; color: ColorTema; alto?: number; etiqueta: string }) {
  const t = useTema(), quieto = useReducedMotion(), k = useSharedValue(valor ?? 0)
  useEffect(() => { k.value = withTiming(valor ?? 0, { duration: quieto ? 0 : mov.media }) }, [valor, quieto, k])
  const est = useAnimatedStyle(() => ({ width: `${Math.min(100, Math.max(0, k.value))}%` as const }))
  return (
    <View role="meter" aria-label={etiqueta} aria-valuemin={0} aria-valuemax={100} aria-valuenow={valor ?? undefined} aria-valuetext={valor === null ? 'Sin lectura' : `${Math.round(valor)}%`} style={{ height: alto, borderRadius: alto / 2, backgroundColor: t.hundido, overflow: 'hidden' }}>
      {valor === null ? null : <Animated.View style={[{ height: alto, borderRadius: alto / 2, backgroundColor: t[color] }, est]} />}
    </View>
  )
}

/** Batería: cuánta carga queda y qué está haciendo. */
export function MedidorBateria({ carga, estado, baja = false, detalle, vieja }: { carga: number | null; estado: Api.Situacion['bateria']; /** Hay una alerta activa con asunto `bateria_baja`. */ baja?: boolean; detalle?: string | null; vieja?: boolean }) {
  const haz = BATERIA[estado]
  return (
    <View style={{ gap: e[3] }}>
      <Fila style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <Cifra c={porciento(carga)} tipo="cifraGrande" vieja={vieja} />
        <Fila style={{ gap: 6, paddingBottom: 6 }}>{baja ? <Icono n="aviso" tamano={18} color="atencion" /> : null}<Texto tipo="nota" color="tinta2">{baja ? `Queda poca, ${vieja ? haz.antes : haz.ahora}` : mayuscula(vieja ? haz.antes : haz.ahora)}</Texto></Fila>
      </Fila>
      <Barra valor={carga} color={baja ? 'atencion' : 'bateria'} alto={14} etiqueta="Carga de la batería" />
      {detalle ? <Texto tipo="nota" color="tinta2">{detalle}</Texto> : null}
    </View>
  )
}

const SALUD: Record<Api.Salud['estado'], { texto: string; color: ColorTema; icono: NombreIcono }> = {
  bien: { texto: 'Bien', color: 'bien', icono: 'escudo' }, atencion: { texto: 'Atención', color: 'atencion', icono: 'aviso' }, revisar: { texto: 'Hay que revisar', color: 'atencion', icono: 'llave' },
  averiado: { texto: 'Avería', color: 'critico', icono: 'critica' }, desconocida: { texto: 'Sin calcular', color: 'tinta2', icono: 'info' },
}
export const saludDe = (s: Api.Salud['estado']) => SALUD[s]
const colorPuntaje = (p: number | null): ColorTema => (p === null ? 'tinta2' : p >= 80 ? 'bien' : 'atencion')
/** Índice de salud con lo que lo compone, dicho en palabras. */
export function TarjetaSalud({ salud, resumida }: { salud: Api.Salud; resumida?: boolean }) {
  const m = SALUD[salud.estado]
  return (
    <View style={{ gap: e[4] }}>
      <Fila style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}><Fila style={{ gap: 7 }}><Icono n={m.icono} tamano={20} color={m.color} /><Titulo nivel={3}>{m.texto}</Titulo></Fila><Texto tipo="nota" color="tinta2">{salud.resumen}</Texto></View>
        <Cifra c={{ valor: salud.puntaje === null ? AUSENTE : String(Math.round(salud.puntaje)), unidad: '' }} tipo="cifraGrande" />
      </Fila>
      {resumida ? null : salud.componentes.map((c) => (
        <View key={c.clave} style={{ gap: 6 }}>
          <Fila style={{ justifyContent: 'space-between' }}><Texto tipo="nota">{c.etiqueta}</Texto><Texto tipo="nota" tabular color={c.puntaje === null ? 'tinta2' : 'tinta'}>{c.puntaje === null ? AUSENTE : Math.round(c.puntaje)}</Texto></Fila>
          <Barra valor={c.puntaje} color={colorPuntaje(c.puntaje)} alto={6} etiqueta={c.etiqueta} />
          <Texto tipo="minima" color="tinta2">{c.explicacion}</Texto>
        </View>
      ))}
    </View>
  )
}

const GRAVEDAD: Record<Api.Alerta['gravedad'], { icono: NombreIcono; color: ColorTema; nombre: string }> = {
  info: { icono: 'info', color: 'tinta', nombre: 'Para que lo sepas' }, aviso: { icono: 'aviso', color: 'atencion', nombre: 'Aviso' }, critica: { icono: 'critica', color: 'critico', nombre: 'Urgente' },
}
/** Qué pasa, desde cuándo y si hay que hacer algo. */
export function AlertaFicha({ alerta: a, ahora, alPedir, pedirEn, tecnico }: { alerta: Api.Alerta; ahora: number; alPedir?: () => void; /** Lo mismo que `alPedir`, como enlace. */ pedirEn?: string; tecnico?: boolean }) {
  const g = GRAVEDAD[a.gravedad], fin = a.hasta ? Date.parse(a.hasta) : null, edad = ahora - Date.parse(a.desde)
  // Un aviso informativo de hace días (un contrato, una garantía) ya dice su fecha en el detalle.
  const cuando = fin ? `Resuelto ${hace(ahora - fin)}` : a.gravedad === 'info' && edad > 86_400_000 ? null : mayuscula(hace(edad))
  return (
    <View role="article" aria-label={`${g.nombre}: ${a.titulo}`} style={{ flexDirection: 'row', gap: e[3], paddingVertical: e[2] }}>
      <View style={{ paddingTop: 1 }}><Icono n={fin ? 'listo' : g.icono} color={fin ? 'tinta2' : g.color} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Texto tipo="textoFuerte" color={fin ? 'tinta2' : 'tinta'}>{a.titulo}</Texto>
        {/* «Escríbenos» le habla al cliente: a quien revisa no se le pide que escriba. */}
        {tecnico && a.accion === 'contactar' ? null : <Texto tipo="nota" color="tinta2">{a.detalle}</Texto>}
        {cuando ? <Texto tipo="minima" color="tinta2">{cuando}</Texto> : null}
        {tecnico && a.tecnico ? <Texto tipo="minima" color="tinta2">{a.tecnico}</Texto> : null}
        {!fin && a.accion === 'contactar' && (alPedir || pedirEn) ? <Boton tono="suave" icono="whatsapp" href={pedirEn} onPress={alPedir} style={{ alignSelf: 'flex-start', marginTop: e[2] }}>Escribir a Electsun</Boton> : null}
      </View>
    </View>
  )
}

const TIPO_EQUIPO: Record<Api.EquipoInstalado['tipo'], { nombre: string; icono: NombreIcono }> = {
  panel: { nombre: 'Paneles', icono: 'panel' }, inversor: { nombre: 'Inversor', icono: 'inversor' }, bateria: { nombre: 'Batería', icono: 'bateria' }, monitoreo: { nombre: 'Monitoreo', icono: 'monitoreo' }, otro: { nombre: 'Equipo', icono: 'caja' },
}
const GARANTIA: Record<Api.EquipoInstalado['garantias'][number]['estado'], { texto: string; color: ColorTema }> = { vigente: { texto: 'Vigente', color: 'bien' }, por_vencer: { texto: 'Por vencer', color: 'atencion' }, vencida: { texto: 'Vencida', color: 'atencion' } }
export function FilaEquipo({ equipo: q, alPulsar, href }: { equipo: Api.EquipoInstalado; alPulsar?: () => void; href?: string }) {
  const m = TIPO_EQUIPO[q.tipo], peor = q.garantias.find((g) => g.estado === 'vencida') ?? q.garantias.find((g) => g.estado === 'por_vencer')
  return <FilaEnlace icono={m.icono} titulo={q.cantidad > 1 ? `${q.cantidad} ${m.nombre.toLowerCase()}` : m.nombre} detalle={`${q.marca} ${q.modelo}`} alPulsar={alPulsar} href={href} nota={peor ? <Fila style={{ gap: 5 }}><Icono n="aviso" tamano={16} color={GARANTIA[peor.estado].color} /><Texto tipo="minima" color={GARANTIA[peor.estado].color}>{peor.estado === 'vencida' ? 'Garantía vencida' : 'Garantía por vencer'}</Texto></Fila> : undefined} />
}
export const Dato = ({ etiqueta, valor }: { etiqueta: string; valor: string | null }) => (
  <Fila style={{ justifyContent: 'space-between', gap: e[4], paddingVertical: e[2] }}><Texto tipo="nota" color="tinta2">{etiqueta}</Texto><Texto tipo="nota" color={valor === null ? 'tinta2' : 'tinta'} style={{ flexShrink: 1, textAlign: 'right' }}>{valor ?? AUSENTE}</Texto></Fila>
)
export function FichaEquipo({ equipo: q }: { equipo: Api.EquipoInstalado }) {
  const m = TIPO_EQUIPO[q.tipo]
  return (
    <View style={{ gap: e[4] }}>
      <Fila style={{ gap: e[3] }}><Icono n={m.icono} tamano={30} /><View style={{ flex: 1 }}><Titulo nivel={3}>{`${q.marca} ${q.modelo}`}</Titulo><Texto tipo="nota" color="tinta2">{q.cantidad > 1 ? `${q.cantidad} unidades` : m.nombre}</Texto></View></Fila>
      <Lista>{q.ficha.map((f) => <Dato key={f.etiqueta} {...f} />)}<Dato etiqueta="Instalado" valor={q.instalado ? fechaCorta(q.instalado) : null} /><Dato etiqueta="Serie" valor={q.serie} /></Lista>
      {q.garantias.length ? null : <Texto tipo="nota" color="tinta2">Sin garantía registrada</Texto>}
      {q.garantias.map((g) => (
        <View key={g.concepto} style={{ gap: 2 }}>
          <Fila style={{ justifyContent: 'space-between' }}><Texto tipo="textoFuerte">{`Garantía de ${g.concepto.toLowerCase()}`}</Texto><Texto tipo="nota" color={GARANTIA[g.estado].color}>{GARANTIA[g.estado].texto}</Texto></Fila>
          <Texto tipo="nota" color="tinta2">{`${g.estado === 'vencida' ? 'Venció' : 'Hasta'} el ${fechaCorta(g.vence)}${g.condiciones ? `. ${g.condiciones}.` : ''}`}</Texto>
        </View>
      ))}
    </View>
  )
}

const VISITA: Record<Api.VisitaResumen['tipo'], string> = { puesta_en_marcha: 'Puesta en marcha', preventiva: 'Mantenimiento', correctiva: 'Reparación' }
const ESTADO_VISITA: Record<Api.VisitaResumen['estado'], string> = { programada: 'Programada', en_curso: 'En curso', pendiente_validacion: 'Por validar', cerrada: 'Hecha', cancelada: 'Cancelada' }
export const nombreVisita = (t: Api.VisitaResumen['tipo']) => VISITA[t]
/** Lo que viene arriba, lo hecho debajo. */
export function LineaVisitas({ visitas, hoy, alAbrir, href, todas }: { visitas: readonly Api.VisitaResumen[]; hoy: string; alAbrir?: (id: string) => void; /** A dónde lleva cada visita. */ href?: (id: string) => string; /** El equipo abre cualquiera, no solo las hechas. */ todas?: boolean }) {
  const t = useTema(), dia = useDia()
  return (
    <View role="list">
      {visitas.map((v, i) => {
        const hecha = v.estado === 'cerrada', abre = !!(alAbrir || href) && (hecha || !!todas)
        return (
          <Tocable key={v.id} role={abre ? 'link' : 'listitem'} inerte={!abre} href={abre ? href?.(v.id) : undefined} onPress={alAbrir ? () => alAbrir(v.id) : undefined} style={{ flexDirection: 'row', gap: e[4], opacity: 1 }}>
            <View style={{ width: 14, alignItems: 'center' }}>
              <View style={{ width: 2, height: 9, backgroundColor: i ? t.linea : 'transparent' }} />
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: hecha ? t.tinta2 : t.luz }} />
              <View style={{ width: 2, flex: 1, backgroundColor: i < visitas.length - 1 ? t.linea : 'transparent' }} />
            </View>
            <View style={{ flex: 1, paddingBottom: e[5], gap: 2 }}>
              <Fila style={{ justifyContent: 'space-between', gap: e[2] }}><Texto tipo="textoFuerte">{VISITA[v.tipo]}</Texto><Texto tipo="minima" color="tinta2">{ESTADO_VISITA[v.estado]}</Texto></Fila>
              <Texto tipo="nota" color="tinta2">{mayuscula(fechaLarga(dia(v.cerrada ?? v.programada), hoy))}</Texto>
              {v.resumen ?? v.motivo ? <Texto tipo="nota">{v.resumen ?? v.motivo}</Texto> : null}
            </View>
          </Tocable>
        )
      })}
    </View>
  )
}

/** Un informe publicado. */
export function TarjetaInforme({ visita: v, hoy, alAbrir, href }: { visita: Api.VisitaResumen; hoy: string; alAbrir?: () => void; href?: string }) {
  const dia = useDia()
  return (
    <Superficie style={{ gap: e[3] }}>
      <Fila style={{ gap: e[3], alignItems: 'flex-start' }}>
        <Icono n="documento" tamano={26} />
        <View style={{ flex: 1 }}><Titulo nivel={3}>{VISITA[v.tipo]}</Titulo><Texto tipo="nota" color="tinta2">{mayuscula(fechaLarga(dia(v.cerrada ?? v.programada), hoy))}</Texto></View>
        {v.salud !== null ? <View style={{ alignItems: 'flex-end' }}><Cifra c={{ valor: String(v.salud), unidad: '' }} /><Texto tipo="minima" color="tinta2">salud</Texto></View> : null}
      </Fila>
      {v.resumen ? <Texto>{v.resumen}</Texto> : null}
      {alAbrir || href ? <Boton tono="suave" href={href} onPress={alAbrir} style={{ alignSelf: 'flex-start' }}>Ver el informe</Boton> : null}
    </Superficie>
  )
}

/** Qué edificio representa al cliente. */
export function SelectorEdificio({ valor, alCambiar, todos }: { valor: Api.Escena; alCambiar: (v: Api.Escena) => void; /** También los que aún enseñan la casa. */ todos?: boolean }) {
  const t = useTema(), noche = useOscuro(), claves = (Object.keys(EDIFICIOS) as Api.Escena[]).filter((k) => todos || EDIFICIOS[k].listo), flechas = useFlechas(claves, valor, alCambiar)
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} role="radiogroup" aria-label="Edificio" contentContainerStyle={{ gap: e[2], padding: 3 }}>
      {claves.map((k, i) => (
        <Tocable key={k} {...flechas(i)} role="radio" aria-checked={k === valor} aria-label={EDIFICIOS[k].nombre} onPress={() => alCambiar(k)} style={{ width: 132, borderRadius: radio.superficie - 4, backgroundColor: k === valor ? t.elegido : t.hundido, boxShadow: k === valor ? `0px 2px 10px ${t.sombra}` : undefined, padding: e[2], alignItems: 'center', gap: 2 }}>
          <EscenaMini escena={k} ancho={116} noche={noche} />
          <Fila style={{ gap: 6, minHeight: 24 }}>{k === valor ? <View style={{ width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: t.accion }}><Icono n="listo" tamano={12} color="sobreAccion" /></View> : null}<Texto tipo="nota" color={k === valor ? 'tinta' : 'tinta2'}>{EDIFICIOS[k].nombre}</Texto></Fila>
        </Tocable>
      ))}
    </ScrollView>
  )
}
