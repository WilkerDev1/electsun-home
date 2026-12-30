import { z } from 'zod'
import * as n from './analisis.ts'
import * as l from './listas.ts'
import * as c from './clientes.ts'
import * as f from './ficha.ts'
import * as g from './agenda.ts'
import * as k from './campo.ts'
import * as e from './alertas.ts'
import * as a from './api.ts'
import * as i from './instalacion.ts'
import * as v from './vistas.ts'
import { AjustesFunciones, CambioFunciones, Funciones } from './funciones.ts'
import { LinkId } from './mensajes.ts'

/** Tabla de rutas: la API la implementa, la app la consume y de aquí sale el OpenAPI. */
export interface Ruta {
  metodo: 'GET' | 'POST' | 'PUT' | 'DELETE'
  ruta: string
  resumen: string
  roles: readonly a.Rol[] | 'publica'
  params?: z.ZodType
  consulta?: z.ZodType
  entrada?: z.ZodType
  salida: z.ZodType
}
const todos = ['cliente', 'tecnico', 'administrador'] as const
const campo = ['tecnico', 'administrador'] as const
const precios = ['cliente', 'administrador'] as const
const admin = ['administrador'] as const
const nada = z.null()
const ID = z.strictObject({ id: z.uuid() })
/** El `deshacerHasta` que se tenía a la vista: 409 `ya_cambio` si lo último ya no es eso. Sin él, se deshace lo último que haya. */
const loVisto = z.strictObject({ hasta: z.iso.datetime().optional() })
/** `true`: los 7 días, los 30 días o los 12 meses que terminan en `fecha`, en vez de la semana, el mes o el año del calendario. */
const corridos = z.stringbool().optional()
/** El mismo par que la historia: un periodo y un día que caiga dentro. */
const periodoDe = (porDefecto: a.Periodo) => z.strictObject({ periodo: a.Periodo.default(porDefecto), fecha: z.iso.date().optional(), corridos, formato: l.Formato })
/** Lo que además se puede descargar como CSV. */
const conCsv = z.strictObject({ formato: l.Formato })
/** `tramo` solo elige qué tabla sale en el CSV. */
const conTramo = z.strictObject({ formato: l.Formato, tramo: z.enum(['horas', 'dias']).default('horas') })
const instante = z.union([z.iso.datetime(), z.iso.date()])

/** Con varios Links en el sistema, a cuál se le habla. Con uno no hace falta. */
const deUnLink = z.strictObject({ link: LinkId.optional() })
/** `idModbus`: cuál, si ese Link lee varios. Sin él, el primero. */
const deUnInversor = deUnLink.extend({ idModbus: z.coerce.number().int().min(1).max(247).optional() })

/** «Ver como»: la cabecera (o, en fotos y documentos, el parámetro) que pide ver un sistema como lo ve otro: `cliente:<id>` o `tecnico:<id>`. Solo lecturas. */
export const VER_COMO = 'ver-como'

export const RUTAS = {
  entrar: { metodo: 'POST', ruta: '/sesion', resumen: 'Entrar con correo y clave', roles: 'publica', entrada: a.EntradaSesion, salida: a.Sesion },
  entrarDemo: { metodo: 'POST', ruta: '/sesion/demo', resumen: 'Entrar como un rol de demostración. Solo con MODO_DEMO=1', roles: 'publica', entrada: z.strictObject({ rol: a.Rol }), salida: a.Sesion },
  soporte: { metodo: 'GET', ruta: '/soporte', resumen: 'WhatsApp y teléfono de soporte', roles: 'publica', salida: a.Soporte },
  mirarAcceso: { metodo: 'POST', ruta: '/acceso/mirar', resumen: 'Si el código del enlace todavía vale y de quién es, sin gastarlo. 410 si no', roles: 'publica', entrada: a.MirarAcceso, salida: a.AccesoVale },
  usarAcceso: { metodo: 'POST', ruta: '/acceso', resumen: 'Poner la clave con el código del enlace y entrar', roles: 'publica', entrada: a.EntradaAcceso, salida: a.Sesion },
  salir: { metodo: 'DELETE', ruta: '/sesion', resumen: 'Cerrar la sesión', roles: todos, salida: nada },
  yo: { metodo: 'GET', ruta: '/yo', resumen: 'Quién soy', roles: todos, salida: a.Usuario },
  preferencias: { metodo: 'GET', ruta: '/yo/preferencias', resumen: 'Todo lo que guardaron mis pantallas, por clave', roles: todos, salida: z.record(z.string(), a.Preferencia) },
  guardarPreferencia: { metodo: 'PUT', ruta: '/yo/preferencias/:clave', resumen: 'Guardar lo de una pantalla: un objeto de hasta 8 KB, que sustituye al anterior', roles: todos, entrada: a.Preferencia, salida: a.Preferencia },
  // El reloj entra con un código que su dueño confirma desde el teléfono. Con su sesión solo valen los GET y `salir`: lo demás, 403 `solo_lectura`.
  pedirReloj: { metodo: 'POST', ruta: '/reloj/pide', resumen: 'El reloj pide el código que va a enseñar. Sin sesión. Caduca a los 10 minutos', roles: 'publica', entrada: a.PideReloj, salida: a.RelojPedido },
  recogerReloj: { metodo: 'POST', ruta: '/reloj/recoge', resumen: 'El reloj pregunta si ya lo confirmaron y, si sí, recibe su sesión. Sin sesión. 410 `codigo_vencido`', roles: 'publica', entrada: a.RecogeReloj, salida: a.RelojRecogido },
  misRelojes: { metodo: 'GET', ruta: '/yo/relojes', resumen: 'Los relojes vinculados a mi cuenta', roles: todos, salida: z.array(a.Reloj) },
  mirarReloj: { metodo: 'POST', ruta: '/yo/relojes/mirar', resumen: 'Qué reloj enseña ese código, sin gastarlo. 410 `codigo_vencido`', roles: todos, entrada: a.EntradaCodigoReloj, salida: a.RelojPorVincular },
  vincularReloj: { metodo: 'POST', ruta: '/yo/relojes', resumen: 'Vincular el reloj que enseña ese código. 410 `codigo_vencido`', roles: todos, entrada: a.EntradaCodigoReloj, salida: a.Reloj },
  quitarReloj: { metodo: 'DELETE', ruta: '/yo/relojes/:reloj', resumen: 'Quitar un reloj mío: su sesión se cierra', roles: todos, params: z.strictObject({ reloj: z.uuid() }), salida: nada },
  miVista: { metodo: 'GET', ruta: '/yo/vistas/:vista', resumen: 'Cómo tengo ordenada una vista, para todos los sistemas', roles: todos, salida: v.VistaGuardada },
  guardarMiVista: { metodo: 'PUT', ruta: '/yo/vistas/:vista', resumen: 'Guardar lo mío de una vista. 409 `version_vieja` con lo que hay si cambió desde otro aparato', roles: todos, entrada: v.EntradaCapa, salida: v.CapaGuardada },
  vistaSistema: { metodo: 'GET', ruta: '/sistemas/:id/vistas/:vista', resumen: 'Una vista de un sistema con sus capas: plantilla, ajustes de la oficina y lo mío', roles: todos, params: ID, salida: v.VistaGuardada },
  guardarMiVistaSistema: { metodo: 'PUT', ruta: '/sistemas/:id/vistas/:vista/mia', resumen: 'Guardar lo mío de una vista de este sistema. 409 `version_vieja`', roles: todos, params: ID, entrada: v.EntradaCapa, salida: v.CapaGuardada },
  guardarVistaSistema: { metodo: 'PUT', ruta: '/sistemas/:id/vistas/:vista', resumen: 'Lo que ve el cliente de este sistema. 409 `version_vieja` si alguien de la oficina lo cambió antes', roles: admin, params: ID, entrada: v.EntradaCapa, salida: v.CapaGuardada },
  plantillasVista: { metodo: 'GET', ruta: '/plantillas-vista', resumen: 'Las plantillas de vistas, qué sistemas usan cada una y cuáles tienen ajustes propios', roles: admin, salida: v.PlantillasVista },
  crearPlantillaVista: { metodo: 'POST', ruta: '/plantillas-vista', resumen: 'Una plantilla nueva', roles: admin, entrada: v.EntradaPlantilla, salida: v.PlantillaVista },
  editarPlantillaVista: { metodo: 'PUT', ruta: '/plantillas-vista/:plantilla', resumen: 'Corregirla: cambia en todos los que la usan. 409 `version_vieja`', roles: admin, entrada: v.EntradaPlantillaCambio, salida: v.PlantillaVista },
  borrarPlantillaVista: { metodo: 'DELETE', ruta: '/plantillas-vista/:plantilla', resumen: 'Borrarla. Sus sistemas vuelven a fábrica y conservan lo suyo', roles: admin, salida: z.strictObject({ sistemas: z.number() }) },
  asignarPlantillaVista: { metodo: 'POST', ruta: '/plantillas-vista/asignar', resumen: 'Ponérsela a uno o varios sistemas, o quitarles la que tengan con `plantillaId: null`', roles: admin, entrada: v.EntradaAsignar, salida: z.strictObject({ sistemas: z.number() }) },
  avisosLeidos: { metodo: 'POST', ruta: '/yo/avisos/leidos', resumen: 'Dar por vistos los avisos de la campana', roles: todos, entrada: z.strictObject({ ids: z.array(z.uuid()).min(1).max(200) }), salida: z.strictObject({ marcados: z.number() }) },
  ocultarAvisos: { metodo: 'POST', ruta: '/yo/avisos/ocultos', resumen: 'Quitar alertas de mis vistas previas, o devolverlas con `ocultas: false`. No se cierran ni se le quitan a nadie más; ocultarlas las da por vistas', roles: todos, entrada: z.strictObject({ ids: z.array(z.uuid()).min(1).max(200), ocultas: z.boolean() }), salida: z.strictObject({ marcados: z.number() }) },
  registrarAparato: { metodo: 'POST', ruta: '/yo/aparatos', resumen: 'Apuntar este teléfono para avisarle. Vale mientras viva la sesión; la ficha pasa a quien entró el último', roles: todos, entrada: a.EntradaAparato, salida: nada },
  avisosNuevos: { metodo: 'GET', ruta: '/yo/avisos/nuevos', resumen: 'Lo que la app pide al despertar: los avisos sin ver, escritos para quien los pide', roles: todos, salida: a.AvisosNuevos },
  avisosVistos: { metodo: 'POST', ruta: '/yo/avisos/vistos', resumen: 'Dar por vistos avisos del teléfono, por su número: se quitan también de los demás aparatos', roles: todos, entrada: z.strictObject({ numeros: z.array(z.int()).min(1).max(200) }), salida: z.strictObject({ marcados: z.number() }) },
  ajustesAvisos: { metodo: 'GET', ruta: '/yo/avisos/ajustes', resumen: 'Todo lo que he elegido: general, los míos, grupos y sistemas (docs/avisos.md)', roles: todos, salida: a.AjustesAvisos },
  guardarAvisosGeneral: { metodo: 'PUT', ruta: '/yo/avisos/ajustes', resumen: 'Cambiar la regla general, la de los míos, la noche o la pausa. Callar las fallas sin `seguro: true` es un 409 `callas_lo_grave`, aquí y en las demás', roles: todos, entrada: a.EntradaAvisosGeneral, salida: a.AjustesAvisos },
  crearGrupoAvisos: { metodo: 'POST', ruta: '/yo/avisos/grupos', resumen: 'Un grupo mío de sistemas con su regla', roles: todos, entrada: a.EntradaGrupoAvisos, salida: a.AjustesAvisos },
  guardarGrupoAvisos: { metodo: 'PUT', ruta: '/yo/avisos/grupos/:id', resumen: 'Cambiar un grupo mío', roles: todos, params: ID, entrada: a.EntradaGrupoAvisos, salida: a.AjustesAvisos },
  borrarGrupoAvisos: { metodo: 'DELETE', ruta: '/yo/avisos/grupos/:id', resumen: 'Borrar un grupo mío. Sus sistemas vuelven a la regla que les toque', roles: todos, params: ID, salida: a.AjustesAvisos },
  probarAviso: { metodo: 'POST', ruta: '/yo/avisos/prueba', resumen: 'Mandarme un aviso de prueba a mis teléfonos', roles: todos, salida: z.strictObject({ aparatos: z.int() }) },
  avisosDeSistema: { metodo: 'GET', ruta: '/sistemas/:id/avisos', resumen: 'Qué me llega de este sistema y por qué regla', roles: todos, params: ID, salida: a.AvisosDeSistema },
  guardarAvisosDeSistema: { metodo: 'PUT', ruta: '/sistemas/:id/avisos', resumen: 'Mi regla para este sistema (nula: la que le toque) y si es de los míos', roles: todos, params: ID, entrada: z.strictObject({ regla: a.ReglaAvisos.nullable().optional(), mio: z.boolean().optional(), seguro: z.boolean().optional() }), salida: a.AvisosDeSistema },

  sistemas: { metodo: 'GET', ruta: '/sistemas', resumen: 'Sistemas que puedo ver', roles: todos, salida: z.array(a.SistemaResumen) },
  crearSistema: { metodo: 'POST', ruta: '/sistemas', resumen: 'Crear el perfil de un cliente a mano', roles: campo, entrada: a.EntradaSistema, salida: z.strictObject({ sistema: a.Sistema, avisos: z.array(a.AvisoCompatibilidad) }) },
  revisarSistema: { metodo: 'POST', ruta: '/sistemas/revisar', resumen: 'Avisos de compatibilidad sin guardar', roles: campo, entrada: a.EntradaSistema, salida: z.array(a.AvisoCompatibilidad) },
  sistema: { metodo: 'GET', ruta: '/sistemas/:id', resumen: 'Detalle del sistema', roles: todos, params: ID, salida: a.Sistema },
  cambiarEscena: { metodo: 'PUT', ruta: '/sistemas/:id/escena', resumen: 'Elegir el edificio 3D que representa al sistema', roles: todos, params: ID, entrada: z.strictObject({ escena: a.Escena }), salida: a.SistemaResumen },
  fichaSistema: { metodo: 'GET', ruta: '/sistemas/:id/ficha', resumen: 'Todo lo que pinta la ficha de un sistema, de una vez', roles: todos, params: ID, salida: f.FichaSistema },
  historial: { metodo: 'GET', ruta: '/sistemas/:id/historial', resumen: 'Visitas, cambios, hallazgos, avisos, apagones y cortes del Link en una sola línea de tiempo, por páginas', roles: todos, params: ID, consulta: f.ConsultaHistorial, salida: f.PaginaHistorial },
  fotosSistema: { metodo: 'GET', ruta: '/sistemas/:id/fotos', resumen: 'Las fotos de sus visitas, por páginas. El cliente, las de las publicadas', roles: todos, params: ID, consulta: f.ConsultaFotosSistema, salida: f.PaginaFotos },
  inversorSistema: { metodo: 'GET', ruta: '/sistemas/:id/inversores/:inversor', resumen: 'Un inversor: lo que da ahora, su día, sus strings frente a los iguales y sus avisos', roles: todos, params: ID.extend({ inversor: z.uuid() }), consulta: z.strictObject({ fecha: f.ConsultaStrings.shape.fecha }), salida: f.DetalleInversor },
  historiaInversores: { metodo: 'GET', ruta: '/sistemas/:id/historia/inversores', resumen: 'El día de cada inversor y, con `strings=true`, el de cada una de sus entradas, con los tramos de `historia`', roles: todos, params: ID, consulta: f.ConsultaHistoriaInversores, salida: f.HistoriaInversores },
  stringsSistema: { metodo: 'GET', ruta: '/sistemas/:id/strings', resumen: 'Cada entrada del inversor por hora o por día, frente a la mediana de las iguales', roles: todos, params: ID, consulta: f.ConsultaStrings, salida: f.StringsSistema },
  documentos: { metodo: 'GET', ruta: '/sistemas/:id/documentos', resumen: 'Los documentos que esa cuenta puede ver, el último primero. Se bajan en GET /documentos/:id', roles: todos, params: ID, salida: z.array(a.Documento) },
  subirDocumento: { metodo: 'POST', ruta: '/sistemas/:id/documentos', resumen: 'Subir un PDF o una imagen de hasta 15 MB (multipart: archivo, nombre, tipo, ve, clienteId). Repetir el mismo clienteId devuelve el ya guardado', roles: campo, params: ID, salida: a.Documento },
  editarDocumento: { metodo: 'PUT', ruta: '/documentos/:id', resumen: 'Nombre, tipo y quién lo ve. El técnico, solo los que subió él', roles: campo, params: ID, entrada: a.EditarDocumento, salida: a.Documento },
  quitarDocumento: { metodo: 'DELETE', ruta: '/documentos/:id', resumen: 'Quitarlo del todo. El técnico, solo los que subió él', roles: campo, params: ID, salida: nada },
  editarCircuito: { metodo: 'PUT', ruta: '/sistemas/:id/circuito', resumen: 'Anotar calibre, conductores y protección de cada tramo, tal como se instaló', roles: campo, params: ID, entrada: f.EntradaCircuito, salida: z.array(f.TramoAnotado) },
  instalacion: { metodo: 'GET', ruta: '/sistemas/:id/instalacion', resumen: 'Las piezas y los cables, quién anotó cada cosa, el dibujo, las lecturas del medidor y qué falta', roles: todos, params: ID, salida: i.InstalacionSistema },
  guardarInstalacion: { metodo: 'PUT', ruta: '/sistemas/:id/instalacion', resumen: 'La instalación entera. 409 si cambió desde la `version` que se manda', roles: campo, params: ID, entrada: i.EntradaInstalacion, salida: i.InstalacionSistema },
  cambiarInstalacion: { metodo: 'POST', ruta: '/sistemas/:id/instalacion/cambios', resumen: 'Anotar, añadir o quitar piezas, cables, equipos y strings, de uno en uno. Se pueden mandar tarde, repetidos y en cualquier orden', roles: campo, params: ID, entrada: i.EntradaCambios, salida: i.RespuestaCambios },
  cambiosInstalacion: { metodo: 'GET', ruta: '/sistemas/:id/instalacion/cambios', resumen: 'Quién cambió qué y qué decía antes, el último primero', roles: campo, params: ID, salida: z.array(i.CambioAnotado) },
  guardarDibujo: { metodo: 'PUT', ruta: '/sistemas/:id/instalacion/dibujo', resumen: 'Dónde va cada pieza. Lo que mueve el cliente es solo suyo', roles: todos, params: ID, entrada: i.EntradaDibujo, salida: i.Dibujo },
  subirFotoPieza: { metodo: 'POST', ruta: '/sistemas/:id/instalacion/fotos', resumen: 'Foto de una pieza, sin visita (multipart: pieza, que, rotulo, tomada, lecturaId, clienteId y al final archivo). Repetir el mismo clienteId devuelve la ya guardada. Se quita en DELETE /fotos/:id', roles: campo, params: ID, salida: i.FotoPieza },
  anotarLectura: { metodo: 'POST', ruta: '/sistemas/:id/instalacion/lecturas', resumen: 'Lo que marca el medidor de la calle. Repetir el mismo id no la apunta dos veces', roles: campo, params: ID, entrada: i.EntradaLecturaMedidor, salida: i.Medidor },
  crearAcceso: { metodo: 'POST', ruta: '/sistemas/:id/acceso', resumen: 'Enlace de un solo uso (72 h) para que el cliente ponga su clave. Anula el anterior', roles: campo, params: ID, salida: a.Acceso },
  editarSistema: { metodo: 'PUT', ruta: '/sistemas/:id', resumen: 'Corregir nombre, dirección, sector, escena o datos del cliente. Los strings, en `/instalacion/cambios`', roles: campo, params: ID, entrada: a.EditarSistema, salida: z.strictObject({ sistema: a.Sistema, avisos: z.array(a.AvisoCompatibilidad) }) },
  editarContrato: { metodo: 'PUT', ruta: '/sistemas/:id/contrato', resumen: 'Poner, renovar o quitar el contrato de mantenimiento', roles: admin, params: ID, entrada: a.EditarContrato, salida: a.Sistema },
  editarEquipo: { metodo: 'PUT', ruta: '/equipos/:id', resumen: 'Garantías, serie, fecha de instalación y notas de un equipo', roles: campo, params: ID, entrada: a.EditarEquipo, salida: a.Sistema },
  tecnicos: { metodo: 'GET', ruta: '/tecnicos', resumen: 'Técnicos a quienes asignar', roles: admin, salida: z.array(a.Tecnico) },
  editarTecnico: { metodo: 'PUT', ruta: '/tecnicos/:tecnico', resumen: 'Teléfono y provincias que cubre un técnico', roles: admin, entrada: a.EditarTecnico, salida: a.Tecnico },
  asignarTecnico: { metodo: 'PUT', ruta: '/sistemas/:id/tecnico', resumen: 'Quién atiende el sistema. Sus visitas sin empezar pasan con él', roles: admin, params: ID, entrada: z.strictObject({ tecnicoId: z.uuid().nullable() }), salida: a.Sistema },
  cuentas: { metodo: 'GET', ruta: '/cuentas', resumen: 'Las cuentas de técnicos y de oficina, con acceso y sin él', roles: admin, salida: z.array(a.CuentaEquipo) },
  crearCuenta: { metodo: 'POST', ruta: '/cuentas', resumen: 'Dar de alta a un técnico, a alguien de oficina o a un administrador. Nace sin clave: se le manda un enlace. Solo un administrador', roles: admin, entrada: a.NuevaCuenta, salida: a.CuentaEquipo },
  editarCuenta: { metodo: 'PUT', ruta: '/cuentas/:cuenta', resumen: 'Corregir sus datos o su papel. Otro correo anula su enlace; otro rol cierra sus sesiones y, si deja de ser técnico, suelta sus visitas. Solo un administrador', roles: admin, entrada: a.EditarCuenta, salida: a.CambioDeCuenta },
  accesoCuenta: { metodo: 'POST', ruta: '/cuentas/:cuenta/acceso', resumen: 'Enlace de un solo uso (72 h) para que ponga su clave. Anula el anterior. Solo un administrador', roles: admin, salida: a.Acceso },
  pendienteDeCuenta: { metodo: 'GET', ruta: '/cuentas/:cuenta/pendiente', resumen: 'Lo suyo que cambiaría al quitarle el acceso. Solo un administrador', roles: admin, salida: a.PendienteDeCuenta },
  activarCuenta: { metodo: 'PUT', ruta: '/cuentas/:cuenta/activo', resumen: 'Quitarle o devolverle el acceso. No borra a nadie. Al quitarlo se cierran sus sesiones y sus visitas sin empezar pasan a «por agendar». Solo un administrador', roles: admin, entrada: z.strictObject({ activo: z.boolean() }), salida: a.CambioDeCuenta },

  contarProblema: { metodo: 'POST', ruta: '/problemas', resumen: 'Contar que algo va mal en la app (multipart: datos, un JSON como NuevoProblema, y archivo si hay foto). Repetir el mismo clienteId no lo apunta dos veces. 429 al pasar de 20 por persona en una hora', roles: campo, salida: z.strictObject({ id: z.uuid() }) },
  problemas: { metodo: 'GET', ruta: '/problemas', resumen: 'Lo que ha contado la gente de Electsun, de lo último a lo más viejo, y cuántos quedan. La foto se baja en GET /problemas/:id/foto', roles: admin, consulta: a.ConsultaProblemas, salida: a.PaginaProblemas },
  marcarProblema: { metodo: 'PUT', ruta: '/problemas/:problema', resumen: 'Marcarlo como arreglado, o deshacerlo', roles: admin, entrada: z.strictObject({ arreglado: z.boolean() }), salida: a.ProblemaContado },
  marcarAveria: { metodo: 'PUT', ruta: '/sistemas/:id/averia', resumen: 'Marcar o quitar «averiado», con motivo', roles: campo, params: ID, entrada: z.strictObject({ averiado: z.boolean(), motivo: z.string().max(500).default('') }), salida: a.SistemaResumen },
  ahora: { metodo: 'GET', ruta: '/sistemas/:id/ahora', resumen: 'Última lectura. El vivo llega por SSE en /sistemas/:id/vivo', roles: todos, params: ID, salida: a.Lectura.nullable() },
  historia: { metodo: 'GET', ruta: '/sistemas/:id/historia', resumen: 'Serie y totales de un periodo', roles: todos, params: ID, consulta: z.strictObject({ periodo: a.Periodo, fecha: z.iso.date().optional(), corridos, formato: l.Formato }), salida: a.Historia },
  salud: { metodo: 'GET', ruta: '/sistemas/:id/salud', resumen: 'Salud del sistema, explicada', roles: todos, params: ID, consulta: conCsv, salida: a.Salud },
  alertas: { metodo: 'GET', ruta: '/sistemas/:id/alertas', resumen: 'Alertas activas y pasadas', roles: todos, params: ID, consulta: z.strictObject({ activas: z.stringbool().optional() }), salida: z.array(a.Alerta) },
  fichaAlerta: { metodo: 'GET', ruta: '/sistemas/:id/alertas/:alerta', resumen: 'Una alerta con lo que significa, la curva que la prueba y las otras veces', roles: todos, params: ID.extend({ alerta: z.uuid() }), salida: e.FichaAlerta },
  eventos: { metodo: 'GET', ruta: '/sistemas/:id/eventos', resumen: 'Todo lo que le pasó entre dos momentos, hasta 400 días, por carriles', roles: todos, params: ID, consulta: e.ConsultaEventos, salida: e.EventosSistema },
  diasEventos: { metodo: 'GET', ruta: '/sistemas/:id/eventos/dias', resumen: 'Cuántas cosas pasaron cada día, por carriles, desde la primera', roles: todos, params: ID, consulta: e.ConsultaDiasEventos, salida: e.DiasEventos },

  visitas: { metodo: 'GET', ruta: '/sistemas/:id/visitas', resumen: 'Historial de mantenimiento. El cliente ve las cerradas y, sin su contenido, las que están por hacer o en marcha', roles: todos, params: ID, salida: z.array(a.VisitaResumen) },
  crearVisita: { metodo: 'POST', ruta: '/sistemas/:id/visitas', resumen: 'Programar una visita, también desde una alerta, solicitud o hallazgo', roles: campo, params: ID, entrada: a.EntradaVisita, salida: a.VisitaResumen },
  huecos: { metodo: 'GET', ruta: '/sistemas/:id/huecos', resumen: 'Dónde cabe una visita a esta casa y a qué hora se llegaría, con la cuenta de la agenda. Al técnico, solo los suyos. No guarda nada', roles: campo, params: ID, consulta: g.ConsultaHuecos, salida: z.array(g.HuecoLibre) },
  ubicarEnlace: { metodo: 'POST', ruta: '/ubicacion/enlace', resumen: 'La ubicación que hay detrás de un enlace de Google Maps. El enlace no se guarda', roles: campo, entrada: a.EntradaEnlaceMapa, salida: a.Coordenadas },
  visita: { metodo: 'GET', ruta: '/visitas/:id', resumen: 'Visita o informe completo', roles: todos, params: ID, salida: a.Visita },
  pendientes: { metodo: 'GET', ruta: '/visitas/pendientes', resumen: 'Mis visitas por hacer', roles: campo, salida: z.array(a.VisitaResumen) },
  moverVisita: { metodo: 'PUT', ruta: '/visitas/:id', resumen: 'Cambiar fecha o técnico de una visita sin trabajo hecho', roles: campo, params: ID, entrada: a.EntradaMoverVisita, salida: a.VisitaResumen },
  cancelarVisita: { metodo: 'POST', ruta: '/visitas/:id/cancelar', resumen: 'Cancelar con motivo', roles: campo, params: ID, entrada: a.EntradaCancelar, salida: a.VisitaResumen },
  empezarVisita: { metodo: 'POST', ruta: '/visitas/:id/empezar', resumen: 'Empezar o retomar. Si `cuando` es de hace rato, la lectura es la de esa hora', roles: campo, params: ID, entrada: a.EntradaEmpezar.optional(), salida: a.Visita },
  prepararVisita: { metodo: 'PUT', ruta: '/visitas/:id/preparacion', resumen: 'Duración prevista y qué llevar: se mezcla, para poder mandarlo al volver la señal', roles: campo, params: ID, entrada: a.EntradaPreparacion, salida: a.Visita },
  releerVisita: { metodo: 'POST', ruta: '/visitas/:id/lectura', resumen: 'Volver a leer el inversor: no pisa lo anotado a mano ni borra la lectura anterior', roles: campo, params: ID, salida: a.Visita },
  responder: { metodo: 'PUT', ruta: '/visitas/:id/respuestas', resumen: 'Guardar borrador (se mezcla con lo anterior)', roles: campo, params: ID, entrada: a.EntradaRespuestas, salida: a.Visita },
  campoVisita: { metodo: 'GET', ruta: '/visitas/:id/campo', resumen: 'Lo anotado fuera de la hoja: corte, notas, trazos, piezas, propuestas, firma y paso. El cliente, solo de una publicada y sin las notas ni el corte', roles: todos, params: ID, salida: k.CampoVisita },
  guardarCampo: { metodo: 'PUT', ruta: '/visitas/:id/campo', resumen: 'Guardar solo lo que cambia: se mezcla por clave y gana lo más nuevo. Repetirlo no cambia nada. Solo quien va a la visita o la oficina', roles: campo, params: ID, entrada: k.EntradaCampoVisita, salida: k.GuardadoCampo },
  subirFoto: { metodo: 'POST', ruta: '/visitas/:id/fotos', resumen: 'Subir foto (multipart: archivo, tipo, rotulo, campo, clienteId, tomada). Repetir el mismo clienteId devuelve la foto ya guardada. Se borra la ubicación', roles: campo, params: ID, salida: a.Foto },
  borrarFoto: { metodo: 'DELETE', ruta: '/fotos/:id', resumen: 'Quitar una foto de una visita en curso, o de una pieza', roles: campo, params: ID, salida: nada },
  anotarHallazgo: { metodo: 'POST', ruta: '/visitas/:id/hallazgos', resumen: 'Avería, mejora o expansión', roles: campo, params: ID, entrada: a.EntradaHallazgo, salida: a.Hallazgo },
  enviarVisita: { metodo: 'POST', ruta: '/visitas/:id/enviar', resumen: 'Enviar para validar, con lo que quedó resuelto. 422 con lo que falta', roles: campo, params: ID, entrada: g.EntradaEnviar.optional(), salida: a.Visita },
  agregarCambio: { metodo: 'POST', ruta: '/visitas/:id/cambios', resumen: 'Anotar un equipo agregado, reemplazado o retirado. Se aplica al cerrar', roles: campo, params: ID, entrada: a.EntradaCambio, salida: a.Visita },
  quitarCambio: { metodo: 'DELETE', ruta: '/cambios/:id', resumen: 'Quitar un cambio de equipo, sin tocar los demás', roles: campo, params: ID, salida: a.Visita },
  guardarCambios: { metodo: 'PUT', ruta: '/visitas/:id/cambios', resumen: 'La lista entera de cambios de equipos. Pisa la de otro: mejor anotar y quitar de uno en uno', roles: campo, params: ID, entrada: z.array(a.EntradaCambioEquipo), salida: a.Visita },
  cerrarVisita: { metodo: 'POST', ruta: '/visitas/:id/cerrar', resumen: 'Validar y publicar al cliente', roles: admin, params: ID, entrada: z.strictObject({ resumen: z.string().min(1), salud: z.number().min(0).max(100).nullable(), motivo: z.string().nullable(),
    /** Los motivos que quedaron resueltos, si no son los que dijo el técnico: los demás vuelven a estar por agendar. */
    resueltos: z.array(z.string()).max(50).optional() }), salida: a.Visita },

  cotizaciones: { metodo: 'GET', ruta: '/sistemas/:id/cotizaciones', resumen: 'Cotizaciones de reparación', roles: precios, params: ID, salida: z.array(a.Cotizacion) },
  apuntarCuota: { metodo: 'POST', ruta: '/sistemas/:id/cuotas', resumen: 'Apuntar a mano el cobro de un período del plan. Repetirlo devuelve el mismo', roles: admin, params: ID, entrada: a.ApuntarCuota, salida: a.Factura },
  pararCuota: { metodo: 'POST', ruta: '/sistemas/:id/cuota/parar', resumen: 'El cliente para los cobros automáticos de su plan, desde el período siguiente. Ni el contrato ni las visitas cambian', roles: ['cliente'], params: ID, salida: a.Sistema },
  facturas: { metodo: 'GET', ruta: '/sistemas/:id/facturas', resumen: 'Facturas de mantenimiento', roles: precios, params: ID, salida: z.array(a.Factura) },
  deshacerPago: { metodo: 'DELETE', ruta: '/facturas/:id/pago', resumen: 'Deshacer un cobro marcado por error, hasta 24 h después', roles: admin, params: ID, consulta: loVisto, salida: a.Factura },
  anularFactura: { metodo: 'POST', ruta: '/facturas/:id/anular', resumen: 'Quitar un cobro pendiente, diciendo por qué', roles: admin, params: ID, entrada: a.EntradaCancelar, salida: a.Factura },
  anotarComprobante: { metodo: 'PUT', ruta: '/facturas/:id/comprobante', resumen: 'Anotar el número de comprobante fiscal. La app no lo emite', roles: admin, params: ID, entrada: a.EntradaComprobante, salida: a.Factura },
  pagarFactura: { metodo: 'POST', ruta: '/facturas/:id/pago', resumen: 'Marcar una factura como pagada', roles: admin, params: ID, entrada: a.EntradaPago, salida: a.Factura },
  editarHallazgo: { metodo: 'PUT', ruta: '/hallazgos/:id', resumen: 'Corregirlo antes de enviar la visita, decir de qué equipo es, o descartarlo con motivo', roles: campo, params: ID, entrada: a.EditarHallazgo, salida: a.Hallazgo },
  quitarHallazgo: { metodo: 'DELETE', ruta: '/hallazgos/:id', resumen: 'Quitar uno anotado por error, antes de enviar la visita. Repetirlo no falla', roles: campo, params: ID, salida: nada },
  coberturaHallazgo: { metodo: 'GET', ruta: '/hallazgos/:id/cobertura', resumen: 'Si contrato o garantía cubren el hallazgo', roles: campo, params: ID, salida: a.Cobertura },
  cotizarHallazgo: { metodo: 'POST', ruta: '/hallazgos/:id/cotizacion', resumen: 'Cotizar un hallazgo', roles: admin, params: ID, entrada: a.EntradaCotizacion, salida: a.Cotizacion },
  responderCotizacion: { metodo: 'POST', ruta: '/cotizaciones/:id/respuesta', resumen: 'Aceptar o rechazar', roles: ['cliente'], params: ID, entrada: z.strictObject({ acepta: z.boolean() }), salida: a.Cotizacion },

  crearCliente: { metodo: 'POST', ruta: '/clientes', resumen: 'Anotar un cliente que todavía no tiene sistema', roles: admin, entrada: c.EntradaCliente, salida: c.FichaCliente },
  fichaCliente: { metodo: 'GET', ruta: '/clientes/:id', resumen: 'Todo lo de un cliente, de una vez. El técnico, de los que atiende y sin importes', roles: campo, params: ID, salida: c.FichaCliente },
  editarCliente: { metodo: 'PUT', ruta: '/clientes/:id', resumen: 'Nombre, desde cuándo es cliente y sus contactos', roles: admin, params: ID, entrada: c.EditarCliente, salida: c.FichaCliente },
  invitarCliente: { metodo: 'POST', ruta: '/clientes/:id/acceso', resumen: 'Enlace de un solo uso (72 h) para que ponga su clave, tenga o no sistema. Anula el anterior', roles: admin, params: ID, salida: a.Acceso },
  cotizarCliente: { metodo: 'POST', ruta: '/clientes/:id/cotizaciones', resumen: 'Cotizar sin hallazgo, también a quien todavía no tiene sistema', roles: admin, params: ID, entrada: c.EntradaCotizacionCliente, salida: c.CotizacionCliente },
  anotarRespuesta: { metodo: 'POST', ruta: '/cotizaciones/:id/dicho', resumen: 'Anotar lo que contestó el cliente: la oficina, en cualquiera; el cliente, solo en la de cuando aún no tenía sistema. Con sistema, aceptar deja su cobro', roles: precios, params: ID, entrada: z.strictObject({ acepta: z.boolean(), via: a.Anotada.shape.via.unwrap().optional() }), salida: c.CotizacionCliente },
  deshacerRespuesta: { metodo: 'DELETE', ruta: '/cotizaciones/:id/dicho', resumen: 'Deshacer, hasta 24 h después, la respuesta que anotó la oficina: si su cobro no está pagado ni hay visita por ella. La del cliente desde su app no se deshace', roles: admin, params: ID, salida: c.CotizacionCliente },
  enviarCotizacion: { metodo: 'POST', ruta: '/cotizaciones/:id/enviar', resumen: 'Enviar un borrador, o reenviar una vencida con otro plazo', roles: admin, params: ID, entrada: z.strictObject({ vence: z.iso.date() }), salida: c.CotizacionCliente },
  editarCotizacion: { metodo: 'PUT', ruta: '/cotizaciones/:id', resumen: 'Corregir un borrador. Una enviada no se corrige: 409', roles: admin, params: ID, entrada: c.EditarCotizacion, salida: c.CotizacionCliente },
  borrarCotizacion: { metodo: 'DELETE', ruta: '/cotizaciones/:id', resumen: 'Borrar un borrador. Una enviada no se borra: 409', roles: admin, params: ID, salida: nada },
  deshacerEnvio: { metodo: 'DELETE', ruta: '/cotizaciones/:id/enviar', resumen: 'Retirar una recién enviada, hasta 24 h después y si el cliente no la ha abierto. Vuelve a como estaba', roles: admin, params: ID, salida: c.CotizacionCliente },
  cotizacionVista: { metodo: 'POST', ruta: '/cotizaciones/:id/vista', resumen: 'El cliente acaba de abrir esta cotización. Repetirlo no cambia la primera vez', roles: ['cliente'], params: ID, salida: nada },
  asignarCotizacion: { metodo: 'PUT', ruta: '/cotizaciones/:id/sistema', resumen: 'Ya tiene sistema: la cotización pasa a él y, si estaba aceptada, nace su cobro', roles: admin, params: ID, entrada: z.strictObject({ sistemaId: z.uuid() }), salida: c.CotizacionCliente },

  solicitar: { metodo: 'POST', ruta: '/sistemas/:id/solicitudes', resumen: 'Pedir un servicio y abrir WhatsApp', roles: todos, params: ID, entrada: a.EntradaSolicitud, salida: a.SolicitudCreada },
  solicitudes: { metodo: 'GET', ruta: '/sistemas/:id/solicitudes', resumen: 'Mis solicitudes', roles: todos, params: ID, salida: z.array(a.Solicitud) },

  atenderSolicitud: { metodo: 'POST', ruta: '/solicitudes/:id/atender', resumen: 'Darla por atendida sin visita', roles: campo, params: ID, entrada: a.EntradaAtender, salida: a.Solicitud },
  deshacerAtender: { metodo: 'DELETE', ruta: '/solicitudes/:id/atender', resumen: 'Volver a abrir una solicitud atendida por error, hasta 24 h después', roles: campo, params: ID, consulta: loVisto, salida: a.Solicitud },

  catalogo: { metodo: 'GET', ruta: '/catalogo', resumen: 'Catálogo de equipos, sin precios', roles: campo, consulta: z.strictObject({ tipo: z.enum(['panel', 'inverter', 'battery']).optional(), q: z.string().optional() }), salida: z.array(z.looseObject({ id: z.string(), type: z.string(), brand: z.string(), displayName: z.string() })) },

  linksCercanos: { metodo: 'GET', ruta: '/links/cercanos', resumen: 'Links por vincular a la vista del servidor', roles: todos, salida: z.array(a.LinkCercano) },
  vincular: { metodo: 'POST', ruta: '/sistemas/:id/vinculo', resumen: 'Vincular un Link', roles: todos, params: ID, entrada: a.EntradaVinculo, salida: a.Monitoreo },
  decirCanales: { metodo: 'PUT', ruta: '/sistemas/:id/vinculo/canales', resumen: 'Decir qué inversor es cada dirección de un Link ya vinculado, sin volver a vincularlo. Sustituye lo dicho antes', roles: campo, params: ID, consulta: deUnLink, entrada: a.EntradaCanales, salida: a.Monitoreo },
  desvincular: { metodo: 'DELETE', ruta: '/sistemas/:id/vinculo', resumen: 'Quitar el Link', roles: campo, params: ID, consulta: deUnLink, salida: nada },
  escanear: { metodo: 'POST', ruta: '/sistemas/:id/escaneos', resumen: 'Escaneo profundo, solo lectura', roles: campo, params: ID, consulta: deUnInversor, salida: a.Escaneo },
  escaneos: { metodo: 'GET', ruta: '/sistemas/:id/escaneos', resumen: 'Escaneos del sistema, el último primero', roles: campo, params: ID, salida: z.array(a.Escaneo) },
  escaneo: { metodo: 'GET', ruta: '/escaneos/:id', resumen: 'Resultado del escaneo', roles: campo, params: ID, salida: a.Escaneo },

  aplicarEscaneo: { metodo: 'POST', ruta: '/escaneos/:id/aplicar', resumen: 'Confirmar datos detectados para el perfil', roles: campo, params: ID, entrada: z.strictObject({ campos: z.array(z.string()).min(1) }), salida: a.Sistema },
  clima: { metodo: 'GET', ruta: '/sistemas/:id/clima', resumen: 'Clima del sector: ahora, 48 horas y 7 días', roles: todos, params: ID, consulta: conTramo, salida: n.Clima },
  pronostico: { metodo: 'GET', ruta: '/sistemas/:id/pronostico', resumen: 'Generación esperada hoy, mañana y la semana', roles: todos, params: ID, consulta: conTramo, salida: n.Pronostico },
  rendimiento: { metodo: 'GET', ruta: '/sistemas/:id/rendimiento', resumen: 'Cuánto rinde: kWh por kWp, frente a lo esperado, pico y récord', roles: todos, params: ID, consulta: periodoDe('mes'), salida: n.Rendimiento },
  ahorro: { metodo: 'GET', ruta: '/sistemas/:id/ahorro', resumen: 'Independencia, ahorro y CO₂, frente al periodo anterior. Al técnico, sin importes', roles: todos, params: ID, consulta: periodoDe('mes'), salida: n.Ahorro },
  bateria: { metodo: 'GET', ruta: '/sistemas/:id/bateria', resumen: 'La batería: ahora y en el periodo', roles: todos, params: ID, consulta: periodoDe('dia'), salida: n.Bateria },
  calle: { metodo: 'GET', ruta: '/sistemas/:id/calle', resumen: 'La red eléctrica: apagones, tensión y frecuencia', roles: todos, params: ID, consulta: periodoDe('mes'), salida: n.Calle },
  calor: { metodo: 'GET', ruta: '/sistemas/:id/calor', resumen: 'Mapa de calor: energía por día y hora (30 días si no se dice; 92 como mucho)', roles: todos, params: ID, consulta: z.strictObject({ dato: n.DatoCalor.default('pv'), desde: z.iso.date().optional(), hasta: z.iso.date().optional(), formato: l.Formato }), salida: n.Calor },
  relojCasa: { metodo: 'GET', ruta: '/sistemas/:id/reloj', resumen: 'Lo que gasta la casa a cada hora, de media, y de dónde sale. Días enteros, hasta ayer', roles: todos, params: ID, consulta: z.strictObject({ dias: z.coerce.number().int().min(1).max(31).default(14) }), salida: n.RelojCasa },
  series: { metodo: 'GET', ruta: '/sistemas/:id/series', resumen: 'Cualquier parámetro en el tiempo. `claves` separadas por comas (8 como mucho); las últimas 24 h si no se dice', roles: todos, params: ID, consulta: z.strictObject({ claves: z.string().max(400).optional(), desde: instante.optional(), hasta: instante.optional(), intervalo: z.literal('dia').optional(), inversor: z.uuid().optional(), formato: l.Formato }), salida: n.Series },
  detalleSeries: { metodo: 'GET', ruta: '/sistemas/:id/series/detalle', resumen: 'Un rato del día de cerca (48 h como mucho), con las lecturas tal como llegaron mientras se guarden. `puntos`: el tope por curva', roles: todos, params: ID, consulta: z.strictObject({ claves: z.string().min(1).max(400), desde: instante, hasta: instante.optional(), puntos: z.coerce.number().int().min(20).max(2000).default(400), inversor: z.uuid().optional() }), salida: n.DetalleSeries },
  equipo: { metodo: 'GET', ruta: '/equipos/:id', resumen: 'Un equipo: lecturas con su límite de ficha, imagen e historial', roles: todos, params: ID, salida: n.EquipoDetalle },
  energiaTotal: { metodo: 'GET', ruta: '/sistemas/:id/total', resumen: 'La energía desde la primera lectura, por meses o por años, y lo que evitó', roles: todos, params: ID, salida: n.EnergiaTotal },
  hitosEmpresa: { metodo: 'GET', ruta: '/flota/hitos', resumen: 'Lo producido por todos los sistemas y lo que evitó', roles: admin, salida: n.HitosEmpresa },
  rendimientoFlota: { metodo: 'GET', ruta: '/flota/rendimiento', resumen: 'Cada sistema, día a día, frente a lo esperado, y por qué falta el día que falta', roles: todos, consulta: z.strictObject({ dias: z.coerce.number().int().min(1).max(31).default(15) }), salida: n.RendimientoFlota },
  flota: { metodo: 'GET', ruta: '/flota', resumen: 'El inicio: los sistemas de cada cuenta de un vistazo. El cliente, los suyos; el técnico, sin importes', roles: todos, salida: n.Flota },

  editarDinero: { metodo: 'PUT', ruta: '/sistemas/:id/dinero', resumen: 'Tarifa de la luz y lo que costó el sistema: lo pone el cliente o la oficina', roles: precios, params: ID, entrada: a.EntradaDinero, salida: n.Dinero },
  listaSistemas: { metodo: 'GET', ruta: '/listas/sistemas', resumen: 'Tabla de sistemas: filtrar, ordenar, paginar; `formato=csv`', roles: todos, consulta: l.ConsultaSistemas, salida: l.PaginaSistemas },
  listaClientes: { metodo: 'GET', ruta: '/listas/clientes', resumen: 'Tabla de clientes de lo que se atiende', roles: campo, consulta: l.ConsultaClientes, salida: l.PaginaClientes },
  listaVisitas: { metodo: 'GET', ruta: '/listas/visitas', resumen: 'Tabla de visitas. El cliente, como en su historial', roles: todos, consulta: l.ConsultaVisitas, salida: l.PaginaVisitas },
  listaAlertas: { metodo: 'GET', ruta: '/listas/alertas', resumen: 'Tabla de alertas, abiertas y pasadas', roles: todos, consulta: l.ConsultaAlertas, salida: l.PaginaAlertas },
  listaEquipos: { metodo: 'GET', ruta: '/listas/equipos', resumen: 'Tabla de equipos instalados', roles: todos, consulta: l.ConsultaEquipos, salida: l.PaginaEquipos },
  listaCotizaciones: { metodo: 'GET', ruta: '/listas/cotizaciones', resumen: 'Tabla de cotizaciones, con lo que suman', roles: precios, consulta: l.ConsultaCotizaciones, salida: l.PaginaCotizaciones },
  listaCotizacionesTodas: { metodo: 'GET', ruta: '/listas/cotizaciones/todas', resumen: 'Como la anterior, con las de quien todavía no tiene sistema', roles: precios, consulta: l.ConsultaCotizaciones, salida: c.PaginaCotizacionesTodas },
  listaFacturas: { metodo: 'GET', ruta: '/listas/facturas', resumen: 'Tabla de facturas, con lo que suman', roles: precios, consulta: l.ConsultaFacturas, salida: l.PaginaFacturas },
  listaSolicitudes: { metodo: 'GET', ruta: '/listas/solicitudes', resumen: 'Todas las solicitudes, abiertas y atendidas', roles: admin, consulta: l.ConsultaSolicitudes, salida: l.PaginaSolicitudes },
  cobros: { metodo: 'GET', ruta: '/dinero', resumen: 'Por cobrar y cobrado por mes, una lista por moneda', roles: admin, salida: l.Cobros },
  monitoreo: { metodo: 'GET', ruta: '/sistemas/:id/monitoreo', resumen: 'El monitoreo como un equipo: conexión, disponibilidad y, en campo, diagnóstico', roles: todos, params: ID, consulta: deUnLink, salida: n.FichaMonitoreo },
  ritmoMonitoreo: { metodo: 'POST', ruta: '/sistemas/:id/monitoreo/ritmo', resumen: 'Cada cuánto lee el Link. No toca el inversor', roles: campo, params: ID, consulta: deUnLink, entrada: n.EntradaRitmo, salida: n.AjusteMonitoreo },
  identificarMonitoreo: { metodo: 'POST', ruta: '/sistemas/:id/monitoreo/identificar', resumen: 'El Link vuelve a reconocer el inversor. Solo lee', roles: campo, params: ID, consulta: deUnLink, salida: n.AjusteMonitoreo },
  funciones: { metodo: 'GET', ruta: '/funciones', resumen: 'Las funciones en prueba que están apagadas', roles: todos, salida: Funciones },
  ajustesFunciones: { metodo: 'GET', ruta: '/funciones/ajustes', resumen: 'Cada función, quién la cambió y qué lleva dentro. Solo quien da accesos', roles: admin, salida: AjustesFunciones },
  cambiarFunciones: { metodo: 'PUT', ruta: '/funciones', resumen: 'Encender o apagar funciones, para todos. Solo quien da accesos', roles: admin, entrada: CambioFunciones, salida: AjustesFunciones },
  apuntarCobro: { metodo: 'POST', ruta: '/cotizaciones/:id/cobro', resumen: 'Apuntar el cobro de una cotización aceptada que se quedó sin él. Repetirlo devuelve el mismo', roles: admin, params: ID, salida: a.Factura },
  buscar: { metodo: 'GET', ruta: '/buscar', resumen: 'Buscador global: sistemas, clientes, equipos y visitas que esa cuenta ve', roles: todos, consulta: l.ConsultaBusqueda, salida: l.Busqueda },

  semana: { metodo: 'GET', ruta: '/agenda', resumen: 'La agenda del equipo: siete días, lo que está por agendar y lo que pide una decisión', roles: admin, consulta: g.ConsultaSemana, salida: g.SemanaDeAgenda },
  propuestas: { metodo: 'POST', ruta: '/agenda/propuestas', resumen: 'Hasta tres sitios donde cabe una casa, con su razón. No guarda nada', roles: admin, entrada: g.EntradaPropuestas, salida: z.array(g.Opcion) },
  remedios: { metodo: 'POST', ruta: '/agenda/remedios', resumen: 'Qué se puede hacer cuando el día se tuerce. No guarda nada', roles: admin, entrada: g.Problema, salida: z.array(g.Opcion) },
  ponerVisita: { metodo: 'POST', ruta: '/agenda/poner', resumen: 'Arrastrar: dónde caería y qué trae. No guarda nada', roles: admin, entrada: g.EntradaPoner, salida: g.Puesta },
  descartarMotivos: { metodo: 'POST', ruta: '/agenda/descartar', resumen: 'Ya no hace falta ir por esto: qué trae. No guarda nada', roles: admin, entrada: g.EntradaDescartar, salida: g.Opcion },
  decidir: { metodo: 'POST', ruta: '/agenda/decisiones', resumen: 'Aceptar una opción o deshacerla. 409 si alguien lo tocó antes, ya empezó o ese día ya no puede ser', roles: admin, entrada: g.Decision, salida: g.Decidida },
  detallarVisita: { metodo: 'PUT', ruta: '/agenda/visitas/:visita', resumen: 'Lo que se le dijo al cliente, si confirmó, cuánto tardará y quién más va', roles: admin, entrada: g.EntradaDetalleVisita, salida: g.Decidida },
  ajustarTecnico: { metodo: 'PUT', ruta: '/agenda/tecnicos/:tecnico', resumen: 'De dónde sale un técnico y qué horas trabaja', roles: admin, entrada: g.EntradaTecnicoAgenda, salida: g.TecnicoDeAgenda },
  textoTecnico: { metodo: 'GET', ruta: '/agenda/textos/tecnico', resumen: 'El día de un técnico, redactado para WhatsApp', roles: admin, consulta: g.ConsultaTextoTecnico, salida: g.TextoWhatsapp },
  textoCliente: { metodo: 'GET', ruta: '/agenda/textos/cliente', resumen: 'Lo que se le dice al cliente de su visita, redactado para WhatsApp', roles: admin, consulta: g.ConsultaTextoCliente, salida: g.TextoWhatsapp },
  miAgenda: { metodo: 'GET', ruta: '/agenda/mia', resumen: 'Mi día y los siguientes, con lo que hace falta para rehacerlos sin señal', roles: ['tecnico'], salida: g.MiAgenda },
  marcar: { metodo: 'POST', ruta: '/agenda/hechos', resumen: 'Salgo, llegué, no había nadie o terminé. Repetido o atrasado, se acepta igual', roles: campo, entrada: g.EntradaHecho, salida: nada },
  desmarcar: { metodo: 'DELETE', ruta: '/agenda/hechos/:hecho', resumen: 'Quitar un toque equivocado', roles: campo, salida: nada },
  soltarVisita: { metodo: 'POST', ruta: '/visitas/:id/soltar', resumen: 'No llego a esta: vuelve a estar por agendar, con su motivo. Solo quien la lleva, y sin haber empezado', roles: ['tecnico'], params: ID, entrada: g.EntradaSoltar, salida: nada },
  noPuedo: { metodo: 'POST', ruta: '/agenda/no-puedo', resumen: 'Hoy no puedo seguir, o no podré esos días: lo mío vuelve a estar por agendar', roles: ['tecnico'], entrada: g.EntradaNoPuedo, salida: nada },
  proximaVisita: { metodo: 'GET', ruta: '/sistemas/:id/visita', resumen: 'Mi próxima visita: día, quién va y, cuando sale hacia acá, a qué hora llega', roles: ['cliente'], params: ID, salida: g.ProximaDelCliente },
  confirmarVisita: { metodo: 'POST', ruta: '/visitas/:id/confirmar', resumen: 'Me viene bien ese día. 409 si ya no es el que veía', roles: ['cliente'], params: ID, entrada: g.DiaDicho, salida: g.ProximaDelCliente },
  otrosDias: { metodo: 'GET', ruta: '/visitas/:id/otros-dias', resumen: 'Los días que de verdad caben, por la mañana o por la tarde', roles: ['cliente'], params: ID, salida: z.array(g.DiaDicho) },
  pedirOtroDia: { metodo: 'POST', ruta: '/visitas/:id/otro-dia', resumen: 'Pasarla a uno de esos días. Queda confirmada', roles: ['cliente'], params: ID, entrada: g.EntradaOtroDia, salida: g.ProximaDelCliente },

  emulador: { metodo: 'GET', ruta: '/sistemas/:id/emulador', resumen: 'Estado de la planta emulada. 404 si no es emulada', roles: campo, params: ID, salida: a.EstadoEmulador },
  ajustarEmulador: { metodo: 'POST', ruta: '/sistemas/:id/emulador', resumen: 'Provocar apagón, nubes o fallas en la planta emulada', roles: campo, params: ID, entrada: a.EntradaEmulador, salida: a.EstadoEmulador },
} as const satisfies Record<string, Ruta>

/** El nombre de cada ruta. Las que `apps/web` no usa, con su motivo, están en `apps/web/pruebas/rutas.test.ts`. */
export type NombreApi = keyof typeof RUTAS
type R<N extends NombreApi> = (typeof RUTAS)[N]
export type Salida<N extends NombreApi> = z.output<R<N>['salida']>
export type Entrada<N extends NombreApi> = R<N> extends { entrada: infer E extends z.ZodType } ? z.input<E> : undefined
