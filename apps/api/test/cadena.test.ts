/** La cadena entera: alerta → solicitud → visita → hallazgo → cotización → factura → salud. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { abrirAlerta } from '../src/alertas.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { campos, PLANTILLA } from '@electsun/contratos/visita'
import { eq } from 'drizzle-orm'
import { crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno
let cliente: string, tecnico: string, admin: string
const sistema = idDemo('casa-hibrida')
beforeAll(async () => {
  e = await crearEntorno()
  cliente = await e.entrar('cliente')
  tecnico = await e.entrar('tecnico')
  admin = await e.entrar('administrador')
})
afterAll(() => e.cerrar())

const salud = () => e.ok<Api.Salud>('GET', `/sistemas/${sistema}/salud`, { token: cliente })
const formulario = (datos: Buffer, campo: string, tipo = 'antes') => {
  const f = new FormData()
  f.set('tipo', tipo)
  f.set('campo', campo)
  f.set('rotulo', 'Prueba')
  f.set('archivo', new Blob([new Uint8Array(datos)]), 'foto.jpg')
  return f
}

describe('cadena de servicio', () => {
  let alerta: string, solicitud: Api.Solicitud, visita: Api.Visita, hallazgoInversor: string, hallazgoAves: string, saludAntes: number
  let conGps: Buffer

  it('1. una alerta del equipo baja la salud', async () => {
    saludAntes = (await salud()).puntaje!
    await abrirAlerta(e.ctx, sistema, { codigo: 'falla.E031', clase: 'equipo', asunto: 'falla_equipo', gravedad: 'critica', titulo: 'El inversor reporta una falla', detalle: 'Escríbenos.', accion: 'contactar', tecnico: 'E031' }, e.ctx.ahora())
    alerta = (await e.ok<Api.Alerta[]>('GET', `/sistemas/${sistema}/alertas?activas=true`, { token: cliente })).find((a) => a.codigo === 'falla.E031')!.id
    expect((await salud()).puntaje).toBeLessThan(saludAntes)
  })

  it('2. la solicitud lleva la alerta y el equipo, y escribe el WhatsApp', async () => {
    const r = await e.ok('POST', `/sistemas/${sistema}/solicitudes`, { token: cliente, cuerpo: { tipo: 'problema', detalle: 'Se apagó.' } })
    solicitud = r.solicitud
    const inversor = (await e.ok<Api.Sistema>('GET', `/sistemas/${sistema}`, { token: cliente })).equipos.find((x) => x.tipo === 'inversor')!
    expect(solicitud).toMatchObject({ alertaId: alerta, equipoId: inversor.id, estado: 'enviada' })
    const url = new URL(r.whatsapp)
    expect(url.origin + url.pathname).toBe('https://wa.me/18090000000')
    expect(url.searchParams.get('text')).toContain(`Equipo: ${inversor.marca} ${inversor.modelo}.`)
    expect(url.searchParams.get('text')).toContain('El inversor reporta una falla')
  })

  it('3. la visita correctiva nace sabiendo el motivo', async () => {
    const v = await e.ok<Api.VisitaResumen>('POST', `/sistemas/${sistema}/visitas`, {
      token: tecnico, cuerpo: { tipo: 'correctiva', programada: '2026-12-27T13:00:00Z', solicitudId: solicitud.id },
    })
    expect(v).toMatchObject({ estado: 'programada', solicitudId: solicitud.id, alertaId: alerta, motivo: 'Se apagó.' })
    expect((await e.ok('GET', `/sistemas/${sistema}/solicitudes`, { token: cliente }))[0].estado).toBe('en_proceso')
    expect((await e.ok('GET', '/visitas/pendientes', { token: tecnico })).map((x: any) => x.id)).toContain(v.id)
    await guardarLectura(e.ctx, sistema, e.ctx.ahora(), 'emulado', { 'pv.potencia': 6400, 'bateria.soc': 81 }, [])
    visita = await e.ok<Api.Visita>('POST', `/visitas/${v.id}/empezar`, { token: tecnico })
    expect(visita.estado).toBe('en_curso')
    // La lectura del inversor rellena sola lo que puede.
    expect(visita.lecturaInversor).not.toBeNull()
    expect(visita.respuestas.potencia_fv).toBeTypeOf('number')
  })

  it('4. enviar a medias da 422 con la lista de lo que falta', async () => {
    const r = await e.pedir('POST', `/visitas/${visita.id}/enviar`, { token: tecnico })
    expect(r.estado).toBe(422)
    expect(r.cuerpo.faltan.map((f: any) => f.campo)).toEqual(expect.arrayContaining(['sitio_seguro', 'antes_paneles']))
  })

  it('5. las fotos se comprueban, pierden los metadatos y quedan con huella', async () => {
    conGps = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#335' } })
      .withExif({ IFD0: { Copyright: 'ubicacion-secreta' }, IFD3: { GPSLatitudeRef: 'N' } }).jpeg().toBuffer()
    expect(conGps.includes('ubicacion-secreta')).toBe(true)
    const falsa = await e.pedir('POST', `/visitas/${visita.id}/fotos`, { token: tecnico, cuerpo: formulario(Buffer.from('<svg/>'), 'antes_paneles') })
    expect(falsa.estado).toBe(415)
    const enorme = await e.pedir('POST', `/visitas/${visita.id}/fotos`, { token: tecnico, cuerpo: formulario(Buffer.alloc(16 * 1024 * 1024), 'antes_paneles') })
    expect(enorme.estado).toBe(413)
    const foto = await e.ok<Api.Foto>('POST', `/visitas/${visita.id}/fotos`, { token: tecnico, cuerpo: formulario(conGps, 'antes_paneles') })
    const [fila] = await e.ctx.bd.select().from(t.fotos).where(eq(t.fotos.id, foto.id))
    const guardada = await readFile(join(e.carpeta, 'fotos', fila!.archivo))
    expect(guardada.includes('ubicacion-secreta')).toBe(false)
    expect((await sharp(guardada).metadata()).exif).toBeUndefined()
    const { createHash } = await import('node:crypto')
    expect(foto.sha256).toBe(createHash('sha256').update(guardada).digest('hex'))
    expect((await e.pedir('GET', foto.url.slice(4))).estado).toBe(401)
    expect((await e.pedir('GET', foto.url.slice(4), { cabeceras: { cookie: `sesion=${tecnico}` } })).estado).toBe(200)
    expect((await e.pedir('GET', foto.url.slice(4), { token: cliente })).estado).toBe(404)
  })

  it('6. la visita completa: borradores mezclados, hallazgos sugeridos y envío', async () => {
    const responder = (respuestas: Record<string, unknown>) => e.pedir('PUT', `/visitas/${visita.id}/respuestas`, { token: tecnico, cuerpo: { respuestas } })
    expect((await responder({ sitio_seguro: 'quizás' })).estado).toBe(400)
    expect((await responder({ inventado: 1 })).estado).toBe(400)

    const s = await e.ok<Api.Sistema>('GET', `/sistemas/${sistema}`, { token: tecnico })
    const bateria = s.equipos.filter((x) => x.tipo === 'bateria').map((x) => ({ id: x.id, nombre: x.modelo }))
    const huecos = campos(PLANTILLA, { tipo: 'hibrido', string: s.strings.map((x) => ({ id: x.id, nombre: x.nombre })), bateria })
    const respuestas: Record<string, unknown> = {}
    for (const { campo, clave } of huecos) {
      if (campo.tipo === 'si_no') respuestas[clave] = true
      else if (campo.tipo === 'opcion') respuestas[clave] = campo.opciones![0]!.valor
      else if (campo.tipo === 'texto') respuestas[clave] = 'Cambiado el fusible.'
      else if (campo.tipo !== 'foto' && campo.obligatorio) respuestas[clave] = campo.id.startsWith('v_l1_l2') ? 238 : campo.id.startsWith('v_l') ? 119 : campo.id === 'frecuencia' ? 60 : campo.id === 'soc' ? 80 : campo.id === 'string_corriente' ? 10 : 12
    }
    respuestas.v_l1_n = { noMedido: 'Sin luz de la calle' }
    respuestas.sin_fallas = false
    respuestas.sombras = 'vegetacion'
    respuestas.pico_potencia = 8
    respuestas.sin_danos = false
    respuestas.recomendacion = 'Poner un protector de sobretensión.'
    expect((await responder(respuestas)).estado).toBe(200)
    // Se mezcla: corregir un campo no borra los demás, y su borrador de hallazgo desaparece.
    const v = (await responder({ sin_danos: true })).cuerpo as Api.Visita
    expect(v.respuestas.sombras).toBe('vegetacion')
    expect(v.hallazgos.map((h) => h.titulo).sort()).toEqual(['El inversor tiene una falla activa', 'Hay sombras sobre los paneles', 'Poner un protector de sobretensión.'])
    expect(v.hallazgos.find((h) => h.titulo.startsWith('Poner'))).toMatchObject({ tipo: 'mejora', estado: 'abierto' })

    for (const { campo, clave } of huecos) {
      if (campo.tipo === 'foto' && clave !== 'antes_paneles') await e.ok('POST', `/visitas/${visita.id}/fotos`, { token: tecnico, cuerpo: formulario(conGps, clave, clave.startsWith('despues') ? 'despues' : 'antes') })
    }
    const sinFotoDeHallazgo = await e.pedir('POST', `/visitas/${visita.id}/enviar`, { token: tecnico })
    expect(sinFotoDeHallazgo.cuerpo.faltan.map((f: any) => f.campo).sort()).toEqual(['sin_fallas', 'sombras'])
    for (const c of ['sin_fallas', 'sombras']) await e.ok('POST', `/visitas/${visita.id}/fotos`, { token: tecnico, cuerpo: formulario(conGps, c, 'danio') })

    const inversor = await e.ok<Api.Hallazgo>('POST', `/visitas/${visita.id}/hallazgos`, { token: tecnico, cuerpo: { tipo: 'inversor', severidad: 'alta', titulo: 'Placa del inversor dañada', descripcion: 'E031 repetido.' } })
    hallazgoInversor = inversor.id
    await e.ok('POST', `/visitas/${visita.id}/fotos`, { token: tecnico, cuerpo: formulario(conGps, `hallazgo:${inversor.id}`, 'danio') })
    hallazgoAves = (await e.ok('POST', `/visitas/${visita.id}/hallazgos`, { token: tecnico, cuerpo: { tipo: 'aves', severidad: 'media', titulo: 'Nidos bajo los paneles', descripcion: 'Limpiar.' } })).id

    visita = await e.ok<Api.Visita>('POST', `/visitas/${visita.id}/enviar`, { token: tecnico })
    expect(visita).toMatchObject({ estado: 'pendiente_validacion', avance: 1 })
    expect(visita.salud).toBeTypeOf('number')
    expect((await responder({ sombras: 'sin_sombras' })).estado).toBe(409)
    // Todavía no se cotiza ni lo ve el cliente.
    expect((await e.pedir('POST', `/hallazgos/${hallazgoInversor}/cotizacion`, { token: admin, cuerpo: { lineas: [{ concepto: 'x', cantidad: 1, precio: 1 }] } })).estado).toBe(409)
    expect((await e.pedir('GET', `/visitas/${visita.id}`, { token: cliente })).estado).toBe(404)
  })

  it('7. al cerrar se actualiza todo de una vez y queda bloqueada', async () => {
    const cerrar = (cuerpo: object) => e.pedir('POST', `/visitas/${visita.id}/cerrar`, { token: admin, cuerpo })
    expect((await cerrar({ resumen: 'Arreglado.', salud: 10, motivo: null })).cuerpo.codigo).toBe('falta_motivo')
    // Sigue pendiente una avería grave, la placa del inversor: la nota entera no sale sin decir por qué.
    const propuesta = visita.propuesta!.salud!
    expect(propuesta).toBe(Math.min(visita.salud!, 74))
    expect(visita.salud).toBeGreaterThan(74)
    expect((await cerrar({ resumen: 'Arreglado.', salud: visita.salud, motivo: null })).cuerpo.codigo).toBe('falta_motivo')
    await e.ok('POST', `/sistemas/${sistema}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: '2027-01-05T13:00:00Z', alertaId: alerta } })
    const antes = await salud()
    const r = await cerrar({ resumen: 'Cambiamos el fusible.', salud: propuesta, motivo: null })
    // Es una reparación: la próxima visita sigue siendo la que ya había en la agenda.
    expect(r.cuerpo).toMatchObject({ estado: 'cerrada', resumen: 'Cambiamos el fusible.', proxima: '2027-02-12' })
    expect((await e.ok('GET', `/sistemas/${sistema}/solicitudes`, { token: cliente }))[0].estado).toBe('cerrada')
    const despues = await salud()
    expect(despues.ultimaVisita).toMatchObject({ visitaId: visita.id, puntaje: propuesta })
    expect(despues.historial.at(-1)!.puntaje).toBe(despues.puntaje)
    expect(antes.ultimaVisita!.visitaId).not.toBe(visita.id)
    const historial = await e.ok('GET', `/sistemas/${sistema}/visitas`, { token: cliente })
    expect(historial.filter((v: any) => v.estado === 'cerrada')[0].id).toBe(visita.id)
    // Cerrar no pone fecha a nada: el mantenimiento que toca se agenda cuando la oficina lo decide.
    expect(historial.filter((v: any) => v.estado === 'programada')).toEqual([])
    expect((await e.ok('GET', `/visitas/${visita.id}`, { token: cliente })).fotos.length).toBeGreaterThan(5)
    for (const [metodo, ruta] of [['PUT', 'respuestas'], ['POST', 'hallazgos'], ['POST', 'fotos'], ['POST', 'empezar'], ['POST', 'enviar']] as const) {
      const cuerpo = ruta === 'fotos' ? formulario(conGps, 'antes_paneles') : ruta === 'respuestas' ? { respuestas: {} } : ruta === 'hallazgos' ? { tipo: 'otro', severidad: 'baja', titulo: 'x', descripcion: 'x' } : undefined
      expect((await e.pedir(metodo, `/visitas/${visita.id}/${ruta}`, { token: admin, cuerpo })).estado, ruta).toBe(409)
    }
    expect((await cerrar({ resumen: 'otra vez', salud: null, motivo: 'x' })).estado).toBe(409)
  })

  it('8. se consulta garantía y contrato antes de poner precio', async () => {
    const cobertura = (id: string) => e.ok<Api.Cobertura>('GET', `/hallazgos/${id}/cobertura`, { token: tecnico })
    expect(await cobertura(hallazgoInversor)).toMatchObject({ cubierto: 'garantia' })
    expect(await cobertura(hallazgoAves)).toMatchObject({ cubierto: 'contrato' })
    expect(await cobertura(idDemo('a:mejora'))).toMatchObject({ cubierto: null })
  })

  it('9. hallazgo → cotización → factura', async () => {
    const lineas = [{ concepto: 'Reemplazo de placa', cantidad: 1, precio: 12_000 }]
    const cotizar = (id: string) => e.pedir('POST', `/hallazgos/${id}/cotizacion`, { token: admin, cuerpo: { lineas } })
    const cubierta = (await cotizar(hallazgoInversor)).cuerpo as Api.Cotizacion
    expect(cubierta).toMatchObject({ cubierto: 'garantia', subtotal: 12_000, total: 0, hallazgoId: hallazgoInversor, visitaId: visita.id, estado: 'enviada' })
    expect((await cotizar(hallazgoInversor)).estado).toBe(409)

    const aceptar = (id: string, acepta = true) => e.pedir('POST', `/cotizaciones/${id}/respuesta`, { token: cliente, cuerpo: { acepta } })
    expect((await aceptar(cubierta.id)).cuerpo.estado).toBe('aceptada')
    expect((await aceptar(cubierta.id)).estado).toBe(409)
    const mejora = (await aceptar(idDemo('cot:a'))).cuerpo as Api.Cotizacion
    expect(mejora.total).toBeCloseTo(10_620, 2)
    const facturas = await e.ok<Api.Factura[]>('GET', `/sistemas/${sistema}/facturas`, { token: cliente })
    expect(facturas.find((f) => f.cotizacionId === cubierta.id)).toMatchObject({ estado: 'cubierta', total: 0, visitaId: visita.id })
    expect(facturas.find((f) => f.cotizacionId === mejora.id)).toMatchObject({ estado: 'pendiente' })
    expect(new Set(facturas.map((f) => f.numero)).size).toBe(facturas.length)

    // Rechazar devuelve el hallazgo a abierto.
    const otra = (await cotizar(hallazgoAves)).cuerpo as Api.Cotizacion
    await aceptar(otra.id, false)
    const h = (await e.ok<Api.Visita>('GET', `/visitas/${visita.id}`, { token: admin })).hallazgos.find((x) => x.id === hallazgoAves)!
    expect(h.estado).toBe('abierto')
  })

  it('10. una visita nacida del hallazgo lo resuelve al cerrarse', async () => {
    const v = await e.ok('POST', `/sistemas/${sistema}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: '2027-01-08T13:00:00Z', hallazgoId: hallazgoAves } })
    expect(v.motivo).toBe('Nidos bajo los paneles')
    const ajeno = await e.pedir('POST', `/sistemas/${idDemo('casa-deye')}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: '2027-01-08T13:00:00Z', hallazgoId: hallazgoAves } })
    expect(ajeno.estado).toBe(400)
  })

  it('las garantías y el contrato por vencer avisan sin tocar la salud', async () => {
    const todas = await e.ok<Api.Alerta[]>('GET', `/sistemas/${sistema}/alertas?activas=true`, { token: cliente })
    expect(todas.find((a) => a.codigo === 'contrato')).toMatchObject({ gravedad: 'info', titulo: 'Tu contrato está por vencer' })
    const gazcue = await e.ok<Api.Alerta[]>('GET', `/sistemas/${idDemo('casa-inyeccion')}/alertas?activas=true`, { token: admin })
    expect(gazcue.some((a) => a.codigo.startsWith('garantia.'))).toBe(true)
    const s = await e.ok<Api.Sistema>('GET', `/sistemas/${idDemo('casa-deye')}`, { token: admin })
    expect(s.equipos.flatMap((x) => x.garantias.map((g) => g.estado))).toContain('vencida')
    expect(s.escena).toBe('finca')
  })
})

describe('perfil a mano', () => {
  const entrada = {
    cliente: { nombre: 'Pedro Demo', correo: 'pedro@demo.electsun.test', telefono: null }, nombre: 'Casa de prueba', tipo: 'inyeccion', sector: 'Naco',
    latitud: 18.47, longitud: -69.93, instalado: '2026-12-01',
    equipos: [{ catalogoId: 'eq-inv-solis-s6-gr1p3k', cantidad: 1 }],
    strings: [{ mppt: 1, nombre: 'S1', panelCatalogoId: 'eq-mod-cs-590', enSerie: 12 }],
  }
  it('avisa sin bloquear, y el técnico que lo crea queda asignado', async () => {
    const avisos = await e.ok('POST', '/sistemas/revisar', { token: tecnico, cuerpo: entrada })
    expect(avisos.map((a: any) => a.codigo)).toContain('mppt_rango')
    const r = await e.ok('POST', '/sistemas', { token: tecnico, cuerpo: entrada })
    expect(r.avisos.length).toBeGreaterThan(0)
    expect(r.sistema).toMatchObject({ escena: 'casa', potenciaKwp: 7.08, situacion: expect.objectContaining({ frase: 'Tu sistema aún no está conectado' }), salud: null, cliente: 'Pedro Demo' })
    expect((await e.ok('GET', '/sistemas', { token: tecnico })).map((s: any) => s.id)).toContain(r.sistema.id)
    const escena = await e.ok('PUT', `/sistemas/${r.sistema.id}/escena`, { token: tecnico, cuerpo: { escena: 'comercio' } })
    expect(escena.escena).toBe('comercio')
    expect((await e.pedir('POST', '/sistemas', { token: tecnico, cuerpo: { ...entrada, equipos: [{ catalogoId: 'no-existe', cantidad: 1 }] } })).estado).toBe(400)
  })
  it('el catálogo no trae precios y el emulador apagado se dice', async () => {
    const c = await e.ok('GET', '/catalogo?tipo=battery', { token: tecnico })
    expect(c.length).toBeGreaterThan(0)
    expect(JSON.stringify(c)).not.toMatch(/price|precio|cost/i)
    const config = e.config as { emuladorUrl: string }
    config.emuladorUrl = 'http://127.0.0.1:9'
    expect((await e.pedir('GET', `/sistemas/${sistema}/emulador`, { token: tecnico })).estado).toBe(503)
  })
})
