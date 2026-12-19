package com.liftcraftworks.technician

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class LcwNativePackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(
      LcwAppConfigModule(reactContext),
      LcwSecureStorageModule(reactContext),
      LcwWorkManagerModule(reactContext),
      LcwSqliteModule(reactContext),
      LcwPdfDownloadModule(reactContext)
    )

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
