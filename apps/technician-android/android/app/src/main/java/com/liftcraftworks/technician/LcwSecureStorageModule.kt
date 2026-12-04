package com.liftcraftworks.technician

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class LcwSecureStorageModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private val prefs = reactContext.getSharedPreferences("lcw_secure_prefs", Context.MODE_PRIVATE)
  private val keyAlias = "LCW_TECH_SESSION_KEY"

  override fun getName(): String = "LcwSecureStorage"

  private fun getOrCreateSecretKey(): SecretKey {
    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val existing = keyStore.getKey(keyAlias, null) as? SecretKey
    if (existing != null) return existing

    val keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    val spec = KeyGenParameterSpec.Builder(
      keyAlias,
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
    )
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .build()
    keyGenerator.init(spec)
    return keyGenerator.generateKey()
  }

  @ReactMethod
  fun setItem(key: String, value: String, promise: Promise) {
    try {
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey())
      val iv = cipher.iv
      val encrypted = cipher.doFinal(value.toByteArray(Charsets.UTF_8))
      val combined = ByteArray(iv.size + encrypted.size)
      System.arraycopy(iv, 0, combined, 0, iv.size)
      System.arraycopy(encrypted, 0, combined, iv.size, encrypted.size)
      prefs.edit().putString(key, Base64.encodeToString(combined, Base64.NO_WRAP)).apply()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("SECURE_STORE_WRITE_ERR", e)
    }
  }

  @ReactMethod
  fun getItem(key: String, promise: Promise) {
    try {
      val encoded = prefs.getString(key, null)
      if (encoded == null) {
        promise.resolve(null)
        return
      }
      val combined = Base64.decode(encoded, Base64.NO_WRAP)
      val iv = combined.copyOfRange(0, 12)
      val ciphertext = combined.copyOfRange(12, combined.size)
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.DECRYPT_MODE, getOrCreateSecretKey(), GCMParameterSpec(128, iv))
      val decrypted = cipher.doFinal(ciphertext)
      promise.resolve(String(decrypted, Charsets.UTF_8))
    } catch (e: Exception) {
      promise.resolve(null)
    }
  }

  @ReactMethod
  fun removeItem(key: String, promise: Promise) {
    prefs.edit().remove(key).apply()
    promise.resolve(true)
  }
}
