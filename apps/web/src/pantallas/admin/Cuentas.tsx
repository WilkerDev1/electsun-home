/** Las cuentas del equipo: la ficha de cada una, sus hojas (alta, enlace, quitar el acceso, zona) y los ajustes de la oficina. */
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { usar } from '../../contexto'
import { copia, correoVale } from '../../datos/acceso.ts'
import { cuentas, daAccesos, enlaceDe, guardaCuenta, guardaZona, HAY_CUENTAS, marcable, mensajeEquipo, pendienteDe, ponAcceso, type Clase, type Cuenta, type Datos, type Enlace, type Pendiente } from '../../datos/cuentas.ts'
import { FuncionesEnPrueba } from './Funciones'
import { PROVINCIAS } from '../../datos/mapa.ts'
import { cuantosQuedan, HAY_PROBLEMAS } from '../../datos/problemas.ts'
import { iniciales } from '../../datos/negocio.ts'
import { Icono } from '../../iconos'
import { Carga } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'
import { Mio } from '../campo/Ajustes'
import { useElegido } from './comun'
import { Marco } from './Pantallas'

const CLASES: Record<Clase, string> = { tecnico: 'Técnico', oficina: 'Oficina', administrador: 'Administrador' }
type Abierta = { que: 'datos'; id: string | null; clase: Clase; luego?: (id: string) => void } | { que: 'zona' | 'enlace' | 'quitar' | 'devolver'; id: string } | null
let abierta: Abierta = null; const oyen = new Set<() => void>()
const pon = (a: Abierta) => { abierta = a; oyen.forEach((f) => f()) }
/** `id` nulo: una cuenta nueva, con esa clase ya puesta. */
export const abreCuenta = (id: string | null, clase: Clase, luego?: (id: string) => void) => pon({ que: 'datos', id, clase, luego })
const TITULO = { datos: 'Cuenta', zona: 'Zona y teléfono', enlace: 'Enlace de acceso', quitar: 'Quitar acceso', devolver: 'Devolver acceso' }

export function HojasCuenta() {
  const a = useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, () => abierta), { ancha } = usar(), cerrar = () => pon(null)
  return <Capa abierta={!!a} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} entera={a?.que === 'datos' || a?.que === 'zona'} nombre={a ? TITULO[a.que] : 'Cuenta'} clase="cl-capa">{a && <Cual key={a.que + a.id} a={a} cerrar={cerrar} />}</Capa>
}
function Cual({ a, cerrar }: { a: NonNullable<Abierta>; cerrar: () => void }) {
  const c = a.id ? cuentas()?.find((q) => q.id === a.id) : undefined
  if (a.id && !c) return <div className="cl-h"><Carga /></div>
  return a.que === 'datos' ? <Formulario c={c ?? null} clase={a.clase} cerrar={cerrar} luego={a.luego} /> : a.que === 'zona' ? <Zona c={c!} cerrar={cerrar} /> : a.que === 'enlace' ? <HojaEnlace c={c!} cerrar={cerrar} /> : a.que === 'quitar' ? <Quitar c={c!} cerrar={cerrar} /> : <Devolver c={c!} cerrar={cerrar} />
}
const Mal = ({ t }: { t: string | null }) => (t ? <p className="etiqueta cu-mal" role="alert">{t}</p> : null)
const visitas = (n: number) => `${n} ${n === 1 ? 'visita' : 'visitas'}`

const Telefono = ({ v, poner }: { v: string; poner: (v: string) => void }) => <label className="cl-c"><span>Teléfono</span><input className="vi-in" type="tel" inputMode="tel" autoComplete="off" value={v} maxLength={40} onChange={(e) => poner(e.target.value)} /></label>
const Provincias = ({ v, poner }: { v: string[]; poner: (v: string[]) => void }) => <div className="cl-c"><span>Provincias que atiende</span>{v.length > 0 && <ul className="cu-prov">{v.map((p) => <li key={p}><button type="button" aria-label={`Quitar ${p}`} onClick={() => poner(v.filter((q) => q !== p))}>{p}<Icono n="cerrar" t={16} /></button></li>)}</ul>}
  <select className="vi-in" aria-label="Añadir provincia" value="" onChange={(e) => e.target.value && poner([...v, e.target.value])}><option value="">Añadir provincia</option>{PROVINCIAS.map((p) => p.nombre).filter((p) => !v.includes(p)).sort((a, b) => a.localeCompare(b, 'es')).map((p) => <option key={p}>{p}</option>)}</select></div>
const telVale = (t: string) => !t.trim() || t.trim().length >= 7

function Formulario({ c, clase: conClase, cerrar, luego }: { c: Cuenta | null; clase: Clase; cerrar: () => void; luego?: (id: string) => void }) {
  const { avisar } = usar(), [d, poner] = useState<Datos>(() => (c ? { nombre: c.nombre, correo: c.correo, telefono: c.telefono ?? '', clase: c.clase, provincias: c.provincias } : { nombre: '', correo: '', telefono: '', clase: conClase, provincias: [] })), [va, mandando] = useState(false), [mal, fallar] = useState<string | null>(null)
  const de = <K extends keyof Datos>(k: K, v: Datos[K]) => poner((q) => ({ ...q, [k]: v }))
  const vale = d.nombre.trim().length > 1 && correoVale(d.correo) && telVale(d.telefono)
  const otroCorreo = c && d.correo.trim().toLowerCase() !== c.correo.toLowerCase(), sale = c && c.clase === 'tecnico' && d.clase !== 'tecnico'
  const manda = async (e: FormEvent) => {
    e.preventDefault(); if (va || !vale) return; mandando(true); fallar(null)
    const r = await guardaCuenta(c?.id ?? null, d); mandando(false)
    if ('mal' in r) return fallar(r.mal)
    avisar(r.soltadas ? `Guardado. ${visitas(r.soltadas)} por agendar` : c ? 'Guardado' : 'Cuenta creada')
    if (c) return cerrar()
    luego?.(r.id); pon({ que: 'enlace', id: r.id })
  }
  return <form className="cl-h vi-hoja" onSubmit={(e) => void manda(e)}><h2 className="titular">{c ? 'Corregir datos' : conClase === 'tecnico' ? 'Nuevo técnico' : 'Nueva cuenta'}</h2>
    <label className="cl-c"><span>Nombre</span><input className="vi-in" autoCapitalize="words" value={d.nombre} maxLength={80} autoFocus={!c} autoComplete="off" onChange={(e) => de('nombre', e.target.value)} /></label>
    <label className="cl-c"><span>Correo, con el que entra</span><input className="vi-in" type="email" inputMode="email" autoCapitalize="none" spellCheck={false} autoComplete="off" value={d.correo} maxLength={200} onChange={(e) => de('correo', e.target.value)} /></label>
    <Telefono v={d.telefono} poner={(v) => de('telefono', v)} />
    {!c?.yo && <div className="cl-c"><span id="cu-rol">Entra como</span><div className="cu-rol" role="radiogroup" aria-labelledby="cu-rol">{(Object.keys(CLASES) as Clase[]).map((k) => <button type="button" role="radio" key={k} aria-checked={d.clase === k} onClick={() => de('clase', k)}>{CLASES[k]}</button>)}</div></div>}
    {!c?.yo && d.clase !== 'tecnico' && <p className="etiqueta tinta2 cu-nota">{d.clase === 'oficina' ? 'No puede dar ni quitar accesos.' : 'Da y quita accesos.'}</p>}
    {d.clase === 'tecnico' && <Provincias v={d.provincias} poner={(v) => de('provincias', v)} />}
    {otroCorreo && <p className="etiqueta tinta2 cu-nota">El enlace que tenga deja de valer.</p>}
    {sale && <p className="etiqueta tinta2 cu-nota">Sus visitas sin empezar quedan por agendar.</p>}
    <Mal t={mal} />
    <div className="vi-hb"><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={va || !vale}>{va ? 'Guardando' : 'Guardar'}</button></div></form>
}
/** Lo de un técnico que también cambia la oficina: su teléfono y dónde atiende. */
function Zona({ c, cerrar }: { c: Cuenta; cerrar: () => void }) {
  const { avisar } = usar(), [tel, ponTel] = useState(c.telefono ?? ''), [prov, ponProv] = useState(c.provincias), [va, mandando] = useState(false), [mal, fallar] = useState<string | null>(null)
  const manda = async (e: FormEvent) => {
    e.preventDefault(); if (va || !telVale(tel)) return
    const cambia = { ...(tel.trim() !== (c.telefono ?? '') && { telefono: tel.trim() || null }), ...(JSON.stringify(prov) !== JSON.stringify(c.provincias) && { provincias: prov }) }
    if (!Object.keys(cambia).length) return cerrar()
    mandando(true); fallar(null); const r = await guardaZona(c.id, cambia); mandando(false)
    if ('mal' in r) return fallar(r.mal)
    avisar('Guardado'); cerrar()
  }
  return <form className="cl-h vi-hoja" onSubmit={(e) => void manda(e)}><h2 className="titular">Zona y teléfono</h2><p className="cu-nota"><b>{c.nombre}</b></p>
    <Telefono v={tel} poner={ponTel} />
    <Provincias v={prov} poner={ponProv} />
    <Mal t={mal} />
    <div className="vi-hb"><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={va || !telVale(tel)}>{va ? 'Guardando' : 'Guardar'}</button></div></form>
}
/** El enlace solo existe mientras esta hoja está abierta. */
function HojaEnlace({ c, cerrar }: { c: Cuenta; cerrar: () => void }) {
  const { avisar } = usar(), [q, poner] = useState<Enlace | null>(null), [mal, fallar] = useState<string | null>(null), [va, ir] = useState(false), [aMano, mostrar] = useState(false), campo = useRef<HTMLTextAreaElement>(null)
  const pide = async () => { if (va) return; ir(true); fallar(null); const r = await enlaceDe(c.id); ir(false); if (typeof r === 'string') fallar(r); else poner(r) }
  const copiar = async () => { if (await copia(q!.url)) return avisar('Enlace copiado'); mostrar(true); setTimeout(() => campo.current?.select(), 50) }
  return <div className="cl-h vi-hoja ac-h"><h2 className="titular">{q ? 'Enlace listo' : c.conClave ? 'Clave nueva' : 'Enviar enlace'}</h2>
    <p className="ac-q"><b>{c.nombre}</b><span className="tinta2">{c.correo}</span></p>
    {!q && <p className="etiqueta tinta2">{c.conClave ? 'Ya puso su clave. El enlace nuevo la cambia.' : 'Sirve 72 horas y se usa una vez.'}</p>}
    {q && <><p className="ac-v"><Icono n="reloj" t={20} />Vale hasta {/^(hoy|mañana)/.test(q.vence) ? '' : 'el '}{q.vence}</p>{aMano && <textarea ref={campo} className="vi-in ac-u" readOnly rows={3} value={q.url} aria-label="Enlace" onFocus={(e) => e.target.select()} />}</>}
    <Mal t={mal} />
    <div className="vi-hb">{q ? <><button type="button" className="bt tono" onClick={() => void copiar()}><Icono n="documento" t={18} />Copiar</button><a className="bt en-sol crece" href={`https://wa.me/${marcable(c.telefono)}?text=${encodeURIComponent(mensajeEquipo(q))}`} target="_blank" rel="noopener noreferrer">WhatsApp</a></> : <><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="button" className="bt en-sol crece" disabled={va} onClick={() => void pide()}>{va ? 'Creando' : 'Crear enlace'}</button></>}</div></div>
}
function Quitar({ c, cerrar }: { c: Cuenta; cerrar: () => void }) {
  const { avisar } = usar(), [p, poner] = useState<Pendiente | string | null>(null), [mal, fallar] = useState<string | null>(null), [va, ir] = useState(false)
  useEffect(() => { let sigo = true; void pendienteDe(c.id).then((r) => { if (sigo) poner(r) }); return () => { sigo = false } }, [c.id])
  const quita = async () => { ir(true); fallar(null); const r = await ponAcceso(c.id, false); ir(false); if ('mal' in r) return fallar(r.mal); avisar(r.soltadas ? `Sin acceso. ${visitas(r.soltadas)} por agendar` : 'Sin acceso'); cerrar() }
  const sabe = p && typeof p !== 'string' ? p : null
  return <div className="cl-h vi-hoja"><h2 className="titular">¿Quitar el acceso a {c.nombre}?</h2>
    <p className="cu-nota">No podrá entrar. Su historial y sus firmas se quedan con su nombre.</p>
    {p === null && <Carga />}
    {sabe && <ul className="cu-pend">
      <li><Icono n="calendario" t={20} /><span>{sabe.porSoltar ? <><b>{visitas(sabe.porSoltar)}</b> {sabe.porSoltar === 1 ? 'queda' : 'quedan'} por agendar{sabe.confirmadas ? `, ${sabe.confirmadas} ya ${sabe.confirmadas === 1 ? 'confirmada' : 'confirmadas'} con el cliente` : ''}</> : 'Sin visitas por hacer'}</span></li>
      {sabe.enCurso > 0 && <li className="ojo"><Icono n="alerta" t={20} /><span>{sabe.enCurso === 1 ? 'Una visita en curso no se toca' : `${sabe.enCurso} visitas en curso no se tocan`}</span></li>}
      {sabe.sistemas > 0 && <li><Icono n="casa" t={20} /><span><b>{sabe.sistemas} {sabe.sistemas === 1 ? 'sistema' : 'sistemas'}</b> {sabe.sistemas === 1 ? 'queda' : 'quedan'} sin técnico</span></li>}
    </ul>}
    <Mal t={mal ?? (typeof p === 'string' ? p : null)} />
    <div className="vi-hb"><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="button" className="bt cu-roja crece" disabled={va || !sabe} onClick={() => void quita()}>{va ? 'Quitando' : 'Quitar acceso'}</button></div></div>
}
function Devolver({ c, cerrar }: { c: Cuenta; cerrar: () => void }) {
  const { avisar } = usar(), [mal, fallar] = useState<string | null>(null), [va, ir] = useState(false)
  const devuelve = async () => { ir(true); fallar(null); const r = await ponAcceso(c.id, true); ir(false); if ('mal' in r) return fallar(r.mal); avisar('Acceso devuelto'); if (c.conClave) cerrar(); else pon({ que: 'enlace', id: c.id }) }
  return <div className="cl-h vi-hoja"><h2 className="titular">Devolver el acceso a {c.nombre}</h2>
    <p className="cu-nota">{c.conClave ? 'Entra con la clave que tenía.' : 'No llegó a poner clave: envíale un enlace.'}{c.rol === 'tecnico' ? ' Sus sistemas y visitas no vuelven solos.' : ''}</p>
    <Mal t={mal} />
    <div className="vi-hb"><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="button" className="bt en-sol crece" disabled={va} onClick={() => void devuelve()}>{va ? 'Devolviendo' : 'Devolver acceso'}</button></div></div>
}

const Letras = ({ n }: { n: string }) => <span className="cu-letras" aria-hidden>{iniciales(n)}</span>
/** Los datos de una cuenta y lo que puede hacer con ella quien mira: un administrador, todo; la oficina, la zona de un técnico. */
export function FichaCuenta({ c }: { c: Cuenta }) {
  const t = marcable(c.telefono)
  const botones = daAccesos() ? (c.fuera ? <button type="button" className="bt chico en-sol" onClick={() => pon({ que: 'devolver', id: c.id })}>Devolver acceso</button> : <>
    <button type="button" className={`bt chico ${c.conClave ? 'tono' : 'en-sol'}`} onClick={() => pon({ que: 'enlace', id: c.id })}>Enviar enlace</button>
    <button type="button" className="bt chico tono" onClick={() => abreCuenta(c.id, c.clase)}>Corregir</button>
    {!c.yo && <button type="button" className="bt chico tono cu-quitar" onClick={() => pon({ que: 'quitar', id: c.id })}>Quitar acceso</button>}</>)
    : c.clase === 'tecnico' && !c.fuera ? <button type="button" className="bt chico tono" onClick={() => pon({ que: 'zona', id: c.id })}>Zona y teléfono</button> : null
  return <div className="celda cu-f">
    <div className="fila" style={{ gap: 12 }}><Letras n={c.nombre} /><span className="crece"><b className="subtitulo corta">{c.nombre}</b><small className={`etiqueta ${c.conClave || c.fuera ? 'tinta2' : 'cu-ojo'}`}>{CLASES[c.clase]} · {c.estado}</small></span>{c.yo && <span className="pildora gris">Tú</span>}</div>
    <div className="cu-d">{c.telefono && <a href={`tel:+${t}`}><Icono n="telefono" t={18} />{c.telefono}</a>}<span className="copia">{c.correo}</span></div>
    {botones && <div className="cu-a">{botones}</div>}</div>
}
/** Una línea por cuenta. En los técnicos no hace falta decir que lo son. */
export function FilaCuenta({ c, sel, abrir }: { c: Cuenta; sel: boolean; abrir: () => void }) {
  return <button type="button" className="cu-fila" aria-pressed={sel} onClick={abrir}><Letras n={c.nombre} /><span className="crece"><b className="corta">{c.nombre}</b><small className={c.conClave || c.fuera ? 'tinta2' : 'cu-ojo'}>{c.clase === 'tecnico' ? '' : `${CLASES[c.clase]} · `}{c.estado}</small></span><span className="cu-co corta tinta2">{c.correo}</span><Icono n="derecha" t={20} /></button>
}
/** Las que ya no tienen acceso: aparte y recogidas. */
export function SinAcceso({ L, sel, abrir }: { L: Cuenta[]; sel: string | null; abrir: (id: string) => void }) {
  const [abre, poner] = useState(false), ver = abre || L.some((c) => c.id === sel)
  if (!L.length) return null
  return <div className="bloque cu-fuera"><div className="celda"><button type="button" className="cu-mas" aria-expanded={ver} onClick={() => poner(!ver)}><span className="crece">Sin acceso</span><b>{L.length}</b><Icono n={ver ? 'arriba' : 'abajo'} t={20} /></button>{ver && L.map((c) => <FilaCuenta key={c.id} c={c} sel={c.id === sel} abrir={() => abrir(c.id)} />)}</div></div>
}

/** La entrada a lo que la gente ha contado, con lo que queda. */
function Problemas({ abrir }: { abrir: () => void }) {
  const n = cuantosQuedan()
  return <div className="bloque"><button type="button" className="celda pb-ir" onClick={abrir}><Icono n="chat" t={22} /><span className="crece"><b className="subtitulo">Problemas</b><small className="etiqueta tinta2">{n === 0 ? 'Nada por arreglar' : 'Por arreglar'}</small></span><b className="cifra-s">{n ?? '—'}</b><Icono n="derecha" t={20} /></button></div>
}
/** Las cuentas de la oficina. */
export function Ajustes() {
  const { ancha, ir, ver } = usar(), L = cuentas(), oficina = L?.filter((c) => c.rol === 'administrador') ?? [], activas = oficina.filter((c) => !c.fuera)
  const [id, elegir] = useElegido(ancha ? (activas.find((c) => c.yo) ?? activas[0])?.id ?? null : null), c = oficina.find((q) => q.id === id)
  const nueva = daAccesos() ? <button type="button" className="bt chico en-sol" onClick={() => abreCuenta(null, 'oficina', elegir)}><Icono n="mas" t={18} />Nueva cuenta</button> : undefined
  return <><Marco titulo="Ajustes" nombre="Cuenta" clase="cu" barra={nueva} cerrar={() => ir({ id: ver.id }, true)}
    lista={<><Mio />{HAY_PROBLEMAS && <Problemas abrir={() => ir({ id: 'problemas' })} />}<FuncionesEnPrueba />{HAY_CUENTAS && <div className="bloque"><div className="celda cu-lista"><div className="cabeza"><h2>Cuentas de la oficina</h2></div>{!L ? <Carga /> : activas.map((q) => <FilaCuenta key={q.id} c={q} sel={q.id === id} abrir={() => elegir(q.id)} />)}</div></div>}<SinAcceso L={oficina.filter((q) => q.fuera)} sel={id} abrir={elegir} /></>}
    detalle={c ? <div className="bloque cu-una"><FichaCuenta c={c} /></div> : null} /></>
}
