import { energia, horaEn, mayuscula } from '@/formato'
import { Boton, Texto } from '@/ui/base'
import type { Detalle, Entrada } from '../datos'
import { estadoInversor } from '../estado'
import { bateriaAhora, DENTRO, di, FALLAS, ORDEN_FALLAS, PERDIDAS, rumbo, sinDestino, tocada, vatios } from '../palabras'
import { Cascada, Dato, Ficha, Interruptor } from '../ui/piezas'
import { perdidasDe } from './corrientes'
import type { Pieza } from './Sala'

type Falla = Detalle['fallas'][number]
const kw = (w: number) => `${w < 0 ? '+' : '−'}${di(vatios(w))}`

export function FichaDe({ pieza, d, mandar, alCerrar }: { pieza: Pieza; d: Detalle; mandar: (e: Entrada) => void; alCerrar: () => void }) {
  const falla = (f: Falla) => <Interruptor key={f} {...FALLAS[f]} si={d.fallas.includes(f)} alCambiar={(si) => mandar({ fallas: si ? [...d.fallas, f] : d.fallas.filter((x) => x !== f) })} />
  const u = d.strings.length - 1

  if (pieza === 'fallas') return (
    <Ficha titulo="Provocar" lado="fin" alCerrar={alCerrar}>
      <div className="lista">
        <Interruptor nombre="Cortar la luz de la calle" si={!d.red.presente} alCambiar={(si) => mandar({ redPresente: !si })} />
        {ORDEN_FALLAS.filter((f) => f !== 'bms_sin_comunicacion' || d.bateria).map(falla)}
      </div>
      {tocada(d) ? <Boton tono="suave" icono="repetir" onPress={() => mandar(normalidad(d))}>Dejar todo normal</Boton> : null}
    </Ficha>
  )
  if (pieza === 'inversor') {
    const { inversor: i } = d, estado = estadoInversor(d), p = perdidasDe(d), entra = d.strings.reduce((s, x) => s + x.potencia, 0) + Math.max(0, d.bateria?.potencia ?? 0) + Math.max(0, -i.potencia), pierde = Object.values(p).reduce((a, b) => a + b, 0)
    const pasos = (Object.keys(DENTRO) as (keyof typeof p)[]).filter((k) => p[k] >= 0.5).map((k) => ({ nombre: DENTRO[k], w: p[k], texto: kw(p[k]) }))
    return (
      <Ficha titulo="Inversor" detalle={`${d.marca} ${d.modelo}, emulado`} alCerrar={alCerrar}>
        {entra > 5 ? <Cascada de={{ nombre: 'Entra', w: entra, texto: di(vatios(entra)) }} pasos={pasos} a={{ nombre: 'Sale', w: Math.max(0, entra - pierde), texto: di(vatios(Math.max(0, entra - pierde))) }} /> : <Texto color="tinta2">{mayuscula(estado.porque ?? 'casi nada que mover')}</Texto>}
        <div className="datos">
          <Dato nombre="Estado">{estado.nombre}</Dato>
          {i.comprobando !== null ? <Dato nombre="Espera a la red">{`${i.comprobando} s`}</Dato> : null}
          <Dato nombre="Puede dar">{di(vatios(i.limite))}</Dato>
          <Dato nombre="Radiador">{`${i.disipador.toFixed(0)} °C`}</Dato>
        </div>
        <div className="lista">{falla('sobretemperatura')}{falla('aislamiento')}</div>
      </Ficha>
    )
  }
  if (pieza === 'bateria' && d.bateria) {
    const b = d.bateria
    return (
      <Ficha titulo="Batería" detalle={b.nombre} alCerrar={alCerrar}>
        <div className="datos">
          <Dato nombre="Guardado">{`${di(energia(b.guardado))} de ${di(energia(b.capacidad))}`}</Dato>
          <Dato nombre="Ahora">{bateriaAhora(d)}</Dato>
          <Dato nombre="Para apagones guarda">{`${b.reserva}%`}</Dato>
          <Dato nombre="Admite">{di(vatios(b.limiteCarga))}</Dato>
          <Dato nombre="Celdas">{`${b.celdaMin.toFixed(3)} a ${b.celdaMax.toFixed(3)} V`}</Dato>
          {b.calor >= 1 ? <Dato nombre="Se queda en calor">{di(vatios(b.calor))}</Dato> : null}
          <Dato nombre="Temperatura">{`${b.temperatura.toFixed(0)} °C`}</Dato>
          <Dato nombre="Salud">{`${b.soh.toFixed(0)}%, ${b.ciclos.toFixed(0)} ciclos`}</Dato>
        </div>
        <div className="lista">{falla('bms_sin_comunicacion')}</div>
      </Ficha>
    )
  }
  if (pieza === 'calle') {
    const r = d.red, hora = (t: string) => horaEn(t, d.lugar.zonaHoraria)
    return (
      <Ficha titulo="La calle" detalle={r.presente ? undefined : 'Se fue la luz'} alCerrar={alCerrar}>
        <div className="datos">
          <Dato nombre="Voltaje">{r.presente ? `${r.tension.toFixed(0)} V` : '0 V'}</Dato>
          {r.presente ? <><Dato nombre="Por línea">{`${r.l1.toFixed(0)} y ${r.l2.toFixed(0)} V`}</Dato><Dato nombre="Frecuencia">{`${r.frecuencia.toFixed(2)} Hz`}</Dato></> : null}
          <Dato nombre="Comprado hoy">{di(energia(d.contadores.hoy.importada))}</Dato>
          <Dato nombre="Mandado hoy">{di(energia(d.contadores.hoy.exportada))}</Dato>
        </div>
        {r.apagones.length ? <div className="datos"><Texto tipo="nota">Últimos apagones</Texto>{r.apagones.slice(0, 3).map((a) => <Dato key={a.desde} nombre={fecha(a.desde, d.lugar.zonaHoraria)}>{a.hasta ? `${hora(a.desde)} a ${hora(a.hasta)}` : `desde ${hora(a.desde)}`}</Dato>)}</div> : null}
        <div className="lista"><Interruptor nombre="Cortar la luz" si={!r.presente} alCambiar={(si) => mandar({ redPresente: !si })} /></div>
      </Ficha>
    )
  }
  const k = Number(pieza.replace('string', '')), s = d.strings[k]
  if (!s) return null
  return (
    <Ficha titulo={`Paneles al ${rumbo(s.azimut).toLowerCase()}`} detalle={`${s.paneles} de ${Math.round(s.potenciaPico / s.paneles)} W`} alCerrar={alCerrar}>
      {s.ideal > 5 ? <Cascada de={{ nombre: 'Con esta luz', w: s.ideal, texto: di(vatios(s.ideal)) }} pasos={s.perdidas.filter((p) => Math.abs(p.w) >= Math.max(5, s.ideal * 0.004)).map((p) => ({ nombre: p.motivo === 'temperatura' && p.w < 0 ? 'Panel fresco' : p.motivo === 'sin_destino' ? sinDestino(d) : PERDIDAS[p.motivo], w: p.w, texto: kw(p.w) }))} a={{ nombre: 'Dan', w: s.potencia, texto: di(vatios(s.potencia)) }} /> : <Texto color="tinta2">Sin sol no hay nada que contar.</Texto>}
      <div className="datos">
        <Dato nombre="En el cable">{`${s.tension.toFixed(0)} V, ${s.corriente.toFixed(1)} A`}</Dato>
        <Dato nombre="Panel">{`${s.celda.toFixed(0)} °C`}</Dato>
      </div>
      {k === 0 || k === u ? <div className="lista">{k === 0 ? falla('panel_sucio') : null}{k === u ? falla('string_caido') : null}</div> : null}
    </Ficha>
  )
}
const fecha = (iso: string, zona: string) => new Date(iso).toLocaleDateString('es-DO', { timeZone: zona, day: 'numeric', month: 'short' })

/** Todo lo puesto a mano vuelve a su costumbre; la hora se queda donde está. */
export const normalidad = (d: Detalle): Entrada => ({
  fallas: [], nubes: null, ...(d.mandos.redCortada ? { redPresente: true } : {}),
  aparatos: Object.fromEntries(d.casa.aparatos.filter((a) => a.mano !== null).map((a) => [a.clave, null])),
})
