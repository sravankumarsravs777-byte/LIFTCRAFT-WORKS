package com.liftcraftworks.technician

import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters

/** Compatibility class for persisted work from older APKs: never start network sync. */
class LcwSyncWorker(
  context: Context,
  workerParams: WorkerParameters
) : Worker(context, workerParams) {
  override fun doWork(): Result = Result.success()
}
