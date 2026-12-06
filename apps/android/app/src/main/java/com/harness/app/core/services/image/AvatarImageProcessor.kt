package com.harness.app.core.services.image

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import com.harness.app.core.model.AuthError
import java.io.ByteArrayOutputStream
import java.io.IOException
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.withContext

/** A photo chosen in the system picker, kept as the `content://` URI string so view models stay free of Android types. */
@JvmInline
internal value class PickedPhoto(val uri: String)

/** Turns a picked photo into the JPEG bytes that are uploaded (D26). */
internal interface AvatarImageProcessor {
    /** Throws [AuthError.UnsupportedPhoto] when the file cannot be decoded as an image (HEIC below API 28, a document). */
    suspend fun prepare(photo: PickedPhoto): ByteArray
}

/** The pure sizing rules of [AvatarImageProcessor]: the long side is at most [MAX_DIMENSION] px (D26). */
internal object AvatarImageSizing {
    const val MAX_DIMENSION = 1024
    const val JPEG_QUALITY = 80

    data class Size(val width: Int, val height: Int)

    /** The size to encode: the ratio is kept, the long side is capped at [MAX_DIMENSION] and a photo is never upscaled. */
    fun fit(width: Int, height: Int): Size {
        val longSide = maxOf(width, height)
        if (longSide <= MAX_DIMENSION) return Size(width, height)
        val scale = MAX_DIMENSION.toDouble() / longSide
        return Size(
            width = maxOf(1, Math.round(width * scale).toInt()),
            height = maxOf(1, Math.round(height * scale).toInt()),
        )
    }

    /** The `BitmapFactory` `inSampleSize`: the largest power of two that keeps the long side at least [MAX_DIMENSION]. */
    fun sampleSize(width: Int, height: Int): Int {
        val longSide = maxOf(width, height)
        var sample = 1
        while (longSide / (sample * 2) >= MAX_DIMENSION) sample *= 2
        return sample
    }
}

/** Decodes with `BitmapFactory`, applies the EXIF rotation, resizes and encodes JPEG 80. Not unit tested: it needs `Bitmap`. */
internal class AndroidAvatarImageProcessor(
    context: Context,
    private val dispatcher: CoroutineDispatcher,
) : AvatarImageProcessor {
    private val resolver = context.applicationContext.contentResolver

    override suspend fun prepare(photo: PickedPhoto): ByteArray = withContext(dispatcher) {
        try {
            encode(decode(Uri.parse(photo.uri)))
        } catch (error: CancellationException) {
            throw error
        } catch (error: AuthError) {
            throw error
        } catch (error: IOException) {
            throw AuthError.UnsupportedPhoto
        } catch (error: SecurityException) {
            throw AuthError.UnsupportedPhoto
        } catch (error: OutOfMemoryError) {
            throw AuthError.UnsupportedPhoto
        }
    }

    private fun decode(uri: Uri): Bitmap {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        open(uri).use { BitmapFactory.decodeStream(it, null, bounds) }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw AuthError.UnsupportedPhoto
        val options = BitmapFactory.Options().apply { inSampleSize = AvatarImageSizing.sampleSize(bounds.outWidth, bounds.outHeight) }
        val decoded = open(uri).use { BitmapFactory.decodeStream(it, null, options) } ?: throw AuthError.UnsupportedPhoto
        val rotation = open(uri).use { rotationDegrees(it) }
        val target = AvatarImageSizing.fit(decoded.width, decoded.height)
        val matrix = Matrix().apply {
            postScale(target.width.toFloat() / decoded.width, target.height.toFloat() / decoded.height)
            postRotate(rotation)
        }
        return Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
    }

    private fun encode(bitmap: Bitmap): ByteArray = ByteArrayOutputStream().use { output ->
        if (!bitmap.compress(Bitmap.CompressFormat.JPEG, AvatarImageSizing.JPEG_QUALITY, output)) throw AuthError.UnsupportedPhoto
        output.toByteArray()
    }

    private fun open(uri: Uri) = resolver.openInputStream(uri) ?: throw AuthError.UnsupportedPhoto

    private fun rotationDegrees(stream: java.io.InputStream): Float =
        when (ExifInterface(stream).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> 0f
        }
}
