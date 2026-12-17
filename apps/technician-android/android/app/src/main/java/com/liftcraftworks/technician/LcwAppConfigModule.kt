package com.liftcraftworks.technician

import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule

class LcwAppConfigModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "LcwAppConfig"

  override fun getConstants(): Map<String, Any> = mapOf(
    "environment" to BuildConfig.LCW_ENV,
    "apiBaseUrl" to BuildConfig.LCW_API_BASE_URL,
    "allowEndpointOverride" to BuildConfig.LCW_ALLOW_ENDPOINT_OVERRIDE,
    "applicationId" to BuildConfig.APPLICATION_ID,
    "versionName" to BuildConfig.VERSION_NAME,
    "versionCode" to BuildConfig.VERSION_CODE
  )
}
