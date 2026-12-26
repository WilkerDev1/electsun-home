import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Platform, TextInput, View } from 'react-native'
import { Image } from 'expo-image'
import type { Api } from '@electsun/contratos'
import { error as errorDe, esMala, visible, type Hueco, type Respuestas } from '@electsun/contratos/visita'
import type { EstadoCola } from '@/datos/cola'
import { fuente } from '@/datos/consultas'
import { delInversor } from '@/datos/lectura'
import { AUSENTE, horaEn } from '@/formato'
import { useReloj } from '@/reloj/Reloj'
import { e, letra, radio, rem, useTema } from '@/tema/Tema'
import { Etiqueta, type TonoEtiqueta } from './avisos'
import { Boton, BotonIcono, Fila, Icono, Texto, Titulo, Tocable, useFlechas } from './base'
import { Entrada, Opciones } from './campos'
import { Hoja } from './hoja'
import { SiONo, VisorFotos } from './tecnico'

const noMedido = (v: Api.Respuesta | undefined): v is { noMedido: string } => typeof v === 'object' && v !== null
export const tipoFoto = (campo: string): Api.Foto['tipo'] => (campo.startsWith('antes') ? 'antes' : campo.startsWith('despues') ? 'despues' : campo.startsWith('foto') ? 'otro' : 'danio')
export { delInversor }
/** «13.2» o «13,2» → 13.2. Vacío → nulo. Lo que no es número → indefinido. */
export const aNumero = (x: string): number | null | undefined => { const s = x.trim().replace(',', '.'); return s === '' ? null : /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : undefined }

/** Mientras se escribe, recargar, cerrar o pasar a otra app guarda lo que haya en el campo. */
function useAlIrse(activo: boolean, guarda: () => void) {
  useEffect(() => {
    if (!activo || Platform.OS !== 'web') return
    const si = () => { if (document.visibilityState === 'hidden') guarda() }
    addEventListener('pagehide', guarda)
    document.addEventListener('visibilitychange', si)
    return () => { removeEventListener('pagehide', guarda); document.removeEventListener('visibilitychange', si) }
  })
}
/** Un número que se escribe con guantes y al sol: grande, teclado decimal y se guarda al salir o al parar de escribir. */
function Numero({ valor, unidad, etiqueta, alCambiar, mal, chico }: { valor: number | null; unidad?: string; etiqueta: string; alCambiar: (n: number | null) => void; mal?: boolean; chico?: boolean }) {
  const t = useTema(), [x, setX] = useState(valor === null ? '' : String(valor)), [dentro, setDentro] = useState(false)
  useEffect(() => { if (!dentro) setX(valor === null ? '' : String(valor)) }, [valor, dentro])
  const n = aNumero(x), guarda = () => { if (n !== undefined && n !== valor) alCambiar(n) }
  useEffect(() => { if (!dentro) return; const r = setTimeout(guarda, 600); return () => clearTimeout(r) })
  useAlIrse(dentro, guarda)
  return (
    <Fila {...({ dataSet: { caja: '' } } as object)} style={{ minHeight: chico ? 48 : 56, borderRadius: radio.control, backgroundColor: t.hundido, paddingHorizontal: chico ? 10 : e[4], boxShadow: mal || n === undefined ? `inset 0px 0px 0px 1.5px ${t.atencion}` : undefined }}>
      <TextInput value={x} onChangeText={setX} onFocus={() => setDentro(true)} onBlur={() => { guarda(); setDentro(false) }} inputMode="decimal" aria-label={`${etiqueta}${unidad ? ` en ${unidad}` : ''}`} selectTextOnFocus style={[letra(chico ? 'cifraChica' : 'cifra'), { flex: 1, minWidth: 0, alignSelf: 'stretch', color: t.tinta, fontVariant: ['tabular-nums'], borderRadius: 8 }]} />
      {unidad ? <Texto tipo="nota" color="tinta2">{unidad}</Texto> : null}
    </Fila>
  )
}

/** Fotos de un campo: tomar, ver, repetir y quitar. `minimo` dice cuántas faltan. */
export function FotosCampo({ fotos, minimo = 1, etiqueta, alTomar, alQuitar }: { fotos: readonly Api.Foto[]; minimo?: number; etiqueta: string; /** Falso si se canceló: entonces, al repetir, la de antes se queda. */ alTomar: () => void | Promise<boolean>; alQuitar: (id: string) => void }) {
  const t = useTema(), [i, setI] = useState<number | null>(null), faltan = Math.max(0, minimo - fotos.length)
  if (!fotos.length) return <Tocable onPress={alTomar} aria-label={`Tomar foto: ${etiqueta}`} style={{ minHeight: 96, borderRadius: radio.control, backgroundColor: t.hundido, alignItems: 'center', justifyContent: 'center', gap: 6 }}><Icono n="camara" tamano={28} /><Texto tipo="textoFuerte">Tomar foto</Texto></Tocable>
  return (
    <>
      <Fila style={{ gap: e[2], flexWrap: 'wrap', alignItems: 'flex-start' }}>
        {fotos.map((f, k) => (
          <View key={f.id} style={{ width: 148 }}>
            <Tocable aria-label={`Ver la foto: ${etiqueta}`} onPress={() => setI(k)}><Image source={fuente.foto(f.url)} contentFit="cover" style={{ width: 148, height: 112, borderRadius: radio.control }} /></Tocable>
            <Fila style={{ justifyContent: 'space-between' }}><Tocable aria-label={`Repetir la foto: ${etiqueta}`} onPress={() => void (async () => { if ((await alTomar()) !== false) alQuitar(f.id) })()} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5, paddingRight: 8 }}><Icono n="repetir" tamano={18} /><Texto tipo="nota">Repetir</Texto></Tocable><BotonIcono plano n="basura" etiqueta={`Quitar la foto: ${etiqueta}`} onPress={() => alQuitar(f.id)} /></Fila>
          </View>
        ))}
        <Tocable onPress={alTomar} aria-label={`Otra foto: ${etiqueta}`} style={{ width: 72, height: 112, borderRadius: radio.control, backgroundColor: t.hundido, alignItems: 'center', justifyContent: 'center', gap: 4 }}><Icono n="mas" /><Texto tipo="minima">{faltan ? `Faltan ${faltan}` : 'Otra'}</Texto></Tocable>
      </Fila>
      <VisorFotos fotos={fotos} indice={i} alCambiar={setI} />
    </>
  )
}

export interface AlCampo { responder: (clave: string, v: Api.Respuesta) => void; fotografiar: (clave: string, rotulo: string, tipo: Api.Foto['tipo']) => void | Promise<boolean>; quitarFoto: (id: string) => void }
/**
 * Un campo de la plantilla, sea cual sea su tipo. La plantilla manda: si mañana trae otros campos, esta pieza no cambia.
 * Cuando la respuesta es mala, lo que exige (foto, nota) aparece ahí mismo.
 */
export function CampoVisita({ hueco: h, respuestas: r, fotos, lectura, falta, ...al }: { hueco: Hueco; respuestas: Respuestas; fotos: readonly Api.Foto[]; lectura?: Api.Lectura | null; /** Se intentó enviar y esto falta. */ falta?: boolean } & AlCampo) {
  const { campo: c, clave } = h, v = r[clave], mala = esMala(c, v), suyas = fotos.filter((f) => f.campo === clave), poner = (x: Api.Respuesta) => al.responder(clave, x)
  const nombre = c.repetirPor ? h.etiqueta.replace(' · ', ', ') : c.etiqueta, exige = (q: 'foto' | 'hallazgo' | 'nota') => mala && c.siFalla.includes(q)
  return (
    <View nativeID={`campo-${clave}`} style={{ gap: 7 }}>
      <Fila style={{ gap: 7 }}>
        <Texto tipo="textoFuerte" style={{ flexShrink: 1 }}>{nombre}</Texto>
        {c.obligatorio ? null : <Texto tipo="minima" color="tinta2">opcional</Texto>}
        {falta ? <Fila style={{ gap: 4, marginLeft: 'auto' }}><Icono n="aviso" tamano={15} color="atencion" /><Texto tipo="minima" color="atencion">falta</Texto></Fila> : null}
      </Fila>
      {c.ayuda ? <Texto tipo="nota" color="tinta2">{c.ayuda}</Texto> : null}
      {c.tipo === 'si_no' ? <SiONo campo={c} etiqueta={nombre} valor={v === true || v === 'si' ? 'si' : v === false || v === 'no' ? 'no' : null} alCambiar={(x) => poner(x === 'si')} />
        : c.tipo === 'opcion' ? <Pastillas etiqueta={nombre} opciones={c.opciones ?? []} valor={typeof v === 'string' ? v : null} alCambiar={poner} />
        : c.tipo === 'texto' ? <Parrafo etiqueta={nombre} valor={typeof v === 'string' ? v : ''} alCambiar={(x) => poner(x || null)} />
        : c.tipo === 'foto' ? <FotosCampo fotos={suyas} minimo={c.minimo ?? 1} etiqueta={nombre} alTomar={() => al.fotografiar(clave, nombre, tipoFoto(c.id))} alQuitar={al.quitarFoto} />
        : <Medida campo={c} nombre={nombre} valor={v} lectura={lectura ?? null} mala={mala} alCambiar={poner} />}
      {exige('foto') || exige('hallazgo') ? <View style={{ gap: 6 }}><Exige>{exige('hallazgo') ? 'Queda anotado como hallazgo. Toma una foto.' : 'Toma una foto de cómo está.'}</Exige><FotosCampo fotos={suyas} etiqueta={nombre} alTomar={() => al.fotografiar(clave, nombre, 'danio')} alQuitar={al.quitarFoto} /></View> : null}
      {exige('nota') ? <View style={{ gap: 6 }}><Exige>Cuenta qué pasó.</Exige><Parrafo etiqueta={`${nombre}: qué pasó`} valor={typeof r[`${clave}:nota`] === 'string' ? (r[`${clave}:nota`] as string) : ''} alCambiar={(x) => al.responder(`${clave}:nota`, x || null)} /></View> : null}
    </View>
  )
}
const Exige = ({ children }: { children: string }) => <Fila style={{ gap: 6, paddingTop: 2 }}><Icono n="aviso" tamano={17} color="atencion" /><Texto tipo="nota" style={{ flex: 1 }}>{children}</Texto></Fila>

function Pastillas({ opciones, valor, alCambiar, etiqueta }: { opciones: readonly { valor: string; etiqueta: string }[]; valor: string | null; alCambiar: (v: string) => void; etiqueta: string }) {
  const t = useTema(), flechas = useFlechas(opciones.map((o) => o.valor), valor, alCambiar)
  return (
    <Fila role="radiogroup" aria-label={etiqueta} style={{ flexWrap: 'wrap', gap: 6 }}>
      {opciones.map((o, i) => { const si = o.valor === valor; return <Tocable key={o.valor} {...flechas(i)} role="radio" aria-checked={si} onPress={() => alCambiar(o.valor)} style={{ minHeight: 48, paddingHorizontal: e[4], justifyContent: 'center', borderRadius: radio.control, backgroundColor: si ? t.accion : t.hundido }}><Texto tipo="nota" color={si ? 'sobreAccion' : 'tinta'}>{o.etiqueta}</Texto></Tocable> })}
    </Fila>
  )
}
function Parrafo({ valor, alCambiar, etiqueta }: { valor: string; alCambiar: (v: string) => void; etiqueta: string }) {
  const t = useTema(), [x, setX] = useState(valor), [dentro, setDentro] = useState(false)
  useEffect(() => { if (!dentro) setX(valor) }, [valor, dentro])
  const guarda = () => { if (x.trim() !== valor) alCambiar(x.trim()) }
  useEffect(() => { if (!dentro) return; const r = setTimeout(guarda, 900); return () => clearTimeout(r) })
  useAlIrse(dentro, guarda)
  return <TextInput multiline aria-label={etiqueta} value={x} onChangeText={setX} onFocus={() => setDentro(true)} onBlur={() => { guarda(); setDentro(false) }} maxLength={2000} style={[letra('texto'), { minHeight: 88, padding: e[3], paddingHorizontal: e[4], borderRadius: radio.control, backgroundColor: t.hundido, color: t.tinta, textAlignVertical: 'top' }]} />
}
/** Un número medido a mano o tomado del inversor. Si no se pudo medir, se dice por qué; nunca se inventa. */
function Medida({ campo: c, nombre, valor: v, lectura, mala, alCambiar }: { campo: Api.Campo; nombre: string; valor: Api.Respuesta | undefined; lectura: Api.Lectura | null; mala: boolean; alCambiar: (v: Api.Respuesta) => void }) {
  const inv = delInversor(c, lectura), n = typeof v === 'number' ? v : null, sin = noMedido(v), mal = n === null ? null : errorDe(c, n)
  const [explica, setExplica] = useState(false)
  // Sin motivo no cuenta como contestada: el servidor la seguiría pidiendo y aquí también.
  if (sin || explica) return <SinMedir motivo={sin ? v.noMedido : ''} enfocar={explica} alEscribir={(x) => { setExplica(true); alCambiar(x) }} alVolver={() => { setExplica(false); alCambiar(null) }} />
  return (
    <View style={{ gap: 4 }}>
      <Numero valor={n} unidad={c.unidad} etiqueta={nombre} mal={mala || !!mal} alCambiar={alCambiar} />
      <Fila style={{ gap: e[4], flexWrap: 'wrap', minHeight: inv !== null || n === null || mal || mala ? 44 : 0 }}>
        {inv !== null && n !== inv ? <Tocable onPress={() => alCambiar(inv)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}><Icono n="inversor" tamano={18} /><Texto tipo="nota">{`Usar ${inv} ${c.unidad ?? ''} del inversor`}</Texto></Tocable> : inv !== null ? <Fila style={{ gap: 6 }}><Icono n="inversor" tamano={18} color="tinta2" /><Texto tipo="nota" color="tinta2">Tomado del inversor</Texto></Fila> : null}
        {n === null ? <Tocable onPress={() => setExplica(true)} style={{ minHeight: 44, justifyContent: 'center' }}><Texto tipo="nota" color="tinta2">No se pudo medir</Texto></Tocable> : null}
        {mal ? <Texto tipo="nota" color="atencion">{`${mal.charAt(0).toUpperCase()}${mal.slice(1)}`}</Texto> : mala ? <Texto tipo="nota" color="atencion">{`Fuera de lo normal (${[c.min, c.max].filter((x) => x !== undefined).join(' a ')} ${c.unidad ?? ''})`}</Texto> : null}
      </Fila>
    </View>
  )
}

/** Por qué no se tomó una medida. Sin motivo no cuenta como contestada, y nunca vale cero. */
function SinMedir({ motivo, enfocar, alEscribir, alVolver }: { motivo: string; enfocar: boolean; alEscribir: (v: Api.Respuesta) => void; alVolver: () => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Entrada autoFocus={enfocar} etiqueta="Por qué no se pudo medir" defaultValue={motivo} onChangeText={(x) => alEscribir(x.trim() ? { noMedido: x.trim() } : null)} />
      <Boton tono="texto" onPress={alVolver} style={{ alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 0 }}>Sí se pudo medir</Boton>
    </View>
  )
}

/** Una casilla de la rejilla. Las obligatorias ofrecen decir que no se pudo medir: si no, solo quedaría escribir un cero. */
function Casilla({ hueco: h, valor: v, falta, delEquipo, alResponder }: { hueco: Hueco; valor: Api.Respuesta | undefined; falta?: boolean; delEquipo?: boolean; alResponder: (clave: string, v: Api.Respuesta) => void }) {
  const [explica, setExplica] = useState(false), sin = noMedido(v), aparte = sin || explica, nombre = h.etiqueta.replace(' · ', ', ')
  return (
    <View nativeID={`campo-${h.clave}`} style={{ flexGrow: 1, flexBasis: aparte ? '100%' : 128, gap: 3 }}>
      <Fila style={{ gap: 4 }}><Texto tipo="minima" color={falta ? 'atencion' : 'tinta2'} numberOfLines={2} style={{ flexShrink: 1 }}>{h.campo.etiqueta}</Texto>{delEquipo ? <View aria-label="Leído del inversor" role="img"><Icono n="inversor" tamano={13} color="tinta2" /></View> : null}{falta ? <Icono n="aviso" tamano={13} color="atencion" /> : null}</Fila>
      {aparte ? <SinMedir motivo={sin ? v.noMedido : ''} enfocar={explica} alEscribir={(x) => { setExplica(true); alResponder(h.clave, x) }} alVolver={() => { setExplica(false); alResponder(h.clave, null) }} /> : (
        <>
          <Numero chico valor={typeof v === 'number' ? v : null} unidad={h.campo.unidad} etiqueta={nombre} mal={esMala(h.campo, v)} alCambiar={(n) => alResponder(h.clave, n)} />
          {h.campo.obligatorio && typeof v !== 'number' ? <Tocable aria-label={`No se pudo medir: ${nombre}`} onPress={() => setExplica(true)} style={{ minHeight: 44, justifyContent: 'center' }}><Texto tipo="minima" color="tinta2">No se pudo medir</Texto></Tocable> : null}
        </>
      )}
    </View>
  )
}

/** Las medidas que se repiten por string o batería, en una sola rejilla. La barra compara la primera: el string flojo salta a la vista. */
export function MedidasRepetidas({ huecos, respuestas: r, faltan, alResponder, leido }: { /** Todos los numéricos de un paso con `repetirPor`. */ huecos: readonly Hueco[]; respuestas: Respuestas; faltan?: ReadonlySet<string>; alResponder: (clave: string, v: Api.Respuesta) => void; /** El valor que hay es el que marcó el inversor. */ leido?: (h: Hueco) => boolean }) {
  const t = useTema(), equipos = useMemo(() => { const m = new Map<string, { nombre: string; hs: Hueco[] }>(); for (const h of huecos) { const id = h.clave.split('#')[1] ?? ''; const x = m.get(id) ?? { nombre: h.etiqueta.split(' · ').at(-1)!, hs: [] }; x.hs.push(h); m.set(id, x) } return [...m.values()] }, [huecos])
  const lleva = equipos.map((q) => { const v = r[q.hs[0]!.clave]; return typeof v === 'number' ? v : null }), tope = Math.max(...lleva.map((v) => v ?? 0), 1e-9)
  return (
    <View style={{ gap: e[4] }}>
      {leido && huecos.some(leido) ? <Fila style={{ gap: 6 }}><Icono n="inversor" tamano={16} color="tinta2" /><Texto tipo="minima" color="tinta2" style={{ flex: 1 }}>Leído del inversor. Si mides otra cosa, escríbela.</Texto></Fila> : null}
      {equipos.map((q, i) => (
        <View key={q.nombre + i} style={{ gap: e[2] }}>
          <Fila style={{ gap: e[3] }}><Texto tipo="textoFuerte" style={{ minWidth: 72 }}>{q.nombre}</Texto><View aria-hidden style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: t.hundido }}>{lleva[i] ? <View style={{ width: `${(lleva[i] / tope) * 100}%`, height: 6, borderRadius: 3, backgroundColor: lleva[i] < tope * 0.85 ? t.atencion : t.tinta2 }} /> : null}</View></Fila>
          <Fila style={{ flexWrap: 'wrap', gap: e[2] }}>
            {q.hs.map((h) => <Casilla key={h.clave} hueco={h} valor={r[h.clave]} falta={faltan?.has(h.clave)} delEquipo={leido?.(h)} alResponder={alResponder} />)}
          </Fila>
        </View>
      ))}
    </View>
  )
}

/**
 * Un paso entero de la visita: enseña solo lo que toca con lo contestado hasta ahora, y junta en una rejilla las medidas que se
 * repiten por string o batería. Una pantalla de visita es esto, `Faltantes` y `AccionesFijas`.
 */
export function CamposPaso({ huecos, respuestas, faltan, leido, ...x }: { huecos: readonly Hueco[]; respuestas: Respuestas; fotos: readonly Api.Foto[]; lectura?: Api.Lectura | null; faltan?: ReadonlySet<string>; leido?: (h: Hueco) => boolean } & AlCampo) {
  const rejilla = (h: Hueco) => !!h.campo.repetirPor && (h.campo.tipo === 'numero' || h.campo.tipo === 'medicion_inversor'), grupos: Hueco[][] = []
  for (const h of huecos) {
    if (!visible(h, respuestas)) continue
    const g = grupos.at(-1)
    if (g && rejilla(h) && rejilla(g[0]!) && g[0]!.campo.repetirPor === h.campo.repetirPor) g.push(h)
    else grupos.push([h])
  }
  return <View style={{ gap: e[6] }}>{grupos.map((g) => rejilla(g[0]!)
    ? <MedidasRepetidas key={g[0]!.clave} huecos={g} respuestas={respuestas} faltan={faltan} alResponder={x.responder} leido={leido} />
    : <CampoVisita key={g[0]!.clave} hueco={g[0]!} respuestas={respuestas} falta={faltan?.has(g[0]!.clave)} {...x} />)}</View>
}

/** La lectura del inversor en el momento de empezar: queda dentro del informe como prueba. */
export function LecturaTomada({ lectura: l, alTomar, ocupado }: { lectura: Api.Lectura | null; alTomar?: () => void; ocupado?: boolean }) {
  const { lugar } = useReloj(), n = (k: string, u: string, d = 0, f = 1) => { const v = l?.valores[k]; return typeof v === 'number' ? `${(v / f).toFixed(d)} ${u}` : AUSENTE }
  const datos = [['Paneles', n('pv.potencia', 'kW', 2, 1000)], ['Consumo', n('carga.potencia', 'kW', 2, 1000)], ['Calle', n('red.tension', 'V', 1)], ['Batería', n('bateria.soc', '%')]] as const
  return (
    <View style={{ gap: e[3] }}>
      <Fila style={{ gap: e[2] }}><Icono n="inversor" /><View style={{ flex: 1 }}><Texto tipo="textoFuerte">Lectura del inversor</Texto><Texto tipo="nota" color="tinta2">{l ? `Tomada a las ${horaEn(l.ts, lugar.zonaHoraria)}${l.origen === 'real' ? '' : ', de demostración'}${l.antigua ? ', ya no es reciente' : ''}` : 'Sin conexión con el inversor'}</Texto></View>{alTomar ? <Boton tono="suave" icono="reintentar" ocupado={ocupado} onPress={alTomar} style={{ minHeight: 44, paddingHorizontal: e[4] }}>{l ? 'Otra' : 'Tomar'}</Boton> : null}</Fila>
      {l ? <Fila style={{ flexWrap: 'wrap', rowGap: e[2] }}>{datos.map(([k, v]) => <View key={k} style={{ flexGrow: 1, flexBasis: rem(76) }}><Texto tipo="minima" color="tinta2">{k}</Texto><Texto tipo="cifraChica" tabular color={v === AUSENTE ? 'tinta2' : 'tinta'}>{v}</Texto></View>)}</Fila> : null}
    </View>
  )
}

export const SEVERIDAD: Record<Api.Hallazgo['severidad'], { texto: string; tono: TonoEtiqueta }> = { baja: { texto: 'Puede esperar', tono: 'normal' }, media: { texto: 'Pronto', tono: 'atencion' }, alta: { texto: 'Urgente', tono: 'critico' } }
export const TIPO_HALLAZGO: Record<Api.Hallazgo['tipo'], string> = { averia: 'Avería', suciedad: 'Suciedad', sombra: 'Sombra', aves: 'Aves', danio_fisico: 'Daño', monitoreo: 'Monitoreo', inversor: 'Inversor', bateria: 'Batería', mejora: 'Mejora', expansion: 'Ampliación', otro: 'Otro' }
const ESTADO_HALLAZGO: Record<Api.Hallazgo['estado'], string | null> = { abierto: null, en_cotizacion: 'En cotización', resuelto: 'Resuelto', descartado: 'Descartado' }
export function FilaHallazgo({ hallazgo: h, alAbrir, pie }: { hallazgo: Api.Hallazgo; alAbrir?: () => void; pie?: ReactNode }) {
  const s = SEVERIDAD[h.severidad], hecho = h.estado === 'resuelto' || h.estado === 'descartado'
  return (
    <View style={{ gap: e[2], paddingVertical: e[2] }}>
      <Tocable inerte={!alAbrir} onPress={alAbrir} style={{ flexDirection: 'row', gap: e[3], alignItems: 'flex-start', minHeight: 52 }}>
        <View style={{ flex: 1, gap: 2 }}><Texto tipo="textoFuerte">{h.titulo}</Texto><Texto tipo="nota" color="tinta2">{h.descripcion}</Texto><Texto tipo="minima" color="tinta2">{[TIPO_HALLAZGO[h.tipo], ESTADO_HALLAZGO[h.estado]].filter(Boolean).join(', ')}</Texto></View>
        <Etiqueta tono={hecho ? 'bien' : s.tono}>{hecho ? ESTADO_HALLAZGO[h.estado]! : s.texto}</Etiqueta>
      </Tocable>
      {pie}
    </View>
  )
}
/** Anotar lo que no estaba en la lista, o ajustar lo que la plantilla sugirió. */
export function EditorHallazgo({ abierta, alCerrar, inicial, alGuardar }: { abierta: boolean; alCerrar: () => void; inicial?: Partial<Api.Hallazgo>; alGuardar: (h: Pick<Api.Hallazgo, 'tipo' | 'severidad' | 'titulo' | 'descripcion'>) => void }) {
  const [tipo, setTipo] = useState<Api.Hallazgo['tipo']>(inicial?.tipo ?? 'averia'), [sev, setSev] = useState<Api.Hallazgo['severidad']>(inicial?.severidad ?? 'media'), [titulo, setTitulo] = useState(inicial?.titulo ?? ''), [desc, setDesc] = useState(inicial?.descripcion ?? ''), [mal, setMal] = useState(false)
  return (
    <Hoja abierta={abierta} alCerrar={alCerrar} titulo="Hallazgo">
      <Entrada etiqueta="Qué encontraste" value={titulo} onChangeText={setTitulo} error={mal && !titulo.trim() ? 'Escríbelo en pocas palabras.' : undefined} />
      <Opciones etiqueta="Gravedad" valor={sev} alCambiar={setSev} opciones={[{ valor: 'alta', etiqueta: 'Urgente', ayuda: 'Hay peligro o se quedan sin luz' }, { valor: 'media', etiqueta: 'Pronto', ayuda: 'Baja la producción o puede empeorar' }, { valor: 'baja', etiqueta: 'Puede esperar', ayuda: 'Se arregla en la próxima visita' }]} />
      <View style={{ gap: 6 }}><Texto tipo="nota">Tipo</Texto><Pastillas etiqueta="Tipo" opciones={Object.entries(TIPO_HALLAZGO).map(([valor, etiqueta]) => ({ valor, etiqueta }))} valor={tipo} alCambiar={(x) => setTipo(x as Api.Hallazgo['tipo'])} /></View>
      <Entrada etiqueta="Detalle" multiline opcional value={desc} onChangeText={setDesc} />
      <Boton onPress={() => { if (!titulo.trim()) return setMal(true); alGuardar({ tipo, severidad: sev, titulo: titulo.trim(), descripcion: desc.trim() }); alCerrar() }}>Guardar el hallazgo</Boton>
    </Hoja>
  )
}

/** Siempre a la vista: si lo hecho está a salvo. Sin internet no es un error, es lo normal en un techo. */
export function EstadoGuardado({ estado: s, alReintentar }: { estado: Pick<EstadoCola, 'pendientes' | 'enviando' | 'sinInternet' | 'rechazos'> & Partial<Pick<EstadoCola, 'vencida' | 'sinDisco'>>; alReintentar?: () => void }) {
  const n = s.pendientes.length, fotos = s.pendientes.filter((p) => p.tipo === 'foto').length, que = fotos ? `${fotos} ${fotos === 1 ? 'foto' : 'fotos'}` : 'tus respuestas'
  if (s.rechazos.length) return <Fila role="alert" style={{ gap: 6, minHeight: 44 }}><Icono n="critica" tamano={18} color="critico" /><Texto tipo="nota" style={{ flex: 1 }}>{`No se guardó: ${s.rechazos.at(-1)!.motivo}`}</Texto></Fila>
  if (s.sinDisco) return <Fila role="alert" style={{ gap: 6, minHeight: 44 }}><Icono n="critica" tamano={18} color="critico" /><Texto tipo="nota" style={{ flex: 1 }}>El teléfono no pudo guardar. No cierres la app.</Texto></Fila>
  if (n && s.vencida) return <Fila role="status" style={{ gap: 6, minHeight: 44 }}><Icono n="nube" tamano={19} color="tinta2" /><Texto tipo="nota" color="tinta2" style={{ flex: 1 }}>Guardado en el teléfono. Entra de nuevo para subirlo.</Texto></Fila>
  if (!n) return <Fila role="status" style={{ gap: 6, minHeight: 44 }}><Icono n="nubeLista" tamano={19} color="tinta2" /><Texto tipo="nota" color="tinta2">Todo guardado</Texto></Fila>
  if (s.sinInternet) return <Tocable aria-label={`Sin internet. Guardado en el teléfono, falta subir ${que}. Reintentar`} onPress={alReintentar} inerte={!alReintentar} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}><Icono n="sinConexion" tamano={19} color="tinta2" /><Texto tipo="nota" color="tinta2" style={{ flexShrink: 1 }}>{`Guardado en el teléfono. Falta subir ${que}`}</Texto></Tocable>
  return <Fila role="status" style={{ gap: 6, minHeight: 44 }}><Icono n="nube" tamano={19} color="tinta2" /><Texto tipo="nota" color="tinta2">{`Subiendo ${que}…`}</Texto></Fila>
}

/** Lo que falta para poder enviar, agrupado por paso. Tocar una lleva al campo. */
export function Faltantes({ faltan, alIr }: { faltan: readonly { campo: string; texto: string }[]; alIr: (campo: string) => void }) {
  const grupos = useMemo(() => { const m = new Map<string, { campo: string; texto: string }[]>(); for (const f of faltan) { const k = f.texto.indexOf(': '), g = k > 0 ? f.texto.slice(0, k) : ''; m.set(g, [...(m.get(g) ?? []), { campo: f.campo, texto: k > 0 ? f.texto.slice(k + 2) : f.texto }]) } return [...m] }, [faltan])
  if (!faltan.length) return <Fila style={{ gap: 8, minHeight: 44 }}><Icono n="listo" color="bien" /><Texto tipo="textoFuerte">No falta nada. Ya puedes enviarla.</Texto></Fila>
  return (
    <View style={{ gap: e[3] }}>
      <Titulo nivel={3}>{faltan.length === 1 ? 'Falta una cosa' : `Faltan ${faltan.length} cosas`}</Titulo>
      {grupos.map(([g, fs]) => <View key={g}><Texto tipo="nota" color="tinta2">{g}</Texto>{fs.map((f) => <Tocable key={f.campo + f.texto} onPress={() => alIr(f.campo)} style={{ flexDirection: 'row', alignItems: 'center', gap: e[2], minHeight: 44 }}><Texto style={{ flex: 1 }}>{f.texto.replace(' · ', ', ')}</Texto><Icono n="derecha" tamano={15} color="tinta2" /></Tocable>)}</View>)}
    </View>
  )
}
