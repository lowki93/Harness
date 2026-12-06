package com.harness.app.core.services.image

import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class AvatarImageSizingTests {

    class Fit {
        @Test
        fun givenALandscapePhotoLargerThanTheLimit_whenFitting_thenTheLongSideIs1024AndTheRatioIsKept() {
            assertEquals(AvatarImageSizing.Size(1024, 768), AvatarImageSizing.fit(4000, 3000))
        }

        @Test
        fun givenAPortraitPhotoLargerThanTheLimit_whenFitting_thenTheLongSideIs1024AndTheRatioIsKept() {
            assertEquals(AvatarImageSizing.Size(768, 1024), AvatarImageSizing.fit(3000, 4000))
        }

        @Test
        fun givenASquarePhotoLargerThanTheLimit_whenFitting_thenBothSidesAre1024() {
            assertEquals(AvatarImageSizing.Size(1024, 1024), AvatarImageSizing.fit(2048, 2048))
        }

        @Test
        fun givenAPhotoWithinTheLimit_whenFitting_thenItIsNeverUpscaled() {
            assertEquals(AvatarImageSizing.Size(800, 600), AvatarImageSizing.fit(800, 600))
            assertEquals(AvatarImageSizing.Size(1024, 1024), AvatarImageSizing.fit(1024, 1024))
        }

        @Test
        fun givenAnExtremelyThinPhoto_whenFitting_thenTheShortSideStaysAtLeastOnePixel() {
            assertEquals(AvatarImageSizing.Size(1024, 1), AvatarImageSizing.fit(10_000, 1))
        }
    }

    class SampleSize {
        @Test
        fun givenAPhotoWithinTheLimit_whenSampling_thenDecodesAtFullSize() {
            assertEquals(1, AvatarImageSizing.sampleSize(800, 600))
        }

        @Test
        fun givenA4000By3000Photo_whenSampling_thenHalvesOnceSoTheLongSideStaysAtLeast1024() {
            assertEquals(2, AvatarImageSizing.sampleSize(4000, 3000))
        }

        @Test
        fun givenA1200PxPhoto_whenSampling_thenDoesNotHalveBelowTheLimit() {
            assertEquals(1, AvatarImageSizing.sampleSize(1200, 900))
        }

        @Test
        fun givenAHugePhoto_whenSampling_thenReturnsAPowerOfTwoKeepingTheLongSideAtLeast1024() {
            assertEquals(8, AvatarImageSizing.sampleSize(10_000, 7_500))
        }
    }
}
