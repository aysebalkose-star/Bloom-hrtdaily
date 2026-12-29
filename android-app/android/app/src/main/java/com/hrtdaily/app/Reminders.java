package com.hrtdaily.app;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.time.LocalDateTime;
import java.time.ZoneId;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Shows the reminders that web/reminders.js worked out, and logs a dose when "Taken" is tapped, all without opening the app.
 * One alarm is set at a time, for the next reminder. Times are kept as the clock shows them, so 9:00 stays 9:00 when travelling.
 */
public class Reminders extends BroadcastReceiver {

    private static final String DUE = "com.hrtdaily.app.DUE", TAKEN = "com.hrtdaily.app.TAKEN", CHANNEL = "treatments";
    private static final long DAY = 86400000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            // Everything else is the phone restarting, the clock changing, or the app updating: just set the next alarm again.
            if (TAKEN.equals(intent.getAction())) taken(context, intent);
            else showDue(context);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    static synchronized void keep(Context context, JSONArray list) throws JSONException {
        Kept.save(context, Kept.REMINDERS, list);
        showDue(context);
    }

    private static long time(JSONObject reminder) throws JSONException {
        return LocalDateTime.parse(reminder.getString("at")).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
    }

    private static synchronized void showDue(Context context) throws JSONException {
        JSONArray list = Kept.list(context, Kept.REMINDERS), later = new JSONArray();
        long now = System.currentTimeMillis(), next = Long.MAX_VALUE;
        for (int i = 0; i < list.length(); i++) {
            JSONObject reminder = list.getJSONObject(i);
            long at = time(reminder);
            if (at > now) {
                later.put(reminder);
                next = Math.min(next, at);
            } else if (at > now - DAY) show(context, reminder); // older ones were missed while the phone was off
        }
        if (later.length() != list.length()) Kept.save(context, Kept.REMINDERS, later);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent due = PendingIntent.getBroadcast(context, 0, new Intent(context, Reminders.class).setAction(DUE),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (next == Long.MAX_VALUE) alarms.cancel(due);
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, due);
    }

    private static void show(Context context, JSONObject reminder) throws JSONException {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Treatment reminders", NotificationManager.IMPORTANCE_HIGH);
        channel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PRIVATE);
        manager.createNotificationChannel(channel);

        String meds = reminder.getJSONArray("meds").toString();
        int id = meds.hashCode(); // tomorrow's reminder for the same treatments replaces today's
        PendingIntent open = PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class)
            .setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent taken = PendingIntent.getBroadcast(context, id, new Intent(context, Reminders.class).setAction(TAKEN)
            .putExtra("id", id).putExtra("meds", meds), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String body = reminder.getString("body");
        manager.notify(id, new NotificationCompat.Builder(context, CHANNEL)
            .setContentTitle(reminder.getString("title"))
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setSmallIcon(R.drawable.ic_stat_reminder)
            .setColor(ContextCompat.getColor(context, R.color.brand))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setContentIntent(open)
            // With the app lock on, the phone has to be unlocked first.
            .addAction(new NotificationCompat.Action.Builder(0, reminder.getString("button"), taken)
                .setAuthenticationRequired(AppLock.isOn(context)).build())
            .build());
    }

    private static synchronized void taken(Context context, Intent intent) throws JSONException {
        JSONArray meds = new JSONArray(intent.getStringExtra("meds")), doses = Kept.list(context, Kept.TAKEN);
        long now = System.currentTimeMillis();
        for (int i = 0; i < meds.length(); i++) {
            doses.put(new JSONObject().put("id", now + i).put("medId", meds.getLong(i)).put("ts", now));
        }
        Kept.save(context, Kept.TAKEN, doses);
        context.getSystemService(NotificationManager.class).cancel(intent.getIntExtra("id", 0));
        NextWidget.taken(context, meds);
        HrtDailyPlugin.doseTaken();
    }

    /** The app has added these doses to the person's entries. */
    static synchronized void forgetTaken(Context context, JSONArray ids) throws JSONException {
        JSONArray doses = Kept.list(context, Kept.TAKEN), left = new JSONArray();
        for (int i = 0; i < doses.length(); i++) {
            boolean added = false;
            for (int j = 0; j < ids.length(); j++) added |= ids.getLong(j) == doses.getJSONObject(i).getLong("id");
            if (!added) left.put(doses.getJSONObject(i));
        }
        Kept.save(context, Kept.TAKEN, left);
    }
}
