/** Vincular un Electsun Link: cuál es, a qué sistema (y a qué inversor) va, y ver llegar su primera lectura. */
import { useEffect, useState, type FormEvent } from 'react'
import { usar } from '../../contexto'
import { asignaDirecciones, buscaCercanos, candidatos, cercanos, desvincula, destinoDe, direccionesDe, escribirLink, leerEnlace, marchaDe, miraMarcha, ponPedido, puedeEscanear, puedeQuitar, usePedido, vincula, type Pedido } from '../../datos/vinculo.ts'
import { qrDeFoto, useEscaner } from '../../datos/camara.ts'
import type { Item } from '../../datos/flota.ts'
import { Icono } from '../../iconos'
import { Capa } from '../../ui/Navegacion'
import { FilaCamara } from '../../ui/FilaCamara.tsx'
import './vincular.css'

const VALE = /^EL-[A-Z0-9]{4}-[A-Z0-9]{4}$/

/** La hoja, desde cualquier sitio de la app: se abre con `ponPedido`, o sola al llegar por el enlace del QR. */
export function Vinculo() {
  const { ancha } = usar(), p = usePedido(), cerrar = () => ponPedido(null)
  return <Capa abierta={!!p} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} nombre="Vincular un Electsun Link" clase="cl-capa" entera>{p && <Hoja key={p.vez ?? 0} p={p} cerrar={cerrar} />}</Capa>
}

function Hoja({ p, cerrar }: { p: Pedido; cerrar: () => void }) {
  usar()
  const [link, ponLink] = useState(p.linkId ?? ''), [codigo, ponCodigo] = useState(p.codigo ?? ''), [por, ponPor] = useState<'qr' | 'wifi' | 'manual'>(p.por ?? 'manual'), [corrige, corregir] = useState(!(p.linkId && p.codigo))
  const [sistema, ponSistema] = useState(() => { if (p.sistema) return p.sistema; const c = candidatos('', 1); return c.lista.length === 1 && !c.mas ? c.lista[0]!.id : null }), [q, buscar] = useState(''), [inversor, ponInversor] = useState(''), [escanea, escanear] = useState(false), [leyendo, ponLeyendo] = useState(false)
  const [mal, fallar] = useState<string | null>(null), [va, ir] = useState(false), [hecho, ponHecho] = useState<{ sistema: string; linkId: string } | null>(null)
  const A = cercanos()
  useEffect(() => { if (hecho) return; const t = setInterval(buscaCercanos, 5000); return () => clearInterval(t) }, [hecho])
  if (hecho) return <EnMarcha sistema={hecho.sistema} linkId={hecho.linkId} cerrar={cerrar} />

  const d = sistema ? destinoDe(sistema) : null, puestos = [...new Set(d?.links.map((l) => l.linkId))], mismo = !!d?.links.some((l) => l.linkId === link), libres = d?.inversores.filter((i) => !i.link || i.link === link) ?? []
  const varios = (d?.inversores.length ?? 0) > 1, elegido = inversor || (libres.length === 1 ? libres[0]!.id : '')
  const lleno = !!d && !d.falta && !d.cabe && !mismo
  const listo = VALE.test(link) && codigo.length === 6 && !!d && !d.falta && !lleno && (!varios || !!elegido)
  const lee = (texto: string) => {
    escanear(false); const e = leerEnlace(texto)
    if (!e) return fallar('Ese no es el código de un Electsun Link.')
    fallar(null); ponLink(e.linkId); ponPor('qr'); if (e.codigo) { ponCodigo(e.codigo); corregir(false) }
  }
  const deFoto = async (f: File) => { ponLeyendo(true); fallar(null); const t = await qrDeFoto(f); ponLeyendo(false); if (t) lee(t); else { escanear(false); fallar('No se ve el código en esa foto. Que salga entero y nítido.') } }
  const manda = async (ev: FormEvent) => {
    ev.preventDefault(); if (va || !listo) return
    ir(true); fallar(null)
    const r = await vincula(d!.id, { linkId: link, codigo, metodo: por, inversor: varios && elegido !== 'no-se' ? elegido : undefined })
    ir(false)
    if (r) { fallar(r); corregir(true); return }
    // Ya se usó: no se queda ni en memoria.
    ponCodigo(''); ponPedido({ sistema: d!.id, linkId: link, vez: p.vez }); ponHecho({ sistema: d!.id, linkId: link })
  }
  const otro = () => { corregir(true); ponCodigo(''); ponPor('manual'); fallar(null) }
  const C = sistema ? null : candidatos(q)

  return <form className="cl-h vi-hoja vin" onSubmit={(e) => void manda(e)} noValidate>
    <h2 className="titular">Vincular un Link</h2>
    {!corrige ? <div className="vin-f"><Icono n="link" t={24} /><span className="crece"><b>{link}</b><small className="tinta2">Código puesto</small></span><button type="button" className="bt chico tono" onClick={otro}>Cambiar</button></div>
      : <>
        {escanea ? <Lector hecho={lee} foto={deFoto} cerrar={() => escanear(false)} /> : <div className="vin-qr">{puedeEscanear() && <button type="button" className="bt tono" onClick={() => { fallar(null); escanear(true) }}><Icono n="escanear" t={20} />Leer el código QR</button>}<FotoQr t={puedeEscanear() ? 'De una foto' : 'Foto del código QR'} foto={deFoto} leyendo={leyendo} /></div>}
        <label className="cl-c"><span>Identificador, empieza por EL</span><input className="vi-in" name="link" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="EL-XXXX-XXXX" value={link} onChange={(e) => { ponLink(escribirLink(e.target.value)); ponPor('manual'); fallar(null) }} /></label>
        {A.length > 0 && <div className="vin-l" role="group" aria-label="Encendidos sin vincular"><span className="etiqueta tinta2 vin-p">Encendidos sin vincular</span>{A.map((l) => <button type="button" key={l.linkId} className="ac-f" aria-pressed={l.linkId === link} onClick={() => { ponLink(l.linkId); ponPor('wifi'); fallar(null) }}><Icono n="link" t={20} /><span className="crece"><b>{l.linkId}</b><small>{[l.inversor ?? 'Inversor sin identificar', l.simulado && 'simulado'].filter(Boolean).join(', ')}</small></span></button>)}</div>}
        <label className="cl-c"><span>Código, 6 números</span><input className="vi-in" name="codigo" inputMode="numeric" autoComplete="off" maxLength={6} value={codigo} onChange={(e) => { ponCodigo(e.target.value.replace(/\D/g, '').slice(0, 6)); fallar(null) }} /></label>
      </>}

    {d ? <>
      <div className="vin-f"><Icono n="casa" t={24} /><span className="crece"><b>{d.nombre}</b><small className="tinta2">{d.falta === 'cargando' ? 'Cargando' : d.falta ? 'No se pudo cargar' : mismo ? 'Este Link ya es suyo' : puestos.length ? `Ya tiene ${puestos.join(' y ')}` : 'Sin Link'}</small></span><button type="button" className="bt chico tono" onClick={() => { ponSistema(null); ponInversor(''); fallar(null) }}>Cambiar</button></div>
      {lleno && <><p className="etiqueta vin-p" role="alert">{puestos.length > 1 ? 'Cada inversor ya tiene su Link.' : 'El sistema ya tiene un Link.'} {puedeQuitar() ? 'Quita uno primero.' : 'Lo quita un técnico.'}</p>{puedeQuitar() && puestos.map((l) => <Quitar key={l} sistema={d.id} linkId={l} />)}</>}
      {varios && !lleno && <div className="vin-l" role="radiogroup" aria-label="Qué inversor lee"><span className="etiqueta tinta2 vin-p">Qué inversor lee</span>
        {d.inversores.map((i) => <button type="button" role="radio" key={i.id} className="ac-f" aria-checked={elegido === i.id} disabled={!!i.link && i.link !== link} onClick={() => ponInversor(i.id)}><Icono n="inversor" t={20} /><span className="crece"><b>{i.nombre}</b><small>{i.link && i.link !== link ? `Ya lo lee ${i.link}` : i.detalle}</small></span>{elegido === i.id && <Icono n="hecho" t={18} />}</button>)}
        <button type="button" role="radio" className="ac-f" aria-checked={elegido === 'no-se'} onClick={() => ponInversor('no-se')}><Icono n="ayuda" t={20} /><span className="crece"><b>No sé cuál</b><small>Se reconoce por la serie</small></span>{elegido === 'no-se' && <Icono n="hecho" t={18} />}</button></div>}
    </> : <div className="vin-l">
      <label className="cl-c"><span>Sistema</span><input className="vi-in" type="search" autoComplete="off" placeholder="Nombre, cliente o sector" value={q} onChange={(e) => buscar(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (C?.lista.length === 1) ponSistema(C.lista[0]!.id) } }} /></label>
      {C!.lista.map((s) => <button type="button" key={s.id} className="ac-f" onClick={() => { ponSistema(s.id); buscar(''); fallar(null) }}><Icono n="casa" t={20} /><span className="crece"><b>{s.nombre}</b><small>{s.detalle}</small></span>{s.conLink && <small className="vin-t">con Link</small>}</button>)}
      {C!.mas > 0 && <span className="etiqueta tinta2 vin-p">{C!.mas} más: escribe para buscar</span>}
      {!C!.lista.length && <span className="etiqueta tinta2 vin-p">Ningún sistema con ese nombre</span>}
    </div>}

    {mal && <p className="etiqueta vin-mal" role="alert"><Icono n="alerta" t={18} />{mal}</p>}
    <div className="vi-hb"><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={!listo || va}>{va ? 'Vinculando' : 'Vincular'}</button></div>
  </form>
}

/** Lee el QR con la cámara de dentro de la app. */
function FotoQr({ t, foto, leyendo }: { t: string; foto: (f: File) => void; leyendo?: boolean }) {
  return <label className="bt tono vin-foto"><Icono n="foto" t={20} />{leyendo ? 'Leyendo' : t}<input type="file" accept="image/*" className="oculto" disabled={leyendo} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) foto(f) }} /></label>
}

function Lector({ hecho, foto, cerrar }: { hecho: (texto: string) => void; foto: (f: File) => void; cerrar: () => void }) {
  const { video, estado } = useEscaner(hecho, 300, true)
  if (estado === 'no') return <div className="vi-esc sin"><span>No se pudo abrir la cámara</span><FilaCamara /><FotoQr t="Foto del código QR" foto={foto} /><button type="button" className="bt en-sol" onClick={cerrar}>Escribirlo</button></div>
  return <div className="vi-esc vin-v" data-leido={estado === 'leida'}><video ref={video} autoPlay muted playsInline /><span role="status">{estado === 'leida' ? 'Leído' : 'Apunta al código del Link'}</span><button type="button" className="bt tono" onClick={cerrar}>Escribirlo</button></div>
}

/** Ya está vinculado: falta que diga qué inversor lee y que llegue la primera lectura. */
function EnMarcha({ sistema, linkId, cerrar }: { sistema: string; linkId: string; cerrar: () => void }) {
  const { ver, verSistema } = usar(), m = marchaDe(sistema, linkId), d = destinoDe(sistema), completo = m.leidos && m.detectados
  useEffect(() => { miraMarcha(sistema); if (completo) return; const t = setInterval(() => miraMarcha(sistema), 3000); return () => clearInterval(t) }, [sistema, completo])
  const P: [string, string, boolean][] = [['Vinculado', linkId, true], ['Inversor detectado', m.detectado ?? '—', m.detectados], ['Primera lectura', m.lectura ?? 'Esperando', m.leidos]]
  return <div className="cl-h vi-hoja vin">
    <h2 className="titular">{d.nombre}</h2>
    <ul className="celda puesta vin-m" aria-live="polite">{P.map(([t, v, on]) => <li key={t} className={on ? 'on' : ''}><i>{on && <Icono n="hecho" t={16} />}</i><span className="crece">{t}</span><b>{v}</b></li>)}</ul>
    {m.distinto && <p className="etiqueta vin-mal" role="alert"><Icono n="alerta" t={18} /><span>No coincide con la ficha. {m.distinto}</span></p>}
    {!m.leidos && <p className="etiqueta tinta2 vin-p">{m.duerme ? 'El inversor descansa sin sol: la primera lectura llega de día.' : 'Puede tardar un minuto.'}</p>}
    <div className="vi-hb">{!(ver.id === 'sistema' && ver.de === sistema) && <button type="button" className="bt tono" onClick={() => { cerrar(); setTimeout(() => verSistema(sistema), 260) }}>Ver la ficha</button>}<button type="button" className="bt en-sol crece" onClick={cerrar}>Listo</button></div>
  </div>
}

/** Quitar un Link, preguntando antes: desde ahí el sistema deja de verse en vivo. */
export function Quitar({ sistema, linkId }: { sistema: string; linkId: string }) {
  const { avisar } = usar(), [seguro, preguntar] = useState(false), [va, ir] = useState(false), n = destinoDe(sistema).links.filter((l) => l.linkId === linkId).length
  const quita = async () => { ir(true); const r = await desvincula(sistema, linkId); ir(false); preguntar(false); avisar(r ?? `${linkId} quitado`) }
  if (!seguro) return <button type="button" className="bt chico tono" onClick={() => preguntar(true)}><Icono n="cerrar" t={18} />Quitar {linkId}</button>
  return <div className="vin-q" role="group" aria-label={`¿Quitar ${linkId}?`}><p><b>¿Quitar {linkId}?</b><small className="tinta2">{n > 1 ? `Sus ${n} inversores dejan` : 'Deja'} de verse en vivo. Se vuelve a poner con su código.</small></p><button type="button" className="bt chico tono" onClick={() => preguntar(false)}>No</button><button type="button" className="bt chico mal" disabled={va} onClick={() => void quita()}>{va ? 'Quitando' : 'Quitar'}</button></div>
}

/** Con un Link que lee varios en el cable: cuál es cada dirección. Los que no se digan quedan como «sin saber». */
function Direcciones({ sistema, linkId, cerrar }: { sistema: string; linkId: string; cerrar: () => void }) {
  const { avisar } = usar(), F = direccionesDe(sistema, linkId), d = destinoDe(sistema), [puesto, poner] = useState<Record<number, string>>({}), [va, ir] = useState(false), [mal, fallar] = useState<string | null>(null)
  const de = (q: (typeof F)[number]) => puesto[q.idModbus] ?? q.inversorId ?? '', dichos = F.flatMap((q) => (de(q) ? [{ idModbus: q.idModbus, inversorId: de(q) }] : [])), cambiado = F.some((q) => de(q) !== (q.inversorId ?? ''))
  const guarda = async () => { if (va || !dichos.length) return; ir(true); fallar(null); const m = await asignaDirecciones(sistema, linkId, dichos); ir(false); if (m) return fallar(m); avisar('Inversores asignados'); cerrar() }
  return <form className="vin-d" onSubmit={(e) => { e.preventDefault(); void guarda() }}><h3 className="subtitulo">Qué inversor es cada dirección</h3>
    {F.map((q) => <label key={q.idModbus} className="cl-c"><span>Dirección {q.idModbus}{q.detectado && `, ${q.detectado}`}</span><select className="vi-in" value={de(q)} onChange={(e) => { poner({ ...puesto, [q.idModbus]: e.target.value }); fallar(null) }}><option value="">Sin saber</option>
      {d.inversores.map((i) => { const otra = F.find((o) => o !== q && de(o) === i.id), ajeno = i.link && i.link !== linkId ? i.link : null; return <option key={i.id} value={i.id} disabled={!!otra || !!ajeno}>{[i.nombre, i.detalle, otra && `en la dirección ${otra.idModbus}`, ajeno && `lo lee ${ajeno}`].filter(Boolean).join(', ')}</option> })}</select></label>)}
    {mal && <p className="etiqueta vin-mal" role="alert"><Icono n="alerta" t={18} />{mal}</p>}
    <div className="fila"><button type="button" className="bt chico tono crece" onClick={cerrar}>Volver</button><button type="submit" className="bt chico en-sol crece" aria-busy={va} disabled={va || !cambiado || !dichos.length}>{!dichos.length ? 'Elige al menos uno' : 'Guardar'}</button></div></form>
}

/** En «Monitoreo» de la ficha: quitar el Link que hay, o poner el que falta. */
export function LinkDelSistema({ x }: { x: Item }) {
  const { papel } = usar(), [asigna, abrir] = useState<string | null>(null); if (papel === 'cliente') return null
  const d = destinoDe(x.id); if (d.falta || (!d.links.length && !d.cabe)) return null
  if (asigna) return <div className="celda vin-a"><Direcciones key={asigna} sistema={x.id} linkId={asigna} cerrar={() => abrir(null)} /></div>
  const puestos = [...new Set(d.links.map((l) => l.linkId))], varias = puestos.filter((l) => direccionesDe(x.id, l).length)
  return <div className="celda vin-a">{varias.map((l) => <button type="button" key={l} className="bt chico tono" onClick={() => abrir(l)}><Icono n="inversor" t={18} />{varias.length > 1 ? `Inversores de ${l}` : 'Asignar inversores'}</button>)}{puedeQuitar() && puestos.map((l) => <Quitar key={l} sistema={x.id} linkId={l} />)}{d.cabe && <button type="button" className="bt chico tono" onClick={() => ponPedido({ sistema: x.id })}><Icono n="link" t={18} />{d.links.length ? 'Vincular otro' : 'Vincular un Link'}</button>}</div>
}
