import { useState } from 'react'
import { HORAS, usar } from './contexto'
import { SISTEMAS } from './datos/sistemas.ts'
import { reloj } from './datos/modelo.ts'
import { ponerQuieto, useQuieto } from './movimiento'
import { Icono } from './iconos'
import { RUTAS } from './ui/Navegacion'
import { Grupo } from './ui/base'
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
      <Grupo bajo nombre="Movimiento" v={q ? 'no' : 'si'} poner={(v) => ponerQuieto(v === 'no')} de={[['si', 'Con movimiento'], ['no', 'Reducido']]} />
    </div>}</div>
}
