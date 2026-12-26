/** Sistemas: se busca, y lo que necesita atención sale primero. */
import { useRouter, type Href } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import type { Api } from '@electsun/contratos'
import { useSistemas } from '@/datos/consultas'
import { e, radio, useTema } from '@/tema/Tema'
import { Boton, Buscador, estadoSistema, FilaCliente, Filtros, Lista, porGravedad, Superficie, Vacio } from '@/ui'
import { Panel, useDosColumnas } from '@/ui/maestro'
import { Carga, SinSenal } from './comunes'

type Filtro = 'todos' | 'atencion' | 'sinConectar'
const necesita = (s: Api.SistemaResumen) => estadoSistema(s).orden < 4
const PASA: Record<Filtro, (s: Api.SistemaResumen) => boolean> = { todos: () => true, atencion: necesita, sinConectar: (s) => !s.monitoreo }
const plano = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function buscados(sistemas: readonly Api.SistemaResumen[], texto: string, filtro: Filtro) {
  const palabras = plano(texto).split(/\s+/).filter(Boolean)
  return sistemas.filter((s) => PASA[filtro](s) && palabras.every((p) => plano(`${s.cliente ?? ''} ${s.nombre} ${s.sector} ${s.monitoreo?.linkId ?? ''}`).includes(p))).sort(porGravedad)
}

export function ListaSistemas({ elegido }: { elegido?: string }) {
  const q = useSistemas(), router = useRouter(), dos = useDosColumnas(), t = useTema()
  const [texto, setTexto] = useState(''), [filtro, setFiltro] = useState<Filtro>('todos')
  const todos = q.data ?? [], atender = todos.filter(necesita).length
  const nuevo = () => router.push('/clientes/nuevo' as Href)
  return (
    <Panel lista titulo="Sistemas" tope={960} detalle={q.data ? (atender ? `${atender} ${atender === 1 ? 'necesita' : 'necesitan'} atención` : 'Todos bien') : undefined}
      accion={<Boton tono="suave" icono="mas" href="/clientes/nuevo" aria-label="Nuevo cliente" style={{ minHeight: 44 }}>Nuevo</Boton>}>
      <SinSenal />
      <Carga q={q} lineas={6}>
        {(sistemas) => {
          if (!sistemas.length) return <Superficie><Vacio icono="panel" titulo="Aún no hay sistemas" accion="Crear el primer cliente" alPulsar={nuevo} /></Superficie>
          const ver = buscados(sistemas, texto, filtro)
          return (
            <View style={{ gap: e[3] }}>
              <Buscador valor={texto} alCambiar={setTexto} etiqueta="Buscar sistema, cliente o sector" />
              <Filtros etiqueta="Qué sistemas" valor={filtro} alCambiar={setFiltro} opciones={[
                { valor: 'todos', etiqueta: 'Todos', cuantos: sistemas.length },
                { valor: 'atencion', etiqueta: 'Con atención', cuantos: atender },
                { valor: 'sinConectar', etiqueta: 'Sin conectar', cuantos: sistemas.filter(PASA.sinConectar).length },
              ]} />
              {ver.length ? (
                <Superficie relleno={dos ? e[2] : e[4]} style={{ paddingVertical: e[1] }}>
                  <Lista>{ver.map((s) => (
                    <View key={s.id} aria-current={dos && s.id === elegido ? 'true' : undefined} style={{ borderRadius: radio.control, paddingHorizontal: dos ? e[2] : 0, backgroundColor: dos && s.id === elegido ? t.hundido : 'transparent' }}>
                      <FilaCliente sistema={s} estrecha={dos} alAbrir={() => router.push(`/clientes/${s.id}` as Href)} href={`/clientes/${s.id}`} />
                    </View>
                  ))}</Lista>
                </Superficie>
              ) : <Superficie><Vacio compacto icono="buscar" titulo="Ninguno coincide" accion="Ver todos" alPulsar={() => { setTexto(''); setFiltro('todos') }} /></Superficie>}
            </View>
          )
        }}
      </Carga>
    </Panel>
  )
}

/** `/clientes`: en escritorio, además de la lista, la ficha del que más urge. */
export function useElMasUrgente() {
  const q = useSistemas()
  return [...(q.data ?? [])].sort(porGravedad)[0]
}
