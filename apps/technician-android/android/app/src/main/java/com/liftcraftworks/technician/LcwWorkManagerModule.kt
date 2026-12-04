package com.liftcraftworks.technician

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.concurrent.TimeUnit

class LcwWorkManagerModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "LcwWorkManager"

  private fun connectedConstraints(): Constraints =
    Constraints.Builder()
      .setRequiredNetworkType(NetworkType.CONNECTED)
      .setRequiresBatteryNotLow(true)
      .build()

  @ReactMethod
  fun schedulePeriodicSync(intervalMinutes: Double, promise: Promise) {
    try {
      val safeMinutes = maxOf(15L, intervalMinutes.toLong())
      val request = PeriodicWorkRequestBuilder<LcwSyncWorker>(safeMinutes, TimeUnit.MINUTES)
        .setConstraints(connectedConstraints())
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
        .build()

      WorkManager.getInstance(reactContext).enqueueUniquePeriodicWork(
        "lcw_periodic_offline_sync",
        ExistingPeriodicWorkPolicy.KEEP,
        request
      )
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("WORK_SCHEDULE_ERR", e)
    }
  }

  @ReactMethod
  fun enqueueConnectedSync(promise: Promise) {
    try {
      val request = OneTimeWorkRequestBuilder<LcwSyncWorker>()
        .setConstraints(connectedConstraints())
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
        .build()

      WorkManager.getInstance(reactContext).enqueueUniqueWork(
        "lcw_onetime_offline_sync",
        ExistingWorkPolicy.REPLACE,
        request
      )
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("WORK_ENQUEUE_ERR", e)
    }
  }

  @ReactMethod
  fun getLastWorkerRunMs(promise: Promise) {
    val prefs = reactContext.getSharedPreferences("lcw_sync_meta", Context.MODE_PRIVATE)
    val ts = prefs.getLong("last_worker_run_ms", 0L)
    promise.resolve(ts.toDouble())
  }
}
