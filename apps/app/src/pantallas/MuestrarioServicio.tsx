import { useEffect, useMemo, useState } from 'react'
import { View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { campos, faltantes, PLANTILLA } from '@electsun/contratos/visita'
import { useDatosMuestra } from '@/datos/demo/muestra'
import { useReloj } from '@/reloj/Reloj'
import { e } from '@/tema/Tema'
import * as U from '@/ui'
import { Bloque } from './Muestrario'

/** Segunda mitad del muestrario: avisos, energía por periodos, servicios, vinculación y todo lo del técnico. */
export function PiezasServicio() {
  const m = useDatosMuestra(), { jornada: j, ahora } = useReloj(), nada = () => {}, hoy = j.dia
  const [fecha, setFecha] = useState(hoy), [periodo, setPeriodo] = useState<Api.Periodo>('mes'), [duda, setDuda] = useState(false), [q, setQ] = useState(''), [filtro, setFiltro] = useState<'todos' | 'avisos' | 'sin'>('avisos')
  const [si, setSi] = useState(true), [dia, setDia] = useState<string | null>('2025-03-14'), [dets, setDets] = useState<string[]>(['Serie del inversor']), [tipo, setTipo] = useState<U.TipoCatalogo>('panel'), [equipo, setEquipo] = useState<string | null>(null), [cat, setCat] = useState<readonly { id: string; type: string; brand: string; displayName: string }[]>([])
  const [r, setR] = useState<Record<string, Api.Respuesta>>(m.respuestas), [fotos, setFotos] = useState(m.fotos), [hall, setHall] = useState(false), [cambio, setCambio] = useState(false)
  useEffect(() => { void import('@electsun/catalogo').then((x) => setCat(x.CATALOGO)) }, [])
  const huecos = useMemo(() => campos(PLANTILLA, m.contexto), [m.contexto]), h = (id: string) => huecos.find((x) => x.campo.id === id)!, faltan = faltantes(PLANTILLA, m.contexto, r, fotos.map((f) => f.campo))
  const al: U.AlCampo = { responder: (k, v) => setR((a) => ({ ...a, [k]: v })), fotografiar: (campo, rotulo, t) => setFotos((a) => [...a, { ...m.fotos[0]!, id: `${campo}${a.length}`, campo, rotulo, tipo: t }]), quitarFoto: (id) => setFotos((a) => a.filter((f) => f.id !== id)) }
  return (
    <>
      <Bloque titulo="Estado de la casa">
        <U.RenglonEstado renglon={U.renglonDe({ tono: 'bien', casa: 'encendida', calle: 'con_luz' }, undefined)!} alAbrir={nada} />
        <U.RenglonEstado renglon={U.renglonDe({ tono: 'aviso', casa: 'encendida', calle: 'sin_luz' }, m.alertas[0])!} alAbrir={nada} />
        <U.RenglonEstado renglon={U.renglonDe({ tono: 'urgente', casa: 'encendida', calle: 'no_tiene' }, m.alertas[2])!} alAbrir={nada} />
        <U.RenglonEstado renglon={U.renglonDe({ tono: 'urgente', casa: 'encendida', calle: 'con_luz' }, m.alertas[1], null, 'hace 26 min')!} alAbrir={nada} alPedir={nada} />
      </Bloque>
      <Bloque titulo="Encabezado, etiquetas y avisos">
        <U.Encabezado titulo="Informe del 18 de septiembre" detalle="Mantenimiento" alVolver={nada} accion={<U.BotonIcono plano n="documento" etiqueta="Descargar" />} />
        <U.Fila style={{ gap: e[2], flexWrap: 'wrap' }}><U.Etiqueta>Programada</U.Etiqueta><U.Etiqueta tono="viva">En curso</U.Etiqueta><U.Etiqueta tono="bien">Hecha</U.Etiqueta><U.Etiqueta tono="atencion">Pronto</U.Etiqueta><U.Etiqueta tono="critico">Urgente</U.Etiqueta></U.Fila>
        <View style={{ gap: e[2], alignItems: 'flex-start' }}><U.Pastilla quieta b={{ texto: 'Guardado' }} /><U.Pastilla quieta b={{ texto: 'Foto quitada', accion: { texto: 'Deshacer', hacer: nada } }} /></View>
        <U.Boton tono="suave" onPress={() => setDuda(true)} style={{ alignSelf: 'flex-start' }}>Desvincular el equipo</U.Boton>
        <U.Confirmar abierta={duda} alCerrar={() => setDuda(false)} alConfirmar={() => setDuda(false)} titulo="Desvincular el equipo" detalle="Dejaremos de recibir datos de esta casa. Lo que ya está guardado se queda." accion="Desvincular" />
      </Bloque>
      <Bloque titulo="Periodos, comparación y ahorro">
        <U.Segmentos etiqueta="Periodo" opciones={[{ valor: 'dia', etiqueta: 'Día' }, { valor: 'semana', etiqueta: 'Semana' }, { valor: 'mes', etiqueta: 'Mes' }, { valor: 'anio', etiqueta: 'Año' }]} valor={periodo} alCambiar={setPeriodo} />
        <U.NavegarPeriodo periodo={periodo} fecha={fecha} hoy={hoy} desde="2025-03-14" alCambiar={setFecha} />
        <View style={{ gap: 6 }}><U.Cifra c={{ valor: '842', unidad: 'kWh' }} tipo="cifraGrande" /><U.Comparacion valor={842} antes={748} que="que el mes pasado" /><U.Comparacion valor={702} antes={748} que="que el mes pasado" /><U.Comparacion valor={750} antes={748} que="que el mes pasado" /></View>
        <U.Ahorro monto={7315} tarifa={11.5} /><U.Ahorro monto={null} />
      </Bloque>
      <Bloque titulo="El día como río"><U.RioDia puntos={m.dia.puntos} totales={m.dia.totales} jornada={j} ancho={320} sinLuz={[[1010, 1100]]} /></Bloque>
      <Bloque titulo="Evolución de la salud"><U.EvolucionSalud historial={m.historial} /></Bloque>
      <Bloque titulo="Pedir ayuda y seguimiento">
        <U.ResumenSolicitud tipo="problema" detalle="Anoche se apagó dos veces." sistema="Casa Arroyo Hondo" alerta={m.alertas[1]} equipo={m.equipos[1]} />
        <U.Seguimiento solicitud={m.solicitudes[0]!} ahora={ahora()} /><U.Seguimiento solicitud={m.solicitudes[1]!} ahora={ahora()} />
      </Bloque>
      <Bloque titulo="Cotización y factura" suelto><View style={{ gap: e[4] }}><U.TarjetaCotizacion cotizacion={m.cotizaciones[0]!} alResponder={nada} /><U.TarjetaCotizacion cotizacion={m.cotizaciones[1]!} /><U.TarjetaFactura factura={m.factura} alPagar={nada} /></View></Bloque>
      <Bloque titulo="Vincular">
        <U.LectorQR alLeer={() => true} />
        <U.Cercanos buscando links={[{ linkId: 'EL-DEMO-0002', metodo: 'wifi', senal: -54, inversor: 'LuxpowerTek LXP-LB-US 8K', simulado: true }, { linkId: 'EL-DEMO-0003', metodo: 'bluetooth', senal: -81, inversor: null, simulado: true }]} alElegir={nada} />
        <U.ProgresoVinculo etapas={[{ nombre: 'Link encontrado', estado: 'listo' }, { nombre: 'Conectado al inversor', estado: 'listo', detalle: 'LuxpowerTek LXP-LB-US 8K' }, { nombre: 'Primera lectura', estado: 'en_curso', detalle: 'Puede tardar un minuto' }, { nombre: 'Listo', estado: 'pendiente' }]} />
        <U.ProgresoVinculo etapas={[{ nombre: 'Link encontrado', estado: 'listo' }, { nombre: 'El inversor no responde', estado: 'fallo', detalle: 'Revisa el cable entre el Link y el inversor.' }]} />
        <U.Detectado filas={m.escaneo.deducido} elegidos={dets} alCambiar={setDets} />
      </Bloque>
      <Bloque titulo="Técnico: lista de clientes">
        <U.Buscador valor={q} alCambiar={setQ} etiqueta="Buscar cliente, sector o equipo" />
        <U.Filtros etiqueta="Filtro" valor={filtro} alCambiar={setFiltro} opciones={[{ valor: 'todos', etiqueta: 'Todos', cuantos: 48 }, { valor: 'avisos', etiqueta: 'Con avisos', cuantos: 5 }, { valor: 'sin', etiqueta: 'Sin conectar', cuantos: 3 }]} />
        <U.Lista>{m.clientes.map((s) => <U.FilaCliente key={s.id} sistema={s} alAbrir={nada} />)}</U.Lista>
      </Bloque>
      <Bloque titulo="Técnico: visita del día" suelto><View style={{ gap: e[3] }}><U.VisitaDelDia destacada visita={m.delDia[0]!} alEmpezar={nada} /><U.Superficie style={{ paddingVertical: e[2] }}><U.Lista>{m.delDia.slice(1).map((v) => <U.VisitaDelDia key={v.id} visita={v} alEmpezar={nada} />)}</U.Lista></U.Superficie></View></Bloque>
      <Bloque titulo="Técnico: campos de la visita">
        <U.LecturaTomada lectura={m.lectura} alTomar={nada} />
<U.CamposPaso huecos={['antes_paneles', 'antes_inversor', 'cielo', 'potencia_fv', 'suciedad', 'tierra_ok', 'terminales_ok', 'v_l1_l2'].map(h)} respuestas={r} fotos={fotos} lectura={m.lectura} faltan={new Set(['antes_inversor'])} {...al} />
      </Bloque>
      <Bloque titulo="Técnico: medidas por string"><U.CamposPaso huecos={huecos.filter((x) => x.campo.repetirPor === 'string')} respuestas={r} fotos={fotos} faltan={new Set(faltan.map((f) => f.campo))} {...al} /></Bloque>
      <Bloque titulo="Técnico: hallazgos y cambios">
        <U.Lista>{m.hallazgos.map((x) => <U.FilaHallazgo key={x.id} hallazgo={x} />)}</U.Lista>
        <U.Boton tono="suave" icono="mas" onPress={() => setHall(true)}>Anotar un hallazgo</U.Boton><U.EditorHallazgo abierta={hall} alCerrar={() => setHall(false)} alGuardar={nada} />
        <U.CambiosEquipo cambios={m.cambios} alQuitar={nada} alAgregar={() => setCambio(true)} /><U.EditorCambio abierta={cambio} alCerrar={() => setCambio(false)} instalados={m.equipos} catalogo={cat} alGuardar={nada} />
      </Bloque>
      <Bloque titulo="Técnico: guardado y lo que falta">
        <View><U.EstadoGuardado estado={{ pendientes: [], enviando: false, sinInternet: false, rechazos: [] }} /><U.EstadoGuardado estado={{ pendientes: m.pendientes, enviando: true, sinInternet: false, rechazos: [] }} /><U.EstadoGuardado alReintentar={nada} estado={{ pendientes: m.pendientes, enviando: false, sinInternet: true, rechazos: [] }} /></View>
        <U.Faltantes faltan={faltan.slice(0, 5)} alIr={nada} />
        <U.AccionesFijas aviso="Faltan 5 cosas"><U.Boton tono="suave" style={{ flex: 1 }}>Atrás</U.Boton><U.Boton style={{ flex: 2 }}>Siguiente</U.Boton></U.AccionesFijas>
      </Bloque>
      <Bloque titulo="Técnico: lecturas del inversor"><U.TablaLecturas secciones={m.escaneo.secciones} /></Bloque>
      <Bloque titulo="Fotos"><U.AntesDespues antes={{ id: 'a', url: m.fotos[0]!.url, rotulo: 'Paneles' }} despues={{ id: 'b', url: m.fotoNoche, rotulo: 'Paneles' }} /><U.Fotos fotos={m.fotos.map(U.tituloFoto)} /></Bloque>
      <Bloque titulo="Catálogo, fecha y casilla">
        <U.SelectorCatalogo equipos={cat} tipo={tipo} alTipo={setTipo} valor={equipo} alElegir={(x) => setEquipo(x.id)} alto={260} cargando={!cat.length} />
        <U.EntradaFecha etiqueta="Instalado el" valor={dia} alCambiar={setDia} hoy={hoy} /><U.Casilla etiqueta="El contrato cubre el mantenimiento" marcada={si} alCambiar={setSi} />
      </Bloque>
    </>
  )
}
