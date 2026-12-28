/** Lo que pasa en un sistema, según pasa: un canal abierto por pantalla. */
import type { Api } from '@electsun/contratos'
import type { FastifyInstance } from 'fastify'
import { leToca } from './alertas.ts'
import { type Ctx, ErrorHttp } from './contexto.ts'
import { situacionDe } from './consultas/situacion.ts'
import { lecturaDe, lecturaPara } from './consultas/vivo.ts'
import { corsDeLaApp } from './movil.ts'
import { exigirAcceso, pide, tokenDe } from './acceso.ts'
import { avisar } from './tareas.ts'

export function vivoRutas(app: FastifyInstance, ctx: Ctx) {
  app.get('/api/sistemas/:id/vivo', async (req, res) => {
    const token = tokenDe(req)
    let u = await pide(ctx, req, token)
    const s = await exigirAcceso(ctx, u, (req.params as { id: string }).id)
    res.hijack()
    // Escrito a mano: lo que se puso antes en la respuesta no sale por aquí, así que el origen de la app va otra vez.
    res.raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no', ...corsDeLaApp(req.headers) })
    const enviar = (event: string, data: unknown) => res.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    let dicha = '', apagadas = [...ctx.funciones.apagadas].join()
    const situar = (x: Api.Situacion) => {
      const nueva = JSON.stringify(x)
      if (nueva !== dicha) enviar('situacion', x)
      dicha = nueva
    }
    /** La sesión y el permiso se comprueban mientras dure; de paso, lo que cambia solo con la hora. */
    const revisar = async () => {
      try {
        u = await pide(ctx, req, token)
        // Al apagar o encender una función se dice al momento: la app la quita o la vuelve a poner.
        const ahora_ = [...ctx.funciones.apagadas].join()
        if (ahora_ !== apagadas) enviar('funciones', { apagadas: [...ctx.funciones.apagadas] })
        apagadas = ahora_
        situar(await situacionDe(ctx, await exigirAcceso(ctx, u, s.id)))
      } catch (e) {
        // Con la base caída no se corta: se vuelve a mirar en el siguiente latido.
        if (e instanceof ErrorHttp) res.raw.end()
        else avisar(e as Error)
      }
    }
    const dejar = ctx.vivo.escuchar(s.id, (a) => {
      if (res.raw.writableEnded) return
      if (a.event === 'lectura') enviar(a.event, lecturaPara(a.data, u.rol))
      else if (a.event === 'alerta') { if (leToca(a.data, u.rol, ctx.funciones.apagadas)) enviar(a.event, a.para(u.rol)) }
      else if (a.event === 'situacion') situar(a.data)
      else enviar(a.event, a.data)
    }, revisar)
    const latido = setInterval(() => { res.raw.write(': vivo\n\n'); void revisar() }, 15_000)
    res.raw.on('close', () => { clearInterval(latido); dejar() })
    res.raw.write('retry: 3000\n\n')
    const lectura = await lecturaDe(ctx, s.id)
    if (lectura) enviar('lectura', lecturaPara(lectura, u.rol))
    situar(await situacionDe(ctx, s))
  })
}
