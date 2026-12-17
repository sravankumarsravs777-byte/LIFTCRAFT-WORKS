package com.liftcraftworks.technician

import android.content.Context
import androidx.work.WorkManager
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class LcwWorkManagerModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "LcwWorkManager"

  /** Cancel work enqueued by older APKs. */
  @ReactMethod
  fun cancelScheduledSync(promise: Promise) {
    try {
      val manager = WorkManager.getInstance(reactContext)
      manager.cancelUniqueWork("lcw_periodic_offline_sync")
      manager.cancelUniqueWork("lcw_onetime_offline_sync")
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("WORK_CANCEL_ERR", e)
    }
  }

  @ReactMethod
  fun getLastWorkerRunMs(promise: Promise) {
    val prefs = reactContext.getSharedPreferences("lcw_sync_meta", Context.MODE_PRIVATE)
    val ts = prefs.getLong("last_worker_run_ms", 0L)
    promise.resolve(ts.toDouble())
  }
}
