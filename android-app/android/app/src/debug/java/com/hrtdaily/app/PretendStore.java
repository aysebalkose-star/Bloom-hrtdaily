package com.hrtdaily.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;

/** Test app only: lets you try subscribing and cancelling. No money is involved. */
class PretendStore implements Store {

    private final SharedPreferences saved;
    private final Runnable onChange;

    PretendStore(Context context, Runnable onChange) {
        saved = context.getSharedPreferences("pretend-store", Context.MODE_PRIVATE);
        this.onChange = onChange;
    }

    @Override
    public void price(Reply reply) {
        reply.ok("$7.00");
    }

    @Override
    public void status(Reply reply) {
        reply.ok(saved.getBoolean("owned", false) ? "owned" : "ended");
    }

    @Override
    public void buy(Activity activity, Reply reply) {
        new AlertDialog.Builder(activity)
            .setTitle("Pretend Google Play")
            .setMessage("This is a test. No money will be taken.")
            .setPositiveButton("Subscribe", (d, w) -> {
                saved.edit().putBoolean("owned", true).commit();
                reply.ok("owned");
            })
            .setNegativeButton("Cancel", (d, w) -> reply.ok("cancelled"))
            .setOnCancelListener(d -> reply.ok("cancelled"))
            .show();
    }

    @Override
    public void manage(Activity activity) {
        new AlertDialog.Builder(activity)
            .setTitle("Pretend Google Play")
            .setMessage("End the test subscription now?")
            .setPositiveButton("End it", (d, w) -> {
                saved.edit().putBoolean("owned", false).commit();
                onChange.run();
            })
            .setNegativeButton("Keep it", null)
            .show();
    }

    @Override
    public void askForReview(Activity activity) {
        new AlertDialog.Builder(activity)
            .setTitle("Pretend Google Play")
            .setMessage("In the real app, Google's review request can appear here.")
            .setPositiveButton("Close", null)
            .show();
    }
}
