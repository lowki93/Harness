package com.harness.app.core.repository

import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.receiveAsFlow

/**
 * Where the links of one flow wait for the screen that handles them, one slot each, so a cold start or a code screen
 * not yet shown loses nothing (D30, D31):
 * - [arrivals]: a link just opened, kept until a root screen reads it, and gone once read;
 * - [keptLinks]: a link that matches a pending flow, kept until its code screen reads the code and [consumeKept]s it;
 * - [notices]: asks the code screen on top to show the fallback notice; not kept, since that screen is already shown.
 */
internal class LinkInbox<L : Any> {
    private val opened = Channel<L>(Channel.CONFLATED)
    private val kept = MutableStateFlow<L?>(null)
    private val noticeRequests = MutableSharedFlow<Unit>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    val arrivals: Flow<L> = opened.receiveAsFlow()
    val keptLinks: Flow<L> = kept.filterNotNull()
    val notices: Flow<Unit> = noticeRequests

    fun open(link: L) {
        opened.trySend(link)
    }

    fun keep(link: L) {
        kept.value = link
    }

    fun consumeKept() {
        kept.value = null
    }

    fun showNotice() {
        noticeRequests.tryEmit(Unit)
    }
}
