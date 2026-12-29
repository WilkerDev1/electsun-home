import { useSenal } from '../pantallas/visita/almacen.ts'
import { useEffect, useState, type ReactNode } from 'react'
import { usar, usarQuieto } from '../contexto'
import { reloj } from '../datos/modelo.ts'
import { avisosDe, cuentaDe, segunFalla } from '../datos/app.ts'
import { SISTEMAS } from '../datos/sistemas.ts'
import { Vista } from '../escena/Escena'
import { Icono } from '../iconos'
import { useMedia } from '../movimiento'
import { BotonIcono, Insignia } from './base'
import { BarraPanel, type Mandos } from '../panel/Panel'
import { Emblema, Logo } from './Marca'
import { abreAvisos, cabeEnMenu, irA, navega, useMenu, useOtros, type Destino } from './Navegacion'
import { abreProblema } from './problema.tsx'
import { mirando } from './mirar.ts'
import { VerComo } from './VerComo.tsx'

/** Armazón del escritorio: barra que se recoge a iconos, buscador, y el tablero a todo el ancho. */
export function Escritorio({ titulo, barra, centro, recogida, panel, children }: { titulo: ReactNode; barra?: ReactNode; centro?: ReactNode; recogida?: boolean; panel?: Mandos | undefined; children: ReactNode }) {
  const c = usarQuieto(), { papel, sistema, ponerSistema, ponerBuscador, ahora } = c, cabe = useMedia('(min-width: 1360px)') && !recogida, [abierta, abrir] = useState(cabe), [elige, elegir] = useState(false), u = cuentaDe(papel), menu = useMenu(papel), otros = useOtros(papel), donde = c.ver.id === 'sistema' || c.ver.id === 'taller' ? 'sistemas' : c.ver.id === 'cliente' ? 'clientes' : c.ver.id === 'problemas' || c.ver.id === 'misavisos' ? 'ajustes' : c.ver.id
  useEffect(() => abrir(cabe), [cabe])
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === '[' && !(e.target as Element).matches('input')) abrir((x) => !x) }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [])
  useEffect(() => { if (!elige) return; const f = (e: Event) => { if (!(e.target as Element).closest('.l-sis')) elegir(false) }, t = (e: KeyboardEvent) => e.key === 'Escape' && elegir(false); addEventListener('pointerdown', f); addEventListener('keydown', t); return () => { removeEventListener('pointerdown', f); removeEventListener('keydown', t) } }, [elige])
  const fila = (d: Destino) => <button type="button" key={d.id} className="menu-i" title={abierta ? undefined : d.nombre} aria-label={d.nombre + (d.cuenta ? `, ${d.cuenta}` : '')} aria-current={d.id === donde ? 'page' : undefined} onClick={() => navega(c, d.id)}><Icono n={d.n} t={22} /><span className="crece corta">{d.nombre}</span>{d.cuenta && <b className={d.mal ? 'mal' : ''}>{d.cuenta}</b>}</button>
  return (
    <div className="esc" data-abierta={abierta}>
      <a className="salta" href="#tablero">Ir al tablero</a>
      <aside className="lateral"><div className="l-marca">{abierta ? <Logo alto={26} /> : <Emblema alto={38} />}<BotonIcono n="recoger" chico claro nombre={abierta ? 'Recoger la barra ([)' : 'Abrir la barra ([)'} aria-expanded={abierta} onClick={() => abrir(!abierta)} /></div>
        {papel === 'cliente' && !!sistema.id && <div className="l-sis"><button type="button" className="l-sis-b" aria-expanded={elige} aria-label={`Sistema: ${sistema.nombre}. Cambiar`} onClick={() => elegir(!elige)}><Vista escena={sistema.escena} tipo={sistema.tipo} hora={ahora} ancho={360} zoom={1.45} /><span className="crece corta"><b className="corta">{sistema.nombre}</b><small className="tinta2">{sistema.planta.kwp} kWp</small></span><Icono n="abajo" t={18} style={{ rotate: elige ? '180deg' : undefined }} /></button>
          {elige && <div className="l-sis-m">{SISTEMAS.map((s) => <button type="button" key={s.id} aria-pressed={s.id === sistema.id} onClick={() => { ponerSistema(s.id); elegir(false) }}><Vista escena={s.escena} tipo={s.tipo} hora={ahora} ancho={360} zoom={1.35} /><span><b>{s.nombre}</b><small className="tinta2">{s.sector}</small></span>{s.id === sistema.id && <Icono n="hecho" t={20} />}</button>)}</div>}</div>}
        {menu.map((g) => <nav key={g.grupo} aria-label={g.grupo}><p className="etiqueta tinta2 menu-g"><span>{g.grupo}</span></p>{g.de.filter((d) => papel !== 'cliente' || cabeEnMenu(d.id, sistema)).map(fila)}</nav>)}
        <nav aria-label="Más" className="menu-fin">{c.ver.id === 'sistema' && c.ver.de && <VerComo sistema={c.ver.de} recogida={!abierta} />}{papel !== 'cliente' && <button type="button" className="menu-i" title={abierta ? undefined : 'Reportar problema'} aria-label="Reportar problema" onClick={() => abreProblema()}><Icono n="chat" t={22} /><span className="crece corta">Reportar problema</span></button>}{otros.map(fila)}</nav>
        <button type="button" className="menu-c" onClick={() => irA('cuenta')} aria-label={`Cuenta de ${u.nombre}`}><Insignia de="galleta9" a="flor" t={44} fondo="var(--sol)" /><span className="ini">{u.ini}</span><span className="crece"><span className="subtitulo corta" style={{ display: 'block' }}>{u.nombre}</span><span className="etiqueta tinta2">{u.de}</span></span></button>
      </aside>
      <div className="e-cuerpo">
        <header className="e-barra">{panel?.editando ? <><h1 className="titular">Personalizar</h1><BarraPanel p={panel} /></> : <>{typeof titulo === 'string' ? <h1 className="titular">{titulo}</h1> : titulo}{centro}{centro ? <BotonIcono n="buscar" nombre="Buscar (Ctrl K)" onClick={() => ponerBuscador(true)} /> : <button type="button" className="e-busca" onClick={() => ponerBuscador(true)}><Icono n="buscar" t={20} /><span className="crece">Buscar</span><kbd>Ctrl K</kbd></button>}{barra}{panel && !mirando && <BotonIcono n="personalizar" nombre="Personalizar" onClick={() => panel.editar(true)} />}
          <Hora /><BotonIcono n="campana" nombre={`Avisos: ${avisosDe(papel)}`} aviso={avisosDe(papel)} onClick={() => abreAvisos(c)} /></>}</header>
        <main id="tablero" tabIndex={-1}>{children}</main>
      </div>
    </div>
  )
}

/** La hora de lo que se está viendo. Sin conexión lo dice aquí mismo, con la hora de los últimos datos: nada flotando encima. */
function Hora() {
  const { mirada, mirar, h } = usar(), { senal } = useSenal()
  if (mirada !== null) return <button type="button" className="e-hora mirando" onClick={() => mirar(null)} aria-label={`Mirando ${reloj(h)}. Volver a ahora`} title="Volver a ahora"><i />Mirando, <b>{reloj(h)}</b></button>
  return <span className={`e-hora ${senal ? '' : 'sinred'}`} role="status">{senal ? <i /> : <Icono n="sindatos" t={16} />}{senal ? 'Hoy' : segunFalla('Sin conexión')}, <b>{reloj(h)}</b></span>
}
