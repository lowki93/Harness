package com.harness.app.mock.services.network

import com.harness.app.core.services.network.avatar.AvatarUploadService
import kotlinx.coroutines.CompletableDeferred

/** Replays a fixed [result] and records every upload in [uploads]; [gate] holds the call in flight until completed. */
internal class AvatarUploadServiceMock(private val result: Result<Unit> = Result.success(Unit)) : AvatarUploadService {
    class Upload(val uploadUrl: String, val contentType: String, val bytes: ByteArray)

    private val recordedUploads = mutableListOf<Upload>()
    val uploads: List<Upload> get() = recordedUploads
    var gate: CompletableDeferred<Unit>? = null

    override suspend fun put(uploadUrl: String, contentType: String, bytes: ByteArray) {
        recordedUploads += Upload(uploadUrl, contentType, bytes)
        gate?.await()
        result.getOrThrow()
    }
}
