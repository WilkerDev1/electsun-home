/** Las tarjetas de la ficha de un sistema: cómo se pinta cada una y qué dice cuando está recogida. */
import { useState } from 'react'
import { usar, usarQuieto, useResumen } from '../../contexto'
import { escaneoDe, estaSinLink, haceDe, nombresDe } from '../../datos/app.ts'
import { abiertosDe, haceTexto, historialDe, linkDatos, linksDe, puestosDe, servicioDe } from '../../datos/ficha.ts'
import type { Item } from '../../datos/flota.ts'
import { num } from '../../datos/modelo.ts'
import type { Estado, Sistema } from '../../datos/sistemas.ts'
import { parametrosDe } from '../../datos/parametros.ts'
import { Cifra } from '../../ui/base'
import type { Piezas } from '../../panel/piezas'
import { useNegocio } from '../admin/comun'
import { comunes } from '../cliente/piezas'
import { Analisis } from './Analisis'
import { HistorialEnergia } from './HistorialEnergia'
import { Cliente, Contrato, Cotizaciones, EnlaceLink, Equipos, Escaner, Hallazgos, Historial, Llegada, Papeles, SenalLink } from './Secciones'
import { str, Strings, Vatios, type useFicha } from './Sistema'

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
/** Las garantías, en una línea: cuántos equipos y si a alguno le queda poco. */
function DatoEquipos({ x }: { x: Item }) {
  const P = puestosDe(x), C = P.filter((p) => !p.sinGarantia && Number.isFinite(p.garantia.dias)), mal = C.filter((p) => p.garantia.dias <= 0).length, cerca = C.filter((p) => p.garantia.dias > 0 && p.garantia.dias < 90).length
  return <>{plural(P.reduce((a, p) => a + p.e.cantidad, 0), 'equipo', 'equipos')}{mal ? `, ${plural(mal, 'garantía vencida', 'garantías vencidas')}` : cerca ? `, ${plural(cerca, 'garantía por vencer', 'garantías por vencer')}` : C.length === P.length && P.length ? ', todos en garantía' : ''}</>
}
function DatoHistorial({ x }: { x: Item }) { const u = historialDe(x)[0]; return <>{u ? `Último, ${haceTexto(u.hace)}` : 'Sin visitas'}</> }
function DatoContrato({ x }: { x: Item }) { const S = servicioDe(x); return <>{S.plan === null ? 'Sin contrato' : S.queda < 0 ? `Venció el ${S.vence}` : `${S.plan}, hasta el ${S.vence}`}</> }
function DatoCotizaciones({ x }: { x: Item }) { const { papel } = usarQuieto(), S = servicioDe(x), b = useNegocio().cotizaciones.filter((q) => q.sistema === x.id && q.estado === 'borrador').length, e = S.cotizaciones.filter((q) => q.estado === 'enviada').length; return <>{papel === 'admin' && b ? `${b} sin enviar` : e ? `${e} sin respuesta` : S.cotizaciones.length ? plural(S.cotizaciones.length, 'cotización', 'cotizaciones') : 'Ninguna'}</> }
function DatoPapeles({ x }: { x: Item }) { const D = servicioDe(x).documentos; return <>{D.length ? plural(D.length, 'informe', 'informes') : 'Sin informes'}</> }
function DatoLink({ x }: { x: Item }) { const { sistema: s, ahora } = usarQuieto(), k = linkDatos(x), L = linksDe(x), mal = L.filter((q) => !q.enLinea || q.calla).length; return <span className={k.enLinea && !mal ? '' : 'mal-t'}>{estaSinLink(s) ? 'Sin Link' : !k.enLinea ? `Sin conexión, ${haceDe(k.hace(ahora))}` : mal ? `${mal} de ${L.length} sin responder` : `En línea, ${haceDe(k.hace(ahora))}`}</span> }
function DatoEnergia() { const { b } = useResumen(); return <><Cifra v={b.sol} dec={(b.sol ?? 0) > 99 ? 0 : 1} u="kWh" van={b.van} /> hoy</> }
function DatoAhora() { const { m } = usar(); return <><Cifra v={m.pv} u="kW" van={m.van?.pv} /> ahora</> }

/** De media: lo que da cada panel si todos dieran lo mismo. */
function DatoVatios() { const { m, sistema: s } = usar(), n = s.equipos.find((e) => e.id === 'paneles')?.cantidad ?? 0; return <>{m.pv === null || !n ? '—' : `≈ ${num((m.pv * 1000) / n, 0)} W cada uno`}</> }

/** Las que hoy no tienen nada que contar, y por qué: ni sección ni pestaña. Conservan su sitio para cuando lo tengan. */
export function sinNada(x: Item, s: Sistema, estado: Estado): Record<string, string | undefined> {
  const sin = x.sinLink ? 'Sin lecturas todavía' : undefined
  return { analisis: sin, vatios: sin, historico: sin, llegada: sin, senal: sin, registros: sin, strings: sin ?? (parametrosDe(s, estado).some((p) => p.id === 'a0') ? undefined : 'No se guarda cada string hora a hora'), hallazgos: abiertosDe(x).length ? undefined : 'Ninguno abierto' }
}

interface Que { x: Item; f: ReturnType<typeof useFicha>; tocar: (id: string) => void; pide: string | null; movil: boolean; abrirLista?: () => void }
export function usePiezasFicha({ x, f, tocar, pide, movil, abrirLista }: Que): Piezas {
  const { sistema: s, estado, ahora } = usarQuieto(), [cual, elegir] = useState<string | null>(null), L = linksDe(x), uno = L.find((q) => q.clave === cual) ?? L[0] ?? null, nada = sinNada(x, s, estado), a = f.acciones, k = linkDatos(x), n = nombresDe(s).length, C = comunes(s)
  const P: Piezas = { ...C,
    analisis: { titulo: true, alto: movil ? 620 : 560, dato: () => <DatoAhora />, ve: () => <Analisis x={x} ve={f.ve} poner={f.elegirVe} tramo={f.tramo} sel={str(f.sel)} movil={movil} {...(abrirLista && { abrirLista })} /> },
    strings: { w: 7, alto: 320, dato: () => plural(n, 'string', 'strings'), ve: () => <Strings x={x} f={f} tocar={tocar} /> },
    vatios: { w: 5, alto: 260, dato: () => <DatoVatios />, ve: () => <Vatios f={f} tocar={tocar} /> },
    historico: { titulo: true, alto: 640, dato: () => <DatoEnergia />, ve: () => <HistorialEnergia nombre={x.nombre} /> },
    equipos: { titulo: true, alto: 420, dato: () => <DatoEquipos x={x} />, ve: () => <Equipos x={x} sel={movil ? null : f.sel} elegir={tocar} /> },
    historial: { titulo: true, alto: 560, dato: () => <DatoHistorial x={x} />, ve: () => <Historial x={x} elegir={tocar} pide={pide} /> },
    contrato: { w: 4, alto: 200, dato: () => <DatoContrato x={x} />, ve: () => <Contrato x={x} /> },
    cliente: { w: 4, alto: 260, dato: () => x.cliente, ve: () => <Cliente x={x} llamar={a.llamar} /> },
    cotizaciones: { w: 4, alto: 200, dato: () => <DatoCotizaciones x={x} />, ve: () => <Cotizaciones x={x} /> },
    hallazgos: { w: 4, alto: 180, dato: () => { const H = abiertosDe(x).length; return <span className="mal-t">{plural(H, 'abierto', 'abiertos')}</span> }, ve: () => <Hallazgos x={x} /> },
    documentos: { w: 4, alto: 260, dato: () => <DatoPapeles x={x} />, ve: () => <Papeles x={x} /> },
    link: { titulo: true, alto: 260, dato: () => <DatoLink x={x} />, ve: () => <EnlaceLink x={x} sel={cual} elegir={elegir} /> },
    llegada: { w: 7, alto: 380, dato: () => <>{k.llegan === null ? '—' : `${num(k.llegan, 0)} %`}</>, ve: () => <div className="bloque llena"><Llegada x={x} /></div> },
    senal: { w: 5, alto: 110, dato: () => { const q = k.cola(ahora); return q === null ? '—' : q ? `${num(q, 0)} esperando` : 'Nada esperando' }, ve: () => <SenalLink x={x} /> },
    registros: { w: 5, alto: 240, dato: () => { const q = escaneoDe(x, uno); return q.va ? 'Leyendo' : q.cuando ? `Último, ${q.cuando}` : 'Sin leer' }, ve: () => <div className="bloque llena"><Escaner x={x} uno={uno} arranca={a.barrido} /></div> },
  }
  for (const [id, por] of Object.entries(nada)) if (por) P[id]!.sin = por
  return P
}
