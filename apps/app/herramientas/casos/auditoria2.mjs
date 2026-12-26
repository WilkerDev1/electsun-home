/** Lo que corrigió la segunda auditoría en lo del cliente: cada fila, de día y de noche, en 360, 390, 1024 y 1440. */
export default (caso, { H }) => {
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
  const TAM = { corto: '360', movil: '390', tabletaH: '1024', portatil: '1440' }
  const fila = (n, ruta, { horas = ['1200', '2200'], tam = Object.keys(TAM), ...o } = {}) => { for (const h of horas) for (const t of tam) caso(`a2-${n}-${h}-${TAM[t] ?? t}`, t, `${ruta}${ruta.includes('?') ? '&' : '?'}hora=${H[h]}`, o) }
  const telefono = ['corto', 'movil']
  fila('i1-ayuda-error', '/ayuda?estado=error')
  fila('i1-problema-error', '/ayuda/problema?estado=error')
  fila('i1-ayuda', '/ayuda')
  fila('i2-falla-inicio', '/inicio?estado=falla')
  fila('i2-falla-detalle', `/sistema/alerta/${id(9004)}?estado=falla`)
  fila('i3-informe', `/sistema/visita/${id(501)}`, { antes: async (p) => { await p.getByText('Lo que revisamos').scrollIntoViewIfNeeded(); await p.evaluate(() => { let x = [...document.querySelectorAll('[role=main]')].pop(); while (x && x.scrollHeight <= x.clientHeight + 2) x = x.parentElement; if (x) x.scrollTop += 380 }) } })
  fila('i8-entrar', '/entrar', { fuera: true })
  fila('i9-salud', '/sistema/salud')
  fila('i9-salud-falla', '/sistema/salud?estado=falla', { horas: ['1200'] })
  const abrir = async (p) => { for (const n of ['Cómo está cada parte', 'En los últimos meses']) await p.getByRole('button', { name: n }).click(); await p.waitForTimeout(400) }
  fila('i9-salud-abierta', '/sistema/salud', { antes: abrir, pie: true })
  fila('i10-sistema', '/sistema')
  fila('i11-inicio', '/inicio', { tam: [...Object.keys(TAM), 'monitor'] })
  fila('i12-semana', '/energia?periodo=semana')
  fila('i12-anio', '/energia?periodo=anio')
  fila('i12-anio-pie', '/energia?periodo=anio', { antes: async (p) => { await p.getByText('A dónde fue el sol').scrollIntoViewIfNeeded(); await p.evaluate(() => { let x = [...document.querySelectorAll('[role=main]')].pop(); while (x && x.scrollHeight <= x.clientHeight + 2) x = x.parentElement; if (x) x.scrollTop = x.scrollHeight }) } })
  fila('i12-dia', '/energia')
  fila('m1-conectar', '/vincular?estado=sin_monitoreo', { horas: ['1200', '1820', '2200'] })
  fila('m5-sin-conexion', '/inicio?estado=sin_conexion', { horas: ['1820', '2200'] })
  fila('m6-raya-sin-luz', '/energia?periodo=semana&estado=apagon', { horas: ['2200'] })
  fila('m9-luna-fabrica', '/inicio?escena=fabrica', { horas: ['2200'] })
  fila('m9-luna-finca', '/inicio?escena=finca', { horas: ['2200'] })
  fila('m10-salud-cargando', '/sistema/salud?estado=cargando', { horas: ['1200'] })
  for (const [n, r] of [['energia', '/energia'], ['sistema', '/sistema'], ['ayuda', '/ayuda'], ['inicio', '/inicio']]) fila(`m11-${n}`, r, { tam: ['acostado'] })
  fila('extra-dormido', '/inicio?sistema=inyeccion', { horas: ['2200'] })
  // El detalle de los equipos llega al acercar la casa.
  const acercar = async (p) => { const t = p.viewportSize(); await p.mouse.click(t.width * (t.width > 900 ? 0.68 : 0.58), t.height * 0.57); await p.waitForTimeout(3000) }
  fila('extra-equipos-de-cerca', '/inicio', { antes: acercar })
  fila('m12-letra-200', '/inicio', { tam: telefono, letra: 200 })
}
