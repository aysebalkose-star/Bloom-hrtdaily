package com.hrtdaily.app;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONException;

/** Small lists the phone needs while the app itself is closed. Left out of cloud backups, like everything else. */
final class Kept {

    static final String REMINDERS = "reminders"; // [{at, title, body, button, meds: [id]}]
    static final String TAKEN = "taken"; // [{id, medId, ts}] logged from a reminder, until the app has added them
    static final String WIDGET = "widget"; // [{id, name, date, then, color: [r, g, b]}]

    private Kept() {}

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("kept", Context.MODE_PRIVATE);
    }

    static JSONArray list(Context context, String key) {
        try {
            return new JSONArray(prefs(context).getString(key, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    static void save(Context context, String key, JSONArray list) {
        prefs(context).edit().putString(key, list.toString()).commit();
    }
}
