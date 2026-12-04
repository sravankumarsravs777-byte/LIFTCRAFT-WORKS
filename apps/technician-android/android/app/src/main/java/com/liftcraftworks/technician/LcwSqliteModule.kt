package com.liftcraftworks.technician

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableType

private class LcwSqliteOpenHelper(context: Context) :
  SQLiteOpenHelper(context, "lcw_technician_offline.db", null, 1) {
  override fun onCreate(db: SQLiteDatabase) {
    // Schema migrations are executed from TypeScript on open.
  }

  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
    // Handled idempotently by app migrations.
  }
}

class LcwSqliteModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private val helper = LcwSqliteOpenHelper(reactContext.applicationContext)

  override fun getName(): String = "LcwSqlite"

  private fun toBindArgs(params: ReadableArray?): Array<String?> {
    if (params == null) return emptyArray()
    return Array(params.size()) { idx ->
      when (params.getType(idx)) {
        ReadableType.Null -> null
        ReadableType.Boolean -> if (params.getBoolean(idx)) "1" else "0"
        ReadableType.Number -> {
          val num = params.getDouble(idx)
          if (num % 1.0 == 0.0) num.toLong().toString() else num.toString()
        }
        ReadableType.String -> params.getString(idx)
        else -> params.getString(idx)
      }
    }
  }

  @ReactMethod
  fun executeSql(sql: String, params: ReadableArray?, promise: Promise) {
    try {
      val db = helper.writableDatabase
      val trimmed = sql.trimStart().uppercase()
      if (trimmed.startsWith("SELECT") || trimmed.startsWith("PRAGMA")) {
        val bindArgs = toBindArgs(params)
        val cursor = db.rawQuery(sql, bindArgs)
        val rows = Arguments.createArray()
        cursor.use { c ->
          val colNames = c.columnNames
          while (c.moveToNext()) {
            val row = Arguments.createMap()
            for (i in colNames.indices) {
              when (c.getType(i)) {
                android.database.Cursor.FIELD_TYPE_NULL -> row.putNull(colNames[i])
                android.database.Cursor.FIELD_TYPE_INTEGER -> row.putDouble(colNames[i], c.getLong(i).toDouble())
                android.database.Cursor.FIELD_TYPE_FLOAT -> row.putDouble(colNames[i], c.getDouble(i))
                android.database.Cursor.FIELD_TYPE_STRING -> row.putString(colNames[i], c.getString(i))
                else -> row.putString(colNames[i], c.getString(i))
              }
            }
            rows.pushMap(row)
          }
        }
        val result = Arguments.createMap()
        result.putArray("rows", rows)
        promise.resolve(result)
      } else {
        val bindArgs: Array<Any?> = if (params == null) emptyArray() else Array(params.size()) { idx ->
          when (params.getType(idx)) {
            ReadableType.Null -> null
            ReadableType.Boolean -> if (params.getBoolean(idx)) 1 else 0
            ReadableType.Number -> {
              val num = params.getDouble(idx)
              if (num % 1.0 == 0.0) num.toLong() else num
            }
            ReadableType.String -> params.getString(idx)
            else -> params.getString(idx)
          }
        }
        db.execSQL(sql, bindArgs)
        val result = Arguments.createMap()
        result.putArray("rows", Arguments.createArray())
        promise.resolve(result)
      }
    } catch (e: Exception) {
      promise.reject("SQLITE_EXEC_ERR", e)
    }
  }
}
