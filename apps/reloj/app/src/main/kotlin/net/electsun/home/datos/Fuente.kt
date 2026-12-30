package net.electsun.home.datos

/** Por qué no llegó algo. La pantalla elige qué decir con esto, nunca con el texto de un error. */
enum class Porque {
    /** Ni el teléfono ni el servidor contestan: se enseña lo último guardado. */ SinRed,
    /** El teléfono no está cerca y el reloj no tiene sesión propia. */ SinTelefono,
    /** Hay teléfono, pero sin la app o con una de antes. */ SinApp,
    /** En la app del teléfono no hay nadie dentro. */ NadieDentro,
    /** Lo quitaron en Ajustes, en el teléfono: aquí no queda nada. */ Quitado,
    /** La sesión del reloj venció o la cerraron. */ Vencida,
    /** El servidor no tiene esa ruta, no la deja o dio otro error. */ No,
}
/** [espera]: los segundos que pide el servidor antes de volver a intentarlo. */
class Falla(val porque: Porque, val estado: Int = 0, val espera: Int = 0) : Exception("$porque $estado") {
    /** Hay que volver a la entrada; lo demás se resuelve solo. */
    val fuera get() = porque == Porque.SinTelefono || porque == Porque.SinApp || porque == Porque.NadieDentro || porque == Porque.Quitado || porque == Porque.Vencida
    /** El servidor contestó que no: lo ajeno y lo que no existe se contestan igual. Lo guardado de esa ruta ya no se enseña. */
    val sinAcceso get() = porque == Porque.No && (estado == 403 || estado == 404)
}

/** De dónde salen los datos. La app, las tarjetas y las complicaciones solo conocen esto. Todo se lee; nada se manda a un equipo. */
interface Fuente {
    /** Una ruta GET de la API, sin `/api`. Devuelve el JSON tal cual o lanza [Falla]. */
    suspend fun lee(ruta: String): String
    /** Escucha el vivo del sistema mientras la llamen. Falso: por aquí no hay vivo y toca preguntar. */
    suspend fun escucha(id: String, llega: (evento: String, datos: String) -> Unit): Boolean = false
    /** Qué hora es. En las escenas de mentira, la suya. */
    fun ahora(): Long = System.currentTimeMillis()
    /** Cada cuánto preguntar con la pantalla encendida, si no hay vivo. */
    val cadaMs: Long get() = 10_000
}
