package com.harness.app.mock.services.storage

import com.harness.app.core.services.storage.KeyValueStore
import java.io.IOException

/** In-memory preferences; [failWrites] makes every write throw, like a failed `commit()`. */
internal class KeyValueStoreFake(initial: Map<String, String> = emptyMap()) : KeyValueStore {
    private val stored = initial.toMutableMap()
    val values: Map<String, String> get() = stored
    var failWrites = false

    override fun string(key: String): String? = stored[key]

    override fun write(values: Map<String, String?>) {
        if (failWrites) throw IOException("commit failed")
        values.forEach { (key, value) -> if (value == null) stored.remove(key) else stored[key] = value }
    }
}
