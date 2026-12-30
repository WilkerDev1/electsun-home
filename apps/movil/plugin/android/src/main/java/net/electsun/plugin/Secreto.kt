package net.electsun.plugin

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Con esta clave guardan las pantallas la sesión. */
internal const val SESION = "electsun.sesion"
private const val LLAVE = "electsun.secreto"
private const val ALMACEN = "AndroidKeyStore"
private const val CIFRADO = "AES/GCM/NoPadding"

/** Lo que se guarda cifrado: AES-GCM con una llave que no sale del Android Keystore. */
class Secreto(context: Context) {
    private val guardado = context.getSharedPreferences("electsun-secreto", Context.MODE_PRIVATE)

    private fun llave(): SecretKey {
        val ks = KeyStore.getInstance(ALMACEN).apply { load(null) }
        (ks.getKey(LLAVE, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ALMACEN).run {
            init(
                KeyGenParameterSpec.Builder(LLAVE, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build(),
            )
            generateKey()
        }
    }

    fun guarda(clave: String, valor: String): Boolean = try {
        val c = Cipher.getInstance(CIFRADO)
        c.init(Cipher.ENCRYPT_MODE, llave())
        // El nombre va firmado con el valor: no se puede leer uno con el nombre de otro.
        c.updateAAD(clave.toByteArray())
        val cifrado = c.doFinal(valor.toByteArray())
        val junto = Base64.encodeToString(c.iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(cifrado, Base64.NO_WRAP)
        guardado.edit().putString(clave, junto).commit()
    } catch (_: Exception) {
        false
    }

    /** Lo que ya no se podrá descifrar nunca se olvida. Un fallo pasajero del Keystore, no: se lee la próxima vez. */
    fun lee(clave: String): String? {
        val junto = guardado.getString(clave, null) ?: return null
        return try {
            val (iv, cifrado) = junto.split(":", limit = 2).map { Base64.decode(it, Base64.NO_WRAP) }
            val c = Cipher.getInstance(CIFRADO)
            c.init(Cipher.DECRYPT_MODE, llave(), GCMParameterSpec(128, iv))
            c.updateAAD(clave.toByteArray())
            String(c.doFinal(cifrado))
        } catch (_: AEADBadTagException) {
            borra(clave)
            null
        } catch (_: KeyPermanentlyInvalidatedException) {
            borra(clave)
            null
        } catch (_: Exception) {
            null
        }
    }

    fun tiene(clave: String) = guardado.contains(clave)

    fun borra(clave: String) {
        guardado.edit().remove(clave).commit()
    }
}
