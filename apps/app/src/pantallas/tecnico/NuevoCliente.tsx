/**
 * El perfil de un cliente, por pasos: quién es, dónde está, qué tiene puesto y cómo van los paneles. Se guarda solo en el
 * teléfono para retomarlo. La compatibilidad la dice el servidor mientras se arma; avisa, nunca bloquea.
 */
import { useRouter, type Href } from 'expo-router'
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { Platform, View, type ScrollView } from 'react-native'
import type { Api } from '@electsun/contratos'
import { ErrorDatos } from '@/datos/fuente'
import { borradorDe } from '@/datos/borrador'
import { useSesion } from '@/datos/consultas'
import { correoAjeno, useCatalogo, useCrearSistema, useEnLinea, useRevisar } from '@/datos/tecnico'
import { fechaCorta } from '@/formato'
import { useReloj } from '@/reloj/Reloj'
import { e, radio, useTema } from '@/tema/Tema'
import {
  AccionesFijas, Boton, BotonIcono, CampoSegmentos, Casilla, Confirmar, Contador, Dato, EditorGarantias, Entrada, EntradaFecha, EsqueletoTarjeta, Fila, Hoja, Icono, Lista, Opciones, Pasos, SelectorCatalogo, SelectorEdificio,
  Superficie, Texto, Titulo, useAviso, type NombreIcono, type TipoCatalogo,
} from '@/ui'
import { Panel, Seccion } from '@/ui/maestro'
import { SinSenal } from './comunes'
import { garantiasDe, type GarantiaEscrita } from '@/garantias'
import { BORRADOR_VACIO, coordenadas, entradaDe, faltaEnBorrador, paraRevisar, repartir, type Borrador } from './logica'

const PASOS = ['El cliente', 'El sistema', 'Los equipos', 'Los strings', 'Revisar']
const TIPOS = [
  { valor: 'hibrido', etiqueta: 'Híbrido', ayuda: 'Con batería y con la calle' },
  { valor: 'inyeccion', etiqueta: 'Inyección', ayuda: 'Sin batería, entrega a la red' },
  { valor: 'aislado', etiqueta: 'Aislado', ayuda: 'Con batería, sin la calle' },
] as const
const NOMBRE_TIPO: Record<Api.TipoSistema, string> = { hibrido: 'Híbrido', inyeccion: 'Inyección', aislado: 'Aislado' }
const MIRA = [{ valor: '90', etiqueta: 'Este' }, { valor: '180', etiqueta: 'Sur' }, { valor: '270', etiqueta: 'Oeste' }, { valor: '0', etiqueta: 'Norte' }] as const
type Ranura = 'panel' | 'inversor' | 'bateria'
const RANURA: Record<Ranura, { nombre: string; tipo: TipoCatalogo; icono: NombreIcono; elegir: string }> = {
  panel: { nombre: 'Paneles', tipo: 'panel', icono: 'panel', elegir: 'Elegir el panel' },
  inversor: { nombre: 'Inversor', tipo: 'inverter', icono: 'inversor', elegir: 'Elegir el inversor' },
  bateria: { nombre: 'Batería', tipo: 'battery', icono: 'bateria', elegir: 'Elegir la batería' },
}
type Equipo = { id: string; type: string; brand: string; displayName: string; mpptCount?: unknown; powerW?: unknown; powerKW?: unknown; capacityKWh?: unknown }

export function NuevoCliente() {
  const router = useRouter(), avisar = useAviso(), enLinea = useEnLinea()
  const [b, poner] = useState<Borrador | null>(null), [retomado, setRetomado] = useState(false), [intento, setIntento] = useState<number | null>(null)
  const [elegir, setElegir] = useState<Ranura | null>(null), [borrar, setBorrar] = useState(false), [hecho, setHecho] = useState<{ sistema: Api.Sistema; avisos: Api.AvisoCompatibilidad[] } | null>(null)
  const catalogo = useCatalogo(), crear = useCrearSistema(), revision = useRevisar(b && !hecho ? paraRevisar(b) : null)
  const uid = useSesion().usuario!.id, borrador = useMemo(() => borradorDe('alta', uid), [uid]), [sinDisco, setSinDisco] = useState(false)
  /** El correo que el servidor no dejó usar, con su motivo. */
  const [ajeno, setAjeno] = useState<{ correo: string; texto: string } | null>(null)
  const rollo = useRef<ComponentRef<typeof ScrollView>>(null)

  useEffect(() => {
    void borrador.leer<Borrador>().then((x) => { poner(x ? { ...BORRADOR_VACIO, ...x } : BORRADOR_VACIO); setRetomado(!!x) })
  }, [borrador])
  useEffect(() => {
    if (!b || hecho) return
    const algo = JSON.stringify({ ...b, paso: 0 }) !== JSON.stringify(BORRADOR_VACIO)
    void (algo ? borrador.guardar(b).then(() => setSinDisco(false), () => setSinDisco(true)) : borrador.borrar())
  }, [b, hecho, borrador])
  useEffect(() => { rollo.current?.scrollTo({ y: 0, animated: false }) }, [b?.paso])

  if (!b) return <Panel titulo="Nuevo cliente" volver="/clientes" sinBarra><Superficie><EsqueletoTarjeta lineas={5} /></Superficie></Panel>
  if (hecho) return <Creado r={hecho} />

  const equipos = (catalogo.data ?? []) as Equipo[], de = (id?: string) => equipos.find((x) => x.id === id)
  const cambiar = (x: Partial<Borrador>) => poner((a) => ({ ...a!, ...x }))
  const mppt = Number(de(b.inversor?.catalogoId)?.mpptCount) || 2
  const faltan = faltaEnBorrador(b), falta = (campo: string) => (intento === b.paso ? faltan.find((f) => f.campo === campo) : undefined)
  const conStrings = b.strings.reduce((a, s) => a + s.enSerie, 0), sinString = (b.panel?.cantidad ?? 0) - conStrings
  const avisos = revision.data ?? []
  const ir = (paso: number) => { setIntento(null); cambiar({ paso: Math.max(0, Math.min(PASOS.length - 1, paso)) }) }
  const seguir = () => {
    if (faltan.some((f) => f.paso === b.paso)) return setIntento(b.paso)
    ir(b.paso + 1)
  }
  const guardar = () => {
    const entrada = entradaDe(b)
    if (!entrada) { const f = faltan[0]!; setIntento(f.paso); cambiar({ paso: f.paso }); return }
    if (!enLinea) return avisar({ texto: 'Sin señal. El borrador queda guardado; créalo cuando vuelva.', tono: 'critico' })
    crear.mutate(entrada, {
      onSuccess: (r) => { void borrador.borrar(); setHecho(r) },
      onError: (x) => {
        const texto = correoAjeno(x)
        // Junto a su campo, sin perder nada de lo escrito.
        if (texto) { setAjeno({ correo: b.cliente.correo.trim().toLowerCase(), texto }); return cambiar({ paso: 0 }) }
        avisar({ texto: x instanceof ErrorDatos ? x.message : 'No se pudo crear.', tono: 'critico' })
      },
    })
  }
  const ponerEquipo = (ranura: Ranura, x: { catalogoId: string; cantidad: number; serie?: string; garantias?: GarantiaEscrita[] } | null) => {
    const nuevo: Partial<Borrador> = { [ranura]: x && { catalogoId: x.catalogoId, cantidad: x.cantidad, garantias: x.garantias, ...(ranura === 'panel' ? {} : { serie: x.serie ?? '' }) } }
    // Si cambian los paneles o el inversor, se vuelven a repartir.
    const panel = ranura === 'panel' ? x : b.panel
    if (ranura === 'panel' || ranura === 'inversor') nuevo.strings = panel ? repartir(panel.cantidad, Number(de(ranura === 'inversor' ? x?.catalogoId : b.inversor?.catalogoId)?.mpptCount) || 2) : []
    cambiar(nuevo)
  }

  return (
    <>
      <Panel rollo={rollo} titulo="Nuevo cliente" detalle={b.cliente.nombre.trim() || null} volver="/clientes" sinBarra tope={660}
        fijo={<Pasos actual={b.paso} alIr={ir} pasos={PASOS.map((titulo, i) => ({ titulo, listo: i < b.paso && !faltan.some((f) => f.paso === i), falta: i < b.paso && faltan.some((f) => f.paso === i) }))} />}
        accion={JSON.stringify({ ...b, paso: 0 }) !== JSON.stringify(BORRADOR_VACIO) ? <BotonIcono plano n="basura" etiqueta="Empezar de cero" onPress={() => setBorrar(true)} /> : undefined}
        pie={(
          <AccionesFijas arriba={<Fila style={{ gap: 6, justifyContent: 'center' }}><Icono n="nubeLista" tamano={16} color="tinta2" /><Texto tipo="minima" color="tinta2">{sinDisco ? 'El teléfono no pudo guardar. No cierres la app.' : retomado ? 'Retomado donde lo dejaste' : 'Se guarda solo mientras escribes'}</Texto></Fila>}>
            {b.paso ? <BotonIcono n="izquierda" etiqueta="Paso anterior" onPress={() => ir(b.paso - 1)} style={{ minHeight: 52, minWidth: 52 }} /> : null}
            {b.paso < PASOS.length - 1 ? <Boton onPress={seguir} style={{ flex: 1 }}>Siguiente</Boton> : <Boton icono="listo" ocupado={crear.isPending} onPress={guardar} style={{ flex: 1 }}>Crear el perfil</Boton>}
          </AccionesFijas>
        )}>
        <SinSenal texto="Sin señal: puedes seguir armándolo; se crea cuando vuelva" />

        {b.paso === 0 ? (
          <View style={{ gap: e[4] }}>
            <Entrada etiqueta="Nombre del cliente" value={b.cliente.nombre} onChangeText={(nombre) => cambiar({ cliente: { ...b.cliente, nombre } })} autoComplete="off" autoCapitalize="words" enterKeyHint="next" error={falta('cliente') ? 'Escribe el nombre.' : undefined} />
            <Entrada etiqueta="Teléfono" opcional value={b.cliente.telefono} onChangeText={(telefono) => cambiar({ cliente: { ...b.cliente, telefono } })} inputMode="tel" autoComplete="off" ayuda="Como 809 000 0000" enterKeyHint="next" />
            <Entrada etiqueta="Correo" opcional value={b.cliente.correo} onChangeText={(correo) => cambiar({ cliente: { ...b.cliente, correo } })} inputMode="email" autoCapitalize="none" autoComplete="off" autoCorrect={false} ayuda="Con él entra a ver su sistema" error={falta('correo') ? 'Ese correo no está completo.' : ajeno && b.cliente.correo.trim().toLowerCase() === ajeno.correo ? ajeno.texto : undefined} onSubmitEditing={seguir} />
          </View>
        ) : null}

        {b.paso === 1 ? (
          <View style={{ gap: e[4] }}>
            <Entrada etiqueta="Nombre del sistema" value={b.nombre} onChangeText={(nombre) => cambiar({ nombre })} autoCapitalize="sentences" placeholder="Casa, colmado, nave…" error={falta('nombre') ? 'Ponle un nombre.' : undefined} />
            <View style={{ gap: e[1] }}>
              <Texto tipo="nota" color="tinta2">Tipo</Texto>
              <Opciones etiqueta="Tipo de sistema" opciones={TIPOS} valor={b.tipo} alCambiar={(tipo) => cambiar({ tipo })} />
              {falta('tipo') ? <Texto role="alert" tipo="nota" color="critico">Elige uno.</Texto> : null}
            </View>
            <Entrada etiqueta="Sector y ciudad" value={b.sector} onChangeText={(sector) => cambiar({ sector })} autoCapitalize="words" error={falta('sector') ? 'Escribe el sector.' : undefined} />
            <Entrada etiqueta="Dirección" opcional value={b.direccion} onChangeText={(direccion) => cambiar({ direccion })} autoCapitalize="sentences" placeholder="Calle, número y una referencia" maxLength={300} />
            <Ubicacion valor={b.ubicacion} alCambiar={(ubicacion) => cambiar({ ubicacion })} error={!!falta('ubicacion')} />
            <Fecha valor={b.instalado} alCambiar={(instalado) => cambiar({ instalado })} />
            <View style={{ gap: e[1] }}>
              <Texto tipo="nota" color="tinta2">Cómo se ve</Texto>
              <SelectorEdificio valor={b.escena} alCambiar={(escena) => cambiar({ escena })} />
            </View>
            <ContratoCampos valor={b.contrato} alCambiar={(contrato) => cambiar({ contrato })} error={!!falta('contrato')} />
          </View>
        ) : null}

        {b.paso === 2 ? (
          <View style={{ gap: e[4] }}>
            {(['panel', 'inversor', 'bateria'] as const).filter((r) => r !== 'bateria' || b.tipo !== 'inyeccion').map((r) => {
              const puesto = b[r], x = de(puesto?.catalogoId), m = RANURA[r]
              return (
                <Seccion key={r} titulo={m.nombre}>
                  {puesto ? (
                    <View style={{ gap: e[3], paddingVertical: e[1] }}>
                      <Fila style={{ gap: e[3] }}>
                        <Icono n={m.icono} tamano={28} />
                        <View style={{ flex: 1 }}><Texto tipo="textoFuerte">{x?.displayName ?? puesto.catalogoId}</Texto><Texto tipo="nota" color="tinta2">{x?.brand ?? ''}</Texto></View>
                        <BotonIcono plano n="cambio" etiqueta={`Cambiar ${m.nombre.toLowerCase()}`} onPress={() => setElegir(r)} />
                        <BotonIcono plano n="basura" etiqueta={`Quitar ${m.nombre.toLowerCase()}`} onPress={() => ponerEquipo(r, null)} />
                      </Fila>
                      <Contador etiqueta={r === 'panel' ? 'Cuántos paneles' : 'Cantidad'} valor={puesto.cantidad} alCambiar={(cantidad) => ponerEquipo(r, { ...puesto, cantidad })} />
                      {r === 'panel' && typeof x?.powerW === 'number' ? <Texto tipo="nota" color="tinta2" tabular>{`${((x.powerW * puesto.cantidad) / 1000).toFixed(1)} kWp en total`}</Texto> : null}
                      {r !== 'panel' ? <Entrada etiqueta="Número de serie" opcional value={(puesto as { serie: string }).serie} onChangeText={(serie) => cambiar({ [r]: { ...puesto, serie } } as Partial<Borrador>)} autoCapitalize="characters" autoCorrect={false} maxLength={60} /> : null}
                      <EditorGarantias de={m.nombre.toLowerCase()} valor={puesto.garantias ?? []} alCambiar={(garantias) => cambiar({ [r]: { ...puesto, garantias } } as Partial<Borrador>)} error={!!falta('garantia')} />
                    </View>
                  ) : <Boton tono="suave" icono={m.icono} onPress={() => setElegir(r)} style={{ marginVertical: e[1] }}>{m.elegir}</Boton>}
                </Seccion>
              )
            })}
            {falta('panel') || falta('inversor') ? <Texto role="alert" tipo="nota" color="critico">Faltan los paneles y el inversor.</Texto> : null}
            {falta('garantia') ? <Texto role="alert" tipo="nota" color="critico">Termina la garantía o quítala.</Texto> : null}
            <Avisos avisos={avisos} />
          </View>
        ) : null}

        {b.paso === 3 ? (
          !b.panel ? <Superficie style={{ gap: e[3] }}><Texto>Primero elige los paneles.</Texto><Boton tono="suave" onPress={() => ir(2)}>Ir a los equipos</Boton></Superficie> : (
            <View style={{ gap: e[4] }}>
              <Fila role="status" style={{ gap: e[3] }}>
                <Icono n={sinString ? 'aviso' : 'listo'} color={sinString ? 'atencion' : 'tinta2'} />
                <Texto style={{ flex: 1 }}>{sinString > 0 ? `Quedan ${sinString} paneles sin string` : sinString < 0 ? `Hay ${-sinString} paneles de más` : `Los ${b.panel.cantidad} paneles, repartidos`}</Texto>
                <Boton tono="texto" icono="repetir" onPress={() => cambiar({ strings: repartir(b.panel!.cantidad, mppt) })} style={{ minHeight: 44, paddingHorizontal: 0 }}>Repartir</Boton>
              </Fila>
              {b.strings.map((s, i) => {
                const este = (x: Partial<typeof s>) => cambiar({ strings: b.strings.map((v, k) => (k === i ? { ...v, ...x } : v)) })
                return (
                  <Seccion key={i} titulo={`String ${i + 1}`} accion={b.strings.length > 1 ? <BotonIcono plano n="basura" etiqueta={`Quitar el string ${i + 1}`} onPress={() => cambiar({ strings: b.strings.filter((_, k) => k !== i) })} /> : null}>
                    <View style={{ gap: e[3], paddingVertical: e[1] }}>
                      <Fila style={{ gap: e[5], flexWrap: 'wrap', alignItems: 'flex-start' }}>
                        <Contador etiqueta="Paneles en serie" valor={s.enSerie} max={30} alCambiar={(enSerie) => este({ enSerie })} />
                        <Contador etiqueta="Entrada MPPT" valor={s.mppt} max={12} alCambiar={(n) => este({ mppt: n })} />
                      </Fila>
                      <CampoSegmentos etiqueta="Hacia dónde miran" opcional opciones={MIRA} valor={s.azimut === null ? null : (String(s.azimut) as (typeof MIRA)[number]['valor'])} alCambiar={(v) => este({ azimut: Number(v) })} />
                      <Entrada etiqueta="Inclinación" opcional unidad="grados" inputMode="numeric" value={s.inclinacion === null ? '' : String(s.inclinacion)} onChangeText={(x) => { const n = x.replace(/\D/g, '').slice(0, 2); este({ inclinacion: n ? Math.min(90, Number(n)) : null }) }} />
                    </View>
                  </Seccion>
                )
              })}
              <Boton tono="suave" icono="mas" onPress={() => cambiar({ strings: [...b.strings, { mppt: b.strings.length + 1, enSerie: Math.max(1, sinString), azimut: null, inclinacion: null }] })}>Otro string</Boton>
              <Avisos avisos={avisos} />
            </View>
          )
        ) : null}

        {b.paso === 4 ? (
          <View style={{ gap: e[4] }}>
            {faltan.length ? (
              <Seccion titulo="Falta para crearlo">
                <Lista>{faltan.map((f) => (
                  <Fila key={f.campo} style={{ gap: e[3], minHeight: 52 }}>
                    <Icono n="aviso" color="atencion" />
                    <Texto style={{ flex: 1 }}>{f.texto}</Texto>
                    <Boton tono="texto" onPress={() => { setIntento(f.paso); cambiar({ paso: f.paso }) }} style={{ minHeight: 44 }}>Ir</Boton>
                  </Fila>
                ))}</Lista>
              </Seccion>
            ) : null}
            <Seccion titulo="Así queda">
              <Lista>
                <Dato etiqueta="Cliente" valor={[b.cliente.nombre.trim(), b.cliente.telefono.trim()].filter(Boolean).join(', ') || null} />
                <Dato etiqueta="Sistema" valor={[b.nombre.trim(), b.tipo ? NOMBRE_TIPO[b.tipo].toLowerCase() : null].filter(Boolean).join(', ') || null} />
                <Dato etiqueta="Lugar" valor={[b.direccion.trim(), b.sector.trim()].filter(Boolean).join(', ') || null} />
                <Dato etiqueta="Contrato" valor={b.contrato?.nombre.trim() ? `${b.contrato.nombre.trim()}${b.contrato.vence ? `, hasta el ${fechaCorta(b.contrato.vence)}` : ''}` : 'Sin contrato'} />
                <Dato etiqueta="Instalado" valor={b.instalado ? fechaCorta(b.instalado) : null} />
                {(['panel', 'inversor', 'bateria'] as const).filter((r) => r !== 'bateria' || b.tipo !== 'inyeccion').map((r) => <Dato key={r} etiqueta={RANURA[r].nombre} valor={b[r] ? `${b[r]!.cantidad} × ${de(b[r]!.catalogoId)?.displayName ?? b[r]!.catalogoId}` : null} />)}
                <Dato etiqueta="Strings" valor={b.strings.length ? b.strings.map((s) => s.enSerie).join(' + ') + ' paneles' : null} />
                <Dato etiqueta="Garantías" valor={(['panel', 'inversor', 'bateria'] as const).filter((r) => r !== 'bateria' || b.tipo !== 'inyeccion').flatMap((r) => garantiasDe(b[r]?.garantias).map((g) => `${RANURA[r].nombre}: ${g.concepto.toLowerCase()} hasta el ${fechaCorta(g.vence)}`)).join('. ') || 'Sin registrar'} />
              </Lista>
            </Seccion>
            <Avisos avisos={avisos} todoBien={!!revision.data} />
          </View>
        ) : null}
      </Panel>

      <Hoja abierta={!!elegir} alCerrar={() => setElegir(null)} titulo={elegir ? RANURA[elegir].elegir : ''}>
        {elegir ? <SelectorCatalogo equipos={equipos} cargando={catalogo.isLoading} tipo={RANURA[elegir].tipo} valor={b[elegir]?.catalogoId} alto={Platform.OS === 'web' ? 360 : 300}
          alElegir={(x) => { ponerEquipo(elegir, { catalogoId: x.id, cantidad: b[elegir]?.cantidad ?? (elegir === 'panel' ? 10 : 1), serie: '' }); setElegir(null) }} /> : null}
      </Hoja>
      <Confirmar abierta={borrar} alCerrar={() => setBorrar(false)} titulo="Empezar de cero" accion="Borrar" detalle="Se borra el borrador de este cliente."
        alConfirmar={() => { setBorrar(false); setRetomado(false); setIntento(null); poner(BORRADOR_VACIO) }} />
    </>
  )
}

function Fecha({ valor, alCambiar }: { valor: string | null; alCambiar: (d: string | null) => void }) {
  const { jornada } = useReloj()
  return <EntradaFecha etiqueta="Instalado el" opcional hoy={jornada.dia} valor={valor} alCambiar={alCambiar} />
}

function ContratoCampos({ valor: c, alCambiar, error }: { valor: Borrador['contrato']; alCambiar: (c: Borrador['contrato']) => void; error: boolean }) {
  const { jornada } = useReloj()
  return (
    <View style={{ gap: e[3] }}>
      <Casilla etiqueta="Tiene contrato de mantenimiento" marcada={!!c} alCambiar={(si) => alCambiar(si ? { nombre: '', vence: null, cubreMantenimiento: true } : null)} />
      {c ? (
        <>
          <Entrada etiqueta="Nombre del contrato" value={c.nombre} onChangeText={(nombre) => alCambiar({ ...c, nombre })} maxLength={120} error={error && c.nombre.trim().length < 2 ? 'Ponle nombre.' : undefined} />
          <EntradaFecha etiqueta="Vence el" hoy={jornada.dia} valor={c.vence} alCambiar={(vence) => alCambiar({ ...c, vence })} />
          {error && !c.vence ? <Texto role="alert" tipo="nota" color="critico">Escribe cuándo vence.</Texto> : null}
          <Casilla etiqueta="Cubre los mantenimientos" marcada={c.cubreMantenimiento} alCambiar={(cubreMantenimiento) => alCambiar({ ...c, cubreMantenimiento })} />
        </>
      ) : null}
    </View>
  )
}

/** Coordenadas, un enlace de Maps o «estoy aquí». */
function Ubicacion({ valor, alCambiar, error }: { valor: string; alCambiar: (x: string) => void; error: boolean }) {
  const [buscando, setBuscando] = useState(false), avisar = useAviso(), c = coordenadas(valor)
  const aqui = Platform.OS === 'web' && typeof navigator !== 'undefined' && !!navigator.geolocation
  const buscar = () => {
    setBuscando(true)
    navigator.geolocation.getCurrentPosition(
      (p) => { setBuscando(false); alCambiar(`${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`) },
      () => { setBuscando(false); avisar({ texto: 'No se pudo tomar la ubicación. Pega el enlace de Maps.', tono: 'critico' }) },
      { enableHighAccuracy: true, timeout: 12000 },
    )
  }
  return (
    <View style={{ gap: e[2] }}>
      <Entrada etiqueta="Ubicación" value={valor} onChangeText={alCambiar} autoCapitalize="none" autoCorrect={false} placeholder="18.48, -69.93 o enlace de Maps"
        ayuda={c ? `Leída: ${c.latitud.toFixed(4)}, ${c.longitud.toFixed(4)}` : undefined} error={error || (valor.trim().length > 6 && !c) ? 'Pon latitud y longitud, o el enlace largo de Google Maps.' : undefined} />
      {aqui ? <Boton tono="suave" icono="mapa" ocupado={buscando} onPress={buscar}>Estoy aquí</Boton> : null}
    </View>
  )
}

const GRAVEDAD: Record<Api.AvisoCompatibilidad['gravedad'], { icono: NombreIcono; color: 'tinta2' | 'atencion' | 'critico' }> = { info: { icono: 'info', color: 'tinta2' }, aviso: { icono: 'aviso', color: 'atencion' }, critica: { icono: 'critica', color: 'critico' } }
function Avisos({ avisos, todoBien }: { avisos: readonly Api.AvisoCompatibilidad[]; todoBien?: boolean }) {
  const t = useTema()
  if (!avisos.length) return todoBien ? <Fila style={{ gap: e[3], minHeight: 44 }}><Icono n="listo" color="bien" /><Texto style={{ flex: 1 }}>Los equipos se llevan bien</Texto></Fila> : null
  return (
    <View aria-live="polite" style={{ gap: e[2], backgroundColor: t.hundido, borderRadius: radio.superficie, padding: e[4] }}>
      <Titulo nivel={3}>Ojo con esto</Titulo>
      {avisos.map((a) => (
        <Fila key={a.codigo + a.texto} style={{ gap: e[3], alignItems: 'flex-start' }}>
          <View style={{ paddingTop: 1 }}><Icono n={GRAVEDAD[a.gravedad].icono} color={GRAVEDAD[a.gravedad].color} /></View>
          <Texto style={{ flex: 1 }}>{a.texto}</Texto>
        </Fila>
      ))}
    </View>
  )
}

function Creado({ r }: { r: { sistema: Api.Sistema; avisos: Api.AvisoCompatibilidad[] } }) {
  const router = useRouter()
  return (
    <Panel titulo="Perfil creado" volver="/clientes" sinBarra tope={560}
      pie={(
        <AccionesFijas>
          <Boton tono="suave" href={`/clientes/${r.sistema.id}`} onPress={() => router.replace(`/clientes/${r.sistema.id}` as Href)}>Ver la ficha</Boton>
          <Boton icono="monitoreo" onPress={() => router.replace(`/vincular?sistema=${r.sistema.id}` as Href)} style={{ flex: 1 }}>Vincular</Boton>
        </AccionesFijas>
      )}>
      <Superficie style={{ alignItems: 'center', gap: e[3], paddingVertical: e[8] }}>
        <Icono n="listo" tamano={48} color="bien" />
        <Titulo nivel={2} tipo="titulo" centro>{r.sistema.nombre}</Titulo>
        <Texto color="tinta2" centro>Ya está en la lista. Vincula el monitoreo para verlo en vivo.</Texto>
      </Superficie>
      <Avisos avisos={r.avisos} />
    </Panel>
  )
}
