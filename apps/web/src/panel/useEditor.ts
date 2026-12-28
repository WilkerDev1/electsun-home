/**
 * Personalizar, lo mismo en todas las vistas: qué tarjetas salen y qué hace cada gesto. No sabe de dibujo: el tablero de la
 * computadora (`Panel`) y la lista de las páginas (`Corrida`) trabajan los dos sobre esto. Cada cambio se guarda solo.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { abre, CATALOGO, compone, conoce, disponiblesDe, intercala, marca, nombreEn, ordena, pon, quita, recoge, tarjetaDe, type Cambios, type Capas, type Carta, type ConfigGrafica, type Forma, type Hay, type Vista } from '@electsun/vistas'
import { apagadas } from '../datos/funciones.ts'
import { useAtras } from '../ui/atras.ts'
import { mirando } from '../ui/mirar.ts'

/** De dónde salen las capas y adónde van. En lo mío, `useVista`; cuando la oficina edita lo de un cliente, su borrador. */
export interface Fuente { capas: Capas; disponibles: string[] | undefined; mio: Cambios; rechazo: string | null; guarda(c: Cambios): void; original(): () => void; /** Lo edita la oficina para un cliente: no hay «visto» que apuntar, y lo del cliente no se toca. */ oficina?: boolean }
export interface Pide { vista: Vista; /** De qué casa es. Al pasar a otra, lo que se podía deshacer era de la anterior. */ casa?: string | null; forma: Forma; hay: Hay; fuente: Fuente; /** Qué tipos sabe pintar esta pantalla: los demás se guardan, pero no salen. */ tiene: (tipo: string) => boolean; /** Si se dice, manda quien llama: la oficina entra y sale en las tres vistas a la vez. */ editando?: boolean; alEditar?: (v: boolean) => void }
/** La que trae puesta una gráfica recién añadida: la que más dice sin tocar nada. */
export const GRAFICA: ConfigGrafica = { medidas: ['pv.potencia', 'carga.potencia'], periodo: 'dia', forma: 'area' }
const ELIGE = new Set(CATALOGO.filter((x) => x.config).map((x) => x.id))
/** Antes de ponerla hay que elegir qué mide. */
export const seElige = (tipo: string) => ELIGE.has(tipo)
/** Lo que solo cuenta qué se ha visto no es haber personalizado. */
const tocada = (c: Cambios | null | undefined) => !!c && Object.keys(c).some((k) => k !== 'conocidas')
export const PAPEL = { 'inicio-cliente': 'cliente', 'energia-cliente': 'cliente', 'equipos-cliente': 'cliente', 'inicio-tecnico': 'tecnico', 'sistema-tecnico': 'tecnico', 'inicio-admin': 'admin', 'sistema-admin': 'admin' } as const satisfies Record<Vista, string>
/** Con qué se compone un inicio de toda la flota: ahí nada depende de un sistema. */
export const FLOTA_HAY: Hay = { dias: 345, clima: true, bateria: true, calle: true, link: true, tarifa: true, plan: true, visita: true, papeles: 1 }

/** Lo que la oficina puede ponerle a un cliente: lo libre y lo técnico, menos lo que ella misma ocultó. */
const paraOficina = (vista: Vista, capas: Capas) => { const D = disponiblesDe(vista, 'cliente', [capas.plantilla, capas.sistema]), no = new Set([...(capas.plantilla?.ocultas ?? []), ...(capas.sistema?.ocultas ?? [])]); return [...D, ...CATALOGO.filter((x) => x.nivel === 'oficina' && x.vistas.includes(vista) && !no.has(x.id)).map((x) => x.id)] }
export function useEditor({ vista, casa = null, forma, hay, fuente, tiene, editando: suya, alEditar }: Pide) {
  const [galeria, abreGaleria] = useState(false), [propia, abrir] = useState(() => new URLSearchParams(location.search).get('personalizar') === '1'), editando = suya ?? propia, atras = useRef<Paso[]>([]), alante = useRef<Paso[]>([]), [, latir] = useState(0)
  const deCasa = useRef(casa); if (deCasa.current !== casa) { deCasa.current = casa; atras.current = []; alante.current = [] }
  const fuera = apagadas(), claveHay = JSON.stringify(hay), { capas, mio } = fuente, oficina = !!fuente.oficina, disponibles = oficina && editando ? paraOficina(vista, capas) : fuente.disponibles, claveCapas = JSON.stringify([capas, disponibles])
  const todo = useMemo(() => compone({ vista, forma, papel: PAPEL[vista], hay, capas, disponibles, apagadas: fuera }), [vista, forma, claveHay, claveCapas, fuera.join()]) // eslint-disable-line -- por lo que dicen, no por qué objeto son
  const cartas = todo.cartas.filter((q) => tiene(q.tarjeta)).map((q) => (oficina ? { ...q, quitable: !tarjetaDe(q.id)?.imprescindible, nueva: false } : q)), libres = todo.libres.filter(tiene)
  const vivo = useRef({ fuente, todo, cartas }); vivo.current = { fuente, todo, cartas }
  const nombre = (id: string) => { const x = tarjetaDe(id) ?? CATALOGO.find((q) => q.id === id); return x ? nombreEn(x, vista) : id }
  /** Todo lo que se guarda pasa por aquí: lo que hoy se ve queda por visto, y lo que no sale no pierde su sitio (`ordena`). */
  const visto = (c: Cambios) => vivo.current.fuente.oficina ? c : conoce(c, vivo.current.todo.cartas.map((q) => q.id))
  const anda = (p: Paso) => { p.va(); latir((n) => n + 1) }
  const cambia = (f: (c: Cambios) => Cambios) => {
    const antes = vivo.current.fuente.mio, luego = visto(f(antes))
    atras.current.push({ va: () => vivo.current.fuente.guarda(antes), otra: () => vivo.current.fuente.guarda(luego) }); alante.current = []; anda({ va: () => vivo.current.fuente.guarda(luego), otra: () => {} })
  }
  /** `V`: lo que esta pantalla enseña, ya en su orden. Lo que no sabe pintar sigue junto a la vecina que tenía. */
  const enOrden = (c: Cambios, V: { id: string; t?: number }[]) => { const T = new Map(V.map((q) => [q.id, q.t])), base = vivo.current.todo.cartas; return ordena(c, forma, intercala([...base.map((q) => q.id), ...V.map((q) => q.id).filter((id) => !base.some((b) => b.id === id))], V.map((q) => q.id)).map((id) => ({ id, t: T.get(id) ?? base.find((b) => b.id === id)?.t ?? 0 }))) }
  const estrena = (tipo: string) => (tarjetaDe(tipo) ? tipo : `${tipo}:${Math.random().toString(36).slice(2, 8)}`)
  const E = {
    /** Cambia cuando cambia lo que se pinta: para no redibujar una ficha entera por lo demás. */ clave: `${claveCapas}|${claveHay}|${forma}|${editando}|${galeria}|${atras.current.length}|${alante.current.length}|${fuente.rechazo}|${fuera.join()}`,
    vista, forma, cartas, libres, nombre, editando, rechazo: fuente.rechazo, hay, /** Se está ajustando lo de un cliente. */ oficina,
    deFabrica: !tocada(mio) && (!!fuente.oficina || (!tocada(capas.todos) && !tocada(capas.mio))), puedeAtras: atras.current.length > 0, puedeAlante: alante.current.length > 0,
    galeria, abreGaleria,
    editar: (v: boolean) => { abreGaleria(false); if (v) { atras.current = []; alante.current = [] } alEditar ? alEditar(v) : abrir(v) },
    /** El orden entero, con sus tallas: lo que hace el tablero al soltar una tarjeta. */
    ponOrden: (V: { id: string; t?: number }[]) => cambia((c) => enOrden(c, V)),
    mueve: (id: string, i: number) => { const V = vivo.current.cartas.filter((q) => q.id !== id), x = vivo.current.cartas.find((q) => q.id === id); if (!x || vivo.current.cartas[i]?.id === id) return; V.splice(i, 0, x); cambia((c) => enOrden(c, V)) },
    quitar: (id: string) => cambia((c) => quita(oficina ? marca(c, id, 'fijas', false) : c, id)),
    /** De la oficina: que el cliente no la quite; que no la vea ni en su galería. Lo fijado se queda puesto. */
    fijar: (id: string, si: boolean) => cambia((c) => marca(si ? pon(c, id, vivo.current.cartas.find((q) => q.id === id)?.config) : c, id, 'fijas', si)),
    ocultar: (tipo: string) => cambia((c) => marca(c, tipo, 'ocultas', true)),
    /** Que la pueda añadir o no, diga lo que diga la plantilla. */
    abrir: (tipo: string, si: boolean) => cambia((c) => abre(c, capas.plantilla, vista, tipo, si)),
    /** La fijó la plantilla, no lo ajustado aquí: aquí no se suelta. */
    deLaPlantilla: (id: string) => oficina && !mio.fijas?.includes(id) && !!capas.plantilla?.fijas?.includes(id),
    recoger: (id: string, si: boolean) => cambia((c) => recoge(c, id, si)),
    /** Justo debajo de lo que no se mueve, y abierta. */
    arriba: (id: string) => { const V = vivo.current.cartas, x = V.find((q) => q.id === id); if (!x) return; const n = V.filter((q) => tarjetaDe(q.id)?.imprescindible && q.id !== id).length, R = V.filter((q) => q.id !== id); R.splice(n, 0, x); cambia((c) => enOrden(x.recogida ? recoge(c, id, false) : c, R)) },
    /** Devuelve el id con que quedó: cada gráfica propia estrena uno. */
    anadir: (tipo: string, i?: number, t = 0, config?: ConfigGrafica) => {
      const id = estrena(tipo), suya = tarjetaDe(id)?.config ? config ?? GRAFICA : undefined
      cambia((c) => { const V: { id: string; t?: number }[] = [...vivo.current.cartas]; V.splice(i ?? V.length, 0, { id, t }); return enOrden(recoge(pon(c, id, suya), id, false), V) })
      return id
    },
    configurar: (id: string, config: ConfigGrafica) => cambia((c) => pon(c, id, config)),
    deshacer: () => { const p = atras.current.pop(); if (p) { alante.current.push(p); anda(p) } },
    rehacer: () => { const p = alante.current.pop(); if (p) { atras.current.push(p); anda({ va: p.otra, otra: p.va }) } },
    original: () => { let vuelve = vivo.current.fuente.original(); atras.current.push({ va: () => vuelve(), otra: () => { vuelve = vivo.current.fuente.original() } }); alante.current = []; latir((n) => n + 1) },
  }
  const ref = useRef(E); ref.current = E
  useEffect(() => {
    if (!editando) return
    const f = (e: KeyboardEvent) => { if ((e.target as Element).matches('input, textarea')) return; const z = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z'; if (z) { e.preventDefault(); e.shiftKey ? ref.current.rehacer() : ref.current.deshacer() } else if (e.key === 'Escape' && !e.defaultPrevented) ref.current.editar(false) }
    document.documentElement.dataset.personaliza = 'si'; addEventListener('keydown', f)
    return () => { delete document.documentElement.dataset.personaliza; removeEventListener('keydown', f) }
  }, [editando])
  // Atrás cierra el editor antes de salir de la pantalla. En lo de un cliente manda la franja de la oficina.
  useAtras(editando && !oficina, () => ref.current.editar(false))
  // «Nueva» se ve hasta que se sale de la pantalla con ella delante; después ya no lo es.
  const hayNuevas = cartas.some((q) => q.nueva)
  useEffect(() => { if (!hayNuevas || mirando || fuente.oficina) return; return () => { const { fuente: f, cartas: C } = vivo.current; if (C.some((q) => q.nueva)) f.guarda(visto(f.mio)) } }, [hayNuevas]) // eslint-disable-line
  return E
}
/** Un paso y su contrario. Al deshacer se da `va`; al rehacer, `otra`. */
interface Paso { va: () => void; otra: () => void }
export type Editor = ReturnType<typeof useEditor>
export type { Carta }
