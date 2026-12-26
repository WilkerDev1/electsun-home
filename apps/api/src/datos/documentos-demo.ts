/** Los documentos ficticios de la demostración, y borrar los archivos de los sistemas que se rehacen. */
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { eq, inArray, or } from 'drizzle-orm'
import sharp from 'sharp'
import type { Api } from '@electsun/contratos'
import { documentos, fotos, visitas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { guardarDocumento } from '../fotos.ts'
import { idDemo } from './id-demo.ts'

/** Un PDF de una página con unas líneas de texto, sin librería: basta para verlo abrir. */
export function pdfDeEjemplo(lineas: string[]): Buffer {
  // Los acentos caben en un byte con WinAnsi; los paréntesis y la barra se escapan.
  const texto = lineas.map((l, i) => `BT /F1 ${i ? 13 : 22} Tf 60 ${740 - i * 30} Td (${l.replace(/[\\()]/g, '\\$&')}) Tj ET`).join('\n')
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(texto, 'latin1')} >>\nstream\n${texto}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ]
  let pdf = '%PDF-1.4\n'
  const sitios = objetos.map((o, i) => { const donde = Buffer.byteLength(pdf, 'latin1'); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return donde })
  const tabla = Buffer.byteLength(pdf, 'latin1')
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${sitios.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${tabla}\n%%EOF\n`
  return Buffer.from(pdf, 'latin1')
}

const plano = () => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#fff"/>
  <g fill="none" stroke="#0F2C64" stroke-width="4"><rect x="120" y="140" width="960" height="520"/><path d="M120 400H1080M600 140V660"/>${Array.from({ length: 8 }, (_, i) => `<rect x="${160 + i * 52}" y="180" width="44" height="80"/>`).join('')}</g>
  <text x="600" y="740" font-family="sans-serif" font-size="32" text-anchor="middle" fill="#0F2C64">Plano de ejemplo (ficticio)</text></svg>`)).png().toBuffer()

export async function sembrarDocumentos(ctx: Ctx, sistemaId: string, tecnicoId: string, oficinaId: string) {
  const EJEMPLOS: { clave: string; nombre: string; tipo: Api.TipoDocumento; ve: Api.QuienVe; de: string; hace: number; datos: Buffer }[] = [
    { clave: 'plano', nombre: 'Plano del techo', tipo: 'plano', ve: 'todos', de: tecnicoId, hace: 40, datos: await plano() },
    { clave: 'garantia', nombre: 'Garantía del inversor', tipo: 'garantia', ve: 'todos', de: oficinaId, hace: 38, datos: pdfDeEjemplo(['Garantía del inversor', 'Documento de ejemplo, sin validez.', 'Cubre defectos de fábrica durante 60 meses.']) },
    { clave: 'contrato', nombre: 'Plan Cuidado', tipo: 'contrato', ve: 'con_importes', de: oficinaId, hace: 35, datos: pdfDeEjemplo(['Plan Cuidado (demo)', 'Documento de ejemplo, sin validez.']) },
    { clave: 'esquema', nombre: 'Esquema de conexión del respaldo', tipo: 'plano', ve: 'equipo', de: tecnicoId, hace: 12, datos: pdfDeEjemplo(['Esquema de conexión', 'Documento de ejemplo, sin validez.']) },
  ]
  for (const { clave, de, hace, datos, ...d } of EJEMPLOS) {
    await ctx.bd.insert(documentos).values({ id: idDemo(`documento:${clave}`), sistemaId, ...d, subidoPor: de, subido: new Date(ctx.ahora().getTime() - hace * 86_400_000), ...(await guardarDocumento(ctx.config.datos, datos)) })
  }
}

/** Antes de borrar los sistemas: sus filas se van con ellos, los archivos no. */
export async function archivosDe(ctx: Ctx, sistemas: string[]): Promise<() => Promise<void>> {
  const papeles = await ctx.bd.select({ archivo: documentos.archivo }).from(documentos).where(inArray(documentos.sistemaId, sistemas))
  const suyas = await ctx.bd.select({ archivo: fotos.archivo }).from(fotos).leftJoin(visitas, eq(fotos.visitaId, visitas.id)).where(or(inArray(visitas.sistemaId, sistemas), inArray(fotos.sistemaId, sistemas)))
  return async () => {
    for (const [carpeta, lista] of [['documentos', papeles], ['fotos', suyas]] as const) for (const { archivo } of lista) await rm(join(ctx.config.datos, carpeta, archivo), { force: true })
  }
}
