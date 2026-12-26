/** Técnico y administrador: `node herramientas/capturas.mjs <salida> '^t-'` (o `'^t-visita'`, `'^t-ficha'`, `'^t-alta'`…). */
export default (caso, { H }) => {
  const TAM = ['corto', 'movil', 'tabletaH', 'portatil']
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
  // Los técnicos no ven precios: si una de sus pantallas enseña dinero, la tanda falla.
  const sinDinero = async (p) => { const x = /RD\$|US\$|ITBIS|que no pagaste/.exec(await p.evaluate(() => document.body.innerText)); if (x) throw new Error(`El técnico está viendo dinero: «${x[0]}» en ${p.url()}`) }
  const todas = (n, ruta, o = {}, horas = ['1200', '2200'], tam = TAM) => {
    const rol = o.rol ?? 'tecnico'
    const antes = async (p) => { await o.antes?.(p); if (rol === 'tecnico') await sinDinero(p) }
    for (const t of tam) for (const k of horas) caso(`t-${n}-${k}-${t}`, t, `${ruta}${ruta.includes('?') ? '&' : '?'}hora=${H[k]}`, { ...o, rol, antes })
  }
  const admin = { rol: 'administrador' }
  const boton = (p, nombre) => p.getByRole('button', { name: nombre }).last().click()
  const siguiente = (n) => async (p) => { for (let i = 0; i < n; i++) { await boton(p, 'Siguiente'); await p.waitForTimeout(350) } }
  const leer = async (p) => { await boton(p, 'Leer el inversor'); await p.waitForTimeout(4200) }

  todas('visitas', '/visitas')
  todas('visitas-admin', '/visitas', admin)
  todas('previa', `/visitas/${id(590)}`)
  todas('reporte', `/visitas/${id(591)}`)
  todas('reporte-medidas', `/visitas/${id(591)}`, { antes: siguiente(3) })
  todas('reporte-final', `/visitas/${id(591)}`, { antes: async (p) => { await p.getByRole('button', { name: /^Revisar y enviar/ }).first().click() } }, ['1200'], ['movil', 'portatil'])
  todas('validar', `/visitas/${id(593)}`, admin)
  todas('enviada', `/visitas/${id(593)}`, {}, ['1200'], ['movil'])
  todas('informe', `/visitas/${id(521)}`, admin, ['1200'], ['movil', 'portatil'])
  todas('cotizar', `/visitas/${id(511)}/cotizar?h=${id(515)}`, admin)
  todas('sistemas', '/clientes')
  todas('ficha', `/clientes/${id(101)}`, admin)
  todas('ficha-tecnico', `/clientes/${id(101)}`, {}, ['1200'], ['movil', 'portatil'])
  todas('ficha-falla', `/clientes/${id(107)}`)
  todas('ficha-inyeccion', `/clientes/${id(102)}`, {}, ['1200'], ['movil', 'portatil'])
  todas('ficha-aislado', `/clientes/${id(103)}`, {}, ['2200'], ['movil', 'portatil'])
  todas('ficha-sin-conexion', `/clientes/${id(105)}`, {}, ['1200'], ['movil'])
  todas('ficha-sin-monitoreo', `/clientes/${id(106)}`, {}, ['1200'], ['movil', 'portatil'])
  todas('ficha-cargando', `/clientes/${id(101)}?estado=cargando`, {}, ['1200'], ['movil'])
  todas('ficha-error', `/clientes/${id(101)}?estado=error`, {}, ['1200'], ['movil'])
  todas('escaneo', `/clientes/${id(107)}/escaneo`, { antes: leer })
  todas('alta', '/clientes/nuevo')
  for (const [n, ruta, o] of [['visitas', '/visitas'], ['previa', `/visitas/${id(590)}`], ['reporte', `/visitas/${id(591)}`, { antes: siguiente(3) }], ['sistemas', '/clientes'], ['ficha', `/clientes/${id(107)}`]]) todas(`letra-200-${n}`, ruta, { letra: 200, ...o }, ['1200'], ['movil'])
}
