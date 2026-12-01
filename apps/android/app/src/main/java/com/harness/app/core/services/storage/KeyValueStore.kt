package com.harness.app.core.services.storage

import android.content.SharedPreferences
import java.io.IOException

/** Seam over `SharedPreferences`, so the session storage runs in JVM unit tests. */
internal interface KeyValueStore {
    fun string(key: String): String?

    /** Writes every entry in one commit; a `null` value removes the key. Throws `IOException` when the commit fails. */
    fun write(values: Map<String, String?>)
}

internal class SharedPreferencesKeyValueStore(private val preferences: SharedPreferences) : KeyValueStore {

    override fun string(key: String): String? = preferences.getString(key, null)

    override fun write(values: Map<String, String?>) {
        val editor = preferences.edit()
        values.forEach { (key, value) -> if (value == null) editor.remove(key) else editor.putString(key, value) }
        // `commit` (not `apply`) so a failed write is reported and the token and email change together.
        if (!editor.commit()) throw IOException("SharedPreferences commit failed")
    }
}
