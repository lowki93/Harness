package com.harness.app.mock.services.image

import com.harness.app.core.services.image.AvatarImageProcessor
import com.harness.app.core.services.image.PickedPhoto

/** Replays a fixed [result] and records every picked photo in [photos], so no `Bitmap` is needed in JVM tests. */
internal class AvatarImageProcessorMock(
    private val result: Result<ByteArray> = Result.success(byteArrayOf(1, 2, 3)),
) : AvatarImageProcessor {
    private val recordedPhotos = mutableListOf<PickedPhoto>()
    val photos: List<PickedPhoto> get() = recordedPhotos

    override suspend fun prepare(photo: PickedPhoto): ByteArray {
        recordedPhotos += photo
        return result.getOrThrow()
    }
}
