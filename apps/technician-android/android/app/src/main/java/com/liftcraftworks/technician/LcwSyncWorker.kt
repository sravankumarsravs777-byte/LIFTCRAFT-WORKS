package com.liftcraftworks.technician

import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.facebook.react.ReactApplication
import com.facebook.react.modules.core.DeviceEventManagerModule

class LcwSyncWorker(
  private val context: Context,
  workerParams: WorkerParameters
) : Worker(context, workerParams) {

  override fun doWork(): Result {
    val prefs = context.getSharedPreferences("lcw_sync_meta", Context.MODE_PRIVATE)
    prefs.edit().putLong("last_worker_run_ms", System.currentTimeMillis()).apply()

    return try {
      val app = context.applicationContext as? ReactApplication
      val reactCtx = app?.reactHost?.currentReactContext
      if (reactCtx != null && reactCtx.hasActiveReactInstance()) {
        reactCtx
          .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit("lcw:backgroundSyncTick", null)
      }
      Result.success()
    } catch (_: Exception) {
      Result.retry()
    }
  }
}
