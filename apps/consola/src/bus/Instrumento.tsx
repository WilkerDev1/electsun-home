import type { Perfil } from '@electsun/contratos'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Boton, Grupo } from '../ui/piezas'
import { comoEn, dormido, pulso, type Cinta } from './cinta'
import { grupoDe } from './grupos'
import { Fijadas, Filtros, Lecturas, type Filtro } from './Lecturas'
import { Mapa } from './Mapa'
import { Pulso } from './Pulso'
import { Lupa, Trama, type Formato, type Senal } from './Trama'

const FORMATOS = [{ valor: 'hex', texto: 'Hex' }, { valor: 'dec', texto: 'Dec' }, { valor: 'bin', texto: 'Bin' }] as const
const guardado = <T,>(k: string, si: T): T => { try { return (JSON.parse(localStorage.getItem(k) ?? 'null') as T | null) ?? si } catch { return si } }
/** Lo que más se mira, hasta que alguien fije lo suyo. */
const DE_ENTRADA = [['pv.potencia', 'pv.1.potencia'], ['bateria.soc'], ['carga.potencia', 'crudo.carga.1.potencia'], ['red.potencia', 'crudo.red.importada.potencia', 'inversor.potencia']]

/** El cable, por dentro: su pulso, la trama byte a byte, la memoria que se lee y lo que significa. Señalar algo lo enciende en todas partes. */
export function Instrumento({ cinta: viva, perfil, real = false, formas, nadie }: { cinta: Cinta; perfil: Perfil | null; real?: boolean; /** Una debajo de otra, o en columnas. */ formas: 'pila' | 'columnas'; /** Qué se enseña cuando no pasa nada por el cable. */ nadie?: ReactNode }) {
  const [quieta, congelar] = useState<Cinta | null>(null), [n, elegir] = useState<number | null>(null), [senal, senalar] = useState<Senal>(null), [filtro, filtrar] = useState<Filtro>('todo')
  const [formato, ponerFormato] = useState<Formato>(() => guardado('consola.formato', 'hex')), [cara, girar] = useState<'trama' | 'mapa'>('trama')
  const llave = `consola.fijas.${perfil?.id}`, [suyas, ponerSuyas] = useState<string[] | null>(null)
  useEffect(() => { ponerSuyas(guardado(llave, null)); congelar(null); elegir(null); senalar(null) }, [llave])

  const base = quieta ?? viva, cinta = useMemo(() => (quieta && n !== null ? comoEn(quieta, n) : base), [quieta, base, n])
  const fijas = suyas ?? DE_ENTRADA.flatMap((x) => x.find((k) => cinta.seguidos.has(k)) ?? [])
  const fijar = useCallback((k: string) => { const s = fijas.includes(k) ? fijas.filter((x) => x !== k) : [...fijas, k]; ponerSuyas(s); localStorage.setItem(llave, JSON.stringify(s)) }, [fijas.join(), llave]) // eslint-disable-line react/exhaustive-deps
  const atras = useCallback((x: number) => { congelar((q) => q ?? viva); elegir(x) }, [viva])
  const seguir = () => { congelar(null); elegir(null) }

  // En vivo se sigue lo señalado, o la pregunta del grupo que se mira; mirando atrás, la que se eligió.
  const clave = senal && 'clave' in senal ? senal.clave : null
  const visto = useMemo(() => {
    const l = cinta.lista, sana = (f: (i: (typeof l)[number]) => boolean) => l.find((i) => i.cerrado && f(i))
    if (n !== null) { const e = l.find((i) => i.n === n); if (e && (!clave || e.lecturas.some((x) => x.clave === clave))) return e }
    return (clave ? sana((i) => i.lecturas.some((x) => x.clave === clave)) : undefined) ?? (filtro !== 'todo' ? sana((i) => i.lecturas.some((x) => grupoDe(x.clave) === filtro)) : undefined) ?? (perfil && l.some((i) => i.lecturas.length) ? sana((i) => i.pide.claves.includes('inversor.estado') && i.lecturas.length > 0) ?? sana((i) => i.lecturas.length > 0) : undefined) ?? sana(() => true) ?? l[0] ?? null
  }, [cinta, n, clave, filtro, perfil])
  const lectura = clave ? (visto?.lecturas.find((l) => l.clave === clave) ?? cinta.seguidos.get(clave)?.lectura ?? null) : null
  const p = pulso(cinta), callado = !viva.lista.length, quietas = !!cinta.lista[0] && dormido(cinta.lista[0])

  const pulsoArriba = (
    <div className="pulsera">
      <Pulso cinta={base} elegido={quieta ? n : null} quieta={quieta !== null} alElegir={atras} />
      <div className="signos-vitales"><span><b>{quietas ? '—' : p.ms ?? '—'}</b><small>ms</small></span><span data-mal={(p.bien !== null && p.bien < 95) || undefined}><b>{p.bien ?? '—'}</b><small>%</small></span><Boton n={quieta ? 'seguir' : 'pausa'} etiqueta={quieta ? 'Volver al directo' : 'Congelar'} clase={quieta ? 'en-sol chico' : 'chico'} alTocar={() => (quieta ? seguir() : atras(viva.lista.find((i) => i.cerrado)?.n ?? viva.n))} /></div>
    </div>
  )
  const lupa = <Lupa i={visto} l={lectura} parte={senal && 'parte' in senal ? senal.parte : null} formato={formato} />
  const trama = visto ? <Trama i={visto} formato={formato} senal={senal} alSenalar={senalar} /> : null, mapa = <Mapa cinta={cinta} perfil={perfil} senal={senal} alSenalar={senalar} />
  const formatos = <Grupo nombre="Cómo se escriben los bytes" opciones={FORMATOS} valor={formato} clase="bajo" alElegir={(f) => { ponerFormato(f); localStorage.setItem('consola.formato', JSON.stringify(f)) }} />
  const lecturas = <Lecturas cinta={cinta} filtro={filtro} senal={senal} fijas={fijas} real={real} alSenalar={senalar} alFijar={fijar} />
  if (callado && nadie) return <div className="instrumento" data-formas="nada">{nadie}</div>
  return (
    <div className="instrumento" data-formas={formas} data-quieta={quieta ? true : undefined}>
      {pulsoArriba}
      {formas === 'columnas' ? (
        <div className="columnas">
          <section aria-label="Lecturas"><Fijadas cinta={cinta} fijas={fijas} senal={senal} real={real} alSenalar={senalar} /><Filtros cinta={cinta} filtro={filtro} alFiltrar={filtrar} />{lecturas}</section>
          <section aria-label="Trama"><div className="mesa">{lupa}{formatos}</div>{trama}</section>
          <section aria-label="Memoria">{mapa}</section>
        </div>
      ) : (
        <>
          <Fijadas cinta={cinta} fijas={fijas} senal={senal} real={real} alSenalar={senalar} />
          <div className="mesa"><Grupo nombre="Qué se mira" opciones={[{ valor: 'trama', texto: 'Trama' }, { valor: 'mapa', texto: 'Mapa' }]} valor={cara} alElegir={girar} clase="bajo" />{cara === 'trama' ? formatos : null}</div>
          {lupa}
          <section className="cara" aria-label={cara === 'trama' ? 'Trama' : 'Memoria'}>{cara === 'trama' ? trama : mapa}</section>
          <Filtros cinta={cinta} filtro={filtro} alFiltrar={filtrar} />
          <section className="abajo" aria-label="Lecturas">{lecturas}</section>
        </>
      )}
    </div>
  )
}
