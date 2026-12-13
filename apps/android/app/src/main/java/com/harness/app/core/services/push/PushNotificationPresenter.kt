package com.harness.app.core.services.push

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import com.harness.app.R
import com.harness.app.app.Link
import com.harness.app.app.MainActivity
import com.harness.app.design.formatter.NotificationFormatter
import com.harness.app.design.formatter.StringMessage
import java.time.Instant

/**
 * Shows the localized system notification for one push (D22): the copy comes from [NotificationFormatter], so it reads like
 * the list row, in the language of the phone (EN, FR). A tap reopens the app on the Notifications tab (D19). Nothing shows
 * while the system permission is off.
 */
internal class PushNotificationPresenter(
    private val context: Context,
    private val permission: NotificationPermission,
) : PushDisplay {
    override fun show(message: PushMessage) {
        if (!permission.isGranted()) return
        val item = message.toItem(Instant.now())
        val unknownDevice = context.getString(R.string.devices_unknown)
        val tap = Intent(context, MainActivity::class.java)
            .setAction(Link.OPEN_NOTIFICATIONS_ACTION)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notifications)
            .setContentTitle(context.resolve(NotificationFormatter.title(item)))
            .setContentText(context.resolve(NotificationFormatter.body(item, unknownDevice)))
            .setContentIntent(PendingIntent.getActivity(context, 0, tap, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .build()
        context.getSystemService(NotificationManager::class.java)?.notify(message.notificationId.hashCode(), notification)
    }

    companion object {
        private const val CHANNEL_ID = "account_activity"

        /** The one channel push uses (minSdk 26, so channels always exist); safe to call at every launch. */
        fun createChannel(context: Context) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                context.getString(R.string.push_channel_name),
                NotificationManager.IMPORTANCE_HIGH,
            ).apply { description = context.getString(R.string.push_channel_description) }
            context.getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
        }
    }
}

private fun Context.resolve(message: StringMessage): String = getString(message.id, *message.formatArgs.toTypedArray())
