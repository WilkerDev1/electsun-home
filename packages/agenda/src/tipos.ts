/** Un día, `AAAA-MM-DD`, en la zona de la agenda. */
export type Dia = string
/** Minutos desde la medianoche de su día. Pasada la siguiente medianoche sigue contando. */
export type Minuto = number
/** Milisegundos desde 1970. */
export type Instante = number

export interface Tramo { desde: Minuto; hasta: Minuto }
export interface Lugar { latitud: number; longitud: number }
/** Siete, de domingo a sábado. Nulo: ese día no se trabaja. */
export type Semana = (Tramo | null)[]

// ── Lo que ya se sabe ──

export interface Tecnico {
  id: string
  nombre: string
  /** De dónde sale. Nulo si no se ha dicho: su día empieza en la primera casa y ese camino no se cuenta. */
  base: Lugar | null
  /** Nula: la de la empresa. */
  semana: Semana | null
}
/** Vacaciones, enfermedad o curso: da igual. Los dos días incluidos. */
export interface Ausencia { id: string; tecnico: string; desde: Dia; hasta: Dia }
export interface Casa { id: string; nombre: string; lugar: Lugar; /** El técnico que la instaló, si se sabe. */ instalo: string | null }

/** Por qué hay que ir a una casa. No se escribe para la agenda: sale de la alerta, la solicitud, la cotización… */
export interface Motivo {
  /** Uno por necesidad: el mantenimiento de junio y el de diciembre son dos, y una alerta que empeora o vuelve a saltar es otra. */
  id: string
  casa: string
  tipo: 'mantenimiento' | 'alerta' | 'solicitud' | 'cotizacion' | 'averia' | 'otro'
  texto: string
  /** Desde cuándo hace falta. En un mantenimiento, el día que toca, aunque no haya llegado. */
  desde: Instante
  grave: boolean
  /** Lo que se suele tardar. */
  minutos: number
  /** Se hace en el techo: con lluvia fuerte no se puede. */
  techo: boolean
  /** Ya no hace falta ir. Se sigue mandando mientras una visita abierta lo nombre, para poder decirlo. */
  resuelto: boolean
}

// ── Lo que decidió una persona: es lo único que se guarda ──

export interface Visita {
  id: string
  casa: string
  /** Quién y qué día. Sin alguno de los dos está por agendar. */
  tecnico: string | null
  dia: Dia | null
  /** Su sitio en el día: va detrás de los números menores. Entre dos, el de en medio, y así no se toca a las demás. */
  orden: number
  /** Lo que se le dijo al cliente además del día: «≈ 10 am», «por la tarde». Nulo: solo el día. */
  dicho: Tramo | null
  /** El cliente dijo que sí a ese día y a eso que se le dijo. */
  confirmada: { cuando: Instante; quien: string } | null
  cancelada: { cuando: Instante; porque: string } | null
  /** Los que había al decidirla. Los de ahora se calculan; con estos se sabe cuáles se sumaron y cuáles sobran. */
  motivos: string[]
  /** Lo que alguien dijo que tardará con esos motivos. Nulo: la suma de lo que se suele tardar. */
  minutos: number | null
  /** La visita que se quedó a medias y esta continúa. */
  sigue: string | null
  /** Quién más va, si alguna vez hace falta: también ocupa su tiempo. */
  acompanan?: string[]
  /** Los motivos que se dejaron para después a propósito, por ir ya a lo grave. Esta visita no va por ellos; al acabar, vuelven a la lista. */
  deja?: string[]
}

/** Alguien decidió que por esto ya no hace falta ir. No cierra la solicitud, la cotización ni la avería: solo deja de pedir visita. */
export interface Descarte {
  /** El del motivo: uno por motivo. */
  id: string
  casa: string
  cuando: Instante
  quien: string
  nota: string
}

// ── Lo que pasó ──

/** Lo que marca el técnico, con su hora. Es un conjunto: ni el orden en que llega ni las repeticiones cambian nada. */
export interface Hecho {
  id: string
  visita: string
  tecnico: string
  que: 'salgo' | 'llegue' | 'nadie' | 'termine'
  cuando: Instante
  /** Solo en «terminé»: los motivos que quedaron resueltos. Lo que no esté aquí vuelve a estar por agendar. */
  resueltos?: string[]
  /** Lo que quiso decir quien lo marcó: «Falta el fusible». */
  nota?: string
}

export interface Agenda {
  ahora: Instante
  zona: string
  /** El horario de la empresa. */
  semana: Semana
  tecnicos: Tecnico[]
  ausencias: Ausencia[]
  casas: Casa[]
  motivos: Motivo[]
  visitas: Visita[]
  descartes: Descarte[]
  hechos: Hecho[]
  /** Días con lluvia fuerte prevista en cada casa. */
  lluvia: { casa: string; dia: Dia }[]
}

// ── Lo que se calcula ──

export type Estado = 'por_agendar' | 'puesta' | 'en_camino' | 'en_curso' | 'terminada' | 'cancelada'

export interface Parada {
  visita: string
  casa: string
  estado: Estado
  /** Lo que marcó el técnico o, si aún no, lo estimado. */
  llega: Minuto
  termina: Minuto
  /** Cuál de las dos horas es de verdad. */
  real: { llega: boolean; termina: boolean }
  /** Desde la parada anterior o desde su base. Nulo si no se sabe de dónde sale. */
  km: number | null
  dicho: Tramo | null
  /** Minutos que se pasa de lo que se le dijo al cliente. */
  tarde: number
  /** Por qué hay que ir. Terminada, ninguno. */
  motivos: Motivo[]
  /** Aparecieron después de decidirla. */
  sumados: Motivo[]
  /** Ya no hacen falta: se resolvieron solos o alguien los descartó. */
  sobran: Motivo[]
  /** Se dejaron para después a propósito: hoy no se va por ellos. */
  luego: Motivo[]
}
export interface Aviso {
  que: 'tarde' | 'no_cabe' | 'no_trabaja' | 'lluvia' | 'sin_motivo' | 'sin_cerrar'
  visita: string
  texto: string
}
export interface Jornada {
  tecnico: string
  dia: Dia
  /** Nulo: ese día no trabaja. */
  turno: Tramo | null
  paradas: Parada[]
  /** En línea recta × 1,3 y con la vuelta. Es una estimación: no hay servicio de rutas. */
  km: number
  estimado: true
  /** Minutos de carretera y en las casas. */
  camino: number
  trabajo: number
  /** Solo lo que pide una decisión. */
  avisos: Aviso[]
}

export interface Fila {
  casa: string
  /** La que ya existe, con lo anotado. Nula: se crea al ponerla. */
  visita: string | null
  motivos: Motivo[]
  grave: boolean
  /** Desde cuándo espera, o el día que toca si aún no llega. */
  desde: Instante
  minutos: number
  /** Si ya se intentó: cuándo, qué pasó y, si el técnico lo dijo, por qué. */
  vuelve: { visita: string; dia: Dia; porque: 'no_se_hizo' | 'nadie' | 'a_medias' | 'cancelada'; nota?: string } | null
}

/** Lo que cambia, con lo que había. Vale mientras los días y las casas que toca sigan como se vieron; deshacerla es darle la vuelta. */
export interface Decision {
  visitas: { antes: Visita | null; despues: Visita | null }[]
  ausencias: { antes: Ausencia | null; despues: Ausencia | null }[]
  descartes: { antes: Descarte | null; despues: Descarte | null }[]
  /** Cómo estaba cada día de cada técnico y cada casa que toca. */
  visto: Record<string, string>
  /** Devuelve lo que había, aunque sea a un día que ya pasó. Lo pone `aplicar`. */
  deshace?: true
}
export interface Consecuencia {
  /** Los clientes que ya tenían día y a los que les cambia algo. */
  mueve: { visita: string; confirmada: boolean; cambia: ('dia' | 'hora' | 'tecnico' | 'cancelada')[] }[]
  /** Los que siguen en su día pero a otra hora, media hora o más. Si se sale de lo que se les dijo, va también en los avisos. */
  corre: { visita: string; de: Minuto; a: Minuto }[]
  /** Los avisos que no había, y los que le siguen quedando a lo que se mueve. */
  avisos: Aviso[]
  /** Camino de más o de menos. */
  km: number
  /** «Se mueven 2, ninguna confirmada» */
  texto: string
}
/** Algo que se puede aceptar con un toque. */
export interface Opcion {
  razon: string
  /** La visita de la que se habla y a qué hora llegaría. Nula la hora si no queda puesta. */
  visita: string | null
  llega: Minuto | null
  decision: Decision
  consecuencia: Consecuencia
}
export type Problema =
  /** Se sale de lo que se dijo, no cabe, llueve o ese día no se trabaja. */
  | { que: 'aviso'; visita: string }
  | { que: 'urgencia'; casa: string }
  | { que: 'no_viene'; ausencia: Ausencia }
  /** Lo pide el cliente, o no había nadie. */
  | { que: 'otro_dia'; visita: string }
  | { que: 'cancela'; visita: string; porque: string }
