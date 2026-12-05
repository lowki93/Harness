package com.harness.app.app

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.SystemClock
import kotlin.math.sqrt

/** Calls [onShake] when the accelerometer reads a strong jolt, at most once per second. Debug builds only. */
internal class ShakeDetector(private val onShake: () -> Unit) : SensorEventListener {

    private var lastShakeMs = Long.MIN_VALUE

    fun start(context: Context) {
        val manager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
        manager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)?.let {
            manager.registerListener(this, it, SensorManager.SENSOR_DELAY_UI)
        }
    }

    fun stop(context: Context) {
        (context.getSystemService(Context.SENSOR_SERVICE) as SensorManager).unregisterListener(this)
    }

    override fun onSensorChanged(event: SensorEvent) {
        val (x, y, z) = event.values
        onAcceleration(x, y, z, SystemClock.elapsedRealtime())
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    /** [x], [y], [z] in m/s², gravity included. */
    fun onAcceleration(x: Float, y: Float, z: Float, timeMs: Long) {
        val gForce = sqrt(x * x + y * y + z * z) / SensorManager.GRAVITY_EARTH
        if (gForce < SHAKE_THRESHOLD_G) return
        if (lastShakeMs != Long.MIN_VALUE && timeMs - lastShakeMs < COOLDOWN_MS) return
        lastShakeMs = timeMs
        onShake()
    }
}

private const val SHAKE_THRESHOLD_G = 2.7f
private const val COOLDOWN_MS = 1000L
