/**
 * Lo que ofrece el binario de Android a las pantallas (`capa` 2; la tabla está en `docs/app-android.md`). Una función por orden, y nada más.
 * En el navegador cada una hace lo que ya se hacía, o nada: quien entra por la web no nota que esto existe.
 *
 * El binario pone `window.electsunNativo` antes que la página (`apps/movil/plugin/src/puente.js`). Si una orden no está o falla, se sigue como en el navegador.
 */
export interface Capa { capa: number; version: string; /** El número de las pantallas bajadas; nulo, las que trae el APK. */ paquete: number | null; canal: 'pruebas' | 'estable' }
/** De qué color es lo que hay debajo de las barras del sistema: sobre `claro`, los iconos van oscuros. */
export type Fondo = 'claro' | 'oscuro'
export type Vibra = 'toque' | 'paso' | 'umbral' | 'confirma' | 'rechaza' | 'largo'
/** El dedo haciendo el gesto de atrás. Con los tres botones de abajo solo llega `hecho`. */
export interface GestoAtras { fase: 'empieza' | 'avanza' | 'cancela' | 'hecho'; borde: 'izq' | 'der'; p: number }
/** Lo que tapa el sistema por cada lado, en px de CSS. `teclado` se cuenta desde abajo e incluye la barra de gestos; 0 si no está. */
export interface Bordes { arriba: number; abajo: number; izq: number; der: number; teclado: number }
/** Lo nuevo que hay. Las pantallas ya vienen bajadas y firmadas; el APK, no. */
export interface Novedad { pantallas: { numero: number; version: string } | null; apk: { version: string; bytes: number } | null; fallo: string | null }
/** Cómo va el APK: el teléfono pide confirmarlo, entró o no. */
export interface Instala { estado: 'pide' | 'bien' | 'mal'; mensaje: string | null }

/** El permiso de la cámara: `no`, sin él pero Android todavía pregunta; `nunca`, ya solo se cambia en los ajustes. */
export type PermisoCamara = 'dado' | 'no' | 'nunca'

/** El permiso de los avisos, qué canales tiene encendidos Android y si al teléfono se le puede despertar o pregunta él cada rato. */
export type CanalAvisos = 'mio' | 'grave' | 'aviso' | 'trabajo' | 'silencio'
export interface EstadoAvisos { permiso: PermisoCamara; canales: Partial<Record<CanalAvisos, boolean>>; despierta: boolean }

/** Un reloj de este teléfono con la app puesta. `conectado`: ahora mismo se llega a él. `vinculo`: su número en la cuenta, si ya entró. Los dos últimos, desde la 0.8.2. */
export interface RelojPuesto { id: string; nombre: string; conectado: boolean; vinculo?: string | null; quitado?: boolean }

interface Nativo {
  /** Desde la 0.8.1. */
  reloj?: { estado: () => Promise<RelojPuesto[]>; /** Desde la 0.8.2. */ pon?: (id: string, si: boolean) => Promise<unknown> }
  avisos?: { estado: () => Promise<EstadoAvisos>; pide: () => Promise<unknown>; ajustes: (canal?: CanalAvisos) => Promise<unknown>; mira: () => Promise<unknown> }
  /** Desde la app 0.4.0: con un binario de antes no están. */
  camara?: { estado: () => Promise<PermisoCamara>; ajustes: () => Promise<unknown> }
  enlace?: { toma: () => Promise<string | null> }
  /** Desde la 0.5.0. */
  subida?: { pendiente: (si: boolean) => Promise<unknown> }
  capa: () => Promise<Capa>; listo: () => Promise<unknown>; barras: (o: { fondo: Fondo }) => Promise<unknown>; vibra: (o: { tipo: Vibra }) => Promise<unknown>; atras: (o: { atiende: boolean }) => Promise<unknown>
  secreto: { lee: (clave: string) => Promise<string | null>; guarda: (clave: string, valor: string) => Promise<unknown>; borra: (clave: string) => Promise<unknown> }
  actualiza: { mira: () => Promise<Novedad>; instala: () => Promise<{ que: 'apk' | 'pantallas' | 'nada' }> }
  archivos: { abre: (o: { ruta: string; para: Para }) => Promise<unknown>; comparte: (o: { nombre: string; tipo: TipoArchivo; datos: string }) => Promise<unknown> }
  al: <T>(aviso: 'atras' | 'bordes' | 'instala' | 'enlace' | 'reloj', f: (x: T) => void) => () => void
}
/** Con un documento del servidor: verlo con lo que tenga el teléfono, o mandarlo a la hoja de compartir (que incluye guardarlo). */
export type Para = 'abrir' | 'compartir'
/** Lo único que se comparte desde las pantallas. */
export type TipoArchivo = 'text/csv' | 'image/png' | 'image/jpeg' | 'application/pdf'
/** Por qué no se pudo; nulo si salió bien. `sin_visor`: el teléfono no tiene con qué abrirlo. */
export type FalloArchivo = 'red' | 'sesion' | 'no_existe' | 'grande' | 'sin_visor' | 'otro' | null
const N = (globalThis as { electsunNativo?: Nativo }).electsunNativo
/** Las pantallas van dentro de la app de Android. No cambia mientras están abiertas. */
export const esApp = !!N
async function pide<T>(f: (n: Nativo) => Promise<T>, si: T): Promise<T> { if (!N) return si; try { return (await f(N)) ?? si } catch { return si } }
const oye = <T>(aviso: 'atras' | 'bordes' | 'instala' | 'enlace' | 'reloj', f: (x: T) => void) => { try { return N?.al(aviso, f) ?? (() => {}) } catch { return () => {} } }

export const capa = () => pide<Capa | null>((n) => n.capa(), null)
/** Las pantallas arrancaron bien: el paquete se queda. */
export const listo = () => pide<unknown>((n) => n.listo(), null)
export const barras = (fondo: Fondo) => pide<unknown>((n) => n.barras({ fondo }), null)
export const vibra = (tipo: Vibra) => pide<unknown>((n) => n.vibra({ tipo }), null)
/** Si las pantallas tienen algo que cerrar o adonde volver. Si no, el gesto es del sistema, con su animación de salir. */
export const atras = (atiende: boolean) => pide<unknown>((n) => n.atras({ atiende }), null)
export const alAtras = (f: (g: GestoAtras) => void) => oye('atras', f)
/** Al empezar a oírlo y cuando cambian. Desde que se oye, el binario deja de apartar las pantallas: van de borde a borde y el teclado las tapa. */
export const alBordes = (f: (b: Bordes) => void) => oye('bordes', f)

export const camara = {
  /** Nulo en el navegador y en una app que no lo diga. */
  estado: () => pide<PermisoCamara | null>((n) => n.camara!.estado(), null),
  ajustes: () => pide<unknown>((n) => n.camara!.ajustes(), null),
}
export const avisos = {
  /** El binario sabe avisar. Uno de antes, no. */
  hay: !!N?.avisos,
  estado: () => pide<EstadoAvisos | null>((n) => n.avisos!.estado(), null),
  /** Saca la pregunta de Android. */
  pide: () => pide<unknown>((n) => n.avisos!.pide(), null),
  ajustes: (canal?: CanalAvisos) => pide<unknown>((n) => n.avisos!.ajustes(canal), null),
  /** Pregunta ya al servidor si hay algo que enseñar. */
  mira: () => pide<unknown>((n) => n.avisos!.mira(), null),
}
/** La ruta del enlace de fuera con el que se abrió o se llamó a la app; se da una sola vez. Ya viene comprobada por el binario. */
export const tomaEnlace = () => pide<string | null>((n) => n.enlace!.toma(), null)
/** El binario sabe subir lo pendiente con la app cerrada. */
export const subeCerrada = !!N?.subida
/** Queda algo por subir de quien está dentro, o ya no. */
export const quedaPorSubir = (si: boolean) => pide<unknown>((n) => n.subida!.pendiente(si), null)
/** Los relojes que se conectan solos con este teléfono. Nulo: no se sabe (el navegador, una app de antes o un teléfono sin Wear OS). */
export const relojesPuestos = () => pide<RelojPuesto[] | null>((n) => n.reloj!.estado(), null)
/** El binario sabe quitar un reloj y volver a conectarlo. */
export const quitaRelojes = !!N?.reloj?.pon
/** Verdadero si quedó hecho. */
export const ponRelojPuesto = (id: string, si: boolean) => pide<boolean>(async (n) => { await n.reloj!.pon!(id, si); return true }, false)
/** Uno llegó o se fue: hay que volver a preguntar. */
export const alReloj = (f: () => void) => oye('reloj', f)
export const alEnlace = (f: () => void) => oye('enlace', f)
export const actualiza = {
  /** Lo nuevo que hay, o nulo. En el navegador se actualiza solo al recargar. */
  mira: () => pide<Novedad | null>((n) => n.actualiza.mira(), null),
  instala: () => pide<{ que: 'apk' | 'pantallas' | 'nada' }>((n) => n.actualiza.instala(), { que: 'nada' }),
  /** Con el APK, Android cierra la app al ponerlo: hay que avisarlo antes. */
  alInstalar: (f: (x: Instala) => void) => oye('instala', f),
}
const FALLOS = ['red', 'sesion', 'no_existe', 'grande', 'sin_visor']
const hace = async (f: (n: Nativo) => Promise<unknown>): Promise<FalloArchivo> => {
  if (!N) return 'otro'
  try { await f(N); return null } catch (e) { const q = String((e as Error)?.message ?? e); return FALLOS.includes(q) ? (q as FalloArchivo) : 'otro' }
}
/** Los archivos que salen de la app. En el navegador no se usan: allí baja y abre el propio navegador. */
export const archivos = {
  abre: (ruta: string, para: Para) => hace((n) => n.archivos.abre({ ruta, para })),
  comparte: (nombre: string, tipo: TipoArchivo, datos: string) => hace((n) => n.archivos.comparte({ nombre, tipo, datos })),
}
