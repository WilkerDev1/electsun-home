import { useId, useState, type ComponentRef, type ReactNode, type Ref } from 'react'
import { Platform, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native'
import { e, letra, radio, useTema } from '@/tema/Tema'
import { BotonIcono, Fila, Icono, Texto, Tocable, transicion, useFlechas, type NombreIcono } from './base'

interface Comun { etiqueta: string; ayuda?: string; error?: string; opcional?: boolean }
function Marco({ etiqueta, ayuda, error, opcional, id, children }: Comun & { id: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Fila style={{ gap: 6 }}><Texto tipo="nota" nativeID={`${id}-e`}>{etiqueta}</Texto>{opcional ? <Texto tipo="minima" color="tinta2">opcional</Texto> : null}</Fila>
      {children}
      {error ? <Fila role="alert" nativeID={`${id}-a`} style={{ gap: 6 }}><Icono n="aviso" tamano={16} color="critico" /><Texto tipo="minima" color="critico" style={{ flex: 1 }}>{error}</Texto></Fila>
        : ayuda ? <Texto tipo="minima" color="tinta2" nativeID={`${id}-a`}>{ayuda}</Texto> : null}
    </View>
  )
}

/** Texto, número con unidad o clave. */
export function Entrada({ etiqueta, ayuda, error, opcional, unidad, clave, multiline, ...p }: Comun & TextInputProps & { unidad?: string; clave?: boolean; ref?: Ref<ComponentRef<typeof TextInput>> }) {
  const t = useTema(), id = useId(), [ver, setVer] = useState(false)
  return (
    <Marco {...{ etiqueta, ayuda, error, opcional, id }}>
      <Fila {...({ dataSet: { caja: '' } } as object)} style={{ minHeight: 52, borderRadius: radio.control, backgroundColor: t.hundido, paddingLeft: e[4], paddingRight: clave ? 4 : e[4], boxShadow: error ? `inset 0px 0px 0px 1.5px ${t.critico}` : undefined }}>
        <TextInput {...p} multiline={multiline} secureTextEntry={clave && !ver} aria-labelledby={`${id}-e`} {...({ 'aria-describedby': error || ayuda ? `${id}-a` : undefined, 'aria-invalid': !!error } as object)}
          style={[letra('texto'), { flex: 1, minWidth: 0, color: t.tinta, alignSelf: 'stretch', paddingVertical: multiline ? 13 : 0, minHeight: multiline ? 104 : 52, textAlignVertical: multiline ? 'top' : 'center' }, unidad ? { fontVariant: ['tabular-nums'] } : null, { borderRadius: 8 }]} />
        {unidad ? <Texto color="tinta2">{unidad}</Texto> : null}
        {clave ? <BotonIcono plano n={ver ? 'ojoNo' : 'ojo'} etiqueta={ver ? 'Ocultar la clave' : 'Ver la clave'} onPress={() => setVer(!ver)} /> : null}
      </Fila>
    </Marco>
  )
}

export interface Opcion<T extends string = string> { valor: T; etiqueta: string; icono?: NombreIcono; ayuda?: string }
/** Pocas opciones, todas a la vista: Sí/No, periodos, tipo de sistema. */
export function Segmentos<T extends string>({ opciones, valor, alCambiar, etiqueta, compacto, suelto }: { /** Directo sobre el cielo, sin tarjeta debajo. */ suelto?: boolean; opciones: readonly Opcion<T>[]; valor: T | null; alCambiar: (v: T) => void; etiqueta: string; compacto?: boolean }) {
  const t = useTema(), flechas = useFlechas(opciones.map((o) => o.valor), valor, alCambiar)
  return (
    <Fila role="radiogroup" aria-label={etiqueta} style={{ backgroundColor: suelto ? t.superficie : t.hundido, borderRadius: radio.control, padding: 3, alignSelf: compacto ? 'flex-start' : 'stretch', flexWrap: 'wrap' }}>
      {opciones.map((o, i) => {
        const si = o.valor === valor
        return (
          <Tocable key={o.valor} {...flechas(i)} role="radio" aria-checked={si} aria-label={o.etiqueta} onPress={() => alCambiar(o.valor)}
            style={[ENTERA, { flexGrow: compacto ? 0 : 1, flexBasis: compacto ? 'auto' : 0, minHeight: 44, paddingHorizontal: e[3], borderRadius: radio.control - 3, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, backgroundColor: !si ? 'transparent' : suelto ? t.superficieAlta : t.elegido }, si && { boxShadow: `0px 2px 8px ${t.sombra}` }]}>
            {o.icono ? <Icono n={o.icono} tamano={18} color={si ? 'tinta' : 'tinta2'} /> : null}
            <Texto tipo="nota" color={si ? 'tinta' : 'tinta2'} numberOfLines={1}>{o.etiqueta}</Texto>
          </Tocable>
        )
      })}
    </Fila>
  )
}
/** Ninguna opción queda más estrecha que su palabra. */
const ENTERA = (Platform.OS === 'web' ? { minWidth: 'max-content' } : {}) as ViewStyle
export const SI_NO = [{ valor: 'si', etiqueta: 'Sí' }, { valor: 'no', etiqueta: 'No' }] as const
export function CampoSegmentos<T extends string>({ opciones, valor, alCambiar, ...c }: Comun & { opciones: readonly Opcion<T>[]; valor: T | null; alCambiar: (v: T) => void }) {
  const id = useId()
  return <Marco {...c} id={id}><Segmentos etiqueta={c.etiqueta} {...{ opciones, valor, alCambiar }} /></Marco>
}

/** Lista de opciones con explicación. */
export function Opciones<T extends string>({ opciones, valor, alCambiar, etiqueta }: { opciones: readonly Opcion<T>[]; valor: T | null; alCambiar: (v: T) => void; etiqueta: string }) {
  const t = useTema(), flechas = useFlechas(opciones.map((o) => o.valor), valor, alCambiar)
  return (
    <View role="radiogroup" aria-label={etiqueta} style={{ gap: e[2] }}>
      {opciones.map((o, i) => {
        const si = o.valor === valor
        return (
          <Tocable key={o.valor} {...flechas(i)} role="radio" aria-checked={si} onPress={() => alCambiar(o.valor)} style={{ flexDirection: 'row', alignItems: 'center', gap: e[3], minHeight: 60, paddingHorizontal: e[4], paddingVertical: e[3], borderRadius: radio.control + 2, backgroundColor: si ? t.elegido : t.hundido, boxShadow: si ? `0px 2px 10px ${t.sombra}` : undefined }}>
            {o.icono ? <Icono n={o.icono} /> : null}
            <View style={{ flex: 1 }}><Texto tipo="textoFuerte">{o.etiqueta}</Texto>{o.ayuda ? <Texto tipo="nota" color="tinta2">{o.ayuda}</Texto> : null}</View>
            <View style={[{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: si ? t.accion : t.hundido }, transicion('background-color')]}>{si ? <Icono n="listo" tamano={14} color="sobreAccion" /> : null}</View>
          </Tocable>
        )
      })}
    </View>
  )
}

export function Contador({ valor, alCambiar, min = 1, max = 500, ...c }: Comun & { valor: number; alCambiar: (n: number) => void; min?: number; max?: number }) {
  const t = useTema(), id = useId()
  return (
    <Marco {...c} id={id}>
      <Fila style={{ alignSelf: 'flex-start', backgroundColor: t.hundido, borderRadius: radio.control, padding: 4 }}>
        <BotonIcono plano n="menos" etiqueta={`Quitar uno: ${c.etiqueta}`} disabled={valor <= min} onPress={() => alCambiar(valor - 1)} />
        <Texto tipo="cifraChica" tabular centro aria-live="polite" style={{ minWidth: 44 }}>{valor}</Texto>
        <BotonIcono plano n="mas" etiqueta={`Agregar uno: ${c.etiqueta}`} disabled={valor >= max} onPress={() => alCambiar(valor + 1)} />
      </Fila>
    </Marco>
  )
}

/** Dónde voy en un recorrido por pasos y qué falta. */
export function Pasos({ pasos, actual, alIr }: { pasos: readonly { titulo: string; listo: boolean; falta?: boolean }[]; actual: number; alIr?: (i: number) => void }) {
  const t = useTema()
  return (
    <View style={{ gap: e[2] }}>
      <Fila style={{ gap: 4 }} role="list" aria-label={`Paso ${actual + 1} de ${pasos.length}`}>
        {pasos.map((p, i) => (
          <Tocable key={p.titulo} aria-label={`${p.titulo}: ${i === actual ? 'aquí' : p.falta ? 'falta algo' : p.listo ? 'listo' : 'pendiente'}`} aria-current={i === actual ? 'step' : undefined} disabled={!alIr} onPress={() => alIr?.(i)} style={{ flex: i === actual ? 2.4 : 1, height: 44, justifyContent: 'center' }}>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: i === actual ? t.accion : p.falta ? t.atencion : p.listo ? t.tinta2 : t.linea }} />
            {p.falta && i !== actual ? <View style={{ position: 'absolute', top: 2, alignSelf: 'center' }}><Icono n="aviso" tamano={14} color="atencion" /></View> : null}
          </Tocable>
        ))}
      </Fila>
      <Fila style={{ justifyContent: 'space-between' }}><Texto tipo="subtitulo">{pasos[actual]?.titulo}</Texto><Texto tipo="nota" color="tinta2" tabular>{`${actual + 1} de ${pasos.length}`}</Texto></Fila>
    </View>
  )
}
