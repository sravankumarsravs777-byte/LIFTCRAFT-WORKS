package com.liftcraftworks.technician

import android.app.Activity
import android.content.Intent
import android.util.Base64
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** Save a user-requested private PDF via Android's document picker. No storage permission or public URL. */
class LcwPdfDownloadModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val requestCode = 42731
  private var pending: Promise? = null
  private var pendingBytes: ByteArray? = null

  init {
    context.addActivityEventListener(object : BaseActivityEventListener() {
      override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode != this@LcwPdfDownloadModule.requestCode) return
        val promise = pending ?: return
        val bytes = pendingBytes
        pending = null
        pendingBytes = null
        if (resultCode != Activity.RESULT_OK || data?.data == null || bytes == null) {
          bytes?.fill(0)
          promise.resolve(false)
          return
        }
        try {
          val output = context.contentResolver.openOutputStream(data.data!!, "w")
            ?: throw IllegalStateException("Unable to open selected document")
          output.use { it.write(bytes) }
          promise.resolve(true)
        } catch (e: Exception) {
          promise.reject("PDF_SAVE_FAILED", "Unable to save the payment slip", e)
        } finally {
          bytes.fill(0)
        }
      }
    })
  }

  override fun getName(): String = "LcwPdfDownload"

  @ReactMethod
  fun savePdf(filename: String, encoded: String, promise: Promise) {
    val activity = context.currentActivity
    if (activity == null) {
      promise.reject("PDF_ACTIVITY_MISSING", "Open the application to save the payment slip")
      return
    }
    activity.runOnUiThread {
      if (pending != null) {
        promise.reject("PDF_BUSY", "A download is already in progress")
        return@runOnUiThread
      }
      try {
        require(encoded.length <= 512_000) { "PDF exceeds download limit" }
        val bytes = Base64.decode(encoded, Base64.DEFAULT)
        require(bytes.size >= 5 && String(bytes.copyOfRange(0, 5), Charsets.US_ASCII) == "%PDF-") { "Invalid PDF document" }
        pending = promise
        pendingBytes = bytes
        val safeName = filename.replace(Regex("[^a-zA-Z0-9_.-]"), "_").take(120)
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
          addCategory(Intent.CATEGORY_OPENABLE)
          type = "application/pdf"
          putExtra(Intent.EXTRA_TITLE, if (safeName.endsWith(".pdf")) safeName else "LCW-payment-slip.pdf")
        }
        activity.startActivityForResult(intent, requestCode)
      } catch (e: Exception) {
        pendingBytes?.fill(0)
        pendingBytes = null
        pending = null
        promise.reject("PDF_SAVE_FAILED", "Unable to open the PDF save dialog", e)
      }
    }
  }
}
