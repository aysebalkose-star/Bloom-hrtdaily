package com.hrtdaily.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The Home Screen widget: what's due next. Same wording as ios/App/Widget/NextTreatmentWidget.swift. */
public class NextWidget extends AppWidgetProvider {

    private static final int[][] ROWS = {
        { R.id.row1, R.id.dot1, R.id.name1, R.id.when1 },
        { R.id.row2, R.id.dot2, R.id.name2, R.id.when2 },
        { R.id.row3, R.id.dot3, R.id.name3, R.id.when3 }
    };

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) draw(context, manager, id);
        // Just after midnight, so "Tomorrow" becomes "Today". Doesn't wake the phone.
        long midnight = LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli();
        Intent again = new Intent(context, NextWidget.class).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
        context.getSystemService(AlarmManager.class).set(AlarmManager.RTC, midnight + 1000,
            PendingIntent.getBroadcast(context, 0, again, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        draw(context, manager, id);
    }

    static void redraw(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (int id : manager.getAppWidgetIds(new ComponentName(context, NextWidget.class))) draw(context, manager, id);
    }

    /** A dose was logged from a reminder: move on to the date after it, until the app opens and works it out again. */
    static void taken(Context context, JSONArray meds) throws JSONException {
        JSONArray list = Kept.list(context, Kept.WIDGET), changed = new JSONArray();
        for (int i = 0; i < list.length(); i++) {
            JSONObject next = list.getJSONObject(i);
            for (int j = 0; j < meds.length(); j++) {
                if (next != null && next.optLong("id") == meds.getLong(j)) next = next.isNull("then") ? null : next.put("date", next.getString("then"));
            }
            if (next != null) changed.put(next);
        }
        Kept.save(context, Kept.WIDGET, changed);
        redraw(context);
    }

    private static void draw(Context context, AppWidgetManager manager, int id) {
        JSONArray kept = Kept.list(context, Kept.WIDGET);
        List<JSONObject> list = new ArrayList<>();
        for (int i = 0; i < kept.length(); i++) list.add(kept.optJSONObject(i));
        list.sort((a, b) -> a.optString("date").compareTo(b.optString("date")));

        boolean wide = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) >= 230;
        RemoteViews views = new RemoteViews(context.getPackageName(), wide ? R.layout.widget_wide : R.layout.widget_small);
        views.setViewVisibility(R.id.empty, list.isEmpty() ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.content, list.isEmpty() ? View.GONE : View.VISIBLE);
        for (int i = 0; i < (wide ? ROWS.length : 1); i++) {
            views.setViewVisibility(ROWS[i][0], i < list.size() ? View.VISIBLE : View.GONE);
            if (i >= list.size()) continue;
            JSONObject next = list.get(i);
            JSONArray color = next.optJSONArray("color");
            if (color != null) views.setInt(ROWS[i][1], "setColorFilter", Color.rgb(color.optInt(0), color.optInt(1), color.optInt(2)));
            String name = AppLock.isOn(context) ? "" : next.optString("name");
            views.setTextViewText(ROWS[i][2], name.isEmpty() ? "Treatment" : name);
            views.setTextViewText(ROWS[i][3], when(LocalDate.parse(next.optString("date"))));
        }
        views.setOnClickPendingIntent(android.R.id.background, PendingIntent.getActivity(context, 0,
            new Intent(context, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), PendingIntent.FLAG_IMMUTABLE));
        manager.updateAppWidget(id, views);
    }

    private static String when(LocalDate day) {
        long days = ChronoUnit.DAYS.between(LocalDate.now(), day);
        if (days < 0) return "Overdue";
        if (days == 0) return "Today";
        if (days == 1) return "Tomorrow";
        if (days < 7) return day.getDayOfWeek().getDisplayName(TextStyle.FULL, Locale.ENGLISH);
        return day.format(DateTimeFormatter.ofPattern("MMM d", Locale.ENGLISH));
    }
}
