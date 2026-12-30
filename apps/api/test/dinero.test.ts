/**
 * El técnico no recibe importes. Se recorren TODAS las rutas que puede llamar, con datos de verdad: una ruta nueva sin
 * su paso aquí hace fallar la prueba, y una clave de dinero en cualquier respuesta también.
 */
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { eq } from 'drizzle-orm'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { RUTAS, type Api, type NombreApi, type Ruta } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { pdfDeEjemplo } from '../src/datos/documentos-demo.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { crearEntorno, linkDePrueba, type Entorno } from './ayuda.ts'

const CLAVE_DE_DINERO = /^(precio|subtotal|impuesto|total|moneda|monto|importe|lineas|saldo|retornoAnios)$|tarifa|ahorro|costo|precio|importe/i
const IMPORTE = /(RD|US)\$|\b(DOP|USD)\b/

/** Dónde hay dinero en una respuesta. Un campo de dinero vacío no cuenta. */
function dinero(x: unknown, donde: string): string[] {
  if (typeof x === 'string') return IMPORTE.test(x) ? [`${donde}: ${x}`] : []
  if (x === null || typeof x !== 'object') return []
  return Object.entries(x).flatMap(([k, v]) => (v !== null && CLAVE_DE_DINERO.test(k) ? [`${donde}.${k}`] : dinero(v, `${donde}.${k}`)))
}

let e: Entorno
let tecnico: string
const planta = createServer((_req, res) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(
  { activo: true, marca: 'Deye', velocidad: 1, pausado: false, horaSimulada: '2026-12-26T16:00:00.000Z', nubes: 0, redPresente: true, fallas: [] })))
beforeAll(async () => {
  await new Promise<void>((ok) => planta.listen(0, '127.0.0.1', ok))
  e = await crearEntorno({ env: { EMULADOR_URL: `http://127.0.0.1:${(planta.address() as AddressInfo).port}` } })
  tecnico = await e.entrar('tecnico')
})
afterAll(async () => {
  planta.close()
  await e.cerrar()
})

describe('el técnico no recibe importes', () => {
  it('ninguna de sus rutas trae dinero', async () => {
    const vistas: [NombreApi, unknown][] = []
    async function pide<T = any>(nombre: NombreApi, id = '', x: { cuerpo?: unknown; consulta?: string; inversor?: string; alerta?: string; vista?: string; reloj?: string } = {}): Promise<T> {
      const r: Ruta = RUTAS[nombre]
      const cuerpo = await e.ok<T>(r.metodo, r.ruta.replace(/:(id|hecho)/, id).replace(':clave', 'inicio').replace(':vista', x.vista ?? '').replace(':inversor', x.inversor ?? '').replace(':alerta', x.alerta ?? '').replace(':reloj', x.reloj ?? '') + (x.consulta ?? ''), { token: tecnico, cuerpo: x.cuerpo })
      vistas.push([nombre, cuerpo])
      return cuerpo
    }
    const casa = idDemo('casa-hibrida'), otra = idDemo('casa-inyeccion')

    // La prueba vale si hay dinero que encontrar: el cliente de esa casa sí lo ve.
    const cliente = await e.entrar('cliente')
    for (const ruta of [`/sistemas/${casa}`, `/sistemas/${casa}/historia?periodo=mes`]) expect(dinero(await e.ok('GET', ruta, { token: cliente }), ruta)).not.toEqual([])

    const nuevo = {
      cliente: { nombre: 'Cliente Ficticio', correo: 'ficticio@demo.electsun.test', telefono: null }, nombre: 'Sistema de prueba', tipo: 'hibrido', sector: 'Naco',
      latitud: 18.47, longitud: -69.92, equipos: [{ catalogoId: 'eq-inv-luxpower-sna-us-6k', cantidad: 1 }],
    }
    await pide('yo')
    await pide('funciones')
    await pide('guardarPreferencia', '', { cuerpo: { orden: ['mapa'] } })
    await pide('preferencias')
    await pide('miVista', '', { vista: 'inicio-tecnico' })
    await pide('guardarMiVista', '', { vista: 'inicio-tecnico', cuerpo: { cambios: { quitadas: ['mapa'] }, version: 0 } })
    await pide('vistaSistema', casa, { vista: 'inicio-cliente' })
    await pide('guardarMiVistaSistema', casa, { vista: 'sistema-tecnico', cuerpo: { cambios: { recogidas: ['equipos'] }, version: 0 } })
    await pide('sistemas')
    await pide('catalogo')
    await pide('revisarSistema', '', { cuerpo: nuevo })
    const creado = await pide<{ sistema: Api.Sistema }>('crearSistema', '', { cuerpo: nuevo })
    const sistema = await pide<Api.Sistema>('sistema', casa)
    await pide('cambiarEscena', casa, { cuerpo: { escena: 'villa' } })
    // El de una cuenta recién creada: la de la casa ya tiene clave, y ese enlace es cosa de la oficina.
    await pide('crearAcceso', creado.sistema.id)
    await pide('marcarAveria', casa, { cuerpo: { averiado: true, motivo: 'Prueba' } })
    await pide('marcarAveria', casa, { cuerpo: { averiado: false, motivo: '' } })
    await pide('ahora', casa)
    await pide('inversorSistema', casa, { inversor: sistema.equipos.find((q) => q.tipo === 'inversor')!.id })
    for (const periodo of ['dia', 'semana', 'mes', 'anio']) await pide('historia', casa, { consulta: `?periodo=${periodo}` })
    await pide('historiaInversores', casa, { consulta: '?strings=true' })
    await pide('salud', casa)
    await pide('alertas', casa)
    for (const n of ['clima', 'pronostico', 'rendimiento', 'ahorro', 'bateria', 'calle', 'calor', 'relojCasa', 'series', 'energiaTotal'] as const) await pide(n, casa)
    await pide('detalleSeries', casa, { consulta: '?claves=pv.potencia&desde=2026-12-26' })
    await pide('equipo', sistema.equipos[0]!.id)
    const flota = await pide<Api.Flota>('flota')
    await pide('rendimientoFlota')
    await pide('avisosLeidos', '', { cuerpo: { ids: [flota.alertas[0]!.alerta.id] } })
    await pide('registrarAparato', '', { cuerpo: { ficha: 'ficha-de-prueba-dinero-0000000000', plataforma: 'android' } })
    await pide('avisosNuevos')
    await pide('avisosVistos', '', { cuerpo: { numeros: [1] } })
    await pide('ajustesAvisos')
    await pide('guardarAvisosGeneral', '', { cuerpo: { general: { nivel: 'todo', cambios: { visitas: 'calla' }, noche: false } } })
    const regla = { nivel: 'todo', cambios: {}, noche: false }
    const grupo = (await pide<Api.AjustesAvisos>('crearGrupoAvisos', '', { cuerpo: { nombre: 'Híbridos', criterio: { de: 'filtro', tipo: 'hibrido' }, regla } })).grupos[0]!
    await pide('guardarGrupoAvisos', grupo.id, { cuerpo: { nombre: 'La casa', criterio: { de: 'lista', sistemas: [casa] }, regla } })
    await pide('guardarAvisosDeSistema', casa, { cuerpo: { mio: true, regla } })
    await pide('avisosDeSistema', casa)
    await pide('borrarGrupoAvisos', grupo.id)
    await pide('probarAviso')
    const { codigo } = await e.ok<Api.RelojPedido>('POST', '/reloj/pide', { cuerpo: { nombre: 'Reloj de prueba' } })
    await pide('mirarReloj', '', { cuerpo: { codigo } })
    const reloj = await pide<Api.Reloj>('vincularReloj', '', { cuerpo: { codigo } })
    await pide('misRelojes')
    await pide('quitarReloj', '', { reloj: reloj.id })
    for (const n of ['listaSistemas', 'listaClientes', 'listaVisitas', 'listaAlertas', 'listaEquipos'] as const) await pide(n)
    await pide('fichaCliente', idDemo('cliente:casa-hibrida'))
    await pide('buscar', '', { consulta: '?q=casa' })
    await pide('editarSistema', casa, { cuerpo: { sector: 'Naco' } })
    await pide('editarEquipo', sistema.equipos[0]!.id, { cuerpo: { notas: 'Revisado' } })
    const inst = await pide<Api.InstalacionSistema>('instalacion', casa)
    await pide('guardarInstalacion', casa, { cuerpo: { id: randomUUID(), version: inst.version, piezas: inst.piezas, cables: inst.cables, servicio: inst.servicio } })
    await pide('cambiarInstalacion', casa, { cuerpo: { cambios: [{ id: randomUUID(), cuando: e.ctx.ahora().toISOString(), que: 'servicio', datos: { amperios: 100 } }] } })
    await pide('cambiosInstalacion', casa)
    await pide('guardarDibujo', casa, { cuerpo: { forma: 'alta', sitios: null } })
    await pide('anotarLectura', casa, { cuerpo: { id: randomUUID(), ts: e.ctx.ahora().toISOString(), kwh: 1200 } })
    const placa = new FormData()
    for (const [k, x] of Object.entries({ pieza: inst.piezas[0]!.id, que: 'otra' })) placa.set(k, x)
    placa.set('archivo', new Blob([new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: '#321' } }).jpeg().toBuffer())]), 'pieza.jpg')
    await pide('subirFotoPieza', casa, { cuerpo: placa })
    await pide('visitas', casa)
    await pide('pendientes')

    const v = await pide<Api.VisitaResumen>('crearVisita', casa, { cuerpo: { tipo: 'preventiva', programada: '2026-12-27T13:00:00Z' } })
    await pide('empezarVisita', v.id)
    await guardarLectura(e.ctx, casa, e.ctx.ahora(), 'emulado', { 'pv.potencia': 1800, 'bateria.soc': 64 }, [])
    await pide('releerVisita', v.id)
    await pide('prepararVisita', v.id, { cuerpo: { llevar: { multimetro: { listo: true } } } })
    await pide('responder', v.id, { cuerpo: { respuestas: { resumen_cliente: 'Revisado.' } } })
    const archivo = new FormData()
    for (const [k, x] of Object.entries({ tipo: 'antes', campo: 'antes_paneles' })) archivo.set(k, x)
    archivo.set('archivo', new Blob([new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: '#123' } }).jpeg().toBuffer())]), 'foto.jpg')
    const foto = await pide<Api.Foto>('subirFoto', v.id, { cuerpo: archivo })
    await pide('guardarCampo', v.id, { cuerpo: { hecho: '2026-12-26T12:00:00Z', piezas: { mc4: 2 }, propuestas: { a1: { tipo: 'mejora', que: 'Protector', n: 1, por: 'No tiene' } } } })
    await pide('campoVisita', v.id)
    await pide('borrarFoto', foto.id)
    const h = await pide<Api.Hallazgo>('anotarHallazgo', v.id, { cuerpo: { tipo: 'aves', severidad: 'baja', titulo: 'Nidos', descripcion: 'Bajo los paneles' } })
    await pide('coberturaHallazgo', h.id)
    await pide('guardarCambios', v.id, { cuerpo: [{ accion: 'agregado', equipoId: null, catalogoId: 'eq-bat-hinaess-16k' }] })
    const conCambio = await pide<Api.Visita>('agregarCambio', v.id, { cuerpo: { accion: 'agregado', equipoId: null, catalogoId: 'eq-bat-hinaess-16k' } })
    await pide('quitarCambio', conCambio.cambios.at(-1)!.id!)
    const error = await e.ok<Api.Hallazgo>('POST', `/visitas/${v.id}/hallazgos`, { token: tecnico, cuerpo: { tipo: 'otro', severidad: 'baja', titulo: 'Por error', descripcion: '' } })
    await pide('quitarHallazgo', error.id)
    await pide('editarHallazgo', h.id, { cuerpo: { descartar: { motivo: 'Ya no están' } } })
    const otraVisita = await pide<Api.VisitaResumen>('crearVisita', casa, { cuerpo: { tipo: 'correctiva', programada: '2026-12-28T13:00:00Z', motivo: 'Prueba' } })
    await pide('moverVisita', otraVisita.id, { cuerpo: { programada: '2026-12-29T13:00:00Z' } })
    await pide('cancelarVisita', otraVisita.id, { cuerpo: { motivo: 'Se duplicó' } })
    await pide('visita', v.id)
    // Una visita ya completa de la siembra, reabierta para poder enviarla; y una cerrada, con su informe.
    const completa = idDemo('a:preventiva')
    await pide('visita', completa)
    await e.ctx.bd.update(t.visitas).set({ estado: 'en_curso' }).where(eq(t.visitas.id, completa))
    await pide('enviarVisita', completa)

    const { solicitud } = await pide<{ solicitud: Api.Solicitud }>('solicitar', casa, { cuerpo: { tipo: 'otro', detalle: 'Revisar' } })
    await pide('solicitudes', casa)
    await pide('atenderSolicitud', solicitud.id, { cuerpo: {} })
    await pide('deshacerAtender', solicitud.id)

    const l = await linkDePrueba(e, 'EL-DINE-0001')
    await l.publicar('estado', { enLinea: true })
    await pide('linksCercanos')
    await pide('vincular', otra, { cuerpo: { linkId: l.linkId, codigo: l.codigo, metodo: 'manual' } })
    // Con dos en el cable se dice quién es cada dirección; luego vuelve a leer uno.
    await l.publicar('estado', { enLinea: true, inversores: [1, 2] })
    const suyo = (await e.ok<Api.Sistema>('GET', `/sistemas/${otra}`, { token: tecnico })).equipos.find((q) => q.tipo === 'inversor')!.id
    await pide('decirCanales', otra, { cuerpo: { canales: [{ idModbus: 1, inversorId: suyo }] } })
    await l.publicar('estado', { enLinea: true })
    await l.cliente.subscribeAsync(`electsun/v1/${l.linkId}/orden`, { qos: 1 })
    let contestado: Promise<void> | undefined
    l.cliente.on('message', (_tema, carga) => {
      const orden = JSON.parse(carga.toString()) as { id: string; orden: string }
      if (orden.orden === 'escaneo_profundo') contestado = l.publicar('respuesta', { id: orden.id, ok: true, valores: { 'identidad.serie': 'DEMO-LEIDA-1', 'pv.potencia': 900 }, fallidas: [] })
      else void l.publicar('respuesta', { id: orden.id, ok: true })
    })
    const escaneo = await pide<Api.Escaneo>('escanear', otra)
    await contestado
    await pide('escaneo', escaneo.id)
    await pide('escaneos', otra)
    await pide('ritmoMonitoreo', otra, { cuerpo: { segundos: 10 } })
    await pide('identificarMonitoreo', otra, { cuerpo: {} })
    await pide('monitoreo', otra)
    await pide('aplicarEscaneo', escaneo.id, { cuerpo: { campos: ['Serie del inversor'] } })
    await pide('emulador', casa)
    await pide('ajustarEmulador', casa, { cuerpo: { nubes: 0.5 } })
    await pide('desvincular', otra)
    await l.cerrar()
    // Su agenda, con la visita de hoy por delante y lo que marca en la calle.
    const suya = await pide<Api.VisitaResumen>('crearVisita', casa, { cuerpo: { tipo: 'correctiva', programada: '2026-12-27T14:00:00Z', motivo: 'Prueba' } })
    const hecho = randomUUID()
    await pide('marcar', '', { cuerpo: { id: hecho, visita: suya.id, que: 'salgo', cuando: e.ctx.ahora().toISOString() } })
    expect((await pide<Api.MiAgenda>('miAgenda')).visitas.map((x) => x.id)).toContain(suya.id)
    await pide('desmarcar', hecho)
    await pide('huecos', casa)
    // Con las coordenadas a la vista no sale a internet.
    await pide('ubicarEnlace', '', { cuerpo: { enlace: 'https://maps.google.com/maps?q=18.4701,-69.9202' } })
    await pide('soltarVisita', suya.id, { cuerpo: { id: randomUUID(), dia: '2026-12-27', motivo: 'Prueba' } })
    await pide('noPuedo', '', { cuerpo: { id: randomUUID(), desde: '2026-12-27', hasta: '2026-12-27' } })
    // La ficha entera, con las cotizaciones que trae, el historial, las fotos y los strings.
    await pide('editarCircuito', casa, { cuerpo: { tramos: [{ tramo: 'calle', calibre: '6 AWG' }] } })
    const ficha = await pide<Api.FichaSistema>('fichaSistema', casa)
    expect(ficha.cotizaciones?.length).toBeGreaterThan(0)
    await pide('historial', casa, { consulta: '?porPagina=100' })
    // Una alerta por dentro, lo que pasó en un rato, y quitarla de lo que ve de un vistazo.
    const [avisada] = await e.ctx.bd.select({ id: t.alertas.id }).from(t.alertas).where(eq(t.alertas.sistemaId, casa)).limit(1)
    const deAhora = e.ctx.ahora().getTime()
    await pide('fichaAlerta', casa, { alerta: avisada!.id })
    await pide('eventos', casa, { consulta: `?desde=${new Date(deAhora - 30 * 864e5).toISOString()}&hasta=${new Date(deAhora).toISOString()}&papeles=true` })
    await pide('diasEventos', casa, { consulta: '?papeles=true' })
    await pide('ocultarAvisos', '', { cuerpo: { ids: [avisada!.id], ocultas: true } })
    await pide('fotosSistema', casa)
    await pide('stringsSistema', casa)
    // Los documentos: el de los importes ni se nombra.
    expect((await pide<Api.Documento[]>('documentos', casa)).map((d) => d.nombre)).not.toContain('Plan Cuidado')
    const papel = new FormData()
    for (const [k, v] of [['nombre', 'Plano'], ['ve', 'equipo']] as const) papel.append(k, v)
    papel.append('archivo', new Blob([new Uint8Array(pdfDeEjemplo(['Prueba']))]), 'x.pdf')
    const { id: subido } = await pide<Api.Documento>('subirDocumento', casa, { cuerpo: papel })
    await pide('editarDocumento', subido, { cuerpo: { nombre: 'Plano nuevo' } })
    await pide('quitarDocumento', subido)
    const aviso = new FormData()
    aviso.append('datos', JSON.stringify({ clienteId: randomUUID(), texto: 'Prueba', pantalla: '/hoy', sistemaId: null, visitaId: null, cuando: e.ctx.ahora().toISOString(), aparato: { agente: 'Prueba', ancho: 390, alto: 844, tema: 'dia', conSenal: true, version: 'prueba' }, errores: [] }))
    await pide('contarProblema', '', { cuerpo: aviso })
    await pide('salir')

    const suyas = Object.entries(RUTAS).filter(([, r]) => r.roles !== 'publica' && r.roles.includes('tecnico' as never)).map(([n]) => n)
    expect([...new Set(vistas.map(([n]) => n))].sort()).toEqual(suyas.sort())
    expect(vistas.flatMap(([n, cuerpo]) => dinero(cuerpo, n))).toEqual([])
    // Y la casa traía tarifa: se quedó fuera.
    expect(sistema.tarifaKwh).toBeNull()
  })

  it('cotizar, corregir, borrar y anotar la respuesta no son suyos, y la nota de una cotización no le llega', async () => {
    // El recorrido de arriba acaba cerrando la sesión.
    const admin = await e.entrar('administrador'), tecnico = await e.entrar('tecnico'), casa = idDemo('casa-hibrida')
    const lineas = [{ concepto: 'Protector', cantidad: 1, precio: 100 }]
    const c = await e.ok<Api.CotizacionCliente>('POST', `/clientes/${idDemo('cliente:casa-hibrida')}/cotizaciones`, { token: admin, cuerpo: { motivo: 'Protector', sistemaId: casa, lineas, nota: 'RD$50 de rebaja' } })
    await e.ok('POST', `/cotizaciones/${c.id}/dicho`, { token: admin, cuerpo: { acepta: false, via: 'telefono' } })
    for (const n of ['cotizarCliente', 'editarCotizacion', 'borrarCotizacion', 'anotarRespuesta'] as const) {
      const r: Ruta = RUTAS[n]
      expect((await e.pedir(r.metodo, r.ruta.replace(':id', c.id), { token: tecnico, cuerpo: r.metodo === 'DELETE' ? undefined : {} })).estado, n).toBe(403)
    }
    for (const ruta of [`/sistemas/${casa}/ficha`, '/flota', `/sistemas/${casa}/historial?porPagina=100`]) {
      const cuerpo = await e.ok('GET', ruta, { token: tecnico })
      expect(dinero(cuerpo, ruta)).toEqual([])
      expect(JSON.stringify(cuerpo), ruta).not.toMatch(/rebaja|"anotada":/)
    }
  })
})
