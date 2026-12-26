/** Con quién se habla en cada cuenta de la demostración, quién entra a la app y uno que aún no tiene sistema. Gente y teléfonos inventados. */
import { eq, inArray } from 'drizzle-orm'
import { importesDe } from '@electsun/contratos'
import * as t from '../bd/esquema.ts'
import { huella } from '../claves.ts'
import type { Ctx } from '../contexto.ts'
import { diaLocal, sumarDias, ZONA } from '../dominio/tiempo.ts'

const HORA = 3_600_000
/** Empresas y edificios: contesta una persona. `horas`: hace cuánto entró. */
const GENTE: { clave: string; contacto?: string; que?: string; horas?: number; demas?: { nombre: string; que: string; telefono: string; correo?: string; enElSitio?: true }[] }[] = [
  {
    clave: 'flota:haina', contacto: 'Elena Demo Brito', que: 'Administración', horas: 3, demas: [
      { nombre: 'Óscar Demo Lora', que: 'Pagos', telefono: '809-555-0171', correo: 'pagos.haina@demo.electsun.test' },
      { nombre: 'Tomás Demo Sosa', que: 'Abre la nave', telefono: '829-555-0172', enElSitio: true },
    ],
  },
  { clave: 'flota:romana', contacto: 'Nuria Demo Mota', que: 'Administración', horas: 26, demas: [{ nombre: 'Portería (demo)', que: 'Abre la azotea', telefono: '809-555-0173', enElSitio: true }] },
  { clave: 'flota:sanjuan', contacto: 'Raúl Demo Cabral', que: 'Gerente', horas: 190 },
  { clave: 'flota:santiago', horas: 9 },
]

export async function sembrarClientes(ctx: Ctx, o: { idDe: (clave: string) => string }): Promise<void> {
  const ahora = ctx.ahora(), hoy = diaLocal(ahora, ZONA), deCliente = (clave: string) => o.idDe(`${clave}:cliente`)
  await ctx.bd.delete(t.contactos).where(inArray(t.contactos.clienteId, GENTE.map((g) => deCliente(g.clave))))
  for (const g of GENTE) {
    const clienteId = deCliente(g.clave)
    await ctx.bd.update(t.clientes).set({ contacto: g.contacto ?? null, contactoQue: g.que ?? null }).where(eq(t.clientes.id, clienteId))
    if (g.horas) await ctx.bd.update(t.usuarios).set({ ultimaEntrada: new Date(ahora.getTime() - g.horas * HORA) }).where(eq(t.usuarios.clienteId, clienteId))
    const demas = (g.demas ?? []).map(({ enElSitio, ...x }, orden) => ({ ...x, orden, clienteId, sistemaId: enElSitio ? o.idDe(g.clave) : null }))
    if (demas.length) await ctx.bd.insert(t.contactos).values(demas)
  }

  // Invitado hace dos días y sin entrar. Del enlace solo queda la huella de un código que nadie tiene.
  const [invitado] = await ctx.bd.update(t.usuarios).set({ clavePuesta: null, ultimaEntrada: null }).where(eq(t.usuarios.clienteId, deCliente('flota:barahona'))).returning()
  if (invitado) {
    const creado = new Date(ahora.getTime() - 48 * HORA)
    const fila = { usuarioId: invitado.id, huella: huella(`demo:${crypto.randomUUID()}`), creado, vence: new Date(creado.getTime() + 72 * HORA), creadoPor: null }
    await ctx.bd.insert(t.accesos).values(fila).onConflictDoUpdate({ target: t.accesos.usuarioId, set: fila })
  }

  // Quien pidió precio y aún no tiene sistema. No tiene correo: no puede entrar.
  const nuevo = { nombre: 'Tomasa Demo Reynoso', correo: null, telefono: '849-555-0174', contacto: null, contactoQue: null, desde: sumarDias(hoy, -9) }
  await ctx.bd.insert(t.clientes).values({ id: o.idDe('cliente:nuevo'), ...nuevo }).onConflictDoUpdate({ target: t.clientes.id, set: nuevo })
  const lineas = [{ concepto: 'Sistema híbrido de 6 kW con una batería', cantidad: 1, precio: 9400 }, { concepto: 'Instalación', cantidad: 1, precio: 1100 }]
  await ctx.bd.delete(t.cotizaciones).where(eq(t.cotizaciones.id, o.idDe('cliente:nuevo:cot')))
  await ctx.bd.insert(t.cotizaciones).values({
    id: o.idDe('cliente:nuevo:cot'), numero: 'COT-DEMO-0110', clienteId: o.idDe('cliente:nuevo'), moneda: 'USD', lineas, ...importesDe(lineas),
    motivo: 'Sistema nuevo para la casa', estado: 'enviada', seguida: true, enviada: new Date(ahora.getTime() - 7 * 24 * HORA), vence: sumarDias(hoy, 23),
  })
}
