/** Pantallas del cliente y vinculación: `node herramientas/capturas.mjs <salida> '^c-'` (o `'^c-energia'`, etc.). */
export default (caso, { H }) => {
  const TAM = ['corto', 'movil', 'tabletaH', 'portatil']
  const todas = (n, ruta, horas = ['1200', '1820', '2200'], tam = TAM, o = {}) => { for (const t of tam) for (const k of horas) caso(`c-${n}-${k}-${t}`, t, `${ruta}${ruta.includes('?') ? '&' : '?'}hora=${H[k]}`, o) }
  const slider = async (p, tecla, veces) => { await p.locator('[role=slider]').focus(); for (let i = 0; i < veces; i++) await p.keyboard.press(tecla); await p.waitForTimeout(900) }

  todas('energia', '/energia')
  todas('energia-semana', '/energia?periodo=semana', ['1200', '2200'], ['movil', 'portatil'])
  todas('energia-mes', '/energia?periodo=mes&fecha=2026-11-10', ['1200'], ['corto', 'movil', 'portatil'])
  todas('energia-anio', '/energia?periodo=anio', ['1200'], ['movil', 'portatil'])
  todas('energia-leyendo', '/energia', ['2200'], ['movil', 'portatil'], { antes: (p) => slider(p, 'PageDown', 9) })
  todas('energia-columna', '/energia?periodo=semana', ['1200'], ['movil', 'portatil'], { antes: (p) => slider(p, 'ArrowLeft', 2) })
  todas('energia-apagon', '/energia?estado=apagon', ['2200'], ['movil', 'portatil'])
  todas('energia-sinluz', '/energia?periodo=semana&estado=apagon', ['2200'], ['movil', 'corto', 'portatil'], { antes: async (p) => { await slider(p, 'End', 1) } })
  todas('energia-sin-conexion', '/energia?estado=sin_conexion', ['1820'], ['movil'])
  todas('energia-inyeccion', '/energia?sistema=inyeccion', ['1200'], ['movil'])
  todas('energia-aislado', '/energia?sistema=aislado', ['2200'], ['movil'])
  todas('energia-sin-monitoreo', '/energia?estado=sin_monitoreo', ['1200'], ['movil'])
  todas('energia-cargando', '/energia?estado=cargando', ['1200'], ['movil'])
  todas('energia-error', '/energia?estado=error', ['1200'], ['movil'])

  // ── Mi sistema, sus equipos, salud y lo que cuelga de ahí. Identificadores de la demostración (ficticios). ──
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
  const tres = ['1200', '1820', '2200'], dos = ['1200', '2200']
  todas('sistema', '/sistema', tres)
  todas('sistema-aislado', '/sistema?sistema=aislado', ['1200'], ['movil', 'portatil'])
  todas('sistema-inyeccion', '/sistema?sistema=inyeccion', ['2200'], ['movil', 'portatil'])
  todas('sistema-sin-monitoreo', '/sistema?estado=sin_monitoreo', ['1200'], ['movil', 'portatil'])
  todas('sistema-sin-conexion', '/sistema?estado=sin_conexion', ['1820'], ['movil'])
  todas('sistema-apagon', '/sistema?estado=apagon', ['2200'], ['movil'])
  todas('sistema-cargando', '/sistema?estado=cargando', ['1200'], ['movil'])
  todas('sistema-error', '/sistema?estado=error', ['1200'], ['movil'])
  todas('equipo-bateria', `/sistema/equipo/${id(1013)}`, dos)
  todas('equipo-panel', `/sistema/equipo/${id(1011)}`, ['1200'], ['movil', 'portatil'])
  todas('equipo-inversor', `/sistema/equipo/${id(1012)}?estado=falla`, ['1200'], ['movil', 'portatil'])
  todas('salud', '/sistema/salud', dos)
  todas('salud-falla', '/sistema/salud?estado=falla', ['1200'], ['movil', 'portatil'])
  todas('salud-apagon', '/sistema/salud?estado=apagon', ['2200'], ['movil'])
  todas('salud-sin-monitoreo', '/sistema/salud?estado=sin_monitoreo', ['1200'], ['movil'])
  todas('salud-aislado', '/sistema/salud?sistema=aislado', ['1200'], ['movil'])
  todas('salud-cargando', '/sistema/salud?estado=cargando', ['1200'], ['movil'])
  todas('salud-error', '/sistema/salud?estado=error', ['1200'], ['movil'])
  todas('informe', `/sistema/visita/${id(501)}`, dos)
  todas('informe-fotos', `/sistema/visita/${id(501)}`, ['1200'], ['movil', 'tabletaH', 'portatil'], { antes: async (p) => { await p.getByText('Después', { exact: true }).first().scrollIntoViewIfNeeded(); await p.waitForTimeout(700) } })
  todas('informe-programada', `/sistema/visita/${id(502)}`, ['1200'], ['movil'])
  todas('alerta-falla', `/sistema/alerta/${id(9004)}?estado=falla`, dos, ['movil', 'portatil', 'corto'])
  todas('alerta-apagon', `/sistema/alerta/${id(9001)}?estado=apagon`, ['2200'], ['movil'])
  todas('alerta-pasada', `/sistema/alerta/${id(9003)}`, ['1200'], ['movil'])
  todas('cotizacion', `/sistema/cotizacion/${id(8001)}`, dos, ['movil', 'portatil', 'corto'])
  todas('cotizacion-cubierta', `/sistema/cotizacion/${id(8002)}`, ['1200'], ['movil'])

  // ── Ayuda y la solicitud antes de salir ──
  todas('ayuda', '/ayuda', tres)
  todas('ayuda-falla', '/ayuda?estado=falla', ['1200'], ['corto', 'movil', 'portatil'])
  todas('ayuda-cargando', '/ayuda?estado=cargando', ['1200'], ['movil'])
  todas('ayuda-error', '/ayuda?estado=error', ['1200'], ['movil'])
  todas('pedir', '/ayuda/problema?estado=falla', dos)
  todas('pedir-equipo', `/ayuda/garantia?equipo=${id(1013)}`, ['1200'], ['movil'])
  const enviar = async (p) => { await p.getByRole('button', { name: 'Enviar por WhatsApp' }).click(); await p.waitForTimeout(900) }
  todas('pedir-hecha', '/ayuda/mantenimiento', ['1200'], ['movil', 'portatil'], { antes: enviar })

  // ── Vincular, de la elección a la casa encendida ──
  const boton = (p, n) => p.getByRole('button', { name: n, exact: true }).click()
  const amano = async (p, codigo = '123456') => { await boton(p, 'Escribir el código'); await p.getByLabel('Número del equipo').fill('EL-DEMO-0002'); await p.getByLabel('Código de 6 números').fill(codigo); await boton(p, 'Conectar') }
  const via = async (p, n) => { await p.getByRole('radio', { name: n }).click(); await p.waitForTimeout(600) }
  todas('vincular', '/vincular?estado=sin_monitoreo', tres)
  todas('vincular-wifi', '/vincular?estado=sin_monitoreo&metodo=wifi', ['1200'], ['movil', 'portatil'])
  todas('vincular-codigo', '/vincular?estado=sin_monitoreo&metodo=wifi', ['1200'], ['movil', 'corto'], { antes: async (p) => { await p.locator('[aria-label*="EL-DEMO-0002"]').click() } })
  todas('vincular-usb', '/vincular?estado=sin_monitoreo&metodo=usb', ['2200'], ['movil', 'portatil'])
  todas('vincular-amano', '/vincular?estado=sin_monitoreo&metodo=manual', ['1200'], ['movil'])
  todas('vincular-enlace', '/vincular?estado=sin_monitoreo&l=EL-DEMO-0002', ['2200'], ['movil'])
  todas('vincular-mal', '/vincular?estado=sin_monitoreo', ['1200'], ['movil'], { antes: async (p) => { await amano(p, '000000'); await p.waitForTimeout(600) } })
  todas('vincular-listo', '/vincular?estado=sin_monitoreo', tres, TAM, { antes: async (p) => { await amano(p); await p.getByText('ya está conectada').waitFor({ timeout: 15000 }); await p.waitForTimeout(3000) } })

  caso('c-letra-200-conectada', 'movil', '/vincular?estado=sin_monitoreo&hora=12:00', { letra: 200, antes: async (p) => { await amano(p); await p.getByText('ya está conectada').waitFor({ timeout: 15000 }); await p.waitForTimeout(3000) } })

  // ── Cuenta ──
  todas('cuenta', '/sistema', dos, ['movil', 'portatil'], { antes: async (p) => { await p.locator('[aria-label^="Tu cuenta"]').first().click(); await p.waitForTimeout(900) } })
  // ── Letra grande ──
  for (const [n, ruta] of [['sistema', '/sistema'], ['salud', '/sistema/salud'], ['energia', '/energia'], ['ayuda', '/ayuda?estado=falla'], ['informe', `/sistema/visita/${id(501)}`], ['equipo', `/sistema/equipo/${id(1013)}`], ['vincular', '/vincular?estado=sin_monitoreo'], ['cotizacion', `/sistema/cotizacion/${id(8001)}`]]) caso(`c-letra-200-${n}`, 'movil', `${ruta}${ruta.includes('?') ? '&' : '?'}hora=12:00`, { letra: 200 })

  // ── El inicio enlaza con todo esto: la hoja de avisos y lo del pie. ──
  const hoja = async (p) => { await p.locator('[role=link][aria-label^="Empezó"]').click(); await p.waitForTimeout(900) }
  todas('inicio-hoja', '/inicio?estado=falla', ['1200', '2200'], ['corto', 'movil', 'portatil'], { antes: hoja })
  const abajo = async (p) => { await p.evaluate(() => { const m = [...document.querySelectorAll('[role=main]')].pop(); m.scrollTop = m.scrollHeight }) }
  todas('inicio-pie', '/inicio?estado=falla&sistema=aislado', ['1200'], ['movil', 'portatil'], { antes: abajo })
  todas('inicio-pie-bien', '/inicio', ['1200'], ['movil'], { antes: abajo })
}
