/** El hilo de una visita: de dónde nació, la visita, la validación, el informe y la cotización que salga de ella. */
import { useRouter, type Href } from 'expo-router'
import type { Api } from '@electsun/contratos'
import { useSolicitudes } from '@/datos/cliente'
import { useAlertas, useSesion, useVisitas } from '@/datos/consultas'
import { useHallazgosDe } from '@/datos/tecnico'
import { fechaCorta } from '@/formato'
import { useDia } from '@/ui'
import { Hilo, type Eslabon } from '@/ui/hilo'

/** Lo que originó la visita: la alerta, el pedido o el hallazgo, con su pantalla. */
export function useOrigen(v: Api.Visita | Api.VisitaResumen) {
  const alertas = useAlertas(v.alertaId ? v.sistemaId : undefined), solicitudes = useSolicitudes(v.solicitudId ? v.sistemaId : undefined)
  const visitas = useVisitas(v.hallazgoId ? v.sistemaId : undefined), hallazgos = useHallazgosDe(v.hallazgoId ? visitas.data ?? [] : [])
  return {
    alerta: alertas.data?.find((a) => a.id === v.alertaId),
    solicitud: solicitudes.data?.find((s) => s.id === v.solicitudId),
    hallazgo: hallazgos.datos.find((h) => h.hallazgo.id === v.hallazgoId),
  }
}

export function HiloVisita({ v }: { v: Api.Visita }) {
  const router = useRouter(), dia = useDia(), { usuario } = useSesion(), o = useOrigen(v)
  const ir = (r: string) => () => router.push(r as Href), ficha = `/clientes/${v.sistemaId}`
  const enviada = v.estado === 'pendiente_validacion', cerrada = v.estado === 'cerrada'
  // Al aceptarse una cotización nace la reparación: aparece aquí sin que nadie la cree.
  const visitas = useVisitas(cerrada && v.hallazgos.length ? v.sistemaId : undefined)
  const rep = visitas.data?.find((x) => x.estado !== 'cancelada' && x.id !== v.id && v.hallazgos.some((h) => h.id === x.hallazgoId))
  const porCotizar = cerrada && v.hallazgos.filter((h) => h.estado === 'abierto'), cotizados = v.hallazgos.some((h) => h.estado === 'en_cotizacion')
  const origen: Eslabon | null = v.alertaId ? { clave: 'o', nombre: 'Aviso', detalle: o.alerta ? fechaCorta(dia(o.alerta.desde)).slice(0, -5) : null, estado: 'hecho', alPulsar: ir(ficha) }
    : v.solicitudId ? { clave: 'o', nombre: 'Pedido', detalle: o.solicitud ? fechaCorta(dia(o.solicitud.creada)).slice(0, -5) : null, estado: 'hecho', alPulsar: ir(ficha) }
    : v.hallazgoId ? { clave: 'o', nombre: 'Hallazgo', detalle: o.hallazgo ? fechaCorta(dia(o.hallazgo.visita.cerrada ?? o.hallazgo.visita.programada)).slice(0, -5) : null, estado: 'hecho', alPulsar: o.hallazgo ? ir(`/visitas/${o.hallazgo.visita.id}`) : ir(ficha) }
    : null
  const pasos: (Eslabon | null)[] = [
    origen,
    { clave: 'v', nombre: v.hallazgoId ? 'Reparación' : 'Visita', detalle: fechaCorta(dia(v.programada)).slice(0, -5), estado: enviada || cerrada ? 'hecho' : 'aqui' },
    { clave: 'a', nombre: 'Validación', estado: cerrada ? 'hecho' : enviada ? 'aqui' : 'viene' },
    { clave: 'i', nombre: 'Informe', detalle: cerrada && v.cerrada ? fechaCorta(dia(v.cerrada)).slice(0, -5) : null, estado: cerrada ? ((porCotizar && porCotizar.length) || rep ? 'hecho' : 'aqui') : 'viene' },
    cerrada && (cotizados || (porCotizar && porCotizar.length)) ? { clave: 'c', nombre: 'Cotización', detalle: porCotizar && porCotizar.length ? `${porCotizar.length} sin cotizar` : rep ? 'Aceptada' : 'Enviada', estado: porCotizar && porCotizar.length ? 'aqui' : 'hecho', alPulsar: usuario?.rol === 'administrador' && porCotizar && porCotizar.length ? ir(`/visitas/${v.id}/cotizar?h=${porCotizar[0]!.id}`) : undefined } : null,
    rep ? { clave: 'r', nombre: 'Reparación', detalle: fechaCorta(dia(rep.programada)).slice(0, -5), estado: rep.estado === 'cerrada' ? 'hecho' : 'aqui', alPulsar: ir(`/visitas/${rep.id}`) } : null,
  ]
  return <Hilo eslabones={pasos.filter((x) => !!x)} />
}
