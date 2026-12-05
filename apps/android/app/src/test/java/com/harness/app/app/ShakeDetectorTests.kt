package com.harness.app.app

import org.junit.Assert.assertEquals
import org.junit.Test

class ShakeDetectorTests {
    private var shakes = 0
    private val detector = ShakeDetector { shakes++ }

    @Test
    fun givenDeviceAtRest_whenReading_thenNoShake() {
        detector.onAcceleration(0f, 0f, 9.8f, timeMs = 0)

        assertEquals(0, shakes)
    }

    @Test
    fun givenStrongAcceleration_whenReading_thenShakes() {
        detector.onAcceleration(30f, 0f, 9.8f, timeMs = 0)

        assertEquals(1, shakes)
    }

    @Test
    fun givenTwoStrongReadingsWithinTheCooldown_whenReading_thenShakesOnce() {
        detector.onAcceleration(30f, 0f, 9.8f, timeMs = 0)
        detector.onAcceleration(30f, 0f, 9.8f, timeMs = 300)

        assertEquals(1, shakes)
    }

    @Test
    fun givenTwoStrongReadingsAfterTheCooldown_whenReading_thenShakesTwice() {
        detector.onAcceleration(30f, 0f, 9.8f, timeMs = 0)
        detector.onAcceleration(30f, 0f, 9.8f, timeMs = 1500)

        assertEquals(2, shakes)
    }
}
