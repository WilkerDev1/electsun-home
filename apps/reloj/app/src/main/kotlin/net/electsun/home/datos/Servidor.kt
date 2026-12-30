package net.electsun.home.datos

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import net.electsun.home.BuildConfig
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

private val ESPERA = Regex("\"espera\"\\s*:\\s*(\\d+)")

/** Leer desde el reloj no es que el cliente haya visto la cotización: con esto el servidor no la da por entregada. */
private const val PARA_RELOJ = "para-reloj"

/** Directo al servidor, con la sesión propia del reloj. */
class Servidor(private val cofre: Cofre, private val base: String = BuildConfig.SERVIDOR) : Fuente {
    private val cliente by lazy { OkHttpClient.Builder().connectTimeout(12, TimeUnit.SECONDS).readTimeout(25, TimeUnit.SECONDS).followRedirects(false).build() }
    /** El servidor late cada 15 o 25 s: pasado este silencio, la conexión está muerta. */
    private val oyente by lazy { cliente.newBuilder().readTimeout(55, TimeUnit.SECONDS).build() }
    private val tipo = "application/json".toMediaType()

    private suspend fun va(p: Request): Response = suspendCancellableCoroutine { c ->
        val llamada = cliente.newCall(p)
        c.invokeOnCancellation { llamada.cancel() }
        llamada.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { if (c.isActive) c.resumeWithException(Falla(Porque.SinRed)) }
            override fun onResponse(call: Call, response: Response) { if (c.isActive) c.resume(response) else response.close() }
        })
    }
    private suspend fun texto(p: Request, token: String?): String = va(p).use { r ->
        val cuerpo = try { withContext(Dispatchers.IO) { r.body.string() } } catch (_: IOException) { throw Falla(Porque.SinRed) }
        when {
            r.isSuccessful -> if (r.header("content-type").orEmpty().contains("html")) throw Falla(Porque.SinRed, r.code) else cuerpo
            r.code == 401 && token != null -> { cofre.suelta(token); throw Falla(Porque.Vencida, 401) }
            // Lo que niega la API viene en JSON; una página es de otro que está en medio.
            r.header("content-type").orEmpty().contains("html") -> throw Falla(Porque.SinRed, r.code)
            r.code in 502..504 || r.code in 520..530 -> throw Falla(Porque.SinRed, r.code)
            else -> throw Falla(Porque.No, r.code, ESPERA.find(cuerpo)?.groupValues?.get(1)?.toIntOrNull() ?: 0)
        }
    }

    override suspend fun lee(ruta: String): String {
        val t = cofre.token() ?: throw Falla(Porque.Vencida)
        return texto(Request.Builder().url("$base/api$ruta").header("authorization", "Bearer $t").header(PARA_RELOJ, "1").build(), t)
    }

    override suspend fun escucha(id: String, llega: (String, String) -> Unit): Boolean {
        val t = cofre.token() ?: return false
        val p = Request.Builder().url("$base/api/sistemas/$id/vivo").header("authorization", "Bearer $t").header(PARA_RELOJ, "1").header("accept", "text/event-stream").build()
        val llamada = oyente.newCall(p)
        try {
            runInterruptible(Dispatchers.IO) {
                llamada.execute().use { r ->
                    if (!r.isSuccessful) throw Falla(if (r.code == 401) Porque.Vencida else Porque.No, r.code)
                    val f = r.body.source(); var evento = ""; val datos = StringBuilder()
                    while (true) {
                        val l = f.readUtf8Line() ?: break
                        when {
                            l.isEmpty() -> { if (datos.isNotEmpty()) llega(evento, datos.toString()); evento = ""; datos.clear() }
                            l.startsWith("event:") -> evento = l.substring(6).trim()
                            l.startsWith("data:") -> datos.append(l.substring(5).trim())
                        }
                    }
                }
            }
        } catch (_: IOException) { throw Falla(Porque.SinRed) } finally { llamada.cancel() }
        return true
    }

    // ── Entrar y salir: lo único que no es leer, y nunca llega a un equipo ──
    private suspend inline fun <reified T> manda(ruta: String, cuerpo: Map<String, String>): T =
        json.decodeFromString(texto(Request.Builder().url("$base/api$ruta").post(json.encodeToString(cuerpo).toRequestBody(tipo)).build(), null))

    /** Un código para escribir en el teléfono. [Porque.No] con 404: este servidor aún no los da. */
    suspend fun pideCodigo(nombre: String): CodigoReloj = manda("/reloj/pide", mapOf("nombre" to nombre.take(60)))
    suspend fun recoge(secreto: String): RecogeReloj = manda("/reloj/recoge", mapOf("secreto" to secreto))
    suspend fun entra(correo: String, clave: String): Sesion = manda("/sesion", mapOf("correo" to correo, "clave" to clave))
    suspend fun sale() {
        val t = cofre.token() ?: return
        cofre.suelta(t)
        runCatching { va(Request.Builder().url("$base/api/sesion").header("authorization", "Bearer $t").delete().build()).close() }
    }
}
