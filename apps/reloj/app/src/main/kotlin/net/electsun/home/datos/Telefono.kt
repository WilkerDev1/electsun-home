package net.electsun.home.datos

import android.content.Context
import com.google.android.gms.tasks.Task
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.util.zip.GZIPInputStream
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

const val PIDE = "/electsun/pide"
const val VINCULA = "/electsun/vincula"
const val SESION = "/electsun/sesion"
const val CAMBIO = "/electsun/cambio"
private const val CAPACIDAD = "electsun_telefono"

@Serializable data class Sobre(val v: Int = 1, val estado: Int = 0, val cuerpo: JsonElement = JsonNull)
/** Lo que el teléfono deja dicho de quién está dentro. */
@Serializable data class SesionTelefono(val v: Int = 1, val dentro: Boolean = false, val usuario: Usuario? = null)

/** El código que dio el servidor, para que lo confirme el teléfono. */
fun paraVincular(codigo: String): ByteArray = buildJsonObject { put("v", 1); put("codigo", codigo) }.toString().toByteArray()
fun peticion(ruta: String): ByteArray = buildJsonObject { put("v", 1); put("ruta", ruta) }.toString().toByteArray()
/** Una respuesta normal pesa menos de 1 MB abierta; más no es nuestra. */
private const val TOPE = 4 * 1024 * 1024
fun abreSobre(b: ByteArray): String {
    val texto = GZIPInputStream(ByteArrayInputStream(b)).use { e ->
        val s = ByteArrayOutputStream(); val t = ByteArray(8192)
        while (true) { val n = e.read(t); if (n < 0) break; s.write(t, 0, n); if (s.size() > TOPE) throw Falla(Porque.No, 413) }
        s.toString(Charsets.UTF_8.name())
    }
    val s = json.decodeFromString<Sobre>(texto)
    return when (s.estado) {
        in 200..299 -> s.cuerpo.toString()
        0 -> throw Falla(Porque.SinRed)
        401 -> throw Falla(Porque.NadieDentro, 401)
        // Lo que niega la API trae su porqué. Sin él, lo negó otro por el camino y no se pierde nada de lo guardado.
        403, 404 -> throw if ((s.cuerpo as? JsonObject)?.get("codigo")?.let { it is JsonPrimitive && it.content == "quitado" } == true) Falla(Porque.Quitado, s.estado) else if (s.cuerpo == JsonNull) Falla(Porque.SinRed) else Falla(Porque.No, s.estado)
        in 502..504, in 520..530 -> throw Falla(Porque.SinRed, s.estado)
        else -> throw Falla(Porque.No, s.estado)
    }
}

/** Los datos, por la app del teléfono: ella pregunta con su sesión y el reloj no guarda ninguna. */
class Telefono(ctx: Context) : Fuente {
    private val app = ctx.applicationContext
    @Volatile private var nodo: String? = null

    /** El teléfono que lleva la app, o por qué no hay. */
    suspend fun busca(): String {
        nodo?.let { return it }
        val con = espera(Wearable.getCapabilityClient(app).getCapability(CAPACIDAD, CapabilityClient.FILTER_REACHABLE)).nodes
        val n = con.firstOrNull { it.isNearby } ?: con.firstOrNull()
        if (n != null) return n.id.also { nodo = it }
        throw Falla(if (espera(Wearable.getNodeClient(app).connectedNodes).isEmpty()) Porque.SinTelefono else Porque.SinApp)
    }
    /** Vuelve cuando el teléfono se pone al alcance: tras encender el reloj tarda un rato en conectarse. Si no se puede saber, no vuelve. */
    suspend fun aparece() {
        val c = runCatching { Wearable.getCapabilityClient(app) }.getOrNull() ?: awaitCancellation(); val hay = CompletableDeferred<Unit>()
        val oye = CapabilityClient.OnCapabilityChangedListener { i -> if (i.nodes.isNotEmpty()) hay.complete(Unit) }
        try { c.addListener(oye, CAPACIDAD); hay.await(); nodo = null } finally { c.removeListener(oye) }
    }
    override suspend fun lee(ruta: String) = manda(PIDE, peticion(ruta))
    /** Quien está dentro en el teléfono da por suyo este reloj. Un teléfono con la app de antes no lo entiende y no contesta. */
    suspend fun vincula(codigo: String) { manda(VINCULA, paraVincular(codigo)) }
    private suspend fun manda(donde: String, que: ByteArray): String {
        val n = busca()
        return try { abreSobre(espera(Wearable.getMessageClient(app).sendRequest(n, donde, que))) }
        catch (e: Falla) { if (e.porque == Porque.SinTelefono) nodo = null; throw e }
    }
    /** Sin Google Play Services, o con el teléfono fuera de alcance, es lo mismo: no hay teléfono. */
    private suspend fun <T> espera(t: Task<T>): T = suspendCancellableCoroutine { c ->
        t.addOnCompleteListener { r -> if (c.isActive) { if (r.isCanceled) c.cancel(CancellationException()) else r.exception?.let { c.resumeWithException(Falla(Porque.SinTelefono)) } ?: c.resume(r.result) } }
    }
}
