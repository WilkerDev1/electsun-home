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
  // Las garantías se escriben a mano: al crear el perfil y al cambiar un equipo en la visita.
  const borradorAlta = { paso: 2, cliente: { nombre: 'Cliente Ejemplo', correo: '', telefono: '' }, nombre: 'Casa de prueba', tipo: 'hibrido', sector: 'Naco', direccion: '', ubicacion: '18.47, -69.93', instalado: null, escena: 'casa', panel: null, inversor: null, bateria: null, strings: [], contrato: null }
  todas('alta-garantia', '/clientes/nuevo', { antes: async (p) => {
    await p.evaluate((b) => localStorage.setItem('electsun.alta', JSON.stringify(b)), borradorAlta); await p.reload(); await p.waitForTimeout(1200)
    await boton(p, 'Elegir el panel'); await p.waitForTimeout(600)
    await p.getByRole('radiogroup', { name: 'Paneles' }).getByRole('radio').first().click(); await p.waitForTimeout(400)
    await boton(p, /^Añadir garantía:/); await p.getByRole('textbox', { name: 'Qué cubre' }).fill('Producto'); await p.getByRole('textbox', { name: 'Vence el' }).fill('14032036')
    await p.getByRole('textbox', { name: 'Condiciones' }).scrollIntoViewIfNeeded()
  } }, ['1200'], ['corto', 'tabletaH'])
  todas('cambio', `/visitas/${id(591)}`, { antes: async (p) => {
    await p.getByRole('button', { name: /: aquí$/ }).first().click({ timeout: 3000 }).catch(() => {}); await p.getByRole('button', { name: /^Trabajo y fotos/ }).last().click(); await p.waitForTimeout(500)
    await boton(p, 'Anotar un cambio de equipo'); await p.getByRole('radio', { name: 'Se agregó' }).click(); await p.getByRole('radio', { name: 'Baterías' }).click()
    await p.getByRole('radiogroup', { name: 'Baterías' }).getByRole('radio').first().click(); await boton(p, /^Añadir garantía:/)
    await p.getByRole('textbox', { name: 'Qué cubre' }).fill('Producto'); await p.getByRole('textbox', { name: 'Vence el' }).fill('14032036'); await p.getByRole('textbox', { name: 'Condiciones' }).scrollIntoViewIfNeeded()
  } }, ['1200'], ['corto', 'tabletaH'])
  // Segunda auditoría de interfaz (docs/auditorias/02-interfaz.md): `'^t-a2-'`.
  const arriba = (texto) => async (p) => { await p.getByText(texto, { exact: true }).last().evaluate((el) => el.scrollIntoView({ block: 'start' })) }
  const pulsar = (nombre, espera = 700) => async (p) => { await boton(p, nombre); await p.waitForTimeout(espera) }
  const hasta = (radio) => async (p) => { for (let i = 0; i < 9 && !(await p.getByRole('radio', { name: radio, exact: true }).count()); i++) { await boton(p, 'Siguiente'); await p.waitForTimeout(350) } }
  const marcar = async (p) => {
    await hasta('Mal')(p)
    await p.getByRole('radio', { name: 'Bien', exact: true }).first().click(); await p.getByRole('radio', { name: 'Mal', exact: true }).nth(1).click({ timeout: 2000 }).catch(() => {})
    await p.getByRole('radio', { name: 'Mal', exact: true }).first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
  }
  const cobrar = async (p) => {
    await p.getByRole('textbox', { name: 'Concepto' }).fill('Conector MC4'); await p.getByRole('textbox', { name: 'Cantidad' }).fill('2'); await p.getByRole('textbox', { name: 'Precio de cada uno' }).fill('1500')
    await p.getByText('Total', { exact: true }).last().evaluate((el) => el.scrollIntoView({ block: 'end' }))
  }
  const dia = ['1200', '2200'], sol = ['1200', '1820', '2200']
  todas('a2-envivo', `/clientes/${id(104)}`, { antes: arriba('En vivo') }, dia, [...TAM, 'grande'])
  // Con la pantalla más chica o la letra al doble, tres ya no caben en fila.
  todas('a2-envivo', `/clientes/${id(104)}`, { antes: arriba('En vivo') }, ['1200'], ['chico'])
  todas('a2-envivo-letra200', `/clientes/${id(104)}`, { letra: 200, antes: arriba('En vivo') }, ['1200'], ['movil'])
  todas('a2-envivo-falla-letra200', `/clientes/${id(107)}`, { letra: 200, antes: arriba('En vivo') }, ['1200'], ['movil'])
  todas('a2-ficha-falla', `/clientes/${id(107)}`, {}, dia)
  todas('a2-ficha-falla-envivo', `/clientes/${id(107)}`, { antes: arriba('En vivo') }, dia)
  todas('a2-lecturas-falla', `/clientes/${id(107)}`, { antes: pulsar('Todas las lecturas') }, ['1200'])
  todas('a2-escaneo-falla', `/clientes/${id(107)}/escaneo`, { antes: leer }, ['1200'])
  todas('a2-escaneo-avisos', `/clientes/${id(107)}/escaneo`, { antes: async (p) => { await leer(p); await p.getByRole('radio', { name: 'Solo avisos' }).click(); await p.waitForTimeout(400); await arriba('Lecturas')(p) } }, ['1200'])
  todas('a2-salud', `/clientes/${id(107)}`, { antes: arriba('Salud') }, ['1200'], ['movil', 'portatil'])
  todas('a2-descansa', `/clientes/${id(102)}`, {}, ['2200'])
  todas('a2-sistemas', '/clientes', {}, dia)
  todas('a2-visitas', '/visitas', {}, sol)
  todas('a2-previa', `/visitas/${id(590)}`, {}, sol)
  todas('a2-bienmal', `/visitas/${id(591)}`, { antes: marcar }, sol)
  todas('a2-reporte-acostado', `/visitas/${id(591)}`, { antes: siguiente(3) }, dia, ['acostado'])
  todas('a2-cotizar', `/visitas/${id(511)}/cotizar?h=${id(515)}`, { rol: 'administrador', antes: cobrar }, dia)
  todas('a2-cotizar-confirmar', `/visitas/${id(511)}/cotizar?h=${id(515)}`, { rol: 'administrador', antes: async (p) => { await cobrar(p); await pulsar('Enviar al cliente')(p) } }, ['1200'], ['movil'])
  todas('a2-alta-telefono', '/clientes/nuevo', {}, dia)

  for (const [n, ruta, o] of [['visitas', '/visitas'], ['previa', `/visitas/${id(590)}`], ['reporte', `/visitas/${id(591)}`, { antes: siguiente(3) }], ['sistemas', '/clientes'], ['ficha', `/clientes/${id(107)}`]]) todas(`letra-200-${n}`, ruta, { letra: 200, ...o }, ['1200'], ['movil'])
}
