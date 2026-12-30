package net.electsun.home.datos

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.core.content.edit
import net.electsun.home.fuera.Calma
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** La sesión propia del reloj, cifrada con una clave que no sale del Android Keystore. Y, sin cifrar, lo que no es secreto. */
class Cofre(ctx: Context) {
    private val p = ctx.applicationContext.getSharedPreferences("reloj", Context.MODE_PRIVATE)
    @Volatile private var abierta: String? = null

    private fun clave(): SecretKey {
        val a = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (a.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build())
            generateKey()
        }
    }
    @Synchronized fun token(): String? {
        abierta?.let { return it }
        val g = p.getString(TOKEN, null) ?: return null
        return try {
            val b = Base64.decode(g, Base64.NO_WRAP)
            val c = Cipher.getInstance(MODO).apply { init(Cipher.DECRYPT_MODE, clave(), GCMParameterSpec(128, b, 0, 12)) }
            c.doFinal(b, 12, b.size - 12).decodeToString().also { abierta = it }
        } catch (e: Exception) {
            // Recién encendido el reloj, el almacén de claves puede fallar un momento: la sesión se conserva y se vuelve a intentar.
            if (!Calma.recienEncendido()) p.edit { remove(TOKEN) }; null
        }
    }
    /** [delTelefono]: se la consiguió el teléfono, y se cierra cuando allí salgan. */
    @Synchronized fun guarda(s: Sesion, delTelefono: Boolean = false) {
        val c = Cipher.getInstance(MODO).apply { init(Cipher.ENCRYPT_MODE, clave()) }
        p.edit { putString(TOKEN, Base64.encodeToString(c.iv + c.doFinal(s.token.toByteArray()), Base64.NO_WRAP)); putString(QUIEN_RELOJ, s.usuario.id); putBoolean(DEL_TELEFONO, delTelefono) }
        abierta = s.token
    }
    /** Solo si sigue siendo esa: la que venció puede haberse cambiado ya por otra. */
    @Synchronized fun suelta(token: String) { if (token() == token) { abierta = null; p.edit { remove(TOKEN); remove(QUIEN_RELOJ); remove(DEL_TELEFONO) } } }

    /** De quién es lo guardado. */
    var quien: Usuario?
        get() = p.getString(QUIEN, null)?.let { runCatching { json.decodeFromString<Usuario>(it) }.getOrNull() }
        set(u) = p.edit { if (u == null) remove(QUIEN) else putString(QUIEN, json.encodeToString(u)) }
    /** De quién es la sesión propia: si en el teléfono hay otra persona, no se mezclan. */
    val quienReloj: String? get() = p.getString(QUIEN_RELOJ, null)
    val delTelefono get() = p.getBoolean(DEL_TELEFONO, false)
    /** El sistema de las tarjetas y la esfera. Se queda aunque venza la sesión. */
    var mio: String? get() = p.getString(MIO, null); set(v) = p.edit { putString(MIO, v) }
    var escena: String? get() = p.getString(ESCENA, null); set(v) = p.edit { putString(ESCENA, v) }

    private companion object { const val ALIAS = "electsun.sesion"; const val MODO = "AES/GCM/NoPadding"; const val TOKEN = "t"; const val QUIEN = "q"; const val QUIEN_RELOJ = "qr"; const val DEL_TELEFONO = "dt"; const val MIO = "m"; const val ESCENA = "e" }
}
