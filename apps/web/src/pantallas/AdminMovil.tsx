import { useMemo, useState } from 'react'
import { usar } from '../contexto'
import { encendida } from '../datos/funciones.ts'
import { llego, mesDeHoy, titulosDia } from '../datos/app.ts'
import { FLOTA, totalFlota } from '../datos/flota.ts'
import { num, reloj } from '../datos/modelo.ts'
import { deTecnico, estadoVisita, itemDe, mesesDinero, porCobrar, TECNICOS } from '../datos/negocio.ts'
import { Bloques } from '../panel/Bloques'
import { BotonIcono, Cifra } from '../ui/base'
import { Emblema } from '../ui/Marca'
import { Titulo } from '../ui/Titulo'
import { Avatar, Dinero, enMoneda, monedaDe, Total, suHoy, useNegocio, verVisita } from './admin/comun'
import { CeldaCobros, CeldaContratos, CeldaCotizado, CeldaSolicitudes, MatrizRinde, MesesDinero } from './admin/piezas'
import { CeldaHitos } from './admin/Hitos'
import { BarraAdmin } from './admin/Barra'
import { CeldaActividad, CeldaVence, Sistemas, TeNecesitan } from './tecnico'
import { sinEnteros } from '../ui/van.ts'
import { PrimerPaso } from './PrimerPaso'

/** El equipo hoy, en vertical: una línea por técnico con su día en miniatura. */
function EquipoMovil() {
  const c = usar(), { ahora } = c, S = useNegocio()
  return <section className="bloque" aria-label="El equipo">{!TECNICOS.length && <div className="celda"><p className="b-nada">Sin técnicos</p></div>}{TECNICOS.map((t) => { const V = deTecnico(S.visitas, t.id, 0), { va, sig, sin } = suHoy(V, ahora); return <button type="button" key={t.id} className="celda ad-eq-m" onClick={() => { const v = va ?? sig ?? V.at(-1); if (v) verVisita(c, v.id); else c.ir({ id: 'tecnicos', de: t.id }) }}><span className="fila" style={{ gap: 12 }}><Avatar id={t.id} t={44} activo={!!va} /><span className="crece"><b className="subtitulo corta" style={{ display: 'block' }}>{t.nombre}</b><small className="etiqueta tinta2 corta" style={{ display: 'block' }}>{va ? `En ${itemDe(va.sistema).nombre}` : sig ? `${itemDe(sig.sistema).nombre}, ${reloj(sig.hora)}` : sin}</small></span></span>
    <span className="ad-tira" aria-hidden>{V.map((v) => <i key={v.id} className={estadoVisita(v, ahora)} style={{ left: `${(v.hora - 8) * 10}%`, width: `calc(${v.dura * 10}% - 3px)` }} />)}{ahora > 8 && ahora < 18 && <em style={{ left: `${(ahora - 8) * 10}%` }} />}</span></button> })}</section>
}
export function AdminMovil() {
  const c = usar(), { ir, ponerMenu, ahora, tocarSistema } = c, S = useNegocio(), M = useMemo(() => mesesDinero(enMoneda(S.facturas)), [S.facturas]), [i, elegir] = useState<number | null>(null), T = useMemo(() => totalFlota(ahora), [ahora]), m = M[i ?? 11]!, va = (id: string) => (de?: string) => ir({ id, de }), [sel, marcar] = useState<string | null>(null)
  return <div className="movil ad-mov"><header className="adm-mb"><Emblema alto={38} /><Titulo de={titulosDia()} /><BotonIcono n="menu" nombre="Menú" onClick={() => ponerMenu(true)} /></header>
    <main className="m-cuerpo">
      {!FLOTA.length && <PrimerPaso corta />}
      <Bloques L={[
            { id: 'dinero', nombre: 'Dinero', n: 'billete', ve: <section className="bloque" aria-label="Dinero">{encendida('cobros') && <div className="celda mar"><Dinero v={llego('facturas') ? m.cobrado : null} de={monedaDe(S.facturas)} className="cifra-xl" /><p className="etiqueta tinta2">cobrados en {m.k === 0 ? mesDeHoy() : m.mes}</p><div style={{ marginTop: 14 }}><MesesDinero alto={150} elegida={i} elegir={elegir} /></div></div>}<div className={encendida('cobros') && encendida('cotizaciones') ? 'dos' : 'bloque'}>{encendida('cobros') && <button type="button" className="celda dato" onClick={() => ir({ id: 'cobros' })}><Total L={porCobrar(S.facturas)} sabe={llego('facturas')} className="cifra-m" /><span className="etiqueta tinta2">por cobrar</span></button>}{encendida('cotizaciones') && <button type="button" className="celda dato" onClick={() => ir({ id: 'cotizaciones' })}><Total L={S.cotizaciones.filter((q) => q.estado === 'enviada')} sabe={llego('cotizaciones')} className="cifra-m" /><span className="etiqueta tinta2">cotizados</span></button>}{!encendida('cobros') && encendida('planes') && <button type="button" className="celda dato" onClick={() => ir({ id: 'contratos' })}><Total L={S.contratos.filter((c) => c.vence >= 0).map((c) => ({ total: c.cuota, moneda: c.moneda }))} sabe={llego('contratos')} className="cifra-m" /><span className="etiqueta tinta2">planes, al mes</span></button>}</div></section> },
            { id: 'equipo', nombre: 'El equipo', n: 'personas', ve: <EquipoMovil /> },
            { id: 'solicitudes', nombre: 'Solicitudes', n: 'ayuda', ve: <section className="bloque"><CeldaSolicitudes abrir={va('solicitudes')} /></section> },
            { id: 'avisos', nombre: 'Te necesitan', n: 'alerta', ve: <section aria-label="Avisos"><TeNecesitan /></section> },
            { id: 'flota', nombre: 'La flota', n: 'grafica', ve: <section className="bloque" aria-label="La flota"><div className="tres"><div className="celda dato"><span className="cifra-s"><Cifra v={T.ahora} dec={0} u="kW" /></span><span className="etiqueta tinta2">{T.incompletos ? `ahora, ${sinEnteros(T.incompletos)}` : 'ahora'}</span></div><div className="celda dato"><span className="cifra-s"><Cifra v={T.hoy} dec={0} u="kWh" /></span><span className="etiqueta tinta2">hoy</span></div><div className="celda dato"><span className="cifra-s"><Cifra v={FLOTA.length} dec={0} /></span><span className="etiqueta tinta2">{num(T.kwp, 0)} kWp</span></div></div><div className="celda ad-rin"><div className="cabeza"><h2>Rendimiento</h2><button type="button" className="bt chico tono" onClick={() => ir({ id: 'rendimiento' })}>Ver todo</button></div><MatrizRinde alto={252} solo={9} sel={sel} elegir={(id) => (id === sel ? tocarSistema(id) : marcar(id))} /></div></section> },
            { id: 'hitos', nombre: 'Hitos', n: 'hoja', ve: <section className="bloque hito" aria-label="Hitos"><CeldaHitos /></section> },
            { id: 'cotizaciones', nombre: 'Cotizaciones', n: 'factura', ve: <section className="bloque ad-m-alto"><CeldaCotizado abrir={va('cotizaciones')} /></section> },
            { id: 'cobros', nombre: 'Por cobrar', n: 'billete', ve: <section className="bloque"><CeldaCobros abrir={va('cobros')} /></section> },
            { id: 'contratos', nombre: 'Contratos', n: 'documento', ve: <section className="bloque ad-m-con"><CeldaContratos abrir={va('contratos')} /></section> },
            { id: 'sistemas', nombre: 'Sistemas', n: 'casa', ve: <Sistemas /> },
            { id: 'vence', nombre: 'Por venir', n: 'calendario', ve: <section className="bloque"><CeldaVence /></section> },
            { id: 'actividad', nombre: 'Actividad', n: 'pulso', ve: <section className="bloque"><CeldaActividad /></section> },
          ]} />
        </main>
    <BarraAdmin /></div>
}
export function SistemasMovil() { const { ponerMenu, papel, ir } = usar(); return <div className="adm-m con-barra"><header className="adm-mb"><Emblema alto={38} /><h1 className="titular">Sistemas</h1>{papel === 'admin' && <BotonIcono n="mas" nombre="Sistema nuevo" onClick={() => ir({ id: 'alta' })} />}<BotonIcono n="menu" nombre="Menú" onClick={() => ponerMenu(true)} /></header><main className="adm-mc"><Sistemas /></main><BarraAdmin /></div> }
