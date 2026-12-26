import { useMemo, useState, type PropsWithChildren } from 'react'
import { ScrollView, View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { fechaCorta } from '@/formato'
import { garantiaAMedias, garantiasDe, type GarantiaEscrita } from '@/garantias'
import { e, radio, useTema } from '@/tema/Tema'
import { Boton, Fila, Icono, Texto, Tocable, transicion, type NombreIcono } from './base'
import { Contador, Entrada, Segmentos } from './campos'
import { EditorGarantias } from './garantias'
import { Hoja } from './hoja'
import { Esqueleto, Vacio } from './estados'
import { Buscador } from './tecnico'

/** Casilla de 44 px: toda la fila responde. */
export function Casilla({ marcada, alCambiar, etiqueta, children }: PropsWithChildren<{ marcada: boolean; alCambiar: (v: boolean) => void; etiqueta: string }>) {
  const t = useTema()
  return (
    <Tocable role="checkbox" aria-checked={marcada} aria-label={etiqueta} onPress={() => alCambiar(!marcada)} style={{ flexDirection: 'row', alignItems: 'center', gap: e[3], minHeight: 56 }}>
      <View style={[{ width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: marcada ? t.accion : t.hundido, boxShadow: marcada ? undefined : `inset 0px 0px 0px 1.5px ${t.tinta2}` }, transicion('background-color')]}>{marcada ? <Icono n="listo" tamano={17} color="sobreAccion" /> : null}</View>
      {children ?? <Texto style={{ flex: 1 }}>{etiqueta}</Texto>}
    </Tocable>
  )
}

/** Día, mes y año con el teclado numérico: más rápido que un calendario para una fecha de hace tres años. */
export function EntradaFecha({ valor, alCambiar, etiqueta, hoy, ...c }: { valor: string | null; alCambiar: (dia: string | null) => void; etiqueta: string; hoy: string; opcional?: boolean; ayuda?: string }) {
  const [texto, setTexto] = useState(valor ? valor.split('-').reverse().join('/') : ''), completo = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto)
  const cambiar = (x: string) => {
    const n = x.replace(/\D/g, '').slice(0, 8), f = [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join('/')
    setTexto(f); alCambiar(diaDe(f))
  }
  return <Entrada {...c} etiqueta={etiqueta} value={texto} onChangeText={cambiar} inputMode="numeric" placeholder={`dd/mm/${hoy.slice(0, 4)}`} maxLength={10} error={completo && !diaDe(texto) ? 'Esa fecha no existe.' : undefined} />
}
/** «14/03/2025» → «2025-03-14», o nulo si no es una fecha de verdad. */
export function diaDe(texto: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto)
  if (!m) return null
  const s = `${m[3]}-${m[2]}-${m[1]}`, x = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(x.getTime()) && x.toISOString().slice(0, 10) === s ? s : null
}

type Equipo = { id: string; type: string; brand: string; displayName: string; [k: string]: unknown }
export type TipoCatalogo = 'panel' | 'inverter' | 'battery'
const TIPO: Record<TipoCatalogo, { nombre: string; icono: NombreIcono }> = { panel: { nombre: 'Paneles', icono: 'panel' }, inverter: { nombre: 'Inversores', icono: 'inversor' }, battery: { nombre: 'Baterías', icono: 'bateria' } }
const dato = (q: Equipo) => (typeof q.powerW === 'number' ? `${q.powerW} W` : typeof q.powerKW === 'number' ? `${q.powerKW} kW` : typeof q.capacityKWh === 'number' ? `${q.capacityKWh} kWh` : null)
/** Buscar en el catálogo por marca, modelo o potencia. Las marcas salen como atajos. */
export function SelectorCatalogo({ equipos, valor, alElegir, tipo, alTipo, cargando, alto = 340 }: { equipos: readonly Equipo[]; valor?: string | null; alElegir: (q: Equipo) => void; tipo: TipoCatalogo; alTipo?: (t: TipoCatalogo) => void; cargando?: boolean; alto?: number }) {
  const t = useTema(), [q, setQ] = useState(''), [marca, setMarca] = useState<string | null>(null)
  const deTipo = useMemo(() => equipos.filter((x) => x.type === tipo), [equipos, tipo]), marcas = useMemo(() => [...new Set(deTipo.map((x) => x.brand))].sort(), [deTipo])
  const palabras = q.toLowerCase().split(/\s+/).filter(Boolean), vistos = deTipo.filter((x) => (!marca || x.brand === marca) && palabras.every((p) => `${x.brand} ${x.displayName} ${dato(x) ?? ''}`.toLowerCase().includes(p)))
  return (
    <View style={{ gap: e[3] }}>
      {alTipo ? <Segmentos etiqueta="Tipo de equipo" opciones={(Object.keys(TIPO) as TipoCatalogo[]).map((k) => ({ valor: k, etiqueta: TIPO[k].nombre }))} valor={tipo} alCambiar={(k) => { setMarca(null); alTipo(k) }} /> : null}
      <Buscador valor={q} alCambiar={setQ} etiqueta="Buscar marca, modelo o potencia" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>{marcas.map((m) => <Tocable key={m} aria-pressed={m === marca} onPress={() => setMarca(m === marca ? null : m)} style={{ minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: radio.pildora, backgroundColor: m === marca ? t.accion : t.hundido }}><Texto tipo="nota" color={m === marca ? 'sobreAccion' : 'tinta'}>{m}</Texto></Tocable>)}</ScrollView>
      <ScrollView style={{ maxHeight: alto }} role="radiogroup" aria-label={TIPO[tipo].nombre} keyboardShouldPersistTaps="handled">
        {cargando ? <View style={{ gap: e[3], paddingVertical: e[3] }}><Esqueleto alto={40} /><Esqueleto alto={40} /><Esqueleto alto={40} /></View> : null}
        {!cargando && !vistos.length ? <Vacio compacto icono="buscar" titulo="No está en el catálogo" detalle="Prueba con menos palabras." /> : null}
        {vistos.slice(0, 40).map((x) => {
          const si = x.id === valor
          return (
            <Tocable key={x.id} role="radio" aria-checked={si} onPress={() => alElegir(x)} style={{ flexDirection: 'row', alignItems: 'center', gap: e[3], minHeight: 56, paddingHorizontal: e[3], paddingVertical: 6, borderRadius: radio.control, backgroundColor: si ? t.hundido : 'transparent' }}>
              <View style={{ flex: 1, minWidth: 0 }}><Texto tipo="textoFuerte" numberOfLines={2}>{x.displayName}</Texto><Texto tipo="minima" color="tinta2">{x.brand}</Texto></View>
              {dato(x) ? <Texto tipo="nota" tabular>{dato(x)}</Texto> : null}{si ? <Icono n="listo" tamano={18} /> : null}
            </Tocable>
          )
        })}
        {vistos.length > 40 ? <Texto tipo="nota" color="tinta2" centro style={{ paddingVertical: e[3] }}>{`Y ${vistos.length - 40} más. Escribe algo para acortar.`}</Texto> : null}
      </ScrollView>
    </View>
  )
}

const ACCION: Record<Api.EntradaCambioEquipo['accion'], { nombre: string; icono: NombreIcono }> = { agregado: { nombre: 'Entra', icono: 'mas' }, reemplazado: { nombre: 'Cambia', icono: 'cambio' }, retirado: { nombre: 'Sale', icono: 'menos' } }
/** Lo que cambió en la instalación durante la visita. Se guarda como borrador y pasa al perfil al cerrar. */
export function CambiosEquipo({ cambios, alQuitar, alAgregar }: { cambios: readonly Api.CambioEquipo[]; alQuitar?: (i: number) => void; alAgregar?: () => void }) {
  return (
    <View style={{ gap: e[2] }}>
      {cambios.map((c, i) => (
        <Fila key={i} style={{ gap: e[3], minHeight: 52 }}>
          <Icono n={ACCION[c.accion].icono} />
          <View style={{ flex: 1 }}><Texto tipo="textoFuerte">{`${c.descripcion}${c.cantidad > 1 ? ` (${c.cantidad})` : ''}`}</Texto>{c.serie || c.nota || c.garantias?.length ? <Texto tipo="nota" color="tinta2">{[c.serie ? `Serie ${c.serie}` : null, ...(c.garantias ?? []).map((g) => `Garantía de ${g.concepto.toLowerCase()} hasta el ${fechaCorta(g.vence)}`), c.nota].filter(Boolean).join('. ')}</Texto> : null}</View>
          {alQuitar ? <Tocable aria-label={`Quitar: ${c.descripcion}`} onPress={() => alQuitar(i)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icono n="basura" color="tinta2" /></Tocable> : null}
        </Fila>
      ))}
      {cambios.length ? <Texto tipo="minima" color="tinta2">Pasa al perfil del sistema cuando se cierre la visita.</Texto> : null}
      {alAgregar ? <Boton tono="suave" icono="cambio" onPress={alAgregar}>Anotar un cambio de equipo</Boton> : null}
    </View>
  )
}
/** Primero qué pasó, luego qué sale, luego qué entra. Solo pregunta lo que hace falta. */
export function EditorCambio({ abierta, alCerrar, instalados, catalogo, cargando, alGuardar }: { abierta: boolean; alCerrar: () => void; instalados: readonly Api.EquipoInstalado[]; catalogo: readonly Equipo[]; cargando?: boolean; alGuardar: (c: Api.EntradaCambioEquipo) => void }) {
  const t = useTema(), [accion, setAccion] = useState<Api.EntradaCambioEquipo['accion']>('reemplazado'), [sale, setSale] = useState<string | null>(null), [entra, setEntra] = useState<Equipo | null>(null)
  const [tipo, setTipo] = useState<TipoCatalogo>('inverter'), [cantidad, setCantidad] = useState(1), [serie, setSerie] = useState(''), [nota, setNota] = useState('')
  const [garantias, setGarantias] = useState<GarantiaEscrita[]>([]), [intento, setIntento] = useState(false)
  const listo = (accion === 'agregado' || !!sale) && (accion === 'retirado' || !!entra), entraAlgo = accion !== 'retirado' && !!entra
  const elegirSale = (q: Api.EquipoInstalado) => { setSale(q.id); if (q.tipo === 'panel' || q.tipo === 'inversor' || q.tipo === 'bateria') setTipo(({ panel: 'panel', inversor: 'inverter', bateria: 'battery' } as const)[q.tipo]) }
  return (
    <Hoja abierta={abierta} alCerrar={alCerrar} titulo="Cambio de equipo">
      <Segmentos etiqueta="Qué pasó" valor={accion} alCambiar={setAccion} opciones={[{ valor: 'reemplazado', etiqueta: 'Se cambió' }, { valor: 'agregado', etiqueta: 'Se agregó' }, { valor: 'retirado', etiqueta: 'Se quitó' }]} />
      {accion !== 'agregado' ? <View style={{ gap: e[1] }}><Texto tipo="nota" color="tinta2">Sale</Texto><View role="radiogroup" aria-label="Sale">{instalados.map((q) => <Tocable key={q.id} role="radio" aria-checked={sale === q.id} onPress={() => elegirSale(q)} style={{ flexDirection: 'row', alignItems: 'center', gap: e[3], minHeight: 52, paddingHorizontal: e[3], borderRadius: radio.control, backgroundColor: sale === q.id ? t.hundido : 'transparent' }}><View style={{ flex: 1 }}><Texto tipo="textoFuerte">{`${q.marca} ${q.modelo}`}</Texto><Texto tipo="minima" color="tinta2">{`${q.cantidad > 1 ? `${q.cantidad} unidades` : 'Una unidad'}${q.instalado ? `, desde ${fechaCorta(q.instalado)}` : ''}`}</Texto></View>{sale === q.id ? <Icono n="listo" tamano={18} /> : null}</Tocable>)}</View></View> : null}
      {accion !== 'retirado' ? <View style={{ gap: e[2] }}><Texto tipo="nota" color="tinta2">Entra</Texto>
        {entra ? <Fila style={{ gap: e[2], minHeight: 52 }}><View style={{ flex: 1 }}><Texto tipo="textoFuerte">{entra.displayName}</Texto><Texto tipo="minima" color="tinta2">{entra.brand}</Texto></View><Boton tono="texto" onPress={() => setEntra(null)}>Cambiar</Boton></Fila>
          : <SelectorCatalogo equipos={catalogo} cargando={cargando} tipo={tipo} alTipo={accion === 'agregado' || !sale ? setTipo : undefined} alElegir={setEntra} alto={240} />}</View> : null}
      {accion !== 'retirado' && entra ? <><Contador etiqueta="Cantidad" valor={cantidad} alCambiar={setCantidad} /><Entrada etiqueta="Número de serie" opcional value={serie} onChangeText={setSerie} autoCapitalize="characters" maxLength={60} /><EditorGarantias de={entra.displayName} valor={garantias} alCambiar={setGarantias} error={intento} /></> : null}
      <Entrada etiqueta="Por qué" opcional value={nota} onChangeText={setNota} maxLength={500} />
      {intento && entraAlgo && garantiaAMedias(garantias) ? <Texto role="alert" tipo="nota" color="critico">Termina la garantía o quítala.</Texto> : null}
      <Boton disabled={!listo} onPress={() => {
        if (entraAlgo && garantiaAMedias(garantias)) return setIntento(true)
        const suyas = entraAlgo ? garantiasDe(garantias) : []
        alGuardar({ accion, equipoId: accion === 'agregado' ? null : sale, catalogoId: accion === 'retirado' ? null : entra!.id, cantidad, serie: serie.trim() || null, nota: nota.trim() || null, ...(suyas.length ? { garantias: suyas } : {}) })
        alCerrar()
      }}>Guardar el cambio</Boton>
    </Hoja>
  )
}
