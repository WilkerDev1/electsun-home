import { useState } from 'react'
import { HORAS, usar } from './contexto'
import { SISTEMAS } from './datos/sistemas.ts'
import { reloj } from './datos/modelo.ts'
import { ponerQuieto, useQuieto } from './movimiento'
import { Icono } from './iconos'
import { restaura, vacia } from './datos/negocio.ts'
import { useNegocio } from './pantallas/admin/comun'
import { CASO, CASOS, ponerCaso } from './datos/casos.ts'
import { RUTAS } from './ui/Navegacion'
import { Grupo } from './ui/base'
import { olvida, ponerSenal, prepara, useSenal, useTrabajos } from './pantallas/visita/almacen.ts'
import { usarVisita } from './pantallas/visita/datos.ts'
import type { Punto } from './datos/visitaDemo.ts'
/** La visita de muestra: un mantenimiento entero, con una avería en medio, en el punto que se quiera ver. */
const MUESTRA = 'v3', PUNTOS: [Punto, string][] = [['llegada', 'Llegada'], ['medias', 'A medias'], ['cortado', 'Corte hecho'], ['firma', 'Firma'], ['enviada', 'Enviada']]
function DemoVisita() {
  const c = usar(), S = useSenal(), T = useTrabajos(), aqui = c.ver.id === 'visita'
  return <><Grupo bajo nombre="Señal" v={S.senal ? 'si' : 'no'} poner={(v) => ponerSenal(v === 'si')} de={[['si', 'Con señal'], ['no', 'Sin señal']]} />
    <div className="demo-v"><span className="etiqueta">Mantenimiento de muestra</span><div>{PUNTOS.map(([k, n]) => <button type="button" key={k} className="bt chico tono" onClick={() => { prepara(MUESTRA, c.ahora, k); c.ir({ id: 'visita', de: MUESTRA }) }}>{n}</button>)}</div>{aqui && c.ver.de && <Rellena id={c.ver.de} />}{Object.keys(T).length > 0 && <button type="button" className="bt chico tono" onClick={() => { olvida(); if (aqui) c.ir({ id: 'inicio' }) }}>Borrar lo anotado</button>}</div></>
}
function Rellena({ id }: { id: string }) { const V = usarVisita(id); return V?.d.t.fase === 'sitio' ? <>{V.d.estadoCorte === 'espera' && <button type="button" className="bt chico" onClick={V.hacer.adelanta}>Adelantar la espera</button>}<button type="button" className="bt chico" onClick={() => V.hacer.rellena(V.d.puesto.id)}>Rellenar {V.d.puesto.nombre.toLowerCase()}</button></> : null }
function DemoOficina() { const S = useNegocio(), v = S.contratos.length + S.visitas.length + S.facturas.length === 0; return <Grupo bajo nombre="Oficina" v={v ? 'no' : 'si'} poner={(q) => (q === 'no' ? vacia() : restaura())} de={[['si', 'Con papeles'], ['no', 'Vacía']]} /> }
/** Mando del prototipo. No es parte del producto. */
export function Demo() {
  const c = usar(), [abierto, abrir] = useState(false), q = useQuieto(), hora = Object.entries(HORAS).find(([, v]) => Math.abs(v - c.ahora) < 0.01)?.[0] ?? ''
  return <div className="demo" data-abierto={abierto}><button type="button" className="demo-b" aria-expanded={abierto} onClick={() => abrir(!abierto)}><Icono n={abierto ? 'cerrar' : 'ajustes'} t={20} /><span>Demo</span></button>
    {abierto && <div className="demo-p" role="group" aria-label="Mando del prototipo">
      <Grupo bajo nombre="Papel" v={c.papel} poner={(p) => { if (c.ver.id !== 'inicio' && !(c.ver.id === 'sistema' && p !== 'cliente') && !RUTAS[p].includes(c.ver.id)) c.ir({ id: 'inicio' }); c.ponerPapel(p) }} de={[['cliente', 'Cliente'], ['tecnico', 'Técnico'], ['admin', 'Admin']]} />
      {c.papel === 'cliente' && <Grupo bajo nombre="Sistema" v={c.sistema.id} poner={c.ponerSistema} de={SISTEMAS.map((s) => [s.id, s.nombre.split(' ')[0]!] as const)} />}
      <Grupo bajo nombre="Hora" v={hora} poner={(v) => c.ponerAhora(HORAS[v as keyof typeof HORAS])} de={[['dia', 'Día'], ['atardecer', 'Atardecer'], ['noche', 'Noche']]} />
      <label className="fila"><input type="range" min={0.2} max={23.8} step={0.1} value={c.ahora} onChange={(e) => c.ponerAhora(+e.target.value)} aria-label="Hora exacta" /><span className="mini" style={{ width: 62, textAlign: 'right' }}>{reloj(c.ahora)}</span></label>
      {c.papel === 'cliente' && <Grupo bajo nombre="Estado" v={c.estado} poner={c.ponerEstado} de={[['normal', 'Normal'], ['sinluz', 'Sin luz'], ['falla', 'Falla'], ['sindatos', 'Sin datos']]} />}
      {c.papel === 'tecnico' && <DemoVisita />}
      {c.papel === 'admin' && <DemoOficina />}
      <label className="fila demo-caso"><span className="etiqueta crece">Caso</span><select value={CASO ?? ''} onChange={(e) => ponerCaso(e.target.value)}>{CASOS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      <Grupo bajo nombre="Movimiento" v={q ? 'no' : 'si'} poner={(v) => ponerQuieto(v === 'no')} de={[['si', 'Con movimiento'], ['no', 'Reducido']]} />
    </div>}</div>
}
