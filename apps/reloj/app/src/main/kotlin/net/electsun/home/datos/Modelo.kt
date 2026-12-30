package net.electsun.home.datos

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull

/**
 * Lo que contesta la API (`packages/contracts`), solo con los campos que el reloj usa. Un campo nuevo se ignora; uno que falta
 * queda nulo y se dibuja como ausente.
 */
val json = Json { ignoreUnknownKeys = true; coerceInputValues = true; isLenient = true; explicitNulls = false }

/** O trae valor, o dice por qué falta. */
@Serializable data class Dato(val valor: Double? = null, val tipo: String? = null, val motivo: String? = null) {
    /** Lo que sale de una cuenta lleva «≈»; lo que contó un equipo, no. */
    val aproximado get() = valor != null && tipo == "estimado"
}

@Serializable data class Usuario(val id: String = "", val nombre: String = "", val rol: String = "cliente")
@Serializable data class Sesion(val token: String, val vence: String? = null, val usuario: Usuario = Usuario())

@Serializable data class Situacion(
    val frase: String = "",
    val fraseCampo: String = "",
    val tono: String = "sin_datos",
    val calle: String = "sin_dato",
    val casa: String = "sin_dato",
    val deducida: String? = null,
    val fuentes: List<String> = emptyList(),
    val bateria: String = "sin_dato",
    val autonomiaMin: Int? = null,
    val reservaSupuesta: Boolean = false,
    val nubosidad: Double? = null,
    val alertaId: String? = null,
)

@Serializable data class Monitoreo(val enLinea: Boolean = false, val ultimaLectura: String? = null, val desde: String? = null, val volviendo: Boolean = false)
@Serializable data class Averiado(val motivo: String = "", val desde: String = "")

@Serializable data class PanelDe(val potenciaW: Double? = null)
/** Paneles en serie que entran juntos por una entrada del inversor (`mppt`). El inversor mide la entrada, nunca un panel suelto. */
@Serializable data class StringPV(val mppt: Int, val inversorId: String? = null, val nombre: String = "", val enSerie: Int = 1, val panel: PanelDe? = null)
@Serializable data class Equipo(val tipo: String = "otro", val marca: String = "", val modelo: String = "", val cantidad: Int = 1)

@Serializable data class Sistema(
    val id: String,
    val nombre: String = "",
    val tipo: String = "hibrido",
    val escena: String = "casa",
    val sector: String = "",
    val provincia: String? = null,
    val potenciaKwp: Double? = null,
    val alertasActivas: Int = 0,
    val situacion: Situacion = Situacion(),
    val averiado: Averiado? = null,
    val monitoreo: Monitoreo? = null,
    val cliente: String? = null,
    // Solo en el detalle.
    val zonaHoraria: String? = null,
    val latitud: Double? = null,
    val longitud: Double? = null,
    val almacenamientoKwh: Double? = null,
    val reservaPct: Double? = null,
    val usoBateria: String? = null,
    val potenciaInversorKw: Double? = null,
    val equipos: List<Equipo> = emptyList(),
    val strings: List<StringPV> = emptyList(),
) {
    val tieneBateria get() = situacion.bateria != "no_tiene"
    val tieneCalle get() = situacion.calle != "no_tiene"
}

@Serializable data class DeInversor(val valores: Map<String, JsonPrimitive> = emptyMap(), val antigua: Boolean = false)
@Serializable data class Lectura(val ts: String, val valores: Map<String, JsonPrimitive> = emptyMap(), val antigua: Boolean = false, val porInversor: Map<String, DeInversor>? = null, val cargaCalculada: Boolean = false, val pvEstimado: Boolean = false) {
    fun texto(clave: String): String? = valores[clave]?.contentOrNull
    fun numero(clave: String): Double? = valores[clave]?.let { it.doubleOrNull ?: it.contentOrNull?.toDoubleOrNull() }
}

@Serializable data class OrigenConsumo(val solar: Double = 0.0, val bateria: Double = 0.0, val red: Double = 0.0, val generador: Double = 0.0, val sinOrigen: Double = 0.0)
@Serializable data class Punto(
    val ts: String,
    val pv: Double? = null, val carga: Double? = null, val red: Double? = null, val bateria: Double? = null,
    val importada: Double? = null, val exportada: Double? = null, val cargaBateria: Double? = null, val descargaBateria: Double? = null,
    val soc: Double? = null, val origen: OrigenConsumo? = null, val sinLuzMin: Int? = null,
    /** No lo contó un equipo: sale de los demás, y se escribe con «≈». */ val cargaCalculada: Boolean? = null, val pvEstimado: Boolean = false,
) {
    /** Mientras no digan que la contó el equipo, es una cuenta. */ val cargaCasi get() = cargaCalculada != false
}
@Serializable data class Totales(
    val pv: Double? = null, val carga: Double? = null, val importada: Double? = null, val exportada: Double? = null,
    val cargaBateria: Double? = null, val descargaBateria: Double? = null, val autonomia: Double? = null,
    val cargaCalculada: Boolean? = null, val pvEstimado: Boolean = false, /** Varios inversores leen la misma batería: se contó una vez. */ val bateriaEstimada: Boolean = false,
) {
    /** Mientras no digan que la contó el equipo, es una cuenta. */ val cargaCasi get() = cargaCalculada != false
}
@Serializable data class Historia(
    val periodo: String = "dia", val desde: String, val hasta: String, val unidad: String = "W",
    val puntos: List<Punto> = emptyList(), val totales: Totales = Totales(), val origenConsumo: OrigenConsumo? = null, val cobertura: Double = 1.0,
)

/** Una entrada a lo largo del día, en W por hora. Un hueco es nulo. `diferencia`: frente a sus iguales; -0.2 es un 20 % menos. */
@Serializable data class StringDia(val mppt: Int, val inversorId: String? = null, val nombre: String = "", val paneles: Int = 1, val potenciaW: List<Double?> = emptyList(), val diferencia: List<Double?> = emptyList(), val diferenciaPeriodo: Dato = Dato())
@Serializable data class StringsDia(val desde: String, val hasta: String, val ts: List<String> = emptyList(), val entradas: List<StringDia> = emptyList()) {
    val hayAlgo get() = entradas.any { e -> e.potenciaW.any { it != null } }
}

@Serializable data class ReservaBateria(val pct: Double, val supuesta: Boolean = false)
@Serializable data class Estimacion(val tipo: String? = null, val ts: String? = null)
@Serializable data class SiSeVa(val horas: Dato = Dato(), val supuesto: Boolean = false)
@Serializable data class BateriaAhora(
    val estado: String = "sin_dato", val socPct: Dato = Dato(), val sohPct: Dato = Dato(), val potenciaW: Dato = Dato(), val temperaturaC: Dato = Dato(),
    val autonomiaMin: Dato = Dato(), val siSeVaLaLuz: SiSeVa? = null, val guardadoKwh: Dato? = null, val reserva: ReservaBateria? = null, val estimacion: Estimacion? = null,
)
@Serializable data class ResumenBateria(val cargadoKwh: Dato = Dato(), val usadoKwh: Dato = Dato())
@Serializable data class Bateria(val motivo: String? = null, val capacidadKwh: Dato = Dato(), val ahora: BateriaAhora = BateriaAhora(), val resumen: ResumenBateria = ResumenBateria())

@Serializable data class Corte(val desde: String, val hasta: String? = null, val minutos: Int = 0, val cubrio: String? = null)
@Serializable data class Tramo(val desde: String, val hasta: String)
@Serializable data class DiaCalle(val fecha: String, val minutosSinLuz: Int? = null, val cortes: Int? = null, val leido: List<Tramo>? = null) {
    /** Sin una lectura ese día no se puede decir que no hubo cortes. */ val seSabe get() = minutosSinLuz != null || !leido.isNullOrEmpty()
}
@Serializable data class Calle(
    val desde: String, val hasta: String, val motivo: String? = null, val horasSinLuz: Dato = Dato(), val apagones: Dato = Dato(), val masLargoMin: Dato = Dato(),
    val cortes: List<Corte> = emptyList(), val puntos: List<DiaCalle> = emptyList(),
)

@Serializable data class HoraPronostico(val ts: String, val kwh: Double? = null)
@Serializable data class DiaPronostico(val fecha: String, val kwh: Dato = Dato(), val bajo: Double? = null, val alto: Double? = null)
@Serializable data class HoyPronostico(val esperadoKwh: Dato = Dato(), val producidoKwh: Dato = Dato())
@Serializable data class Pronostico(val fuente: String? = null, val motivo: String? = null, val hoy: HoyPronostico = HoyPronostico(), val horas: List<HoraPronostico> = emptyList(), val dias: List<DiaPronostico> = emptyList())

@Serializable data class Alerta(
    val id: String, val asunto: String = "aviso_equipo", val gravedad: String = "info", val titulo: String = "", val detalle: String = "",
    val accion: String = "ninguna", val tecnico: String? = null, val desde: String, val hasta: String? = null,
)

@Serializable data class SistemaFlota(
    val id: String, val nombre: String = "", val cliente: String? = null, val sector: String = "", val provincia: String? = null,
    val latitud: Double? = null, val longitud: Double? = null, val estado: String = "sin_datos", val situacion: Situacion = Situacion(),
    val potenciaKwp: Double? = null, val alertas: Int = 0, val socPct: Dato = Dato(), val produccionW: Dato = Dato(), val consumoW: Dato = Dato(), val hoyKwh: Dato = Dato(),
    val chispa: List<Double?> = emptyList(), val ultimaLectura: String? = null,
)
@Serializable data class ResumenFlota(val sistemas: Int = 0, val conDatos: Int = 0, val produccionW: Dato = Dato(), val hoyKwh: Dato = Dato())
@Serializable data class AlertaFlota(val sistemaId: String, val alerta: Alerta)
@Serializable data class Flota(val ts: String? = null, val resumen: ResumenFlota = ResumenFlota(), val estados: Map<String, Int> = emptyMap(), val sistemas: List<SistemaFlota> = emptyList(), val alertas: List<AlertaFlota> = emptyList())

@Serializable data class CodigoReloj(val codigo: String, val secreto: String, val vence: String)
@Serializable data class RecogeReloj(val estado: String = "espera", val sesion: Sesion? = null)
