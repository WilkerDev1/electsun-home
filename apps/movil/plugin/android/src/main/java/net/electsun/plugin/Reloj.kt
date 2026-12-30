package net.electsun.plugin

import android.content.Context
import android.util.Log
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.TaskCompletionSource
import com.google.android.gms.tasks.Tasks
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.PutDataRequest
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.zip.GZIPInputStream
import org.json.JSONArray
import org.json.JSONObject

private const val PIDE = "/electsun/pide"
private const val VINCULA = "/electsun/vincula"
private const val DICHO = "/electsun/sesion"
private const val CAMBIO = "/electsun/cambio"
/** Con este nombre dice un reloj que tiene la app (`apps/reloj`, `wear.xml`). */
private const val LA_TIENE = "electsun_reloj"

/**
 * El reloj no entra con ninguna cuenta: le pregunta a esta app, que contesta con la sesión que ya tiene. Qué rutas puede pedir y
 * qué se contesta lo decide `nucleo::reloj`; aquí solo se lleva y se trae. La sesión no sale del teléfono. Sin servicios de Google
 * Play (o sin Wear OS) nada de esto hace nada.
 */
object Reloj {
    /** De uno en uno y en orden: lo último que se dice es lo de ahora. */
    private val deUno = Executors.newSingleThreadExecutor()
    /** Las peticiones. Una igual que otra en marcha espera y se lleva su respuesta. */
    internal val pedidos = Executors.newFixedThreadPool(4)

    /** Deja dicho quién está dentro. Al arrancar la app, al entrar, al salir y al caducar. */
    fun publica(c: Context) {
        val app = c.applicationContext
        deUno.execute {
            try {
                val secreto = Secreto(app)
                val sesion = secreto.lee(SESION)
                // Está y no se pudo leer: un fallo pasajero del teléfono.
                if (sesion == null && secreto.tiene(SESION)) return@execute
                val dicho = Nucleo.relojSesion(app.filesDir.absolutePath, sesion)
                // Mientras se preguntaba se salió o entró otro: ya hay otro turno detrás.
                if (dicho.isEmpty() || secreto.lee(SESION) != sesion) return@execute
                deja(app, DICHO, dicho)
            } catch (e: Exception) {
                Log.i("electsun", "reloj: sin decir la sesión (${e.javaClass.simpleName})")
            }
        }
    }

    /** Hay algo nuevo que mirar, y nada más: ni qué ni dónde. El reloj pregunta entonces lo suyo. */
    fun cambia(c: Context) {
        val app = c.applicationContext
        deUno.execute {
            try {
                deja(app, CAMBIO, JSONObject().put("v", 1).put("cuando", System.currentTimeMillis()).toString())
            } catch (e: Exception) {
                Log.i("electsun", "reloj: sin decir el cambio (${e.javaClass.simpleName})")
            }
        }
    }

    private fun deja(app: Context, donde: String, que: String) {
        val pon = PutDataRequest.create(donde).setData(que.toByteArray()).setUrgent()
        Tasks.await(Wearable.getDataClient(app).putDataItem(pon), 10, TimeUnit.SECONDS)
    }

    /** Los relojes de este teléfono que tienen la app, y si ahora mismo se llega a ellos. Falla si no hay Wear OS o no contesta. */
    fun puestos(c: Context): JSONArray {
        val capas = Wearable.getCapabilityClient(c.applicationContext)
        val todos = capas.getCapability(LA_TIENE, CapabilityClient.FILTER_ALL)
        val ahora = capas.getCapability(LA_TIENE, CapabilityClient.FILTER_REACHABLE)
        val llega = Tasks.await(ahora, 5, TimeUnit.SECONDS).nodes.map { it.id }.toSet()
        val lista = JSONArray()
        Tasks.await(todos, 5, TimeUnit.SECONDS).nodes.sortedBy { it.id }
            .forEach { lista.put(JSONObject().put("id", it.id).put("nombre", it.displayName).put("conectado", it.id in llega)) }
        return lista
    }

    /** Llama a `f` cuando un reloj con la app llega o se va. Devuelve cómo dejar de oír. */
    fun alCambiar(c: Context, f: () -> Unit): () -> Unit {
        val capas = Wearable.getCapabilityClient(c.applicationContext)
        val oye = CapabilityClient.OnCapabilityChangedListener { f() }
        capas.addListener(oye, LA_TIENE).addOnFailureListener { Log.i("electsun", "reloj: sin oír quién llega (${it.javaClass.simpleName})") }
        return { capas.removeListener(oye, LA_TIENE) }
    }

    internal fun contesta(c: Context, pedido: ByteArray): ByteArray {
        val secreto = Secreto(c)
        val guardada = secreto.lee(SESION)
        val sesion = guardada ?: if (secreto.tiene(SESION)) "" else null
        val sobre = Nucleo.reloj(pedido, sesion)
        // Mientras tanto se salió o entró otro: esto ya no es de nadie. Sin nadie, 401; con otro, que vuelva a preguntar.
        if (secreto.lee(SESION) != guardada) return Nucleo.reloj(pedido, if (secreto.tiene(SESION)) "" else null)
        // Vencida: se dice, sin cerrar nada en el teléfono.
        if (!sesion.isNullOrEmpty() && estado(sobre) == 401) publica(c)
        return sobre
    }

    /** El reloj quiere su propia sesión: la confirma quien está dentro aquí. */
    internal fun vincula(c: Context, pedido: ByteArray): ByteArray {
        val secreto = Secreto(c)
        return Nucleo.relojVincula(pedido, secreto.lee(SESION) ?: if (secreto.tiene(SESION)) "" else null)
    }

    private fun estado(sobre: ByteArray) =
        JSONObject(GZIPInputStream(sobre.inputStream()).bufferedReader().use { it.readText() }).optInt("estado")
}

/** Funciona con la app cerrada: lo levantan los servicios de Google Play cuando el reloj pregunta. */
class PuenteReloj : WearableListenerService() {
    override fun onRequest(nodeId: String, path: String, request: ByteArray): Task<ByteArray>? {
        if (path != PIDE && path != VINCULA) return null
        val app = applicationContext
        val sobre = TaskCompletionSource<ByteArray>()
        // Aparte: el hilo del servicio atiende los mensajes de uno en uno.
        Reloj.pedidos.execute {
            try {
                sobre.setResult(if (path == VINCULA) Reloj.vincula(app, request) else Reloj.contesta(app, request))
            } catch (e: Exception) {
                // Cómo fue y nada más: ni qué pidió ni qué llevaba.
                Log.w("electsun", "reloj: ${e.javaClass.simpleName}")
                sobre.setException(e)
            }
        }
        return sobre.task
    }
}
