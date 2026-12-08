package com.harness.app.core.services.network

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow

/** One server-sent event: its [name] (`message` when the stream gave none) and its single-line [data]. */
internal data class ServerSentEvent(val name: String, val data: String)

/**
 * Turns the lines of a `text/event-stream` into events. The API writes exactly one `data:` line per event, so an event
 * is emitted on its `data:` line, not on the blank line after it. Comments (`: ping`) are ignored and a blank line
 * ends the name, so it never leaks to the next event.
 */
internal fun Flow<String>.serverSentEvents(): Flow<ServerSentEvent> = flow {
    var name: String? = null
    collect { line ->
        when {
            line.isEmpty() -> name = null
            line.startsWith(":") -> Unit
            line.startsWith("event:") -> name = line.fieldValue("event:")
            line.startsWith("data:") -> {
                emit(ServerSentEvent(name ?: DEFAULT_EVENT_NAME, line.fieldValue("data:")))
                name = null
            }
        }
    }
}

private fun String.fieldValue(prefix: String): String = removePrefix(prefix).removePrefix(" ")

private const val DEFAULT_EVENT_NAME = "message"
